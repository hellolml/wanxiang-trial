import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';
import {makeTacticalGeometry} from '../src/units/tactical-model.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';

test('casemate destroyer has one aligned long bore and upgrades keep its fixed low gun compartment',()=>{
 let previous=0;
 for(const level of [1,2,3]){
  const m=makeUnitModel('destroyer',{level}),fixed=m.root.getObjectByName('FixedCasemate');
  assert.ok(fixed);assert.equal(m.root.getObjectByName('Turret'),undefined);assert.equal(m.muzzles.length,1);
  assert.equal(m.muzzles[0].parent,m.barrel);assert.ok(new T.Box3().setFromObject(fixed).max.y<1.8);
  m.root.rotation.y=.59;m.root.updateMatrixWorld(true);const home=m.barrel.position.z,tip=m.muzzles[0].getWorldPosition(new T.Vector3());
  m.update(.7,false,1);m.root.updateMatrixWorld(true);assert.equal(fixed.rotation.y,0);assert.equal(m.root.rotation.y,.59);
  assert.ok(Math.abs(m.barrel.position.z-home+.23)<1e-8);assert.ok(Math.abs(tip.distanceTo(m.muzzles[0].getWorldPosition(new T.Vector3()))-.23)<1e-6);
  assert.ok(m.muzzles[0].getWorldPosition(new T.Vector3()).y>.5);m.update(1,false,0);assert.equal(m.barrel.position.z,home);
  packBattleModel(m);assert.equal(m.battleCost.draws,1);assert.ok(m.battleCost.triangles>previous&&m.battleCost.triangles<12000);previous=m.battleCost.triangles;
  const g=makeTacticalGeometry('destroyer',level);assert.equal(g.userData.muzzleCount,1);assert.ok(g.attributes.position.count/3<12000);g.dispose();m.dispose();
 }
});
