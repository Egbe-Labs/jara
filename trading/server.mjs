import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {newVault, mark, market, runCycle, execute, maxTick, defaults, digest, netlist, hex, validateMandate} from './engine.mjs';
import {configuredPlanner} from './planner.mjs';
import {verifyTradeFlags} from '../tapeout.mjs';

const port=Number(process.env.TRADING_PORT||3002);
const files={'/':['index.html','text/html'],'/ui.js':['ui.js','text/javascript'],'/theme.css':['theme.css','text/css']};
const planner=configuredPlanner();
let vault=newVault(), timer=null, latestError='', queue=Promise.resolve(), mode='local';
let controlEpoch=0;
const pack=value=>JSON.stringify(value,(_,x)=>typeof x==='bigint'?String(x):x);
function serial(f){const result=queue.then(f);queue=result.catch(()=>{});return result;}
function halt(){if(timer){clearTimeout(timer);timer=null;}}
const verifier=()=>mode==='mainnet'?verifyTradeFlags:undefined;
const view=()=>({...vault,...mark(vault),market:market(vault.tick),running:Boolean(timer),maxTick,mode,digest,
  netlist:'0x'+hex(netlist),planner:planner?'Configured AI model':'Stochastic strategy ensemble',latestError});
async function cycle(){
  const epoch=controlEpoch;
  await runCycle(vault,planner,verifier(),()=>epoch===controlEpoch);
}
function schedule(){
  timer=setTimeout(()=>{
    serial(async()=>{
      if(!timer)return;
      try{
        await cycle();
        if(timer&&vault.enabled&&vault.tick<maxTick)schedule();else halt();
      }catch(error){latestError=error.message;halt();}
    });
  },1500);
}
async function body(req){
  let text='';
  for await(const chunk of req){text+=chunk;if(text.length>4096)throw Error('Request too large');}
  return JSON.parse(text);
}
function updatePolicy(input){
  const limits={};
  for(const key of Object.keys(defaults)){
    const value=input.policy?.[key];
    if(!Number.isSafeInteger(value)||value<0||value>10000000)throw Error('Invalid policy limit');
    limits[key]=value;
  }
  if(typeof input.goal!=='string'||!input.goal.trim()||input.goal.length>280)throw Error('Enter an objective up to 280 characters');
  if(!['local','mainnet'].includes(input.mode))throw Error('Unknown circuit mode');
  const mandate=validateMandate(input.mandate);
  vault.goal=input.goal.trim();vault.policy=limits;vault.mandate=mandate;mode=input.mode;vault.version++;vault.revision++;
}

createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'");
  const reply=(status,payload)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(pack(payload));};
  try{
    const path=new URL(req.url,'http://localhost').pathname;
    if(req.method==='GET'&&Object.hasOwn(files,path)){
      const [file,type]=files[path];
      res.writeHead(200,{'Content-Type':type+'; charset=utf-8'});res.end(readFileSync(new URL(file,import.meta.url)));return;
    }
    if(req.method==='GET'&&path==='/state')return reply(200,view());
    if(req.method!=='POST'||path!=='/action')return reply(404,{error:'Not found'});
    if(req.headers.origin!=='http://'+req.headers.host||!['127.0.0.1:'+port,'localhost:'+port].includes(req.headers.host))throw Error('Use the local trading dashboard');
    const input=await body(req);
    if(['stop','reset','revoke'].includes(input.action)){controlEpoch++;halt();}
    const state=await serial(async()=>{
      latestError='';
      switch(input.action){
        case 'reset': vault=newVault();mode='local';break;
        case 'revoke': vault.enabled=false;vault.version++;vault.revision++;break;
        case 'enable': vault.enabled=true;vault.version++;vault.revision++;break;
        case 'stop': break;
        case 'step': if(timer)throw Error('Pause the autonomous run first');await cycle();break;
        case 'start': if(!vault.enabled||vault.tick===maxTick)throw Error('Enable the agent and start a new replay');if(!timer)schedule();break;
        case 'policy': updatePolicy(input);break;
        case 'stress':
          if(timer)throw Error('Pause the autonomous run first');
          await execute(vault,{id:'NVDA-CALL',side:'buy',qty:30,tick:vault.tick},{source:'Owner stress test',strategy:'Order sizing',rationale:'Check whether an oversized long-call order passes.'},verifier());
          break;
        default: throw Error('Unknown action');
      }
      return view();
    });
    reply(200,state);
  }catch(error){reply(400,{error:error.message||'Unable to complete request'});}
}).listen(port,'127.0.0.1',()=>console.log('Trading vault at http://127.0.0.1:'+port));
