import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';
import {makeTacticalGeometry} from '../src/units/tactical-model.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';

test('seven fleet derivatives retain six grounded articulated wheels and attached cab identification through every refit',()=>{
 for(const kind of ['artillery','rocket','transport','command','jammer','miner','heavy_miner'])for(const level of [1,2,3]){
  const m=makeUnitModel(kind,{level});m.root.updateMatrixWorld(true);
  assert.equal(m.root.userData.fleetChassisRevision,2);assert.equal(m.wheels.length,6);
  assert.equal(new Set(m.wheels.map(w=>w.position.z)).size,3);
  for(const wheel of m.wheels){
   const b=new T.Box3().setFromObject(wheel);
   assert.ok(b.min.y>=0&&b.min.y<.005,'all tyres retain the imported ground contact');
   assert.ok(b.max.y-b.min.y>.55&&b.max.y-b.min.y<.58);
  }
  const hits=new T.Raycaster(new T.Vector3(0,3,.23),new T.Vector3(0,-1,0)).intersectObject(m.root,true);
  const mark=hits.find(h=>h.object.material===m.palette.teal&&h.point.y<1.3);
  const roof=hits.find(h=>h.object.material===m.palette.ceramic&&h.point.y<1.3);
  assert.ok(mark&&roof);assert.ok(mark.point.y-roof.point.y>0&&mark.point.y-roof.point.y<.025,'roof mark follows the cab instead of floating above it');
  m.update(.7,true,.6);for(const wheel of m.wheels)assert.equal(wheel.rotation.x,.7*4.5);
  const stopped=m.wheels.map(w=>w.quaternion.clone());m.update(1,false,0);
  m.wheels.forEach((w,i)=>assert.ok(w.quaternion.angleTo(stopped[i])<1e-6));
  packBattleModel(m);assert.equal(m.battleCost.draws,1);
  m.root.updateMatrixWorld(true);m.battlePacked.skeleton.update();assert.ok(m.battlePacked.skeleton.boneMatrices.every(Number.isFinite));
  const tactical=makeTacticalGeometry(kind,level);assert.ok(tactical.attributes.position.count/3<12000);
  tactical.dispose();m.dispose();
 }
});
