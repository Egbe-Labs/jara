import {test} from 'node:test';
import assert from 'node:assert/strict';
import ganache from 'ganache';
import {createPublicClient,createWalletClient,custom,parseEther,zeroAddress} from 'viem';
import {privateKeyToAccount} from 'viem/accounts';
import {artifact,testnet} from '../config.mjs';

test('vault enforces delegated authority, aggregate spend, and hourly expiry',{timeout:60000},async()=>{
  const provider=ganache.provider({chain:{chainId:1952},logging:{quiet:true}});
  try{
    const transport=custom(provider);
    const pub=createPublicClient({chain:testnet,transport,pollingInterval:20});
    const [owner,agent,recipient,outsider]=await provider.request({method:'eth_accounts'});
    const accounts=provider.getInitialAccounts();
    const wallet=address=>createWalletClient({account:privateKeyToAccount(accounts[address.toLowerCase()].secretKey),chain:testnet,transport});
    const wait=hash=>pub.waitForTransactionReceipt({hash,timeout:5000});
    const deploy=async(name,args)=>{
      const a=artifact(name);
      const receipt=await wait(await wallet(owner).deployContract({...a,args}));
      assert.equal(receipt.status,'success');
      return {address:receipt.contractAddress,abi:a.abi};
    };
    const t=parseEther;
    const coin=await deploy('TestToken',[t('1000')]);
    const vault=await deploy('Vault',[coin.address]);
    async function write(contract,functionName,args,account=owner){
      const {request}=await pub.simulateContract({...contract,account,functionName,args});
      const sender=wallet(account);
      assert.equal((await wait(await sender.writeContract({...request,account:sender.account}))).status,'success');
    }
    const read=(functionName,args=[])=>pub.readContract({...vault,functionName,args});
    const day=86400n;
    await write(coin,'approve',[vault.address,t('500')]);
    await write(vault,'deposit',[t('500')]);
    await write(vault,'configure',[t('25'),t('100'),[recipient]]);
    const start=(await pub.getBlock()).timestamp;
    await write(vault,'delegate',[agent,start+day*3n]);
    const version=await read('version');
    const args=(value,v=version,to=recipient,asset=coin.address)=>[asset,to,t(value),v,start+day*3n];
    const check=(value,v,to,asset)=>read('check',[agent,...args(value,v,to,asset)]);
    await assert.rejects(pub.simulateContract({...vault,account:outsider,functionName:'setPaused',args:[true]}));
    await assert.rejects(pub.simulateContract({...vault,account:agent,functionName:'execute',args:args('30')}));
    assert.equal(await check('1',version,outsider),4);
    assert.equal(await check('1',version,recipient,zeroAddress),5);
    assert.equal(await check('0'),5);
    await write(vault,'execute',args('20'),agent);
    assert.equal(await pub.readContract({...coin,functionName:'balanceOf',args:[recipient]}),t('20'));
    assert.equal(await read('remaining'),t('80'));
    for(let i=0;i<3;i++) await write(vault,'execute',args('25'),agent);
    assert.equal(await check('6'),7);
    assert.equal(await read('spent'),t('95'));
    await write(vault,'configure',[t('25'),t('80'),[recipient]]);
    assert.equal(await read('remaining'),0n);
    assert.equal(await check('1'),2);
    await write(vault,'configure',[t('25'),t('100'),[recipient]]);
    assert.equal(await read('remaining'),t('5'));
    await write(vault,'setPaused',[true]);
    assert.equal(await check('1',await read('version')),1);
    await write(vault,'withdraw',[t('1')]);
    await write(vault,'setPaused',[false]);
    await write(vault,'delegate',[zeroAddress,0n]);
    assert.equal(await check('1',await read('version')),3);
    await write(vault,'delegate',[agent,start+day*3n]);
    assert.equal(await check('1',version),2);
    const baseHour=start/3600n;
    for(const [hour,spent] of [[24,t('95')],[25,0n]]){
      const seconds=Number((baseHour+BigInt(hour))*3600n);
      await provider.request({method:'evm_mine',params:[seconds]});
      assert.equal(await read('spent'),spent);
    }
  }finally{await provider.disconnect();}
});
