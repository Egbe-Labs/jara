import {strategies} from './engine.mjs';
export function configuredPlanner(){
  const endpoint=process.env.TRADE_MODEL_URL;
  const key=process.env.TRADE_MODEL_KEY;
  const model=process.env.TRADE_MODEL_NAME;
  if(!endpoint&&!key&&!model)return undefined;
  if(!endpoint||!key||!model||new URL(endpoint).protocol!=='https:')throw Error('Configure an HTTPS model endpoint, key, and model name together');
  return async(candidates,goal,mandate)=>{
    const response=await fetch(endpoint,{method:'POST',signal:AbortSignal.timeout(12000),
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
      body:JSON.stringify({model,response_format:{type:'json_object'},messages:[
        {role:'system',content:'You are a simulated trading strategy selector. Use the supplied candidate orders and enabled strategies. Select one by zero-based index or null to hold. Return JSON with index, strategy, and rationale. You cannot place orders, change sizes, or set risk policy.'},
        {role:'user',content:JSON.stringify({goal,candidates,enabledStrategies:mandate.strategyIds.map(id=>strategies[id])})}
      ]})});
    if(!response.ok)throw Error('Paper strategy provider did not respond');
    const reply=JSON.parse((await response.json()).choices[0].message.content);
    if(reply.index===null)return null;
    if(!Number.isInteger(reply.index)||!candidates[reply.index])throw Error('Invalid model selection');
    return {source:'Configured AI model',order:candidates[reply.index],
      strategy:String(reply.strategy??'Model selection').slice(0,100),rationale:String(reply.rationale??'').slice(0,300)};
  };
}
