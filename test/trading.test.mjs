import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {evaluateCircuit,rules,newVault,runCycle,execute,inspect,maxTick,netlist,digest,validateMandate} from '../trading/engine.mjs';

test('TAP-02 netlist agrees with all 1,024 risk vectors',()=>{
  assert.equal(digest,'sha256:'+createHash('sha256').update(netlist).digest('hex'));
  for(let n=0;n<2**rules.length;n++){
    const bits=rules.map((_,i)=>Boolean(n&(1<<i)));
    assert.equal(evaluateCircuit(bits).pass,n===2**rules.length-1);
  }
});

test('mandate determines candidate instruments and risk blocks off-mandate orders',async()=>{
  const s=newVault();
  s.mandate=validateMandate({strategyIds:['relative','pullback','hedge'],instruments:['stock'],maxSpread:10});
  assert.equal(inspect(s,{id:'NVDA-CALL',side:'buy',qty:1,tick:0}).checks.INSTRUMENT,false);
  await runCycle(s,async(candidates,_,mandate)=>{
    assert.ok(candidates.length>0&&candidates.every(q=>q.type==='stock'));
    assert.deepEqual(mandate.strategyIds,['relative','pullback','hedge']);
    return {order:candidates[0],source:'Test'};
  });
  assert.equal(s.events[0].kind,'paper fill');
  s.mandate.maxSpread=1;
  await runCycle(s,()=>{throw Error('A planner should not see wide quotes');});
  assert.match(s.events[0].reason,/narrow quotes/);
});
test('paper fills require passing risk, including mainnet when selected',async()=>{
  const s=newVault();
  const order={id:'NVDA-CALL',side:'buy',qty:1,tick:0};
  const info={strategy:'Test',source:'Test'};
  assert.equal((await execute(s,{...order,qty:100},info)).pass,false);
  assert.equal(s.cash,10000000);
  assert.equal((await execute(s,order,info,async()=>{throw Error('RPC offline');})).pass,false);
  assert.equal((await execute(s,order,info,async()=>({output:'0x00'}))).pass,false);
  assert.equal(s.cash,10000000);
  assert.equal((await execute(s,order,info,async flags=>({output:flags.every(Boolean)?'0x01':'0x00'}))).pass,true);
  assert.equal(s.positions[order.id].qty,1);
  assert.equal(inspect(s,{...order,side:'sell',qty:2}).checks.AVAILABLE_POSITION,false);
  assert.equal(inspect(s,{...order,tick:-1}).checks.FRESH_QUOTE,false);
  s.enabled=false;
  assert.equal((await execute(s,order,info)).pass,false);
  await assert.rejects(runCycle(s),/revoked/);
});
test('cycles can pick equity or options, reject invalid planner output, and settle expiry',async()=>{
  const s=newVault();
  await runCycle(s,async()=>({order:{id:'invented',qty:1,side:'buy'}}));
  assert.equal(s.events[0].kind,'no trade');
  const order=type=>async candidates=>({order:candidates.find(x=>x.type===type),source:'Test planner'});
  await runCycle(s,order('stock'));
  assert.equal(s.events[0].kind,'paper fill');
  await runCycle(s,order('call'));
  assert.equal(s.events[0].kind,'paper fill');
  while(s.tick<maxTick)await runCycle(s,async()=>null);
  assert.ok(s.events.some(e=>e.kind==='settlement'));
  assert.ok(!Object.keys(s.positions).some(k=>k.endsWith('-CALL')));
});
