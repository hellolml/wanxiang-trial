import test from 'node:test';
import assert from 'node:assert/strict';
import {valleyShoreDistances,createValleyWater} from '../src/rts/valley-water.js';
import * as T from 'three';
import {updateValleyWater} from '../src/rts/valley-water.js';
test('shore depth follows land and does not treat bridge decks as dry barriers',()=>{const w={cols:7,rows:3,cellSize:4,minX:0,maxX:28,minZ:0,maxZ:12,terrain:Array.from({length:21},(_,i)=>i%7===0||i%7===6?0:1)};w.terrain[10]=3;const before=[...w.terrain],d=valleyShoreDistances(w);assert.equal(d[7],0);assert.equal(d[8],2);assert.equal(d[9],6);assert.equal(d[10],10);assert.deepEqual(w.terrain,before);const mat=createValleyWater(w);mat.dispose();});
test('valley uses continuous shore shading without legacy rectangular edging',async()=>{
 const {makeFrontier}=await import('../src/rts/terrain.js');
 const {createMapWorld}=await import('../src/rts/maps.js');
 const root=makeFrontier(createMapWorld('jade-valley',2));
 for(const name of ['CoastalBanks','CoastalShallows','FoamEdges'])assert.equal(root.getObjectByName(name),undefined);
 assert.equal(root.getObjectByName('JadeWater').material.name,'Wanxiang_ValleyFlowWater');
 root.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
});
test('flowing water has a bounded animated clock, depth palette and filtered physical surface relief',async()=>{
 const {createMapWorld}=await import('../src/rts/maps.js'),mat=createValleyWater(createMapWorld('jade-valley',2));
 const shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};mat.onBeforeCompile(shader);
 updateValleyWater(mat,17);assert.equal(shader.uniforms.valleyTime.value,17);
 updateValleyWater(mat,NaN);assert.equal(shader.uniforms.valleyTime.value,17);
 updateValleyWater(mat,-3);assert.equal(shader.uniforms.valleyTime.value,0);
 assert.ok(shader.fragmentShader.includes('valleyWaveHeight(valleyWorld,valleyTime)*waterDetail'));
 assert.ok(shader.fragmentShader.includes('dFdx(waveHeight)')&&shader.fragmentShader.includes('smoothstep(2.,13.,shoreD)'));
 assert.equal(mat.transparent,false,'water does not introduce transparent sorting flicker');mat.dispose();
});
