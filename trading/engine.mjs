function randomInt(min,max){
  if(max===undefined){max=min;min=0;}
  const span=max-min, ceiling=2**32-(2**32%span), word=new Uint32Array(1);
  do{globalThis.crypto.getRandomValues(word);}while(word[0]>=ceiling);
  return min+(word[0]%span);
}

export const rules = ['DELEGATED','LIQUIDITY','INSTRUMENT','FRESH_QUOTE','ORDER_LIMIT','POSITION_LIMIT','CASH_RESERVE','OPTION_RISK','DRAWDOWN','AVAILABLE_POSITION'];
export const defaults = {order:250000,position:500000,reserve:2000000,options:150000,drawdown:500000};
export const strategies={
  momentum:'Momentum',reversion:'Mean reversion',breakout:'Volatility breakout',
  relative:'Relative strength',pullback:'Trend pullback',hedge:'Portfolio hedge'
};
export const instruments=['stock','call','put'];
export const initialMandate={strategyIds:Object.keys(strategies),instruments:[...instruments],maxSpread:35};
const seedCash = 10000000;
const prices = {
  NVDA:[19000,19100,19200,19600,19900,20000,20400,20700,20200,19800,20100,20500],
  AAPL:[28400,28500,28800,29000,29300,29200,29000,28800,28600,28500,28700,28900],
  ANT:[31500,31600,31500,31700,31800,31900,32100,32300,32000,32400,32700,33100],
  SPCX:[14700,14500,14900,15000,15100,14800,15300,15500,15200,15600,15900,15700]
};
const names={NVDA:'NVIDIA',AAPL:'Apple',ANT:'Anthropic',SPCX:'SpaceX'};
const cap = (x,n) => Math.min(x,n);
const finalTick = prices.NVDA.length-1;
export const maxTick = finalTick;
const amount = (value,multiplier,qty) => value*multiplier*qty;

export function newVault(){
  return {tick:0,cash:seedCash,peak:seedCash,positions:{},events:[],enabled:true,policy:{...defaults},
    mandate:structuredClone(initialMandate),version:1,goal:'Preserve capital while looking for short-term opportunities.',revision:0};
}

export function validateMandate(input){
  const {strategyIds, instruments:selected, maxSpread}=input??{};
  if(!Array.isArray(strategyIds)||!strategyIds.length||strategyIds.some(k=>!Object.hasOwn(strategies,k)))throw Error('Select at least one trading strategy');
  if(!Array.isArray(selected)||!selected.length||selected.some(k=>!instruments.includes(k)))throw Error('Select at least one instrument type');
  if(!Number.isInteger(maxSpread)||maxSpread<1||maxSpread>500)throw Error('Max spread must be between $0.01 and $5.00');
  return {strategyIds:[...new Set(strategyIds)],instruments:[...new Set(selected)],maxSpread};
}

export function market(tick){
  if(!Number.isInteger(tick)||tick<0||tick>finalTick)throw Error('Invalid session tick');
  return Object.entries(prices).flatMap(([symbol,series])=>{
    const price=series[tick], previous=series[Math.max(0,tick-1)], baseline=series[Math.max(0,tick-3)];
    const stock={id:symbol,symbol,name:names[symbol],type:'stock',price,multiplier:1,trend:price-baseline,move:price-previous,spread:8,tick};
    const strike=Math.floor(series[0]/1000)*1000;
    return [stock,...['call','put'].map(type=>{
      const intrinsic=Math.max(0,(type==='call'?1:-1)*(price-strike));
      return {...stock,id:symbol+'-'+type.toUpperCase(),type,strike,expiry:finalTick,
        multiplier:100,price:intrinsic+(finalTick-tick)*12,spread:35};
    })];
  });
}

export function mark(state){
  const quotes=new Map((state.quotes??market(state.tick)).map(q=>[q.id,q]));
  const holdings=Object.entries(state.positions).map(([id,lots])=>{
    const quote=quotes.get(id);
    return {id,qty:lots.qty,cost:lots.cost,value:quote?amount(quote.price,quote.multiplier,lots.qty):lots.cost,
      unpriced:!quote,type:quote?.type??lots.type,symbol:quote?.symbol??lots.symbol};
  });
  return {holdings,equity:state.cash+holdings.reduce((acc,p)=>acc+p.value,0)};
}

function advance(state){
  if(state.tick>=finalTick)throw Error('Market replay is finished');
  state.tick++;
  if(state.tick===finalTick){
    for(const p of mark(state).holdings.filter(p=>p.type!=='stock')){
      state.cash+=p.value;
      delete state.positions[p.id];
      state.events.unshift({kind:'settlement',id:p.id,total:p.value,tick:state.tick});
    }
  }
  state.peak=Math.max(state.peak,mark(state).equity);
}

// TAP-02 combinational netlist. Each record emits one NAND signal.
function compileAnd(count){
  const records=[];
  let signal=2;
  const nand=(a,b)=>{
    const record=[0,a>>16,(a>>8)&255,a&255,b>>16,(b>>8)&255,b&255];
    records.push(record);
    return 2+count+records.length-1;
  };
  for(let next=3;next<2+count;next++){
    const inverse=nand(signal,next);
    signal=nand(inverse,inverse);
  }
  return Uint8Array.from(records.flat());
}
export const netlist=compileAnd(rules.length);
export const hex=bytes=>Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('');
export const digest='sha256:6269343844df128bbaa08f2babccb43829bbb77c3bf68625553f48675dc5a022';
export function evaluateCircuit(bits){
  if(bits.length!==rules.length||!bits.every(x=>typeof x==='boolean'))throw Error('Invalid policy signal vector');
  const signals=[false,true,...bits];
  for(let offset=0;offset<netlist.length;offset+=7){
    const word=i=>netlist[i]*65536+netlist[i+1]*256+netlist[i+2];
    const a=word(offset+1), b=word(offset+4);
    if(netlist[offset]!==0||a>=signals.length||b>=signals.length)throw Error('Invalid NAND record');
    signals.push(!(signals[a]&&signals[b]));
  }
  const packed=new Uint8Array(Math.ceil(bits.length/8));
  bits.forEach((bit,i)=>{if(bit)packed[i>>3]|=1<<(i%8);});
  const pass=signals.at(-1);
  if(pass!==bits.every(Boolean))throw Error('Circuit and reference disagree');
  return {pass,input:'0x'+hex(packed),output:pass?'0x01':'0x00',digest,mode:'Local TAP-02 NAND evaluation'};
}

export function inspect(state,order){
  const quote=(state.quotes??market(state.tick)).find(q=>q.id===order.id);
  if(!quote||!Number.isSafeInteger(order.qty)||order.qty<1||order.qty>10000||!['buy','sell'].includes(order.side))throw Error('Invalid order');
  const buy=order.side==='buy';
  const price=buy?(quote.ask??quote.price+quote.spread):(quote.bid??Math.max(0,quote.price-quote.spread));
  const total=amount(price,quote.multiplier,order.qty);
  const {holdings,equity}=mark(state);
  const own=state.positions[quote.id]?.qty??0;
  const concentration=holdings.filter(p=>p.symbol===quote.symbol).reduce((a,p)=>a+p.value,0);
  const premium=holdings.filter(p=>p.type!=='stock').reduce((a,p)=>a+p.cost,0);
  const now=Date.now();
  const fresh=(at,age)=>Number.isFinite(at)&&now-at<=age&&at<=now+5000;
  const live=Boolean(state.quotes);
  const tests=[
    state.enabled, quote.spread<=state.mandate.maxSpread,
    (!buy||state.mandate.instruments.includes(quote.type))&&(quote.type==='stock'||(live?now<quote.expiryAt:state.tick<quote.expiry)),
    order.tick===state.tick&&(!live||(fresh(quote.quotedAt,quote.maxAge)&&
      (quote.type==='stock'||fresh(quote.underlyingAt,quote.underlyingMaxAge)))), !buy||total<=state.policy.order,
    !buy||(!holdings.some(p=>p.unpriced&&p.symbol===quote.symbol)&&concentration+total<=state.policy.position), !buy||state.cash-total>=state.policy.reserve,
    !buy||quote.type==='stock'||premium+total<=state.policy.options,
    !buy||(!holdings.some(p=>p.unpriced)&&state.peak-equity<=state.policy.drawdown), buy||order.qty<=own
  ];
  return {quote,total,price,checks:Object.fromEntries(rules.map((rule,i)=>[rule,tests[i]])),...evaluateCircuit(tests)};
}

function candidateOrders(state){
  const quotes=(state.quotes??market(state.tick)).filter(q=>q.type==='stock'||(state.quotes?q.expiryAt>Date.now():q.expiry>state.tick));
  const holdings=mark(state).holdings;
  return quotes.flatMap(q=>{
    const sign=q.type==='put'?-1:1;
    const qty=q.type==='stock'?Math.max(1,cap(Math.floor(120000/q.price),12)):1;
    const held=state.positions[q.id]?.qty??0;
    const stock=quotes.find(k=>k.id===q.symbol);
    const reference=stock?.price??q.price;
    const exposure=holdings.filter(p=>p.symbol===q.symbol&&p.type==='stock').reduce((a,p)=>a+p.value,0);
    const orders=state.mandate.instruments.includes(q.type)?[{id:q.id,side:'buy',qty,trend:sign*q.trend,move:sign*q.move,reference,type:q.type,exposure}]:[];
    if(held)orders.push({id:q.id,side:'sell',qty:held,trend:-sign*q.trend,move:-sign*q.move,reference,type:q.type,exposure});
    return orders;
  });
}

function ensemble(candidates,goal,mandate){
  const weights=Object.fromEntries(mandate.strategyIds.map(id=>[id,randomInt(1,11)]));
  const average=candidates.reduce((sum,q)=>sum+10000*q.trend/q.reference,0)/candidates.length;
  const ranked=candidates.map(q=>{
    const trend=10000*q.trend/q.reference, move=10000*q.move/q.reference;
    const scores={momentum:trend,reversion:-move,breakout:Math.abs(move)>55?Math.sign(trend)*Math.abs(move):0,
      relative:trend-average,pullback:trend>0&&move<0?Math.min(trend,-2*move):0,
      hedge:q.side==='buy'&&q.type==='put'&&q.exposure>0?Math.min(300,q.exposure/1000):0};
    const contributions=mandate.strategyIds.map(id=>[id,scores[id]*weights[id]]);
    return {q,contributions,value:contributions.reduce((sum,[,score])=>sum+score,0)+randomInt(-180,181)};
  }).sort((a,b)=>b.value-a.value);
  const selected=ranked[randomInt(Math.min(3,ranked.length))];
  const evidence=selected.contributions.sort((a,b)=>Math.abs(b[1])-Math.abs(a[1])).slice(0,3)
    .map(([id,score])=>strategies[id]+' '+(score>=0?'+':'')+Math.round(score)).join(' · ');
  return {order:selected.q,strategy:mandate.strategyIds.map(id=>strategies[id]).join(' · '),source:'Stochastic ensemble',
    rationale:'Sampled among the top-ranked orders. Main score contributions: '+evidence+'.'};
}

export async function runCycle(state,planner=ensemble,verifier,canCommit){
  if(!state.enabled)throw Error('Agent is revoked');
  if(state.quotes){state.tick++;state.peak=Math.max(state.peak,mark(state).equity);}
  else{advance(state);if(state.tick===finalTick){state.revision++;return;}}
  const candidates=candidateOrders(state).filter(order=>{
    const checks=inspect(state,{...order,tick:state.tick}).checks;
    return checks.FRESH_QUOTE&&checks.LIQUIDITY&&checks.INSTRUMENT;
  });
  if(!candidates.length){state.events.unshift({kind:'no trade',tick:state.tick,reason:'No current, sufficiently narrow quotes for the allowed instruments. Refresh or try the other Alpaca feed.'});state.revision++;return;}
  let selected;
  try{selected=await planner(candidates,state.goal,state.mandate);}
  catch{state.events.unshift({kind:'no trade',tick:state.tick,reason:'Planner unavailable. No order was submitted.'});state.revision++;return;}
  if(!selected){state.events.unshift({kind:'no trade',tick:state.tick,reason:'Agent elected to hold.'});state.revision++;return;}
  const candidate=candidates.find(q=>q.id===selected.order?.id&&q.side===selected.order.side&&q.qty===selected.order.qty);
  if(!candidate){state.events.unshift({kind:'no trade',tick:state.tick,reason:'Planner returned an invalid proposal.'});state.revision++;return;}
  await execute(state,{id:candidate.id,side:candidate.side,qty:candidate.qty,tick:state.tick},selected,verifier,canCommit);
}

export async function execute(state,order,agent,verifier,canCommit=()=>true){
  const decision=inspect(state,order);
  if(verifier){
    const checks=Object.values(decision.checks);
    const groups=Array.from({length:5},(_,i)=>checks[2*i]&&checks[2*i+1]);
    try {
      decision.mainnet=await verifier(groups);
      if(decision.mainnet.output!==decision.output){decision.pass=false;decision.error='Mainnet and local policy outputs disagree.';}
    }catch{decision.pass=false;decision.error='Mainnet policy verification unavailable.';}
  }
  if(!canCommit()){decision.pass=false;decision.error='Owner stopped the pending cycle.';}
  if(decision.pass&&state.quotes&&!inspect(state,order).checks.FRESH_QUOTE){
    decision.pass=false;decision.error='The quote aged out before execution.';
  }
  if(decision.pass){
    const position=state.positions[order.id]??{qty:0,cost:0};
    if(order.side==='buy'){
      state.cash-=decision.total;
      state.positions[order.id]={qty:position.qty+order.qty,cost:position.cost+decision.total,type:decision.quote.type,symbol:decision.quote.symbol};
    }else{
      state.cash+=decision.total;
      if(order.qty===position.qty)delete state.positions[order.id];
      else state.positions[order.id]={...position,qty:position.qty-order.qty,cost:Math.floor(position.cost*(position.qty-order.qty)/position.qty)};
    }
  }
  state.events.unshift({kind:decision.pass?'paper fill':'rejected',order,decision,tick:state.tick,
    version:state.version,source:agent.source,strategy:agent.strategy,rationale:agent.rationale});
  state.revision++;
  return decision;
}
