import {hex} from './engine.mjs';
const processor='0xdc76f123838b5398a173d215a2c8338ad189c9a8';
const factory='0x1f09daefa827f02cbb40967cc91b259763760761';
const expectedDigest='4be6b75382064e8ac8e50be257cd2d4cda84386c9a25a53a98b75590b77dfa6e';
const word=value=>BigInt(value).toString(16).padStart(64,'0');

const endpoints=['https://rpc.xlayer.tech','https://xlayerrpc.okx.com'];

async function rpc(endpoint,method,params=[]){
  const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(10000),redirect:'error'});
  if(!r.ok)throw Error('X Layer RPC unavailable');
  const {result}=await r.json();
  if(typeof result!=='string'||!/^0x[0-9a-f]+$/i.test(result))throw Error('Invalid X Layer response');
  return result;
}
function decodeBytes(data,expected){
  const raw=data.slice(2);
  if(raw.length<128+expected*2||BigInt('0x'+raw.slice(0,64))!==32n||
     BigInt('0x'+raw.slice(64,128))!==BigInt(expected))throw Error('Invalid circuit response');
  return Uint8Array.from(raw.slice(128,128+expected*2).match(/../g),b=>parseInt(b,16));
}
export async function verifyFlags(flags){
  if(flags.length!==5||!flags.every(b=>typeof b==='boolean'))throw Error('Invalid policy flags');
  return Promise.any(endpoints.map(endpoint=>verifyAtEndpoint(endpoint,flags)));
}
async function verifyAtEndpoint(endpoint,flags){
  const [chain,block]=await Promise.all([rpc(endpoint,'eth_chainId'),rpc(endpoint,'eth_blockNumber')]);
  if(BigInt(chain)!==196n)throw Error('Unexpected chain');
  const input=hex(Uint8Array.of(flags[0]?128:0,flags.slice(1).reduce((a,b,i)=>a|(Number(b)<<i),0)));
  const call=(to,data)=>rpc(endpoint,'eth_call',[{to,data:'0x'+data},block]);
  const [registered,meta,netlist,result]=await Promise.all([
    call(factory,'5f5a364f'+processor.slice(2).padStart(64,'0')),
    call(processor,'084d60f1'+word(1)),
    call(processor,'3fc4be56'+word(1)),
    call(processor,'934d06ea'+word(1)+word(64)+word(2)+input.padEnd(64,'0'))
  ]);
  if(BigInt(registered)!==1n||meta.slice(2)!==[12,1,0,44].map(word).join(''))throw Error('Unexpected circuit metadata');
  const sha=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',decodeBytes(netlist,308))));
  if(sha!==expectedDigest)throw Error('Unexpected circuit netlist digest');
  const output='0x'+hex(decodeBytes(result,1));
  if(!['0x00','0x01'].includes(output))throw Error('Invalid circuit output');
  return {chainId:196,blockNumber:String(BigInt(block)),processor,circuitId:1,input:'0x'+input,output,digest:'sha256:'+sha};
}
