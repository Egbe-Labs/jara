import {createServer} from 'node:http';
import {createDecipheriv,scryptSync,timingSafeEqual} from 'node:crypto';
import {readFileSync,writeFileSync,renameSync,mkdirSync,existsSync} from 'node:fs';
import {encodeFunctionData,formatEther,getAddress,isAddress,keccak256,parseEther,zeroAddress} from 'viem';
import {privateKeyToAccount} from 'viem/accounts';
import {addresses,artifact,client,requireTestnet,testnet} from './config.mjs';
import {inspectCircuit} from './tapeout.mjs';

const port=Number(process.env.PORT||3000);
const rules=['ALLOW','PAUSED','STALE_VERSION','DELEGATION_OR_DEADLINE','RECIPIENT_DENIED','INVALID_ASSET_OR_AMOUNT','CAP_EXCEEDED','BUDGET_EXCEEDED','INSUFFICIENT_FUNDS'];
const files={'/':['index.html','text/html'],'/app.js':['app.js','text/javascript'],'/style.css':['style.css','text/css']};
const stringify=value=>JSON.stringify(value,(_,x)=>typeof x==='bigint'?String(x):x);
const journal='data/history.json';
const history=()=>existsSync(journal)?JSON.parse(readFileSync(journal,'utf8')):[];
const save=rows=>{
  mkdirSync('data',{recursive:true});
  writeFileSync(journal+'.tmp',stringify(rows),{mode:0o600});
  renameSync(journal+'.tmp',journal);
};
function signer(){
  const password=process.env.AGENT_KEY_PASSWORD;
  if(!password || !existsSync('data/agent-key.json')) throw Error('Agent signer is not configured');
  const [salt,iv,tag,ciphertext]=JSON.parse(readFileSync('data/agent-key.json','utf8')).map(x=>Buffer.from(x,'hex'));
  const cipher=createDecipheriv('aes-256-gcm',scryptSync(password,salt,32),iv);
  cipher.setAuthTag(tag);
  return privateKeyToAccount(Buffer.concat([cipher.update(ciphertext),cipher.final()]).toString('utf8'));
}
function authenticate(req){
  const key=process.env.OPERATOR_TOKEN;
  const supplied=Buffer.from(req.headers.authorization||'');
  const expected=Buffer.from('Bearer '+(key||''));
  if(!key || key.length<20 || supplied.length!==expected.length || !timingSafeEqual(supplied,expected)) throw Error('Operator token required');
}
async function jsonBody(req){
  let text='';
  for await (const part of req) {text+=part;if(text.length>8192) throw Error('Request too large');}
  return JSON.parse(text);
}
const amount=value=>{
  if(typeof value!=='string'||!/^[0-9]{1,20}(\.[0-9]{1,18})?$/.test(value)) throw Error('Invalid token amount');
  const units=parseEther(value);
  if(!units) throw Error('Amount must be positive');
  return units;
};
function contracts(){
  const d=addresses();
  if(d.chainId!==1952) throw Error('Invalid deployment chain');
  return {d,vault:{address:getAddress(d.vault),abi:artifact('Vault').abi},token:{address:getAddress(d.token),abi:artifact('TestToken').abi}};
}
async function state(){
  await requireTestnet();
  const {d,vault,token}=contracts();
  const head=await client.getBlockNumber();
  if(head<2n) throw Error('Confirmation threshold not met');
  const blockNumber=head-2n;
  const fields=['owner','signer','expiry','version','cap','budget','spent','remaining','paused'];
  const values=await Promise.all(fields.map(functionName=>client.readContract({...vault,functionName,blockNumber})));
  const balance=await client.readContract({...token,functionName:'balanceOf',args:[vault.address],blockNumber});
  return {...Object.fromEntries(fields.map((key,i)=>[key,typeof values[i]==='bigint'&&i>=4?formatEther(values[i]):values[i]])),balance:formatEther(balance),deployment:d,blockNumber};
}
function ownerCall(input){
  const {vault,token}=contracts();
  const {action}=input;
  const until=()=>{if(!Number.isSafeInteger(input.expiry)||input.expiry<1)throw Error('Invalid expiry');return BigInt(input.expiry);};
  const options={
    approve:()=>[token,'approve',[vault.address,amount(input.amount)]],
    deposit:()=>[vault,'deposit',[amount(input.amount)]],
    withdraw:()=>[vault,'withdraw',[amount(input.amount)]],
    configure:()=>[vault,'configure',[amount(input.cap),amount(input.budget),input.recipients.map(getAddress)]],
    delegate:()=>[vault,'delegate',[getAddress(input.signer),until()]],
    revoke:()=>[vault,'delegate',[zeroAddress,0n]],
    pause:()=>[vault,'setPaused',[true]],
    resume:()=>[vault,'setPaused',[false]]
  };
  if(!Object.hasOwn(options,action)) throw Error('Unknown owner action');
  const [contract,functionName,args]=options[action]();
  return {to:contract.address,data:encodeFunctionData({...contract,functionName,args}),chainId:1952};
}
async function reconcile(row,head){
  if(!row.hash) return row;
  let receipt;
  try {receipt=await client.getTransactionReceipt({hash:row.hash});}
  catch(error){
    if(error.name!=='TransactionReceiptNotFoundError') throw error;
    return {...row,status:row.blockHash?'reorged':row.status};
  }
  const block=await client.getBlock({blockNumber:receipt.blockNumber});
  if(block.hash!==receipt.blockHash) return {...row,status:'reorged'};
  return {...row,blockHash:block.hash,blockNumber:String(block.number),status: head<block.number+2n?'included':receipt.status==='success'?'confirmed':'reverted'};
}
let rehearsal;
let queue=Promise.resolve();
function serialize(run){const next=queue.then(run);queue=next.catch(()=>{});return next;}
async function runAgent(input){
  const stopAt=Date.now()+60000;
  await requireTestnet();
  const {d,vault,token}=contracts();
  if(typeof input.requestId!=='string'||!/^[a-zA-Z0-9_-]{8,80}$/.test(input.requestId)) throw Error('Invalid request ID');
  if(typeof input.objective!=='string'||!input.objective.trim()||input.objective.length>300) throw Error('Enter a concise payment objective');
  if(!isAddress(input.recipient)) throw Error('Invalid recipient');
  const rows=history();
  const {requestId,objective}=input;
  const recipient=getAddress(input.recipient), units=amount(input.amount);
  const existing=rows.find(row=>row.requestId===requestId&&row.vault===d.vault);
  if(existing){
    if(existing.recipient!==recipient||existing.units!==String(units)) throw Error('Request ID already used for a different payment');
    return existing;
  }
  const account=signer();
  const block=await client.getBlock();
  for(let i=0;i<rows.length;i++){
    if(!rows[i].hash)continue;
    rows[i]=await reconcile(rows[i],block.number);
    if(!['confirmed','reverted'].includes(rows[i].status)) throw Error('Prior agent transaction is unresolved');
  }
  const version=await client.readContract({...vault,functionName:'version',blockNumber:block.number});
  const deadline=block.timestamp+60n;
  const args=[token.address,recipient,units,version,deadline];
  const row={requestId,vault:d.vault,recipient,units:String(units),amount:formatEther(units),version:String(version),
    rationale:'The structured payment request asks for this amount and recipient. The vault checks whether it is authorized.',
    policyBlock:String(block.number),createdAt:new Date().toISOString(),status:'proposed'};
  rows.push(row);
  save(rows);
  try {
  const code=await client.readContract({...vault,functionName:'check',args:[account.address,...args],blockNumber:block.number});
  if(code!==0){
    Object.assign(row,{status:'denied',rule:rules[code]||'UNKNOWN_RULE'});
    save(rows);return row;
  }
  const call=encodeFunctionData({...vault,functionName:'execute',args});
  const [nonce,gas,gasPrice]=await Promise.all([
    client.getTransactionCount({address:account.address,blockTag:'pending'}),
    client.estimateGas({account:account.address,to:vault.address,data:call}),
    client.getGasPrice()
  ]);
  if((await client.getBlock()).timestamp>=deadline || Date.now()>=stopAt) throw Error('Intent deadline elapsed');
  const raw=await account.signTransaction({chainId:testnet.id,to:vault.address,data:call,nonce,gas:gas*12n/10n,gasPrice,type:'legacy'});
  Object.assign(row,{hash:keccak256(raw),status:'broadcast uncertain',nonce});
  save(rows);
  await client.sendRawTransaction({serializedTransaction:raw});
  row.status='submitted';save(rows);
  return row;
  } catch(error) {
    if(!row.hash){ row.status='failed before submission'; save(rows); }
    throw error;
  }
}

createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'");
  const reply=(code,payload)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(stringify(payload));};
  try{
    const url=new URL(req.url,'http://localhost');
    const path=url.pathname;
    if(req.method==='GET'&&Object.hasOwn(files,path)){
      const [file,type]=files[path];res.writeHead(200,{'Content-Type':type});res.end(readFileSync(new URL('./public/'+file,import.meta.url)));return;
    }
    if(req.method==='GET'&&path==='/api/tapeout')return reply(200,await inspectCircuit(Number(url.searchParams.get('bucket')??17)));
    if(req.method==='POST'&&path==='/api/rehearsal'){
      if(req.headers.origin!=='http://'+req.headers.host)throw Error('Use the local dashboard to run the rehearsal');
      const {action}=await jsonBody(req);
      if(!['reset','pay','oversized','revoke'].includes(action))throw Error('Unknown rehearsal action');
      return reply(200,await serialize(async()=>{
        if(action==='reset'){
          if(rehearsal)await rehearsal.close();
          rehearsal=undefined;
          const {createRehearsal}=await import('./rehearsal.mjs');
          rehearsal=await createRehearsal();
          return rehearsal.view();
        }
        if(!rehearsal)throw Error('Start the local rehearsal first');
        return rehearsal.action(action);
      }));
    }
    if(req.method==='GET'&&path==='/api/state')return reply(200,await state());
    if(req.method==='GET'&&path==='/api/history'){
      return reply(200,await serialize(async()=>{
        const rows=history();
        if(!rows.some(row=>row.hash))return rows.slice(-50).reverse();
        const head=await client.getBlockNumber();
        const current=await Promise.all(rows.map(row=>reconcile(row,head)));
        save(current);return current.slice(-50).reverse();
      }));
    }
    if(req.method==='POST'&&path==='/api/owner')return reply(200,ownerCall(await jsonBody(req)));
    if(req.method==='POST'&&path==='/api/run'){
      authenticate(req);
      const input=await jsonBody(req);return reply(200,await serialize(()=>runAgent(input)));
    }
    reply(404,{error:'Not found'});
  }catch(error){
    const reason=error.code==='ENOENT'?'Testnet deployment or build artifacts are missing':(error.shortMessage||error.message||'Request failed');
    reply(400,{error:reason.split('\n')[0].slice(0,180)});
  }
}).listen(port,'127.0.0.1',()=>console.log('Vault dashboard at http://127.0.0.1:'+port));
