import {createPublicClient, http, parseAbi} from 'viem';

export const processor='0xdc76f123838b5398A173D215a2c8338Ad189C9a8';
const factory='0x1f09DAeFA827f02CBb40967cc91b259763760761';
const mainnet=createPublicClient({transport:http('https://rpc.xlayer.tech',{timeout:12000,retryCount:0})});
const circuitABI=parseAbi([
  'function circuitInfo(uint256) view returns (uint32, uint32, uint32, uint32)',
  'function netlist(uint256) view returns (bytes)',
  'function eval(uint256, bytes) view returns (bytes)'
]);

async function evaluate(input,expected) {
  const [chainId,blockNumber]=await Promise.all([mainnet.getChainId(),mainnet.getBlockNumber()]);
  if (chainId!==196) throw Error('Unexpected TapeOut chain');
  const contract={address:processor,abi:circuitABI,blockNumber};
  const [registered,shape,output,netlist]=await Promise.all([
    mainnet.readContract({address:factory,abi:parseAbi(['function isCPU(address) view returns (bool)']),functionName:'isCPU',args:[processor],blockNumber}),
    mainnet.readContract({...contract,functionName:'circuitInfo',args:[1n]}),
    mainnet.readContract({...contract,functionName:'eval',args:[1n,input]}),
    mainnet.readContract({...contract,functionName:'netlist',args:[1n]})
  ]);
  if (!registered || shape.join(',')!=='12,1,0,44' || !['0x00','0x01'].includes(output)) throw Error('Unexpected TapeOut circuit');
  const {keccak256}=await import('viem');
  const digest=keccak256(netlist);
  if (digest!=='0xbe898b7aa5665c61f151a6121da1456431d3d9b2de3dc6e325e767af29248b38') throw Error('Unexpected TapeOut netlist');
  return {chainId,blockNumber,processor,circuitId:1,input,output,digest,expected};
}

export async function inspectCircuit(bucket) {
  if (!Number.isInteger(bucket) || bucket<0 || bucket>31) throw Error('Debt bucket must be between 0 and 31');
  return evaluate('0x'+(128+4*bucket).toString(16).padStart(2,'0')+'0f',bucket<=17?'0x01':'0x00');
}

export async function verifyTradeFlags(flags) {
  if(flags.length!==5||!flags.every(bit=>typeof bit==='boolean'))throw Error('Expected five boolean groups');
  const vector=flags.reduce((value,bit,i)=>value|(Number(bit)<<(7+i)),0);
  const input='0x'+(vector&255).toString(16).padStart(2,'0')+(vector>>8).toString(16).padStart(2,'0');
  return evaluate(input,flags.every(Boolean)?'0x01':'0x00');
}
