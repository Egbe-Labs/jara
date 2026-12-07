const $=id=>document.getElementById(id);
const money=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
const labels={DELEGATED:'Agent delegated',LIQUIDITY:'Spread within limit',INSTRUMENT:'Instrument permitted',FRESH_QUOTE:'Quote current',
  ORDER_LIMIT:'Order size',POSITION_LIMIT:'Underlying exposure',CASH_RESERVE:'Cash reserve',OPTION_RISK:'Option premium at risk',
  DRAWDOWN:'Drawdown lock',AVAILABLE_POSITION:'No short positions'};
const eventLabel=kind=>kind==='paper fill'?'Filled':kind==='rejected'?'Rejected':kind==='settlement'?'Settled':'No trade';
const node=(tag,value,cls)=>{
  const item=document.createElement(tag);
  if(value!==undefined)item.textContent=value;
  if(cls)item.className=cls;
  return item;
};
function row(parent,name,value){parent.append(node('span',name),node('strong',value));}
function table(headers,rows){
  const t=node('table'), head=node('thead'), keys=node('tr'), body=node('tbody');
  for(const h of headers)keys.append(node('th',h));
  head.append(keys);
  for(const fields of rows){const r=node('tr');for(const f of fields)r.append(node('td',f));body.append(r);}
  t.append(head,body);return t;
}
let policyVersion, snapshot, pending=false;
const buttons=['start','step','stop','revoke','enable','stress','reset'];
function controls(){
  const s=snapshot;
  const exhausted=s?.tick===s?.maxTick;
  const disabled={start:s?.running||!s?.enabled||exhausted,step:s?.running||!s?.enabled||exhausted,
    stop:!s?.running,revoke:!s?.enabled,enable:s?.enabled,stress:s?.running,reset:false};
  for(const id of buttons)$(id).disabled=pending||disabled[id];
}
function render(s){
  snapshot=s;controls();
  const text=s.latestError||(s.running?'Agent running':s.enabled?'Agent ready':'Delegation revoked');
  $('status').textContent=text+' · Session '+s.tick+'/'+s.maxTick+' · '+s.planner+' · Policy v'+s.version;
  const metrics=$('metrics');metrics.replaceChildren();
  for(const [key,value] of [['Net asset value',money(s.equity)],['Cash available',money(s.cash)],['Unrealized + realized P/L',money(s.equity-10000000)],['Peak-to-now drawdown',money(s.peak-s.equity)]]){
    const tile=node('div',undefined,'metric');tile.append(node('span',key),node('strong',value));metrics.append(tile);
  }
  if(policyVersion!==s.version){
    const fields=$('policy').elements;
    fields.goal.value=s.goal;fields.mode.value=s.mode;
    for(const [k,v] of Object.entries(s.policy))fields[k].value=(v/100).toFixed(2);
    policyVersion=s.version;
  }
  $('positions').replaceChildren(s.holdings.length?table(['Instrument','Qty','Cost','Mark'],s.holdings.map(p=>[p.id,p.qty,money(p.cost),money(p.value)])):node('p','No open positions.','muted'));
  $('market').replaceChildren(table(['Equity','Stock','Call','Put'],s.market.filter(q=>q.type==='stock').map(q=>{
    const call=s.market.find(p=>p.symbol===q.symbol&&p.type==='call');
    const put=s.market.find(p=>p.symbol===q.symbol&&p.type==='put');
    return [q.symbol,money(q.price),money(call.price)+' / share',money(put.price)+' / share'];
  })));
  const decision=s.events.find(x=>x.decision);
  if(decision){
    const {order:p,decision:d}=decision;
    const detail=node('div',undefined,'decision-body');
    detail.append(node('span',eventLabel(decision.kind),'badge '+(d.pass?'ok':'blocked')),
      node('h3',p.side.toUpperCase()+' '+p.qty+' × '+p.id+' · '+money(d.total)),
      node('p',decision.source+' · '+decision.strategy,'muted'),node('p',decision.rationale));
    const list=node('div',undefined,'rules');
    for(const [key,pass] of Object.entries(d.checks)){const r=node('div',undefined,'rule');row(r,labels[key],pass?'Pass':'Blocked');r.classList.add(pass?'ok':'blocked');list.append(r);}
    detail.append(list,node('p',(d.mainnet?'Local + mainnet circuit':'Local TAP-02 circuit')+' · '+d.input+' → '+d.output,'mono'));
    if(d.mainnet)detail.append(node('p','X Layer #'+d.mainnet.blockNumber+' · Input '+d.mainnet.input+' → '+d.mainnet.output,'mono'));
    if(d.error)detail.append(node('p',d.error,'blocked'));
    const proof=node('details');proof.append(node('summary','Circuit evidence'),node('p',s.digest,'mono'),node('p',s.netlist,'mono'));
    if(d.mainnet)proof.append(node('p',d.mainnet.processor+' · Circuit #'+d.mainnet.circuitId+' · '+d.mainnet.digest,'mono'));
    detail.append(proof);$('decision').replaceChildren(detail);
  }else $('decision').textContent='Start the agent or run one cycle to inspect a proposal.';
  const activity=$('activity');activity.replaceChildren();
  if(!s.events.length)activity.append(node('p','No orders yet.','muted'));
  for(const e of s.events.slice(0,12)){
    const item=node('article',undefined,'event');
    item.append(node('strong','Tick '+e.tick+' · '+eventLabel(e.kind)),
      node('p',e.order?e.order.side.toUpperCase()+' '+e.order.qty+' '+e.order.id+' · '+money(e.decision.total):
        e.kind==='settlement'?e.id+' · '+money(e.total):e.reason,'muted'));
    activity.append(item);
  }
}
async function request(path,body){
  const response=await fetch(path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
  const data=await response.json();if(!response.ok)throw Error(data.error);return data;
}
async function act(action,extra={}){
  if(pending)return;
  pending=true;controls();
  try{render(await request('/action',{action,...extra}));}
  catch(error){$('status').textContent=error.message;}
  finally{pending=false;controls();}
}
for(const id of buttons)$(id).onclick=()=>act(id);
$('policy').onsubmit=event=>{
  event.preventDefault();
  const {goal,mode,...limits}=Object.fromEntries(new FormData(event.target));
  act('policy',{goal,mode,policy:Object.fromEntries(Object.entries(limits).map(([k,v])=>[k,Math.round(Number(v)*100)]))});
};
async function refresh(){
  if(pending)return;
  try{const s=await request('/state');if(!pending)render(s);}
  catch(error){$('status').textContent=error.message;}
}
refresh();setInterval(refresh,1200);
