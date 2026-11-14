import test from 'node:test';import assert from 'node:assert/strict';import * as T from 'three';
import {createMapWorld} from '../src/rts/maps.js';import {riverSignedDistance,makeRiverShore,smoothRiverEnabled} from '../src/rts/river-shore.js';import {createValleyWater} from '../src/rts/valley-water.js';import {applyValleyGroundArt} from '../src/rts/valley-ground.js';
test('smooth river keeps all authoritative cell centres in their proper domain for every supported seat count',()=>{
 for(const count of [2,8,32]){const w=createMapWorld('jade-valley',count),before=[...w.terrain];for(let r=0;r<w.rows;r++)for(let c=0;c<w.cols;c++){const tile=w.terrain[r*w.cols+c],x=w.minX+(c+.5)*w.cellSize,z=w.minZ+(r+.5)*w.cellSize,d=riverSignedDistance({x,z},w);if(tile===1||tile===3)assert.ok(d<0);if(tile===0)assert.ok(d>=0);}makeRiverShore(w).dispose();assert.deepEqual(w.terrain,before);}
});
test('continuous shoulder has finite shared normals, upward faces and a bounded single draw mesh',()=>{
 const w=createMapWorld('jade-valley',2),g=makeRiverShore(w),p=g.attributes.position,n=g.attributes.normal;assert.ok(p.count<42000);assert.ok(g.index.count/3<65000);for(let i=0;i<p.count;i++){assert.ok([p.getX(i),p.getY(i),p.getZ(i)].every(Number.isFinite));assert.ok(n.getY(i)>.01,'even steep bridge abutment contacts face upward');assert.ok(Math.abs(Math.hypot(n.getX(i),n.getY(i),n.getZ(i))-1)<1e-5,'shore normals remain normalized, including raised bridge ramps');assert.ok(Math.abs(riverSignedDistance({x:p.getX(i),z:p.getZ(i)},w))<=5.001);assert.ok(p.getZ(i)>=w.minZ&&p.getZ(i)<=w.maxZ);}g.dispose();
});
test('new curved shading and legacy terrain never reuse the wrong GPU program',()=>{
 const fresh=createMapWorld('jade-valley',2),old={...fresh,layoutRevision:6};assert.ok(smoothRiverEnabled(fresh));assert.ok(!smoothRiverEnabled(old));
 const programs=[];for(const world of [fresh,old]){const water=createValleyWater(world),ground=new T.MeshStandardMaterial(),approach=ground.clone();applyValleyGroundArt(ground,approach,world);const shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};water.onBeforeCompile(shader);assert.equal(shader.fragmentShader.includes('waterShoreDistance>.05'),world===fresh);programs.push([water.customProgramCacheKey(),ground.customProgramCacheKey()]);water.dispose();ground.dispose();approach.dispose();}
 assert.notEqual(programs[0][0],programs[1][0]);assert.notEqual(programs[0][1],programs[1][1]);
});
