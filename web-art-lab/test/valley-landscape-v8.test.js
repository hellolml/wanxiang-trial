import test from 'node:test';import assert from 'node:assert/strict';import {createMapWorld,terrainAt} from '../src/rts/maps.js';import {valleyRockSurfaceHeight} from '../src/rts/valley-surfaces.js';import {valleyWorkingYardClear} from '../src/rts/jade-valley.js';
test('every multiplayer start has a real woodland pocket without covering working pads or resources',()=>{
 for(const count of [2,8,32]){const w=createMapWorld('jade-valley',count);for(const base of w.spawnLocations)assert.ok(w.baseGroves.filter(g=>!g.industrial&&Math.hypot(g.x-base.x,g.z-base.z)<36).length>=3,`${count}: bare starting compound`);for(const g of w.baseGroves){assert.equal(terrainAt(w,g),'rock');assert.ok(w.spawnLocations.every(p=>!valleyWorkingYardClear(g,p,w)));if(g.industrial)for(const p of [...w.oil,...w.nodes])assert.ok(Math.hypot(Math.max(Math.abs(p.x-g.x)-2,0),Math.max(Math.abs(p.z-g.z)-2,0))>=3,'industrial support cell covers a resource pad');else assert.ok([...w.oil,...w.nodes].every(p=>Math.hypot(p.x-g.x,p.z-g.z)>=8));}}
});
test('revised ridge scale removes tall tabletop walls while older saved worlds keep their profile',()=>{
 const w=createMapWorld('jade-valley',2),old={...w,layoutRevision:7};for(const p of [[100,64],[-100,-64]]){const fresh=valleyRockSurfaceHeight(w,...p),saved=valleyRockSurfaceHeight(old,...p);assert.ok(fresh>2.8&&fresh<6);assert.ok(saved>8);assert.ok(saved-fresh>4);}
});
