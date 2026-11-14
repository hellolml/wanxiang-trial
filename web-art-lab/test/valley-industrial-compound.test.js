import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createMapWorld,terrainAt,terrainPassable,terrainLineClear} from '../src/rts/maps.js';
import {addValleyIndustrialLayout,isIndustrialCompoundCell,industrialCompoundClearance} from '../src/rts/valley-industrial-layout.js';
import {addValleyIndustrialCompound} from '../src/rts/valley-industrial-compound.js';
import {startingCompound} from '../src/rts/valley-base-layout.js';
import {BaseBattle} from '../src/rts/base-battle.js';
import {serializeBattle,deserializeBattle} from '../src/rts/serialization.js';
import {naturePlacements,crownFootprint} from '../src/rts/nature-environment.js';
import {valleyUnderstoryPlacements,makeValleyUnderstory} from '../src/rts/valley-understory.js';
import {makeFrontier} from '../src/rts/terrain.js';
import {terrainSurfaceElevation} from '../src/rts/terrain-elevation.js';
import {valleyCliffs,valleyRockSurfaceHeight} from '../src/rts/valley-surfaces.js';

const materials=()=>Object.fromEntries(['jade','dark','bank','metal','trunk','campOrange','bridgeMasonry'].map(k=>[k,new T.MeshStandardMaterial()]));
const fixture=(seats=2)=>{
 const w=createMapWorld('jade-valley',seats);
 assert.ok(w.layoutRevision>=16,'the real map generator must contain the support-wing layout');
 return w;
};
const authored=(world)=>{
 const m=materials(),pieces=[];
 addValleyIndustrialCompound(world,(name,g,mat,pos)=>{g.translate(...pos);pieces.push({name,g,mat});},m);
 return {m,pieces,dispose(){for(const p of pieces)p.g.dispose();for(const mat of Object.values(m))mat.dispose();}};
};

test('industrial support wings reserve their complete cells while preserving real roads and harvest pads',()=>{
 for(const seats of[2,4,6,8]){
  const w=fixture(seats),initial=w.industrialCompound;
  assert.equal(initial.length,seats*3);
  for(let seat=0;seat<seats;seat++)assert.deepEqual(initial.filter(p=>p.seat===seat).map(p=>p.kind).sort(),['fuel-yard','service-wing','utility-bank']);
  assert.equal(addValleyIndustrialLayout(w),initial,'re-running the layout must not relocate a saved support wing');
  for(const p of initial)for(const c of p.cells){
   assert.equal(terrainAt(w,c),'rock');
   for(const dx of[-2,2])for(const dz of[-2,2])assert.equal(isIndustrialCompoundCell(w,c.x+dx,c.z+dz),true);
  }
  for(const p of[...w.oil,...w.nodes])assert.equal(terrainPassable(w,p,'ground',2.1),true,'resources remain accessible');
  for(const b of w.spawnLocations){const layout=startingCompound(w,b),f=layout.factory;
   assert.equal(terrainLineClear(w,{x:f.x,z:f.z+3.1},{x:f.x,z:f.z+13},'ground',1),true,'a tank-width factory exit stays open');
   assert.equal(terrainPassable(w,layout.hq,'ground',3.2),true,'headquarters foundation stays buildable');
   assert.equal(terrainPassable(w,f,'ground',2.9),true,'factory foundation stays buildable');
  }
 }
});

test('industrial circle clearance catches diagonal corner grazing that radial samples miss',()=>{
 const w={cellSize:4,industrialCompound:[{cells:[{x:0,z:0}]}]};
 assert.equal(industrialCompoundClearance({},0,0),Infinity);
 assert.equal(industrialCompoundClearance(w,0,0),-2);
 assert.equal(industrialCompoundClearance(w,2,0),0);
 assert.equal(industrialCompoundClearance(w,5,0),3);
 assert.equal(industrialCompoundClearance(w,5,6),5);
 const scene=fixture(),x=60.50293868434626,z=-91.98203919917692;
 assert.ok(industrialCompoundClearance(scene,x,z)<.5750001443238579,'the former foliage corner leak is detected exactly');
});

test('support wing meshes stay within stored obstacles and add visible broad silhouettes using existing batches',()=>{
 for(const seats of[2,8]){
  const w=fixture(seats),art=authored(w),names=new Set(),bounds=new T.Box3();let triangles=0;
  try{for(const {name,g}of art.pieces){
   names.add(name);triangles+=g.attributes.position.count/3;g.computeBoundingBox();bounds.union(g.boundingBox);
   assert.ok(g.attributes.position.array.every(Number.isFinite));assert.ok(g.attributes.normal.array.every(Number.isFinite));
   for(let i=0;i<g.attributes.position.count;i++){
    const v=g.attributes.position;
    assert.equal(terrainAt(w,{x:v.getX(i),z:v.getZ(i)}),'rock',`${name} never extends over a traversable lane`);
   }
  }
  assert.ok(triangles<seats*4000,`bounded scenery budget: ${triangles}/${seats}`);
  assert.deepEqual([...names].sort(),['B_BaseLaneMarkings','B_CampHardware','B_CampPanels','B_CampSafety','FieldPebbles','ValleyStoneMasonry'].sort());
  // Every reserved support cell carries actual above-ground geometry, rather
  // than a nav-only rock tile or a flat painted rectangle pretending to be a wall.
  const root=new T.Group();for(const {g}of art.pieces)root.add(new T.Mesh(g,new T.MeshBasicMaterial({side:T.DoubleSide})));root.updateMatrixWorld();
  const ray=new T.Raycaster();
  for(const p of w.industrialCompound)for(const c of p.cells){let visible=false;
   for(const dx of[-.8,0,.8])for(const dz of[-.8,0,.8]){
    ray.set(new T.Vector3(c.x+dx,10,c.z+dz),new T.Vector3(0,-1,0));
    if(ray.intersectObject(root,true).some(hit=>hit.point.y>.5))visible=true;
   }
   assert.ok(visible,`${p.kind}: every obstacle cell has a real volume`);
  }
  root.traverse(o=>{if(o.isMesh)o.material.dispose();});
  assert.ok(bounds.max.y>2.5&&bounds.max.y<4,'industrial profile remains low enough for the tactical view');
  }finally{art.dispose();}
 }
});

test('earlier worlds and crowded multiplayer starts keep their original terrain and scenery',()=>{
 for(const [revision,seats]of[[15,2],[16,32]]){
  const w=createMapWorld('jade-valley',seats);w.layoutRevision=revision;delete w.industrialCompound;
  const old=w.terrain.slice(),groves=structuredClone(w.baseGroves);
  assert.deepEqual(addValleyIndustrialLayout(w),[]);assert.deepEqual(w.terrain,old);assert.deepEqual(w.baseGroves,groves);
 }
});

test('saved compound obstacles survive load and still leave starting troops and vehicle production usable',()=>{
 const sim=new BaseBattle({mapId:'jade-valley',ai:false});
 assert.ok(sim.world.layoutRevision>=16);
 assert.ok(sim.world.industrialCompound.length);
 for(const u of sim.units.filter(u=>!['hq','factory','extractor'].includes(u.kind)))assert.equal(sim.isAccessible(u.kind,u),true);
 const factory=sim.units.find(u=>u.team===0&&u.kind==='factory'),before=sim.units.filter(u=>u.team===0&&u.kind==='tank').length;
 const bought=sim.enqueue(factory.id,'tank');assert.equal(bought.ok,true,bought.reason);
 for(let i=0;i<160;i++)sim.tick(.1);
 assert.equal(sim.units.filter(u=>u.team===0&&u.kind==='tank').length,before+1);
 const loaded=deserializeBattle(serializeBattle(sim));
 assert.deepEqual(loaded.world.industrialCompound,sim.world.industrialCompound);
 for(const p of loaded.world.industrialCompound)for(const c of p.cells)assert.equal(terrainPassable(loaded.world,c),false);
});

test('actual tree crowns and complete understory leaves clear the stored industrial volumes',()=>{
 for(const seats of[2,8]){
  const w=fixture(seats),trees=naturePlacements(w).filter(p=>p.kind.startsWith('Pine')||p.kind.includes('Tree'));
  for(const tree of trees)for(const p of crownFootprint(w,tree))assert.equal(isIndustrialCompoundCell(w,p.x,p.z),false,`${tree.kind} crown overlaps a support roof`);
  for(const p of valleyUnderstoryPlacements(w))for(let i=0;i<16;i++)assert.equal(isIndustrialCompoundCell(w,p.x+Math.cos(i*Math.PI/8)*p.radius,p.z+Math.sin(i*Math.PI/8)*p.radius),false,'whole groundcover footprint stays out');
  const leaves=makeValleyUnderstory(w);
  try{const v=leaves.geometry.attributes.position;for(let i=0;i<v.count;i++)assert.equal(isIndustrialCompoundCell(w,v.getX(i),v.getZ(i)),false,'actual leaf vertices do not emerge through the pad');}
  finally{leaves.geometry.dispose();leaves.material.dispose();}
 }
});

test('the integrated 2- and 8-seat scenery stays within the original terrain draw and triangle budgets',()=>{
 for(const seats of[2,8]){
  const root=makeFrontier(fixture(seats));let triangles=0,draws=0;
  try{root.traverse(o=>{if(o.isMesh){triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3*(o.count??1);draws+=Math.max(1,o.geometry.groups.length);}});
   assert.ok(triangles<1800000,`${seats}: ${triangles} triangles`);assert.ok(draws<=50,`${seats}: ${draws} draws`);
   assert.ok(root.getObjectByName('B_CampPanels'),'support shells share the already-batched camp material');
  }finally{root.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});}
 }
});

test('a support pad replacing an existing southern rock bank has a continuous finite terrain surface',()=>{
 const w=fixture(4),g=valleyCliffs(w),v=g.attributes.position,edges=new Map(),mat=new T.MeshBasicMaterial({side:T.DoubleSide}),mesh=new T.Mesh(g,mat);
 try{
  const key=i=>[v.getX(i),v.getY(i),v.getZ(i)].map(n=>n.toFixed(4)).join(',');
  for(let i=0;i<v.count;i+=3)for(const [a,b]of[[i,i+1],[i+1,i+2],[i+2,i]]){
   if([a,b].every(i=>v.getY(i)<=terrainSurfaceElevation(w,{x:v.getX(i),z:v.getZ(i)})-.08+.02))continue;
   const k=[key(a),key(b)].sort().join('|');edges.set(k,(edges.get(k)??0)+1);
  }
  assert.equal([...edges].filter(([,count])=>count===1).length,0,'terrain tops and walls remain watertight above ground');
  assert.ok(g.attributes.normal.array.every(Number.isFinite));mesh.updateMatrixWorld();
  for(const p of w.industrialCompound)for(const c of p.cells){
   const hit=new T.Raycaster(new T.Vector3(c.x,20,c.z),new T.Vector3(0,-1,0)).intersectObject(mesh)[0];
   assert.ok(hit);assert.ok(Math.abs(hit.point.y-valleyRockSurfaceHeight(w,c.x,c.z))<.001,'model and support pad share the rendered grounding surface');
  }
 }finally{g.dispose();mat.dispose();}
});
