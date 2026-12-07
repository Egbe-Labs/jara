import assert from 'node:assert/strict';
import {inspectCircuit} from '../tapeout.mjs';

for (const [bucket, result] of [[17,'0x01'],[18,'0x00']]) {
  const evidence=await inspectCircuit(bucket);
  assert.equal(evidence.output,result);
  console.log(JSON.stringify({...evidence,blockNumber:String(evidence.blockNumber)}));
}
