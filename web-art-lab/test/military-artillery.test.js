import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';

test('howitzer retains six rolling wheels, independent yaw and a sliding bore through all upgrades',()=>{
 let previous=0;
 for(const level of [1,2,3]){
  const m=makeUnitModel('artillery',{level});assert.equal(m.wheels.length,6);assert.equal(new Set(m.wheels).size,6);assert.equal(m.muzzles.length,1);
  m.root.rotation.y=.61;m.turret.rotation.y=.43;m.root.updateMatrixWorld(true);
  const localTip=m.muzzles[0].position.clone(),barrelZ=m.barrel.position.z,rest=m.muzzles[0].getWorldPosition(new T.Vector3());
  m.update(.7,true,1);m.root.updateMatrixWorld(true);
  assert.equal(m.root.rotation.y,.61);assert.equal(m.turret.rotation.y,.43);assert.equal(m.elevation.rotation.x,-.16);
  assert.ok(Math.abs(m.barrel.position.z-barrelZ+.24)<1e-9);assert.ok(Math.abs(rest.distanceTo(m.muzzles[0].getWorldPosition(new T.Vector3()))-.24)<1e-6);assert.ok(m.muzzles[0].position.equals(localTip));
  for(const wheel of m.wheels)assert.equal(wheel.rotation.x,.7*4.5);
  m.update(1,false,0);assert.equal(m.barrel.position.z,barrelZ);
  packBattleModel(m);assert.equal(m.battleCost.draws,1);assert.ok(m.battleCost.triangles>previous&&m.battleCost.triangles<22000);previous=m.battleCost.triangles;
  assert.ok(!m.root.getObjectByName('RocketPlatform'));assert.ok(m.root.getObjectByName('SlottedMuzzleBrake'));m.dispose();
 }
});
