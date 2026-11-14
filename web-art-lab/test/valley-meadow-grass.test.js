import test from 'node:test';
import assert from 'node:assert/strict';
import {createMapWorld,terrainAt} from '../src/rts/maps.js';
import {baseSurfaceClearance,basePavingRects} from '../src/rts/base-paving.js';
import {roadDistance} from '../src/rts/valley-vegetation.js';
import {jadeRiverProfile} from '../src/rts/jade-valley.js';
import {valleyMeadowTufts,makeValleyMeadowGrass} from '../src/rts/valley-meadow-grass.js';

test('meadow blades leave actual paved compounds, roads and resource interaction space clear',()=>{
 for(const count of [2,4,8,32]){
  const w=createMapWorld('jade-valley',count),before=JSON.stringify(w),tufts=valleyMeadowTufts(w),clearance=baseSurfaceClearance(w);
  assert.ok(tufts.length>300);assert.ok(tufts.length<=(count<=8?2200:420));assert.deepEqual(tufts,valleyMeadowTufts(w));
  const grass=makeValleyMeadowGrass(w),position=grass.geometry.attributes.position;
  for(let i=0;i<position.count;i++){
   const p={x:position.getX(i),z:position.getZ(i)};
   assert.equal(terrainAt(w,p),'land');
   assert.ok(clearance(p)>.25,'every grass vertex clears visible stone and gravel');
   assert.ok(w.roads.every(r=>roadDistance(p,r)>r.width/2+.6));
   assert.ok([...w.oil,...w.nodes].every(r=>Math.hypot(p.x-r.x,p.z-r.z)>4.5));
  }
  for(let seat=0;seat<count;seat++)assert.ok(tufts.some(p=>p.seat===seat),`seat ${seat} has local grass`);
  assert.ok(grass.geometry.attributes.color.count===position.count);assert.ok(grass.userData.maxHeight<.35);
  assert.equal(JSON.stringify(w),before);grass.geometry.dispose();grass.material.dispose();
 }
});

test('grass returns to meadow inside the working reservation while clearing real loading lanes',()=>{
 const w=createMapWorld('jade-valley',2),b=w.spawnLocations[0],pads=basePavingRects(w,b),grass=valleyMeadowTufts(w),distance=baseSurfaceClearance(w);
 const inReservation=p=>pads.some(r=>p.x>r.minX&&p.x<r.maxX&&p.z>r.minZ&&p.z<r.maxZ);
 assert.ok(grass.some(p=>inReservation(p)&&distance(p)>1),'uncovered yard is meadow rather than an empty invisible platform');
 for(const p of [{x:b.x,z:b.z+8},{x:b.x+10,z:b.z+16},{x:b.x-7,z:b.z+17.5}])assert.ok(distance(p)<0,'working driveways remain clear');
});

test('saved older layouts and other maps retain their existing vegetation',()=>{
 const old=createMapWorld('jade-valley',2);old.layoutRevision=13;
 assert.deepEqual(valleyMeadowTufts(old),[]);assert.equal(makeValleyMeadowGrass(old),null);
 assert.deepEqual(valleyMeadowTufts(createMapWorld('jade-plains',2)),[]);
});


test('all three river crossings retain meadow detail within the existing scenery budget',()=>{
 for(const seats of [2,4,8,32]){
  const w=createMapWorld('jade-valley',seats),tufts=valleyMeadowTufts(w);
  for(const crossing of [-112,0,112]){
   const visible=tufts.filter(p=>{
    const river=jadeRiverProfile(p.z,w);
    return p.seat===-1&&Math.abs(p.z-crossing)<24&&Math.abs(p.x-river.center)<river.halfWidth+21;
   });
   assert.ok(visible.length>=10,`${seats} seats: crossing ${crossing} has wild meadow detail`);
  }
  const grass=makeValleyMeadowGrass(w);
  assert.ok(grass.userData.triangles<tufts.length*22,'broader grass uses the existing triangle budget');
  assert.ok(grass.geometry.attributes.position.array.every(Number.isFinite));
  assert.ok(grass.geometry.attributes.normal.array.every(Number.isFinite));
  grass.geometry.dispose();grass.material.dispose();
 }
});
