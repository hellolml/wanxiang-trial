import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';
import {withGeometryDetail} from '../src/geometry.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';

const ids=['interceptor','heavy_interceptor','emp_bomber','bomber','air_transport','recon_drone'];
test('airframe control surfaces stay supported by real wing geometry through all marks and detail levels',()=>{
 for(const id of ids)for(const level of[1,2,3])for(const detail of['inspection','tactical']){
  const m=withGeometryDetail(detail,()=>makeUnitModel(id,{level}));m.update(.4,true,.6,{unloading:true});m.root.updateMatrixWorld(true);
  const wings=[],controls=[];m.root.traverse(g=>{if(['SweptWing','HeavySweptWing','LogisticsWing'].includes(g.name))wings.push(g);if(g.name==='FlaperonControlSurface')controls.push(g);});
  assert.equal(controls.length,2);assert.equal(wings.length,2);
  for(const control of controls)for(const sample of control.userData.surfaceSamples){
   const point=new T.Vector3(...sample).applyMatrix4(control.matrixWorld);
   const ray=new T.Raycaster(point.clone().add(new T.Vector3(0,1,0)),new T.Vector3(0,-1,0));
   const hit=ray.intersectObjects(wings,true)[0];assert.ok(hit,`${id} Mk ${level}: control surface hangs outside wing at ${point.toArray()}`);
   assert.ok(Math.abs(point.y-hit.point.y)<.065,`${id}: control seal must hug its wing`);
  }
  // Shared materials use per-vertex steel shading; all meshes, including
  // upgraded assemblies, need valid color buffers for packed battlefield use.
  m.root.traverse(o=>{if(!o.isMesh)return;assert.ok(o.geometry.attributes.color,`${id}: unshaded aircraft surface`);for(const a of Object.values(o.geometry.attributes))assert.ok(a.array.every(Number.isFinite),id);});
  if(detail==='tactical'){packBattleModel(m);assert.equal(m.battleCost.drawCalls,1);assert.ok(m.battleCost.triangles<18000,id);}
  m.dispose();
 }
});
