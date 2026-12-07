import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadMarket} from '../trading/alpaca.mjs';
import {newVault,execute} from '../trading/engine.mjs';
import {createSession} from '../trading/hosted-session.mjs';

test('Alpaca quotes drive simulated execution at ask and stop on stale data',async()=>{
  const env={ALPACA_API_KEY_ID:'test-id',ALPACA_API_SECRET_KEY:'test-secret',ALPACA_PUBLIC_DISPLAY:'enabled'};
  const now=Date.now(), t=new Date(now).toISOString();
  const expiry=new Date(now+14*86400000).toISOString().slice(2,10).replaceAll('-','');
  const calls=[];
  const fetcher=async(address,options)=>{
    const url=new URL(address);
    calls.push(url.pathname);
    assert.equal(options.headers['APCA-API-KEY-ID'],'test-id');
    const latestQuote={bp:190.04,ap:190.12,t};
    if(url.pathname.includes('/stocks/'))return Response.json({NVDA:{latestQuote,prevDailyBar:{c:189.80}}});
    return Response.json({snapshots:{['NVDA'+expiry+'C00190000']:{latestQuote:{bp:2.02,ap:2.15,t}}}});
  };
  await assert.rejects(loadMarket({},fetcher),/not connected/);
  const snapshot=await loadMarket(env,fetcher,now);
  assert.equal(snapshot.stockFeed,'delayed_sip');
  assert.equal(calls.length,2);
  assert.match(snapshot.coverage.SPCX,/unavailable/i);
  const [stock,option]=snapshot.rows;
  assert.equal(stock.ask,19012);
  assert.equal(option.strike,19000);
  const vault=newVault();vault.quotes=snapshot.rows;
  const result=await execute(vault,{id:option.id,side:'buy',qty:1,tick:0},{source:'test'});
  assert.equal(result.pass,true);
  assert.equal(result.total,21500);
  const cash=vault.cash;
  option.quotedAt=now-7200000;
  const denied=await execute(vault,{id:option.id,side:'buy',qty:1,tick:0},{source:'test'});
  assert.equal(denied.checks.FRESH_QUOTE,false);
  assert.equal(vault.cash,cash);
});

test('public default loads Alpaca and requires an explicit replay switch',async()=>{
  const session=createSession(async()=>Response.json({error:'Feed offline'},{status:502}),{defaultFeed:'alpaca'});
  try{
    const initial=await session.request('/state');
    assert.equal(initial.feedMode,'alpaca');
    assert.equal(initial.market.length,0);
    assert.match(initial.latestError,/offline/);
    const replay=await session.request('/action',{action:'use-replay'});
    assert.equal(replay.feedMode,'replay');
    assert.ok(replay.market.length);
  }finally{session.stop();}
});

test('hosted controls switch feed and save a concrete mandate',async()=>{
  const urls=[];
  const s=createSession(async path=>{urls.push(path);return Response.json({rows:[],stockFeed:path.includes('?')?'iex':'delayed_sip'});},
    {defaultFeed:'alpaca',defaultCircuit:'mainnet'});
  try{
    assert.equal((await s.request('/state')).mode,'mainnet');
    await s.request('/action',{action:'switch-feed',feed:'iex'});
    assert.deepEqual(urls,['/market-data','/market-data?feed=iex']);
    const before=await s.request('/state');
    const changed=await s.request('/action',{action:'policy',policy:before.policy,goal:'Small stock orders',mode:'mainnet',
      mandate:{strategyIds:['relative'],instruments:['stock'],maxSpread:20}});
    assert.deepEqual(changed.mandate,{strategyIds:['relative'],instruments:['stock'],maxSpread:20});
    assert.equal(changed.version,before.version+1);
    assert.equal((await s.request('/action',{action:'revoke'})).enabled,false);
    await assert.rejects(s.request('/action',{action:'start'}),/Enable the agent/);
  }finally{s.stop();}
});

test('hosted session never falls back to replay after a connected feed fails',async()=>{
  let n=0;
  const session=createSession(async()=>{
    n++;
    return n===1?Response.json({rows:[],source:'Alpaca'}):Response.json({error:'Feed offline'},{status:502});
  });
  try{
    const s=await session.request('/action',{action:'connect-market'});
    assert.equal(s.feedMode,'alpaca');
    await assert.rejects(session.request('/action',{action:'step'}),/Feed offline/);
    assert.equal((await session.request('/state')).market.length,0);
  }finally{session.stop();}
});
