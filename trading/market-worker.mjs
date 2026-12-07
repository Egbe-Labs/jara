// The build generates asset and provider definitions above this entry point.
const cached=new Map();
async function snapshot(env,feed){
  const key=feed??'default', latest=cached.get(key);
  if(latest&&Date.now()-latest.receivedAt<25000)return latest;
  // Worker I/O belongs to the request that started it.
  const data=await loadMarket(env,undefined,Date.now(),feed);
  cached.set(key,data);
  return data;
}
const json=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
export default {
  async fetch(request,env){
    const url=new URL(request.url),path=url.pathname;
    if(request.method!=='GET')return json({error:'Method not allowed'},405);
    if(path==='/market-data'){
      if(!configured(env))return json({error:'Alpaca is not connected. The site owner needs to configure market-data access.'},503);
      const feed=url.searchParams.get('feed')??undefined;
      if(feed&&feed!=='iex')return json({error:'Unsupported feed override'},400);
      try{return json(await snapshot(env,feed));}
      catch(error){
        const status=error.upstreamStatus;
        const detail=String(error.message??'');
        const kind=Number.isInteger(status)?'upstream-'+status:error.name==='AbortError'?'timeout':
          error.name==='SyntaxError'?'invalid-response':
          /denied|blocked|not allowed|not permitted|allowlist|restricted|prohibited/i.test(detail)?'hosting-outbound-policy':
          /illegal invocation|not a function|not defined/i.test(detail)?'worker-runtime':
          /redirect/i.test(detail)?'upstream-redirect':
          /header/i.test(detail)?'invalid-request-header':
          /DNS|resolve/i.test(detail)?'worker-dns':'transport';
        console.warn('Alpaca market-data failure:',kind);
        return json({error:'Alpaca quotes are temporarily unavailable. No trade was submitted.',diagnostic:kind},502);
      }
    }
    if(!Object.hasOwn(assets,path))return json({error:'Not found'},404);
    const [type,content]=assets[path];
    return new Response(content,{headers:{'content-type':type+'; charset=utf-8','x-content-type-options':'nosniff',
      'cache-control':'no-cache','content-security-policy':"default-src 'self'; connect-src 'self' https://rpc.xlayer.tech https://xlayerrpc.okx.com; base-uri 'none'"}});
  }
};
