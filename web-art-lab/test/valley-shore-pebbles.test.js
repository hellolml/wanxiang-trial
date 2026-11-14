import test from 'node:test';
import assert from 'node:assert/strict';
import {createMapWorld,terrainAt} from '../src/rts/maps.js';
import {valleyShorePebbles} from '../src/rts/valley-shore-pebbles.js';
import {roadDistance} from '../src/rts/valley-vegetation.js';
import {riverSignedDistance} from '../src/rts/river-shore.js';

test('gravel pockets preserve all seat layouts, clear crossing approaches and remain below wheel height',()=>{
 for(const seats of [2,4,8,16,32]){
  const w=createMapWorld('jade-valley',seats),before=JSON.stringify(w),stones=valleyShorePebbles(w);
  assert.ok(stones.length>150&&stones.length<=1200,`${seats}: ${stones.length}`);
  assert.deepEqual(stones,valleyShorePebbles(w));assert.equal(JSON.stringify(w),before);
  for(const p of stones){
   assert.ok(Object.values(p).every(Number.isFinite));assert.ok(p.height<.16);
   const d=riverSignedDistance(p,w);assert.ok(d>=1.25&&d<3.56);
   assert.ok([...w.oil,...w.nodes].every(q=>Math.hypot(p.x-q.x,p.z-q.z)>=5));
   assert.ok(w.roads.every(r=>roadDistance(p,r)>=r.width/2+1.4));
   for(let i=0;i<16;i++){const a=i*Math.PI/8,r=p.radius*1.4;assert.equal(terrainAt(w,{x:p.x+Math.cos(a)*r,z:p.z+Math.sin(a)*r}),'land');}
  }
  assert.deepEqual(valleyShorePebbles({...w,layoutRevision:13}),[]);
 }
 assert.deepEqual(valleyShorePebbles(createMapWorld('red-canyon',2)),[]);
});
