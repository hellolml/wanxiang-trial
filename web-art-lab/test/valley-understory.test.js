import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createMapWorld,terrainAt} from '../src/rts/maps.js';
import {jadeRiverProfile} from '../src/rts/jade-valley.js';
import {baseSurfaceClearance} from '../src/rts/base-paving.js';
import {roadDistance} from '../src/rts/valley-vegetation.js';
import {valleyWorkingYardClear} from '../src/rts/jade-valley.js';
import {valleyUnderstoryPlacements,makeValleyUnderstory} from '../src/rts/valley-understory.js';
import {makeFrontier} from '../src/rts/terrain.js';
import {naturePlacements} from '../src/rts/nature-environment.js';

test('living groundcover frames every seat, clearing actual yards, roads and resources',()=>{
 for(const seats of [2,8,32]){
  const w=createMapWorld('jade-valley',seats),before=[...w.terrain],ps=valleyUnderstoryPlacements(w),clearance=baseSurfaceClearance(w);
  assert.ok(ps.length>1000&&ps.length<=4200);assert.deepEqual(ps,valleyUnderstoryPlacements(w));
  for(const b of w.spawnLocations)assert.ok(ps.filter(p=>Math.hypot(p.x-b.x,p.z-b.z)<30).length>=55);
  for(const p of ps){
   assert.ok([p.x,p.y,p.z,p.height,p.radius].every(Number.isFinite));assert.ok(p.height<=.45);
   const surface=p.woodland?'rock':'land';assert.equal(terrainAt(w,p),surface);
   for(let i=0;i<8;i++)assert.equal(terrainAt(w,{x:p.x+Math.cos(i*Math.PI/4)*p.radius,z:p.z+Math.sin(i*Math.PI/4)*p.radius}),surface);
   assert.ok(clearance(p)>=.7);
   assert.ok([...w.oil,...w.nodes].every(r=>Math.hypot(p.x-r.x,p.z-r.z)>=4.2));
   assert.ok(w.roads.every(r=>roadDistance(p,r)>=r.width/2+.7));
  }
  assert.deepEqual(w.terrain,before);
 }
});

test('new woodland frames the yard with legal full cells and trees at all seats',()=>{
 for(const seats of [2,8,32]){
  const w=createMapWorld('jade-valley',seats),trees=naturePlacements(w).filter(p=>p.kind.startsWith('Pine')||p.kind.includes('Tree'));
  for(const b of w.spawnLocations)assert.ok(trees.some(p=>Math.hypot(p.x-b.x,p.z-b.z)<36));
  for(const g of w.baseGroves)for(const b of w.spawnLocations)for(const dx of [-2,2])for(const dz of [-2,2])assert.equal(valleyWorkingYardClear({x:g.x+dx,z:g.z+dz},b,w),false);
 }
});

test('organic leaves use one bounded finite batch; full 32-seat scenery stays below 1.8M triangles',()=>{
 for(const seats of [2,32]){
  const w=createMapWorld('jade-valley',seats),m=makeValleyUnderstory(w);assert.ok(m.isMesh&&!m.isInstancedMesh);assert.ok(m.userData.triangles<170000);assert.ok(m.geometry.attributes.color);assert.ok(m.geometry.attributes.position.array.every(Number.isFinite));assert.ok(m.geometry.attributes.normal.array.every(Number.isFinite));m.geometry.dispose();m.material.dispose();
  const root=makeFrontier(w);let triangles=0;root.traverse(o=>{if(o.isMesh)triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3*(o.count??1);});assert.ok(triangles<1800000,`${seats}: ${triangles}`);
  for(const name of ['PlayableLand','ValleyContinuousCliffs']){const material=root.getObjectByName(name).material,shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};material.onBeforeCompile(shader);assert.ok(shader.fragmentShader.includes('WoodlandFloor'));}
  root.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
 }
});

test('old saved topology is not rewritten or given the new dense groundcover',()=>{
 const w=createMapWorld('jade-valley',2);w.layoutRevision=9;const before=JSON.stringify(w);assert.deepEqual(valleyUnderstoryPlacements(w),[]);assert.equal(makeValleyUnderstory(w),null);assert.equal(JSON.stringify(w),before);
});


test('large matches leave a share of groundcover at river crossings instead of exhausting it around bases',()=>{
 const w=createMapWorld('jade-valley',32),patches=valleyUnderstoryPlacements(w);
 const banks=patches.filter(p=>{const river=jadeRiverProfile(p.z,w);return Math.abs(p.x-river.center)<river.halfWidth+20;});
 assert.ok(banks.length>200);
});


test('forest-floor plants follow wild tree crowns and reject steep rock ledges',async()=>{
 const {valleyRockSurfaceHeight}=await import('../src/rts/valley-surfaces.js');
 for(const seats of [2,8,32]){
  const w=createMapWorld('jade-valley',seats),ps=valleyUnderstoryPlacements(w),woods=ps.filter(p=>p.woodland);
  const wild=naturePlacements(w).filter(p=>(p.kind.includes('Tree')||p.kind.startsWith('Pine'))&&!(w.baseGroves??[]).some(g=>Math.hypot(g.x-p.x,g.z-p.z)<1));
  const covered=wild.filter(t=>woods.filter(p=>Math.hypot(p.x-t.x,p.z-t.z)<3.5).length>=3);
  assert.ok(covered.length>=wild.length*.90,`${seats}: natural crowns still have bare forest floors`);
  for(const p of woods){
   const heights=Array.from({length:8},(_,i)=>valleyRockSurfaceHeight(w,p.x+Math.cos(i*Math.PI/4)*p.radius,p.z+Math.sin(i*Math.PI/4)*p.radius));
   assert.ok(Math.max(...heights)-Math.min(...heights)<=.650001,'do not span a steep ledge with one low plant');
   assert.ok(Math.abs(p.y+.05-valleyRockSurfaceHeight(w,p.x,p.z))<1e-6);
  }
 }
});
