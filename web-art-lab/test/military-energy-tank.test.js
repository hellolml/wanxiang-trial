import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';
test('energy tanks retain army paint and distinct physical equipment at all upgrade levels',()=>{
 for(const kind of ['laser','shield_tank'])for(const level of [1,2,3]){
  const m=makeUnitModel(kind,{level});try{
   assert.equal(m.root.userData.preserveArmyPalette,true);assert.equal(m.root.userData.level,level);
   assert.ok(m.root.getObjectByName(kind==='laser'?'LaserEmitter':'ShieldInductionArray'));
   assert.equal(m.muzzles.length,1);assert.equal(m.muzzles[0].name,'Muzzle');
   let count=0;m.root.updateMatrixWorld(true);m.root.traverse(o=>{if(!o.isMesh)return;count+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;for(const a of ['position','normal'])assert.ok(o.geometry.attributes[a].array.every(Number.isFinite));});assert.ok(count<18000);
   const before=new T.Vector3();m.muzzles[0].getWorldPosition(before);m.update(1,true,1);m.root.updateMatrixWorld(true);const after=new T.Vector3();m.muzzles[0].getWorldPosition(after);assert.ok(after.distanceTo(before)>.02);
   packBattleModel(m);assert.ok(m.battlePacked.mesh.geometry.attributes.position.count>0);
  }finally{m.dispose();}
 }
});
