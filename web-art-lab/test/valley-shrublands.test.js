import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createMapWorld,terrainAt,buildableGround} from '../src/rts/maps.js';
import {jadeRiverProfile} from '../src/rts/jade-valley.js';
import {roadDistance} from '../src/rts/valley-vegetation.js';
import {baseSurfaceClearance} from '../src/rts/base-paving.js';
import {valleyShrubPlacements,makeValleyShrublands} from '../src/rts/valley-shrublands.js';
import {addValleyCampProps} from '../src/rts/valley-camp-props.js';
import {makeFrontier} from '../src/rts/terrain.js';
import {BaseBattle} from '../src/rts/base-battle.js';
import {serializeBattle,deserializeBattle} from '../src/rts/serialization.js';

test('shrub islands use real leaves with full safe footprints and a fair per-seat budget',()=>{
 for(const n of [2,8,32]){
  const w=createMapWorld('jade-valley',n),before=JSON.stringify(w),plants=valleyShrubPlacements(w),clearance=baseSurfaceClearance(w);
  assert.deepEqual(plants,valleyShrubPlacements(w));assert.ok(plants.length>30);
  for(let seat=0;seat<n;seat++)assert.ok(plants.some(p=>p.seat===seat),`${n}: seat ${seat} without shrub islands`);
  for(const p of plants){
   assert.ok(w.roads.every(r=>roadDistance(p,r)>=r.width/2+p.radius+1));
   assert.ok([...w.oil,...w.nodes].every(r=>Math.hypot(r.x-p.x,r.z-p.z)>=p.radius+4.2));
   assert.ok(clearance(p)>=p.radius+1);
  }
  const mesh=makeValleyShrublands(w),pos=mesh.geometry.attributes.position;
  assert.equal(mesh.userData.triangles,plants.length*80*4);
  for(let i=0;i<pos.count;i++){
   const p=plants[Math.floor(i/(80*4*3))],point={x:pos.getX(i),z:pos.getZ(i)};
   assert.ok(Math.hypot(point.x-p.x,point.z-p.z)<p.radius+1e-4);assert.equal(terrainAt(w,point),p.woodland?'rock':'land');
   assert.ok(Number.isFinite(pos.getY(i))&&pos.getY(i)<=p.y+1.15);
  }
  assert.equal(JSON.stringify(w),before);mesh.geometry.dispose();mesh.material.dispose();
 }
});

test('low woodland shrubs occupy level blocked forest edges while retaining meadow and river reserves',async()=>{
 const {valleyRockSurfaceHeight}=await import('../src/rts/valley-surfaces.js');
 const {industrialCompoundClearance}=await import('../src/rts/valley-industrial-layout.js');
 for(const seats of [2,8,32]){
  const w=createMapWorld('jade-valley',seats),plants=valleyShrubPlacements(w),woods=plants.filter(p=>p.woodland);
  assert.ok(woods.length>=(seats===32?8:20),`${seats}: woodland edges lack low shrub groups (${woods.length})`);
  assert.ok(plants.some(p=>!p.woodland));
  for(const p of woods){assert.ok(Math.abs(p.y+.04-valleyRockSurfaceHeight(w,p.x,p.z))<1e-6);assert.ok(industrialCompoundClearance(w,p.x,p.z)>p.radius);}
 }
});

test('camp supplies have actual coloured hardware and remain wholly on stored blocked cells',()=>{
 for(const n of [2,8]){
  const w=createMapWorld('jade-valley',n),parts=[],m={};
  for(const key of ['bank','dark','trunk','jade','metal'])m[key]=new T.MeshStandardMaterial();
  assert.equal(w.baseScenery.length,n*2);
  addValleyCampProps(w,(name,g,material,p)=>{g.translate(...p);parts.push({name,g,material});},m);
  assert.ok(parts.some(p=>p.name==='B_CampSafety'&&p.material.color.getHexString()==='bc7739'));
  for(const {g}of parts){const pos=g.attributes.position;for(let i=0;i<pos.count;i++){assert.equal(terrainAt(w,{x:pos.getX(i),z:pos.getZ(i)}),'rock');assert.ok(Number.isFinite(pos.getY(i)));}g.dispose();}
  for(const material of Object.values(m))material.dispose();
  for(const p of w.oil)assert.ok(buildableGround(w,p,3));
 }
});

test('all representative player counts retain bounded real scene geometry after the remake',()=>{
 for(const n of [2,8,32]){
  const scene=makeFrontier(createMapWorld('jade-valley',n));let triangles=0,draws=0;
  scene.traverse(o=>{if(o.isMesh){triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3*(o.count??1);draws+=Math.max(1,o.geometry.groups.length);}});
  assert.ok(triangles<1800000,`${n}: ${triangles}`);assert.ok(draws<=50);
  const material=scene.getObjectByName('ValleyContinuousCliffs').material,shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};material.onBeforeCompile(shader);assert.match(shader.fragmentShader,/vec4 rockHabitat=texture2D\(rockWoodlandFloor,\(valleyRockWorld\.xz-rockFloorBounds\.xy\)\/rockFloorBounds\.zw\)/);assert.doesNotMatch(shader.fragmentShader,/groveCell|floor\(valleyRockWorld\.xz\/4/);
  scene.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
 }
});

test('stored woodland/supply topology survives save/load and earlier maps receive no new props',()=>{
 const sim=new BaseBattle({mapId:'jade-valley',ai:false}),loaded=deserializeBattle(serializeBattle(sim));
 assert.equal(loaded.world.layoutRevision,18);assert.deepEqual(loaded.world.baseScenery,sim.world.baseScenery);assert.deepEqual(loaded.world.terrain,sim.world.terrain);
 const old={...sim.world,layoutRevision:11},before=JSON.stringify(old);
 assert.deepEqual(valleyShrubPlacements(old),[]);assert.equal(makeValleyShrublands(old),null);
 addValleyCampProps(old,()=>assert.fail('old saved maps must not receive new blocked props'),{});
 assert.equal(JSON.stringify(old),before);
});

test('a paid tank exits the real factory and reaches the opposite bridgehead through the denser scenery',()=>{
 for(const n of [2,8]){
  const sim=new BaseBattle({mapId:'jade-valley',playerCount:n,ai:false,fogEnabled:false});
  // Keep opponent headquarters alive but outside this isolated movement route.
  sim.units.filter(u=>u.team!==0).forEach((u,i)=>{u.x=160+(i%4)*12;u.z=128+Math.floor(i/4)*8;});
  const factory=sim.units.find(u=>u.kind==='factory'&&u.team===0),firstId=sim.nextId,target={x:24,z:-112};
  assert.equal(sim.order([factory.id],target).ok,true);assert.equal(sim.enqueue(factory.id,'tank').ok,true);
  let recruit;
  for(let i=0;i<700;i++){
   sim.tick(.1);recruit=sim.units.find(u=>u.id>=firstId&&u.kind==='tank'&&u.team===0);
   if(recruit)assert.ok(sim.isAccessible('tank',recruit));
   if(recruit&&Math.hypot(recruit.x-target.x,recruit.z-target.z)<.5)break;
  }
  assert.ok(recruit&&recruit.hp>0);assert.ok(Math.hypot(recruit.x-target.x,recruit.z-target.z)<.5,`${n}: recruit failed to reach the eastern bridgehead`);
  assert.equal(factory.queue.length,0);
 }
});


test('riverbanks retain visible shrub groups even when many headquarters share the scenery budget',()=>{
 for(const seats of [2,8,32]){
  const w=createMapWorld('jade-valley',seats),plants=valleyShrubPlacements(w);
  const banks=plants.filter(p=>{const river=jadeRiverProfile(p.z,w);return Math.abs(p.x-river.center)<river.halfWidth+24;});
  assert.ok(banks.length>=(seats===32?24:seats===8?70:110),`${seats}: all shrub geometry was consumed near headquarters`);
  assert.ok(plants.length<=(seats>8?96:seats>4?224:320));
 }
});
