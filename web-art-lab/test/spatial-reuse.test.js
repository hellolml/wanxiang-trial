import test from 'node:test';
import assert from 'node:assert/strict';
import {SpatialIndex,rebuildSpatial,nearby} from '../src/rts/visibility.js';

test('reused spatial buckets exactly match a fresh index after motion, death and unloading',()=>{
 const units=Array.from({length:180},(_,i)=>({id:i+1,team:i%4,x:(i*17)%90-45,z:(i*11)%38-19,hp:100}));
 const sim={units};const first=rebuildSpatial(sim);
 for(let frame=0;frame<30;frame++){
  for(const u of units){u.x+=Math.sin(u.id+frame)*.7;u.z+=Math.cos(u.id-frame)*.5;u.hp=(u.id+frame)%17===0?0:100;u.embarkedIn=(u.id+frame)%23===0?9:null;}
  const reused=rebuildSpatial(sim),fresh=new SpatialIndex(units);
  assert.equal(first,reused);
  for(const p of [{x:0,z:0},{x:-20,z:7},{x:35,z:-12}])for(const team of [undefined,0,3])for(const minimum of [undefined,50,125]){
   assert.deepEqual(nearby(sim,p,14,team,minimum).map(u=>u.id),fresh.query(p,14,team,minimum).map(u=>u.id));
  }
  assert.deepEqual([...reused.byId.keys()],[...fresh.byId.keys()]);
 }
});

test('collision candidate lower-bound preserves unordered pairs exactly once',()=>{
 const units=Array.from({length:40},(_,i)=>({id:i+1,team:0,hp:100,x:i%8,z:Math.floor(i/8)})),sim={units};rebuildSpatial(sim);
 const old=[],optimized=[];
 for(const a of units){for(const b of nearby(sim,a,2))if(a.id<b.id)old.push([a.id,b.id]);for(const b of nearby(sim,a,2,undefined,a.id))optimized.push([a.id,b.id]);}
 assert.deepEqual(optimized,old);assert.equal(new Set(optimized.map(p=>p.join(':'))).size,optimized.length);
});
