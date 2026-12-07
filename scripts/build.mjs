import solc from 'solc';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
const names = ['Vault', 'TestToken'];
const sources = Object.fromEntries(names.map(name => [name, {content: readFileSync(new URL('../contracts/'+name+'.sol', import.meta.url), 'utf8')}]));
const output = JSON.parse(solc.compile(JSON.stringify({language:'Solidity', sources, settings:{
  evmVersion:'paris', optimizer:{enabled:true,runs:200},
  outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}
}})));
for (const diagnostic of output.errors ?? []) console.error(diagnostic.formattedMessage);
if (output.errors?.some(item => item.severity === 'error')) process.exit(1);
mkdirSync('build', {recursive:true});
for (const name of names) {
  const {abi,evm} = output.contracts[name][name];
  writeFileSync('build/'+name+'.json', JSON.stringify({abi, bytecode:'0x'+evm.bytecode.object}));
}
