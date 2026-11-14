import {terrainLatticeHeight} from './support/terrain-lattice-reference.js';
import test from 'node:test';import assert from 'node:assert/strict';import * as T from 'three';
import {createMapWorld,terrainAt} from '../src/rts/maps.js';import {terrainSurfaceElevation} from '../src/rts/terrain-elevation.js';import {valleyRelief} from '../src/rts/valley-relief.js';import {makeFrontier} from '../src/rts/terrain.js';import {disposeModel} from '../src/units/models.js';
test('new valley has gentle real land relief while all base and resource platforms remain level',()=>{
 for(const seats of [2,8,32]){const w=createMapWorld('jade-valley',seats);let elevated=0;for(let z=w.minZ+4;z<w.maxZ;z+=4)for(let x=w.minX+4;x<w.maxX;x+=4){if(terrainAt(w,{x,z})!=='land')continue;const h=valleyRelief(w,x,z);assert.ok(h>=0&&h<=.68);if(h>.1)elevated++;}assert.ok(elevated>100);for(const p of [...w.spawnLocations,...w.oil,...w.nodes])assert.equal(terrainSurfaceElevation(w,p),0);const old={...w,layoutRevision:6};assert.equal(valleyRelief(old,120,40),0);assert.equal(valleyRelief(w,30,40),0);}
});
test('rendered meadow preserves the original height lattice after shoreline clipping',()=>{
 const w=createMapWorld('jade-valley',2),root=makeFrontier(w),land=root.getObjectByName('PlayableLand'),p=land.geometry.attributes.position;let hills=0;for(let i=0;i<p.count;i++){const point={x:p.getX(i),z:p.getZ(i)};assert.ok(Math.abs(p.getY(i)-(terrainLatticeHeight(w,point.x,point.z)))<.0001);if(p.getY(i)>.1)hills++;}assert.ok(hills>100);disposeModel(root);
});
