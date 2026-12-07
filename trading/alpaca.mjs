const names={NVDA:'NVIDIA',AAPL:'Apple',ANT:'Anthropic',SPCX:'SpaceX'};
const cents=n=>Number.isFinite(n)&&n>0&&n<1000000?Math.round(n*100):0;
function normalize(q){
  const bid=cents(q?.bp),ask=cents(q?.ap),quotedAt=Date.parse(q?.t);
  if(!bid||ask<bid||!Number.isFinite(quotedAt))return null;
  return {bid,ask,quotedAt,price:Math.round((ask+bid)/2),spread:ask-bid};
}
export function configured(env){
  return Boolean(env.ALPACA_API_KEY_ID&&env.ALPACA_API_SECRET_KEY&&env.ALPACA_PUBLIC_DISPLAY==='enabled');
}
export async function loadMarket(env,fetcher=(...args)=>globalThis.fetch(...args),now=Date.now(),requestedFeed){
  if(!configured(env))throw Error('Alpaca market data is not connected');
  const stockFeed=requestedFeed==='iex'?'iex':
    ['iex','sip','delayed_sip'].includes(env.ALPACA_STOCK_FEED)?env.ALPACA_STOCK_FEED:'delayed_sip';
  const optionFeed=['opra','indicative'].includes(env.ALPACA_OPTION_FEED)?env.ALPACA_OPTION_FEED:'indicative';
  const authorized=async(path,query)=>{
    const url=new URL(path,'https://data.alpaca.markets');
    url.search=new URLSearchParams(query);
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),8000);
    try {
      const request={headers:{'APCA-API-KEY-ID':env.ALPACA_API_KEY_ID,'APCA-API-SECRET-KEY':env.ALPACA_API_SECRET_KEY},
        signal:controller.signal,redirect:'manual'};
      let r=await fetcher(url.href,request);
      if(r.status>=300&&r.status<400){
        const location=r.headers.get('location');
        const destination=location?new URL(location,url):null;
        if(!destination||destination.origin!==url.origin||destination.username||destination.password){
          throw Error('Rejected cross-origin Alpaca redirect');
        }
        r=await fetcher(destination.href,request);
      }
      if(!r.ok)throw Object.assign(Error('Alpaca request rejected'),{upstreamStatus:r.status});
      return await r.json();
    } finally { clearTimeout(timer); }
  };
  const symbols=Object.keys(names);
  const equity=await authorized('/v2/stocks/snapshots',{symbols:symbols.join(','),feed:stockFeed});
  const rows=[],coverage={};
  await Promise.all(symbols.map(async symbol=>{
    const s=equity[symbol];
    const bbo=normalize(s?.latestQuote);
    if(!bbo){coverage[symbol]='Equity quote unavailable';return;}
    const stock={...bbo,id:symbol,symbol,name:names[symbol],type:'stock',multiplier:1,
      trend:bbo.price-(cents(s.prevDailyBar?.c)||bbo.price),move:bbo.price-(cents(s.minuteBar?.o)||bbo.price),
      maxAge:stockFeed==='delayed_sip'?1200000:120000};
    rows.push(stock);
    try{
      const expires=new Date(now+45*86400000).toISOString().slice(0,10);
      const response=await authorized('/v1beta1/options/snapshots/'+symbol,{feed:optionFeed,limit:'100',
        expiration_date_gte:new Date(now).toISOString().slice(0,10),expiration_date_lte:expires,
        strike_price_gte:String(Math.floor(bbo.price*.9)/100),strike_price_lte:String(Math.ceil(bbo.price*1.1)/100)});
      const contracts=[];
      for(const [id,snapshot] of Object.entries(response.snapshots??{})){
        const match=id.match(/^([A-Z]+)(\d{2})(\d{2})(\d{2})([CP])(\d{8})$/);
        const quote=normalize(snapshot.latestQuote);
        if(!quote||!match||match[1]!==symbol)continue;
        const [, ,yy,mm,dd,right,k]=match;
        const expiryDate='20'+yy+'-'+mm+'-'+dd;
        // Stop using same-day options at 15:00 New York time year-round, conservatively.
        const expiryAt=Date.parse(expiryDate+'T19:00:00Z');
        if(!Number.isFinite(expiryAt)||expiryAt<=now)continue;
        contracts.push({...quote,id,symbol,name:names[symbol],type:right==='C'?'call':'put',multiplier:100,
          strike:Number(k)/10,expiryDate,expiryAt,trend:stock.trend,move:stock.move,
          maxAge:optionFeed==='opra'?120000:1200000,underlyingAt:stock.quotedAt,underlyingMaxAge:stock.maxAge});
      }
      contracts.sort((a,b)=>Math.abs(a.strike-stock.price)-Math.abs(b.strike-stock.price)||a.expiryAt-b.expiryAt);
      rows.push(...contracts.slice(0,24));
      coverage[symbol]=contracts.length?'Near-the-money contracts through 45 days':'No usable option quotes returned';
    }catch{coverage[symbol]='Options feed unavailable';}
  }));
  return {source:'Alpaca',stockFeed,optionFeed,rows,coverage,receivedAt:now};
}
