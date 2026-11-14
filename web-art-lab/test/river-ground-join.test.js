import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createMapWorld,terrainAt} from '../src/rts/maps.js';
import {makeFrontier} from '../src/rts/terrain.js';
import {riverSignedDistance,makeRiverShore} from '../src/rts/river-shore.js';
import {terrainSurfaceElevation} from '../src/rts/terrain-elevation.js';
import {terrainLatticeHeight} from './support/terrain-lattice-reference.js';
import {disposeModel} from '../src/units/models.js';
import {clipShorePolygon} from '../src/rts/river-ground-join.js';

test('island shore intersections keep exact boundary endpoints instead of expanding into the dry island',()=>{
 const world={mapId:'jade-valley',layoutRevision:17},polygon=[{x:-148,y:0,z:-280},{x:-150,y:0,z:-282},{x:-148,y:0,z:-282}],clipped=clipShorePolygon(world,polygon,5,false);
 assert.ok(clipped.length>=3);for(const point of clipped)assert.ok(riverSignedDistance(point,world)<=5+1e-9);
});

test('curved meadow and river shoulder share their join without overlapping square terrain cells',()=>{
 for(const seats of [2,32]){
  const world=createMapWorld('jade-valley',seats),before=JSON.stringify(world),root=makeFrontier(world);
  root.updateMatrixWorld(true);
  const meadow=root.getObjectByName('PlayableLand'),shore=root.getObjectByName('ValleyNaturalShore');
  const land=meadow.geometry.attributes.position,p=shore.geometry.attributes.position,normal=shore.geometry.attributes.normal;
  const key=(x,z)=>[x,z].map(v=>v.toFixed(4)).join(','),joins=new Map();
  for(let i=0;i<land.count;i++){
   const x=land.getX(i),z=land.getZ(i),d=riverSignedDistance({x,z},world);
   assert.ok(d>4.98,'the meadow no longer exposes square cell edges inside the shore strip');
   if(Math.abs(d-5)<.02)joins.set(key(x,z),land.getY(i));
  }
  let matched=0,wet=0,dry=0;
  for(let i=0;i<p.count;i++){
   const x=p.getX(i),z=p.getZ(i),y=p.getY(i),d=riverSignedDistance({x,z},world);
   assert.ok(Number.isFinite(y));assert.ok(Math.abs(new T.Vector3().fromBufferAttribute(normal,i).length()-1)<1e-5);
   if(d<-.08){assert.ok(y<=-.195,'the open water channel stays below the water surface');wet++;}
   if(d>.08){assert.ok(Math.abs(y-terrainLatticeHeight(world,x,z))<.00001,'dry shoulder follows the existing ground/road triangles');dry++;}
   if(Math.abs(d-5)<.02&&joins.has(key(x,z))){assert.ok(Math.abs(y-joins.get(key(x,z)))<.00001,'both sides meet at exactly the same height');matched++;}
  }
  assert.ok(matched>500&&wet>500&&dry>1000,'exercise the continuous river, not just a bridge fixture');
  let grounded=0;const regions=new Set();
  for(let r=0;r<world.rows;r++)for(let c=0;c<world.cols;c++){
   const x=world.minX+(c+.5)*world.cellSize,z=world.minZ+(r+.5)*world.cellSize,d=riverSignedDistance({x,z},world);
   if(terrainAt(world,{x,z})!=='land'||d<.2||d>4.8)continue;
   const hit=new T.Raycaster(new T.Vector3(x,20,z),new T.Vector3(0,-1,0)).intersectObject(shore)[0];
   assert.ok(hit,'every dry navigation cell in the strip has a rendered floor');
   assert.ok(Math.abs(hit.point.y-(terrainSurfaceElevation(world,{x,z})-.08))<.0001,'unit grounding remains consistent at authoritative cell centres');grounded++;regions.add(Math.abs(x)>280||Math.abs(z)>230?'island':Math.abs(x)>200||Math.abs(z)>180?'coast':'river');
  }
  assert.ok(grounded>750,'cover the expanded river, mainland coast and island shore strips');assert.deepEqual([...regions].sort(),['coast','island','river']);assert.equal(JSON.stringify(world),before);disposeModel(root);
 }
});

test('saved legacy shore meshes preserve their original shallow profile',()=>{
 const world={...createMapWorld('jade-valley',2),layoutRevision:15,minX:-256,maxX:256,minZ:-192,maxZ:192},g=makeRiverShore(world),p=g.attributes.position;
 assert.ok(p.count<6000);assert.ok(g.index.count/3<10000);
 for(let i=0;i<p.count;i++)assert.ok(p.getY(i)<.13&&g.attributes.normal.getY(i)>.7);
 assert.equal(g.userData.sharedMeadowLattice,undefined);g.dispose();
});
