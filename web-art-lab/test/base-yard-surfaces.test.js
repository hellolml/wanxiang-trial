import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createMapWorld} from '../src/rts/maps.js';
import {startingCompound} from '../src/rts/valley-base-layout.js';
import {baseFoundationRects,basePavingRects,foundationDistance} from '../src/rts/base-paving.js';
import {detailValleyPaving} from '../src/rts/valley-paving.js';

test('stone hard standing follows every actual building while intervening working lanes remain gravel',()=>{
 for(const count of [2,4,8]){
  const world=createMapWorld('jade-valley',count),before=JSON.stringify(world);
  for(const b of world.spawnLocations){
   assert.equal(baseFoundationRects(world,b).length,3);
   const layout=startingCompound(world,b);
   for(const p of [layout.hq,layout.factory,layout.oil])assert.ok(foundationDistance(world,p)<-2);
   for(const p of [{x:b.x,z:b.z+8},{x:b.x-3,z:b.z+14.4},{x:b.x+8,z:b.z+17}]){
    assert.ok(basePavingRects(world,b).some(r=>p.x>r.minX&&p.x<r.maxX&&p.z>r.minZ&&p.z<r.maxZ));
    assert.ok(foundationDistance(world,p)>.48);
   }
  }
  assert.equal(JSON.stringify(world),before);
 }
 // Legacy and crowded starts retain their saved single stone surface.
 for(const count of [2,32]){
  const world=createMapWorld('jade-valley',count);if(count===2)world.layoutRevision=13;
  assert.deepEqual(baseFoundationRects(world,world.spawnLocations[0]),basePavingRects(world,world.spawnLocations[0]));
 }
});

test('yard shader carries distinct spatial foundation fields across layouts and preserves standard shadow hooks',()=>{
 const keys=[];
 for(const count of [2,8,32]){
  const world=createMapWorld('jade-valley',count),mat=new T.MeshStandardMaterial(),shader={vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};
  detailValleyPaving(mat,world);mat.onBeforeCompile(shader);
  assert.ok(shader.fragmentShader.includes('#include <shadowmap_pars_fragment>'));
  assert.ok(shader.fragmentShader.includes('valleyPavingSample'));
  assert.equal(shader.fragmentShader.includes('float yardFoundationDistance'),count<=8);
  keys.push(mat.customProgramCacheKey());mat.dispose();
 }
 assert.equal(new Set(keys).size,3);
});
