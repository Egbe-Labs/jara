import {createWalletClient, http, parseEther} from 'viem';
import {privateKeyToAccount} from 'viem/accounts';
import {existsSync, mkdirSync, writeFileSync} from 'node:fs';
import {artifact, client, requireTestnet, rpc, testnet} from '../config.mjs';

if (existsSync('data/deployment.json') || existsSync('data/token-deployment.json')) {
  throw Error('Existing full or partial deployment. Reconcile the recorded receipts before restarting.');
}
if (!process.env.TESTNET_OWNER_KEY) throw Error('Set TESTNET_OWNER_KEY to a funded, dedicated testnet owner key.');
await requireTestnet();
const account = privateKeyToAccount(process.env.TESTNET_OWNER_KEY);
if (await client.getBalance({address:account.address}) === 0n) throw Error('Owner has no testnet OKB.');
const wallet = createWalletClient({account,chain:testnet,transport:http(rpc)});
mkdirSync('data',{recursive:true});
async function deploy(name,args) {
  const hash=await wallet.deployContract({...artifact(name),args});
  console.log(name,hash);
  const receipt=await client.waitForTransactionReceipt({hash,confirmations:3});
  if (receipt.status !== 'success' || !receipt.contractAddress) throw Error(name+' deployment failed');
  return {address:receipt.contractAddress,hash,block:String(receipt.blockNumber)};
}
const token=await deploy('TestToken',[parseEther('10000')]);
writeFileSync('data/token-deployment.json',JSON.stringify(token,null,2),{flag:'wx'});
const vault=await deploy('Vault',[token.address]);
writeFileSync('data/deployment.json',JSON.stringify({chainId:1952,owner:account.address,token:token.address,vault:vault.address,receipts:{token,vault}},null,2),{flag:'wx'});
