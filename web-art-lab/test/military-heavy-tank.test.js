import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';
import {makeTacticalGeometry} from '../src/units/tactical-model.js';

test('heavy tank keeps two physical bore sockets and sliding barrels at every upgrade',()=>{
 let previous=0;
 for(const level of [1,2,3]){
  const m=makeUnitModel('heavy_tank',{level});assert.equal(m.muzzles.length,2);
  assert.equal(new Set(m.barrels).size,2);assert.ok(m.root.getObjectByName('HeavySegmentedSkirts'));
  m.root.rotation.y=.63;m.turret.rotation.y=.37;m.root.updateMatrixWorld(true);
  const tips=m.muzzles.map(o=>o.getWorldPosition(new T.Vector3())),homes=m.barrels.map(o=>o.position.z),travel=m.barrels.map(o=>new T.Vector3(0,0,.18).applyMatrix3(new T.Matrix3().setFromMatrix4(o.parent.matrixWorld)).length());
  assert.ok(tips[0].distanceTo(tips[1])>.5,'independent mouths separated across the wide turret');
  m.update(.8,false,1);m.root.updateMatrixWorld(true);
  for(let i=0;i<2;i++){
   assert.equal(m.muzzles[i].parent,m.barrels[i]);
   assert.ok(Math.abs(homes[i]-m.barrels[i].position.z-.18)<1e-9);
   assert.ok(Math.abs(tips[i].distanceTo(m.muzzles[i].getWorldPosition(new T.Vector3()))-travel[i])<1e-6);
  }
  assert.equal(m.root.rotation.y,.63);assert.equal(m.turret.rotation.y,.37);
  m.update(1,false,0);for(let i=0;i<2;i++)assert.equal(m.barrels[i].position.z,homes[i]);
  packBattleModel(m);assert.equal(m.battleCost.draws,1);
  assert.ok(m.battleCost.triangles>previous&&m.battleCost.triangles<12000);previous=m.battleCost.triangles;
  const tactical=makeTacticalGeometry('heavy_tank',level);assert.ok(tactical.attributes.position.count/3<12000);tactical.dispose();m.dispose();
 }
});
