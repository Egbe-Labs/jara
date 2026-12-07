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
  for(const fields of rows){const r=node('tr');for(const f of fields){const cell=node('td');if(f instanceof Node)cell.append(f);else cell.textContent=f;r.append(cell);}body.append(r);}
  t.append(head,body);return t;
}
let policyVersion, snapshot, pending=0, actionError='', requestId=0;
const buttons=['start','step','stop','revoke','enable','stress','reset','connect-market','refresh-market','use-replay','switch-feed'];
function controls(){
  const s=snapshot;
  const exhausted=s?.feedMode!=='alpaca'&&s?.tick===s?.maxTick;
  const disabled={start:s?.running||!s?.enabled||exhausted,step:s?.running||!s?.enabled||exhausted,
    stop:!s?.running,revoke:!s?.enabled,enable:s?.enabled,stress:s?.running,reset:false,
    'connect-market':s?.running||s?.tick>0||s?.events.length>0||s?.feedMode==='alpaca',
    'refresh-market':s?.running||s?.feedMode!=='alpaca',
    'switch-feed':s?.running||s?.feedMode!=='alpaca',
    'use-replay':s?.running||s?.tick>0||s?.events.length>0||s?.feedMode==='replay'};
  if(s?.feedMode==='alpaca'&&!s.feed){disabled.start=true;disabled.step=true;disabled.stress=true;}
  for(const id of buttons)$(id).disabled=(pending>0&&!['stop','revoke'].includes(id))||Boolean(disabled[id]);
}
const feedNames={sip:'Real-time SIP',delayed_sip:'Consolidated SIP · 15-minute delay',iex:'IEX single-exchange',opra:'OPRA',indicative:'Indicative options'};
const quoteTime=new Intl.DateTimeFormat('en-GB',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',timeZone:'UTC',timeZoneName:'short'});
function freshness(q){
  const now=Date.now(),age=Math.max(0,Math.floor((now-q.quotedAt)/1000));
  const stale=now-q.quotedAt>q.maxAge||q.quotedAt>now+5000||
    (q.type!=='stock'&&(now-q.underlyingAt>q.underlyingMaxAge||q.underlyingAt>now+5000));
  const label=age>=3600?Math.floor(age/3600)+'h old':age>=60?Math.floor(age/60)+'m old':age+'s old';
  const mark=node('span',(stale?'Stale':'Within age limit')+' · '+label,'quote-age '+(stale?'blocked':'ok'));
  mark.title=quoteTime.format(q.quotedAt);return mark;
}
function render(s){
  snapshot=s;controls();
  const text=actionError||s.latestError||(s.running?'Agent running':s.enabled?'Agent ready':'Delegation revoked');
  $('status').textContent=text+' · '+(s.feedMode==='alpaca'?'Market cycle '+s.tick:'Session '+s.tick+'/'+s.maxTick)+' · '+s.planner+' · Policy v'+s.version;
  const metrics=$('metrics');metrics.replaceChildren();
  for(const [key,value] of [['Net asset value',money(s.equity)],['Cash available',money(s.cash)],['Unrealized + realized P/L',money(s.equity-10000000)],['Peak-to-now drawdown',money(s.peak-s.equity)]]){
    const tile=node('div',undefined,'metric');tile.append(node('span',key),node('strong',value));metrics.append(tile);
  }
  if(policyVersion!==s.version){
    const fields=$('policy').elements;
    fields.goal.value=s.goal;fields.mode.value=s.mode;
    for(const [k,v] of Object.entries(s.policy))fields[k].value=(v/100).toFixed(2);
    fields.maxSpread.value=(s.mandate.maxSpread/100).toFixed(2);
    for(const name of ['strategyIds','instruments']){
      for(const input of $('policy').querySelectorAll('input[name="'+name+'"]'))input.checked=s.mandate[name].includes(input.value);
    }
    policyVersion=s.version;
  }
  $('positions').replaceChildren(s.holdings.length?table(['Instrument','Qty','Cost','Mark'],s.holdings.map(p=>[p.id,p.qty,money(p.cost),p.unpriced?'Unavailable':money(p.value)])):node('p','No open positions.','muted'));
  $('market-tools').hidden=!Object.hasOwn(s,'feedMode');
  $('connect-market').hidden=s.feedMode==='alpaca';
  $('refresh-market').hidden=s.feedMode!=='alpaca';
  $('switch-feed').hidden=s.feedMode!=='alpaca';
  $('switch-feed').textContent=s.equityFeed==='iex'?'Use consolidated SIP':'Try IEX single-exchange';
  $('use-replay').hidden=s.feedMode==='replay';
  const tradable=s.market.filter(q=>q.type==='stock'&&Date.now()-q.quotedAt<=q.maxAge&&q.spread<=s.mandate.maxSpread).length;
  $('feed-status').textContent=s.feedMode==='alpaca'?(s.feed?'Alpaca · '+feedNames[s.feed.stockFeed]+' · Options: '+feedNames[s.feed.optionFeed]+' · '+tradable+' equities within quote-age and spread limits.':'No Alpaca quotes available. Refresh the feed, switch feeds, or explicitly start a replay.'):'Illustrative replay quotes';
  if(s.feedMode==='alpaca'){
    const equities=s.market.filter(q=>q.type==='stock');
    const group=[table(['Equity','Bid','Ask','Quote time (UTC)','Freshness'],equities.map(q=>[q.name+' ('+q.symbol+')',money(q.bid),money(q.ask),quoteTime.format(q.quotedAt),freshness(q)]))];
    const open=new Set([...$('market').querySelectorAll('details[open]')].map(d=>d.dataset.symbol));
    for(const [symbol,coverage] of Object.entries(s.feed?.coverage??{})){
      const detail=node('details');detail.dataset.symbol=symbol;detail.open=open.has(symbol);detail.append(node('summary',symbol+' options · '+coverage));
      const chain=s.market.filter(q=>q.symbol===symbol&&q.type!=='stock');
      if(chain.length)detail.append(table(['Expiry','Right','Strike','Bid','Ask','Freshness'],chain.map(q=>[q.expiryDate,q.type,money(q.strike),money(q.bid),money(q.ask),freshness(q)])));
      group.push(detail);
    }
    $('market').replaceChildren(...group);
  }else $('market').replaceChildren(table(['Equity','Stock','Call','Put'],s.market.filter(q=>q.type==='stock').map(q=>{
    const call=s.market.find(p=>p.symbol===q.symbol&&p.type==='call');
    const put=s.market.find(p=>p.symbol===q.symbol&&p.type==='put');
    return [q.name+' ('+q.symbol+')',money(q.price),money(call.price)+' / share',money(put.price)+' / share'];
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
  if(pending&&!['stop','revoke'].includes(action))return;
  const id=++requestId;
  pending++;actionError='';controls();
  try{const state=await request('/action',{action,...extra});if(id===requestId){if(action==='reset')policyVersion=null;render(state);}}
  catch(error){if(id===requestId){actionError=error.message;$('status').textContent=error.message;}}
  finally{pending--;controls();}
}
for(const id of buttons)$(id).onclick=()=>act(id);
$('switch-feed').onclick=()=>act('switch-feed',{feed:snapshot?.equityFeed==='iex'?'default':'iex'});
$('policy').onsubmit=event=>{
  event.preventDefault();
  const form=new FormData(event.target);
  const {goal,mode,maxSpread,strategyIds,instruments,...limits}=Object.fromEntries(form);
  act('policy',{goal,mode,mandate:{maxSpread:Math.round(Number(maxSpread)*100),strategyIds:form.getAll('strategyIds'),instruments:form.getAll('instruments')},
    policy:Object.fromEntries(Object.entries(limits).map(([k,v])=>[k,Math.round(Number(v)*100)]))});
};
async function refresh(){
  if(pending)return;
  try{const s=await request('/state');if(!pending)render(s);}
  catch(error){$('status').textContent=error.message;}
}
refresh();setInterval(refresh,1200);
