import {defineChain, createPublicClient, http} from 'viem';
import {readFileSync} from 'node:fs';

export const testnet = defineChain({
  id:1952, name:'X Layer testnet', nativeCurrency:{name:'OKB',symbol:'OKB',decimals:18},
  rpcUrls:{default:{http:['https://testrpc.xlayer.tech/terigon']}},
  blockExplorers:{default:{name:'OKX Explorer',url:'https://www.okx.com/web3/explorer/xlayer-test'}}
});
export const rpc = process.env.TESTNET_RPC || testnet.rpcUrls.default.http[0];
export const client = createPublicClient({chain:testnet,transport:http(rpc,{timeout:12000,retryCount:0})});
export const artifact = name => JSON.parse(readFileSync(new URL('./build/'+name+'.json',import.meta.url)));
export const addresses = () => JSON.parse(readFileSync('data/deployment.json','utf8'));
export async function requireTestnet() {
  if (await client.getChainId() !== testnet.id) throw Error('Unexpected RPC chain');
}
