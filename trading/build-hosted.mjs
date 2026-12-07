import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises';
const dir=new URL('./',import.meta.url);
const dist=new URL('./dist/',dir);
await mkdir(dist,{recursive:true});
for(const name of ['index.html','theme.css','engine.mjs','hosted-session.mjs','hosted-tapeout.mjs']){
  await copyFile(new URL(name,dir),new URL(name,dist));
}
const ui=await readFile(new URL('ui.js',dir),'utf8');
const start=ui.indexOf('async function request(path,body)');
const end=ui.indexOf('async function act(',start);
if(start<0||end<0)throw Error('Cannot locate UI transport');
await writeFile(new URL('ui.js',dist),"import {hostedRequest as request} from './hosted-session.mjs';\n"+ui.slice(0,start)+ui.slice(end));
if(process.argv.includes('--worker')){
  const assets={};
  for(const name of ['index.html','theme.css','ui.js','engine.mjs','hosted-session.mjs','hosted-tapeout.mjs']){
    const type=name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript';
    assets[name==='index.html'?'/':'/'+name]=[type,await readFile(new URL(name,dist),'utf8')];
  }
  const manifest=JSON.parse(await readFile(new URL('.openai/hosting.json',dir),'utf8'));
  if(!manifest.project_id||manifest.static)throw Error('Expected a Worker Sites manifest');
  const provider=await readFile(new URL('alpaca.mjs',dir),'utf8');
  const entry=await readFile(new URL('market-worker.mjs',dir),'utf8');
  await mkdir(new URL('server/',dist),{recursive:true});
  await mkdir(new URL('.openai/',dist),{recursive:true});
  await writeFile(new URL('server/index.js',dist),'const assets='+JSON.stringify(assets)+';\n'+provider+'\n'+entry);
  await writeFile(new URL('.openai/hosting.json',dist),JSON.stringify(manifest,null,2));
}
