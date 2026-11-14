import test from 'node:test';import assert from 'node:assert/strict';import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';import {withGeometryDetail} from '../src/geometry.js';import {packBattleModel} from '../src/units/battle-model-packing.js';
test('cryo equipment and command vehicle deployment retain distinct physical rigs at all marks',()=>{
 for(const id of['cryo','base_vehicle'])for(const detail of['inspection','tactical'])for(const level of[1,2,3]){
  const m=withGeometryDetail(detail,()=>makeUnitModel(id,{level}));assert.equal(m.root.userData.artRevision,104);assert.equal(m.muzzles.length,id==='cryo'?1:0);
  for(const time of[0,.7,2]){m.update(time,true,.8);m.root.updateMatrixWorld(true);const bounds=new T.Box3().setFromObject(m.root,true),size=bounds.getSize(new T.Vector3());assert.ok(bounds.min.y>-.03&&size.x<4&&size.z<6);m.root.traverse(o=>{if(o.isMesh)for(const a of Object.values(o.geometry.attributes))assert.ok(a.array.every(Number.isFinite));});}
  if(id==='cryo'){assert.ok(m.root.getObjectByName('InsulatedCoolantReservoir'));assert.ok(m.root.getObjectByName('CryogenicHeatExchanger'));const start=m.muzzles[0].getWorldPosition(new T.Vector3());m.update(2,false,0);m.root.updateMatrixWorld(true);assert.ok(start.distanceTo(m.muzzles[0].getWorldPosition(new T.Vector3()))>.03);}
  else{const mast=m.root.getObjectByName('FoldingCommandMast'),jacks=[];m.root.traverse(o=>{if(o.name==='BaseDeploymentStabilizer')jacks.push(o);});assert.equal(jacks.length,4);m.update(0,false,0,{deployJob:{remaining:0,total:5}});m.root.updateMatrixWorld(true);assert.equal(Math.abs(mast.rotation.x),0);assert.ok(jacks.every(j=>Math.abs(new T.Box3().setFromObject(j,true).min.y-.001)<.005),'support feet contact ground at complete deployment');m.update(0,true,0);assert.ok(mast.rotation.x<-1&&jacks.every(j=>j.position.y===.75));}
  if(detail==='tactical'){packBattleModel(m);assert.equal(m.battleCost.drawCalls,1);assert.ok(m.battleCost.triangles<18000,`${id}: ${m.battleCost.triangles}`);m.update(.8,true,.5,{deployJob:{remaining:2,total:5}});}
  m.dispose();
 }
});
