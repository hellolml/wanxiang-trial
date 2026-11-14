import test from 'node:test';
import assert from 'node:assert/strict';
import {createMapWorld,terrainLineClear} from '../src/rts/maps.js';
import {BaseBattle} from '../src/rts/base-battle.js';
import {ENTITIES} from '../src/rts/definitions.js';
import {roadDistance} from '../src/rts/valley-vegetation.js';
import {serializeBattle,deserializeBattle} from '../src/rts/serialization.js';

test('recomposed bridgehead roads clear real headquarters, factories and pumps and stay traversable through ridges',()=>{
 for(let n=2;n<=8;n++){
  const sim=new BaseBattle({mapId:'jade-valley',playerCount:n,ai:false}),w=sim.world;
  for(const u of sim.units.filter(u=>ENTITIES[u.kind].structure))for(const road of w.roads){
   assert.ok(roadDistance(u,road)>ENTITIES[u.kind].radius+road.width/2,`${n}/${u.kind}: road runs through structure`);
  }
  for(const road of w.roads)assert.equal(terrainLineClear(w,{x:road.x1,z:road.z1},{x:road.x2,z:road.z2},'ground',1.2),true,`${n}: road blocked by its visible terrain`);
 }
});

test('stored earlier bridgehead roads and starting coordinates are preserved rather than regenerated',()=>{
 const sim=new BaseBattle({mapId:'jade-valley',ai:false}),saved=serializeBattle(sim);
 saved.state.world.layoutRevision=14;
 saved.state.world.roads=[{x1:-44,z1:-160,x2:-44,z2:160,width:7}];
 for(const u of saved.state.units)u.z-=14;
 for(const b of saved.state.world.spawnLocations)b.z-=14;
 const loaded=deserializeBattle(saved);
 assert.equal(loaded.world.layoutRevision,14);
 assert.deepEqual(loaded.world.roads,saved.state.world.roads);
 assert.deepEqual(loaded.units.map(u=>[u.id,u.x,u.z]),saved.state.units.map(u=>[u.id,u.x,u.z]));
 assert.deepEqual(loaded.world.spawnLocations,saved.state.world.spawnLocations);
});

test('rendered dirt lanes retain a finite metre-based verge field at normal and crowded map sizes',async()=>{
 const {makeFrontier}=await import('../src/rts/terrain.js');
 for(const seats of [2,32]){
  const w=createMapWorld('jade-valley',seats),before=JSON.stringify(w),root=makeFrontier(w),road=root.getObjectByName('StoneSupplyRoad');
  try{
   assert.ok(road);const p=road.geometry.attributes.position,margin=road.geometry.attributes.roadMargin,signed=road.geometry.attributes.roadSignedDistance;
   assert.equal(signed.count,p.count);assert.ok(signed.array.every(Number.isFinite));assert.ok(signed.array.some(v=>v<-.5)&&signed.array.some(v=>v>.5),'both sides of a centreline retain opposite signed distances');
   let resolvedCentres=0;
   for(let i=0;i<p.count;i+=3)for(const [a,b]of[[i,i+1],[i+1,i+2],[i+2,i]]){
    const aa=signed.getX(a),bb=signed.getX(b);if(aa*bb>=0)continue;const t=-aa/(bb-aa),point={x:p.getX(a)+(p.getX(b)-p.getX(a))*t,z:p.getZ(a)+(p.getZ(b)-p.getZ(a))*t};
    if(w.roads.some(r=>roadDistance(point,r)<.0001)&&Math.abs(aa)+Math.abs(bb)>.5)resolvedCentres++;
   }
   assert.ok(resolvedCentres>100,'centre-crossing triangles reconstruct the true line instead of interpolating absolute distances into a flat stripe');
   assert.equal(margin.count,p.count);assert.ok(margin.array.every(Number.isFinite));
   assert.ok(margin.array.some(v=>Math.abs(v)<.1),'road mesh samples the actual verge');
   assert.ok(margin.array.some(v=>v>1.5),'opaque lane centre remains distinguishable from the feathered shoulder');
   assert.equal(JSON.stringify(w),before,'surface shading never changes navigation or the stored road topology');
  }finally{root.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});}
 }
});
