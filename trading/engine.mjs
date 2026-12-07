import {randomInt, createHash} from 'node:crypto';

export const rules = ['DELEGATED','LIQUIDITY','INSTRUMENT','FRESH_QUOTE','ORDER_LIMIT','POSITION_LIMIT','CASH_RESERVE','OPTION_RISK','DRAWDOWN','AVAILABLE_POSITION'];
export const defaults = {order:250000,position:500000,reserve:2000000,options:150000,drawdown:500000};
const seedCash = 10000000;
const prices = {
  ALFA:[19000,19100,19200,19600,19900,20000,20400,20700,20200,19800,20100,20500],
  BETA:[8400,8500,8800,9000,9300,9200,9000,8800,8600,8500,8700,8900],
  CYAN:[31500,31600,31500,31700,31800,31900,32100,32300,32000,32400,32700,33100]
};
const cap = (x,n) => Math.min(x,n);
const finalTick = prices.ALFA.length-1;
export const maxTick = finalTick;
const amount = (value,multiplier,qty) => value*multiplier*qty;

export function newVault(){
  return {tick:0,cash:seedCash,peak:seedCash,positions:{},events:[],enabled:true,policy:{...defaults},version:1,goal:'Look for momentum or reversals while preserving capital.',revision:0};
}

export function market(tick){
  if(!Number.isInteger(tick)||tick<0||tick>finalTick)throw Error('Invalid session tick');
  return Object.entries(prices).flatMap(([symbol,series])=>{
    const price=series[tick], previous=series[Math.max(0,tick-1)], baseline=series[Math.max(0,tick-3)];
    const stock={id:symbol,symbol,type:'stock',price,multiplier:1,trend:price-baseline,move:price-previous,spread:8,tick};
    const strike=Math.floor(series[0]/1000)*1000;
    return [stock,...['call','put'].map(type=>{
      const intrinsic=Math.max(0,(type==='call'?1:-1)*(price-strike));
      return {...stock,id:symbol+'-'+type.toUpperCase(),type,strike,expiry:finalTick,
        multiplier:100,price:intrinsic+(finalTick-tick)*12,spread:35};
    })];
  });
}

export function mark(state){
  const quotes=new Map(market(state.tick).map(q=>[q.id,q]));
  const holdings=Object.entries(state.positions).map(([id,lots])=>{
    const quote=quotes.get(id);
    return {id,qty:lots.qty,cost:lots.cost,value:amount(quote.price,quote.multiplier,lots.qty),type:quote.type,symbol:quote.symbol};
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
    const record=Buffer.alloc(7);
    record.writeUIntBE(a,1,3);record.writeUIntBE(b,4,3);
    records.push(record);
    return 2+count+records.length-1;
  };
  for(let next=3;next<2+count;next++){
    const inverse=nand(signal,next);
    signal=nand(inverse,inverse);
  }
  return Buffer.concat(records);
}
export const netlist=compileAnd(rules.length);
export const digest='sha256:'+createHash('sha256').update(netlist).digest('hex');
export function evaluateCircuit(bits){
  if(bits.length!==rules.length||!bits.every(x=>typeof x==='boolean'))throw Error('Invalid policy signal vector');
  const signals=[false,true,...bits];
  for(let offset=0;offset<netlist.length;offset+=7){
    const a=netlist.readUIntBE(offset+1,3), b=netlist.readUIntBE(offset+4,3);
    if(netlist[offset]!==0||a>=signals.length||b>=signals.length)throw Error('Invalid NAND record');
    signals.push(!(signals[a]&&signals[b]));
  }
  const packed=Buffer.alloc(Math.ceil(bits.length/8));
  bits.forEach((bit,i)=>{if(bit)packed[i>>3]|=1<<(i%8);});
  const pass=signals.at(-1);
  if(pass!==bits.every(Boolean))throw Error('Circuit and reference disagree');
  return {pass,input:'0x'+packed.toString('hex'),output:pass?'0x01':'0x00',digest,mode:'Local TAP-02 NAND evaluation'};
}

export function inspect(state,order){
  const quote=market(state.tick).find(q=>q.id===order.id);
  if(!quote||!Number.isSafeInteger(order.qty)||order.qty<1||order.qty>10000||!['buy','sell'].includes(order.side))throw Error('Invalid order');
  const buy=order.side==='buy';
  const price=buy?quote.price+quote.spread:Math.max(0,quote.price-quote.spread);
  const total=amount(price,quote.multiplier,order.qty);
  const {holdings,equity}=mark(state);
  const own=state.positions[quote.id]?.qty??0;
  const concentration=holdings.filter(p=>p.symbol===quote.symbol).reduce((a,p)=>a+p.value,0);
  const premium=holdings.filter(p=>p.type!=='stock').reduce((a,p)=>a+p.cost,0);
  const tests=[
    state.enabled, !buy||quote.spread<=35, quote.type==='stock'||state.tick<quote.expiry,
    order.tick===state.tick, !buy||total<=state.policy.order,
    !buy||concentration+total<=state.policy.position, !buy||state.cash-total>=state.policy.reserve,
    !buy||quote.type==='stock'||premium+total<=state.policy.options,
    !buy||state.peak-equity<=state.policy.drawdown, buy||order.qty<=own
  ];
  return {quote,total,price,checks:Object.fromEntries(rules.map((rule,i)=>[rule,tests[i]])),...evaluateCircuit(tests)};
}

function candidateOrders(state){
  const quotes=market(state.tick).filter(q=>q.type==='stock'||q.expiry>state.tick);
  return quotes.flatMap(q=>{
    const sign=q.type==='put'?-1:1;
    const qty=q.type==='stock'?Math.max(1,cap(Math.floor(120000/q.price),12)):1;
    const held=state.positions[q.id]?.qty??0;
    const orders=[{id:q.id,side:'buy',qty,trend:sign*q.trend,move:sign*q.move,price:q.price,type:q.type}];
    if(held)orders.push({id:q.id,side:'sell',qty:held,trend:-sign*q.trend,move:-sign*q.move,price:q.price,type:q.type});
    return orders;
  });
}

const strategies=['Momentum','Mean reversion','Volatility breakout'];
function ensemble(candidates){
  const weights=strategies.map(()=>randomInt(1,11));
  const ranked=candidates.map(q=>{
    const scale=q.type==='stock'?q.price:20000;
    const trend=10000*q.trend/scale, move=10000*q.move/scale;
    const scores=[trend,-move,Math.abs(move)>55?Math.sign(trend)*Math.abs(move):0];
    return {q,value:scores.reduce((a,x,i)=>a+x*weights[i],0)+randomInt(-180,181)};
  }).sort((a,b)=>b.value-a.value);
  const q=ranked[randomInt(Math.min(3,ranked.length))].q;
  return {order:q,strategy:strategies.map((s,i)=>s+' '+weights[i]).join(' · '),source:'Stochastic ensemble',
    rationale:'Sampled among the highest-scoring candidates using trend, short-term reversal and breakout signals.'};
}

export async function runCycle(state,planner=ensemble,verifier,canCommit){
  if(!state.enabled)throw Error('Agent is revoked');
  advance(state);
  if(state.tick===finalTick){state.revision++;return;}
  const candidates=candidateOrders(state);
  let selected;
  try{selected=await planner(candidates,state.goal);}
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
  if(decision.pass){
    const position=state.positions[order.id]??{qty:0,cost:0};
    if(order.side==='buy'){
      state.cash-=decision.total;
      state.positions[order.id]={qty:position.qty+order.qty,cost:position.cost+decision.total};
    }else{
      state.cash+=decision.total;
      if(order.qty===position.qty)delete state.positions[order.id];
      else state.positions[order.id]={qty:position.qty-order.qty,cost:Math.floor(position.cost*(position.qty-order.qty)/position.qty)};
    }
  }
  state.events.unshift({kind:decision.pass?'paper fill':'rejected',order,decision,tick:state.tick,
    version:state.version,source:agent.source,strategy:agent.strategy,rationale:agent.rationale});
  state.revision++;
  return decision;
}
