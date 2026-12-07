const $=id=>document.getElementById(id);
const explorer='https://www.okx.com/web3/explorer/xlayer-test/tx/';
async function api(path,body,token){
  const headers=body?{'Content-Type':'application/json'}:{};
  if(token)headers.Authorization='Bearer '+token;
  const r=await fetch('/api/'+path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined});
  const result=await r.json();
  if(!r.ok)throw Error(result.error);
  return result;
}
function link(hash){
  const a=document.createElement('a');a.href=explorer+hash;a.textContent=hash;a.target='_blank';a.rel='noopener';return a;
}
async function refresh(){
  const [state,history]=await Promise.allSettled([api('state'),api('history')]);
  if(state.status==='rejected')$('state').textContent=state.reason.message;
  else{
    const s=state.value;
    const dl=document.createElement('dl');
    for(const [key,value] of Object.entries({Vault:s.deployment.vault,Balance:s.balance+' VTEST','Budget remaining':s.remaining+' VTEST',Spent:s.spent+' VTEST',Cap:s.cap+' VTEST',Signer:s.signer,Expiry:s.expiry==='0'?'None':new Date(Number(s.expiry)*1000).toLocaleString(),Version:s.version,Status:s.paused?'Paused':'Unpaused','Confirmed block':s.blockNumber})){
      const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=key;dd.textContent=value;dl.append(dt,dd);
    }
    $('state').replaceChildren(dl);
  }
  $('history').replaceChildren();
  if(history.status==='rejected'||!history.value.length){$('history').textContent=history.status==='rejected'?history.reason.message:'No agent attempts yet.';return;}
  for(const row of history.value){
    const article=document.createElement('article');
    article.textContent=[row.status,row.amount+' VTEST',row.recipient,row.rule,row.rationale].filter(Boolean).join(' · ');
    if(row.hash)article.append(document.createElement('br'),link(row.hash));
    $('history').append(article);
  }
}
async function wallet(){
  if(!window.ethereum)throw Error('Open this dashboard in a browser with an injected Ethereum wallet.');
  const [from]=await window.ethereum.request({method:'eth_requestAccounts'});
  if(await window.ethereum.request({method:'eth_chainId'})!=='0x7a0')throw Error('Switch your wallet to X Layer testnet (1952).');
  $('connect').textContent=from.slice(0,8)+'…'+from.slice(-4);return from;
}
$('connect').onclick=()=>wallet().catch(e=>{$('owner-status').textContent=e.message;});
$('refresh').onclick=refresh;
async function owner(body){
  try{
    const from=await wallet();
    const {to,data}=await api('owner',body);
    $('owner-status').textContent='Awaiting wallet approval';
    const hash=await window.ethereum.request({method:'eth_sendTransaction',params:[{from,to,data,chainId:'0x7a0'}]});
    $('owner-status').replaceChildren('Submitted · ',link(hash),' · Refresh after confirmation');
  }catch(e){$('owner-status').textContent=e.message;}
}
const fields=form=>Object.fromEntries(new FormData(form));
$('fund').onsubmit=e=>{e.preventDefault();owner({...fields(e.target),action:e.submitter.value});};
$('policy').onsubmit=e=>{e.preventDefault();const f=fields(e.target);owner({...f,action:'configure',recipients:f.recipients.split(/\s+/).filter(Boolean)});};
$('delegate').onsubmit=e=>{e.preventDefault();const f=fields(e.target);owner({...f,action:e.submitter.value,expiry:Math.floor(Date.now()/1000)+3600*Number(f.hours)});};
$('pause').onclick=()=>owner({action:'pause'});
$('resume').onclick=()=>owner({action:'resume'});
let requestId, fingerprint;
$('run').onsubmit=async e=>{
  e.preventDefault();
  const {token,...f}=fields(e.target);
  const current=JSON.stringify(f);
  if(current!==fingerprint){requestId=crypto.randomUUID();fingerprint=current;}
  e.submitter.disabled=true;
  $('run-status').textContent='Checking vault policy…';
  try{
    const result=await api('run',{...f,requestId},token);
    $('run-status').textContent=[result.status,result.rule,result.rationale].filter(Boolean).join(' · ');
    if(result.hash)$('run-status').append(' · ',link(result.hash));
  }catch(error){$('run-status').textContent=error.message;}
  finally{e.submitter.disabled=false;await refresh();}
};
$('circuit').onsubmit=async e=>{
  e.preventDefault();$('proof').textContent='Reading mainnet circuit…';
  try{
    const x=await api('tapeout?bucket='+encodeURIComponent(fields(e.target).bucket));
    $('proof').textContent=(x.output===x.expected?'Matched published policy':'Unexpected result')+'\n'+
      'Block '+x.blockNumber+' · Circuit #'+x.circuitId+'\n'+x.processor+'\n'+
      'Input '+x.input+' → '+x.output+'\nNetlist digest '+x.digest;
  }catch(error){$('proof').textContent=error.message;}
};
refresh();
setInterval(refresh,15000);

let rehearsalStarted=false;
const rehearsalActions=['reset','pay','oversized','revoke'];
for(const action of rehearsalActions){
  $('rehearsal-'+action).onclick=async()=>{
    const controls=rehearsalActions.map(name=>$('rehearsal-'+name));
    controls.forEach(button=>{button.disabled=true;});
    $('rehearsal-status').textContent=action==='reset'?'Deploying and funding a local vault…':'Executing against the local vault…';
    try{
      const state=await api('rehearsal',{action});
      rehearsalStarted=true;
      $('rehearsal-reset').textContent='Reset rehearsal';
      $('rehearsal-state').textContent='Vault '+state.balance+' VTEST · Budget left '+state.budget+' VTEST · Supplier received '+state.supplierBalance+' VTEST';
      $('rehearsal-status').textContent=state.activity[0]?.reason||(state.revoked?'Delegation revoked. Try paying 20 VTEST again.':'Agent is active. Try the 20 VTEST supplier payment.');
      $('rehearsal-activity').replaceChildren(...state.activity.map(entry=>{
        const item=document.createElement('article');
        const title=document.createElement('strong');
        title.textContent=entry.title;
        item.append(title,document.createElement('br'),'Local receipt · '+entry.status+' · Block '+entry.block+' · '+entry.hash);
        return item;
      }));
    }catch(error){
      $('rehearsal-status').textContent=error.message;
    }finally{
      controls.forEach((button,i)=>{button.disabled=i>0&&!rehearsalStarted;});
    }
  };
}
