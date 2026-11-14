import test from 'node:test';
import assert from 'node:assert/strict';
import {CLIFF_KIT as original} from '../src/rts/assets/cliff-kit.js';
import {CLIFF_KIT as indexed} from '../src/rts/assets/cliff-kit-indexed.js';
test('indexed cliff assets reconstruct original position, normal and color values',()=>{
 for(let k=0;k<original.length;k++){
  const a=original[k],b=indexed[k];assert.equal(b.index.length,a.position.length/3);
  for(const [key,data]of Object.entries(a)){
   if(key==='uv')continue; // No texture sampling on sculpted rock material.
   const size=3;
   for(let i=0;i<data.length;i++)assert.ok(b[key][b.index[Math.floor(i/size)]*size+i%size]===data[i]);
  }
  const before=Object.values(a).reduce((n,v)=>n+v.length*4,0),after=Object.entries(b).reduce((n,[key,v])=>n+v.length*4,0);
  assert.ok(after<before);
 }
});
