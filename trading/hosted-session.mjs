import {newVault,mark,market,runCycle,execute,maxTick,defaults,digest,netlist,hex,validateMandate} from './engine.mjs';
import {verifyFlags} from './hosted-tapeout.mjs';

export function createSession(fetcher=fetch,{defaultFeed='replay',defaultCircuit='local'}={}){
  let vault=newVault(), mode=defaultCircuit, timer=null, epoch=0, error='', queue=Promise.resolve(), feed=null, feedMode=defaultFeed, lastAttempt=0, loading, equityFeed='default';
  const view=()=>({...vault,...mark(vault),market:feedMode==='alpaca'?(vault.quotes??[]):market(vault.tick),mode,maxTick,digest,netlist:'0x'+hex(netlist),
    running:Boolean(timer),planner:'Stochastic strategy ensemble',latestError:error,feed,feedMode,equityFeed});
  function serial(job){const result=queue.then(job);queue=result.catch(()=>{});return result;}
  function stop(){clearTimeout(timer);timer=null;epoch++;}
  const verifier=()=>mode==='mainnet'?verifyFlags:undefined;
  async function quotes(){
    const r=await fetcher('/market-data'+(equityFeed==='iex'?'?feed=iex':''),{signal:AbortSignal.timeout(13000)});
    const data=await r.json();
    if(!r.ok||!Array.isArray(data.rows))throw Error(data.error||'Alpaca is unavailable');
    return data;
  }
  async function updateQuotes(){
    lastAttempt=Date.now();
    try{feed=await quotes();vault.quotes=feed.rows;}
    catch(e){feed=null;vault.quotes=[];throw e;}
  }
  async function cycle(){
    const expected=epoch;
    if(feedMode==='alpaca')await updateQuotes();
    if(expected===epoch)await runCycle(vault,undefined,verifier(),()=>expected===epoch);
  }
  function schedule(delay=feedMode==='alpaca'?30000:1500){
    timer=setTimeout(()=>serial(async()=>{
      if(!timer)return;
      try{await cycle();if(timer&&vault.enabled&&(feedMode==='alpaca'||vault.tick<maxTick))schedule();else stop();}
      catch(e){error=e.message;stop();}
    }),delay);
  }
  async function request(path,input){
    if(path==='/state'){
      if(feedMode==='alpaca'&&!timer&&Date.now()-lastAttempt>=30000){
        loading??=serial(async()=>{if(feedMode==='alpaca')try{await updateQuotes();error='';}catch(e){error=e.message;}}).finally(()=>{loading=undefined;});
        await loading;
      }
      return view();
    }
    if(path!=='/action')throw Error('Unknown route');
    if(['stop','reset','revoke'].includes(input.action))stop();
    return serial(async()=>{
      error='';
      switch(input.action){
        case 'reset':
          vault=newVault();mode=defaultCircuit;feed=null;feedMode=defaultFeed;equityFeed='default';
          if(feedMode==='alpaca'){try{await updateQuotes();}catch(e){error=e.message;}}
          break;
        case 'stop':break;
        case 'revoke':vault.enabled=false;vault.version++;break;
        case 'enable':vault.enabled=true;vault.version++;break;
        case 'start':
          if(!vault.enabled||(feedMode==='replay'&&vault.tick===maxTick))throw Error('Enable the agent or reset the session');
          if(!timer)schedule(0);
          break;
        case 'step':if(timer)throw Error('Pause the agent first');await cycle();break;
        case 'stress':
          if(timer)throw Error('Pause the agent first');
          if(feedMode==='alpaca')await updateQuotes();
          {
          const id=feedMode==='alpaca'?vault.quotes.find(q=>q.symbol==='NVDA'&&q.type==='call')?.id:'NVDA-CALL';
          if(!id)throw Error('No NVIDIA call quote is available');
          await execute(vault,{id,side:'buy',qty:10000,tick:vault.tick},
            {source:'Owner stress test',strategy:'Order sizing',rationale:'Check whether an oversized long-call order passes.'},verifier());
          }
          break;
        case 'connect-market':
          if(timer||vault.tick||vault.events.length||Object.keys(vault.positions).length)throw Error('Reset before starting a market-data session');
          feed=await quotes();feedMode='alpaca';vault.quotes=feed.rows;
          lastAttempt=Date.now();
          break;
        case 'refresh-market':
          if(feedMode!=='alpaca'||timer)throw Error('Pause Alpaca mode before refreshing');
          await updateQuotes();
          break;
        case 'switch-feed':
          if(feedMode!=='alpaca'||timer)throw Error('Pause the agent before changing feeds');
          if(!['default','iex'].includes(input.feed))throw Error('Invalid Alpaca feed');
          equityFeed=input.feed;await updateQuotes();
          break;
        case 'use-replay':
          if(timer||vault.tick||vault.events.length||Object.keys(vault.positions).length)throw Error('Reset before starting a replay session');
          feedMode='replay';feed=null;delete vault.quotes;
          break;
        case 'policy': {
          const limits=Object.fromEntries(Object.keys(defaults).map(k=>[k,input.policy?.[k]]));
          if(Object.values(limits).some(n=>!Number.isSafeInteger(n)||n<0||n>10000000))throw Error('Invalid policy limit');
          if(typeof input.goal!=='string'||!input.goal.trim()||input.goal.length>280)throw Error('Invalid objective');
          if(!['local','mainnet'].includes(input.mode))throw Error('Invalid circuit mode');
          const mandate=validateMandate(input.mandate);
          vault.policy=limits;vault.mandate=mandate;vault.goal=input.goal.trim();mode=input.mode;vault.version++;
          break;
        }
        default:throw Error('Unknown action');
      }
      return view();
    });
  }
  return {request,stop};
}
export const hostedRequest=createSession((...args)=>globalThis.fetch(...args),{defaultFeed:'alpaca',defaultCircuit:'mainnet'}).request;
