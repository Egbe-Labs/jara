import ganache from 'ganache';
import {createPublicClient,createWalletClient,custom,formatEther,parseEther,zeroAddress} from 'viem';
import {privateKeyToAccount} from 'viem/accounts';
import {artifact,testnet} from './config.mjs';

export async function createRehearsal(){
  const provider=ganache.provider({chain:{chainId:1952},logging:{quiet:true}});
  try{
    const transport=custom(provider);
    const pub=createPublicClient({chain:testnet,transport});
    const [owner,agent,supplier]=Object.values(provider.getInitialAccounts()).map(({secretKey})=>privateKeyToAccount(secretKey));
    const wallet=account=>createWalletClient({account,chain:testnet,transport});
    const mined=hash=>pub.getTransactionReceipt({hash});
    const deploy=async(name,args)=>{
      const a=artifact(name);
      const receipt=await mined(await wallet(owner).deployContract({...a,args}));
      if(receipt.status!=='success')throw Error('Local deploy failed');
      return {address:receipt.contractAddress,abi:a.abi};
    };
    const units=parseEther;
    const token=await deploy('TestToken',[units('200')]);
    const vault=await deploy('Vault',[token.address]);
    async function write(contract,functionName,args,account=owner,gas){
      const receipt=await mined(await wallet(account).writeContract({...contract,functionName,args,gas}));
      return {hash:receipt.transactionHash,status:receipt.status,block:String(receipt.blockNumber)};
    }
    const read=(functionName,args=[])=>pub.readContract({...vault,functionName,args});
    const must=async(...args)=>{if((await write(...args)).status!=='success')throw Error('Local setup failed');};
    await must(token,'approve',[vault.address,units('200')]);
    await must(vault,'deposit',[units('200')]);
    await must(vault,'configure',[units('25'),units('100'),[supplier.address]]);
    await must(vault,'delegate',[agent.address,(await pub.getBlock()).timestamp+86400n]);

    const activity=[];
    const view=async()=>({
      balance:formatEther(await pub.readContract({...token,functionName:'balanceOf',args:[vault.address]})),
      budget:formatEther(await read('remaining')),
      supplierBalance:formatEther(await pub.readContract({...token,functionName:'balanceOf',args:[supplier.address]})),
      revoked:await read('signer')===zeroAddress,
      supplier:supplier.address,activity
    });
    return {
      view,
      close:()=>provider.disconnect(),
      async action(action){
        if(action==='revoke'){
          const receipt=await write(vault,'delegate',[zeroAddress,0n]);
          if(receipt.status!=='success')throw Error('Local revocation failed');
          activity.unshift({title:'Owner revoked delegation',...receipt});
        }else{
          const amount=action==='pay'?20:30;
          const version=await read('version');
          const args=[token.address,supplier.address,units(String(amount)),version,(await pub.getBlock()).timestamp+60n];
          const code=await read('check',[agent.address,...args]);
          const receipt=await write(vault,'execute',args,agent,1000000n);
          if(code===0 && receipt.status!=='success')throw Error('Permitted transaction unexpectedly reverted');
          activity.unshift({title:(receipt.status==='success'?'Paid ':'Blocked ')+amount+' VTEST · Northstar Supplies',
            reason:{0:'Within owner policy',3:'Delegation is inactive',6:'Exceeds the 25 VTEST transfer cap',7:'Exceeds remaining budget'}[code]||'Vault policy rejected payment',...receipt});
        }
        return view();
      }
    };
  }catch(error){await provider.disconnect();throw error;}
}
