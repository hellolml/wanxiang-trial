import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';
import {statsFor} from '../src/rts/definitions.js';

test('six-wheel launcher has independent axles, source cab and actual launch sockets matching each salvo',()=>{
 const triangles=[];
 for(const level of[1,2,3]){
  const model=makeUnitModel('rocket',{level});assert.equal(model.root.userData.utilityBody,'extended-six-wheel-launcher');assert.equal(model.wheels.length,6);
  const axles=new Set(model.wheels.map(w=>w.position.z.toFixed(3)));assert.equal(axles.size,3);
  assert.ok(model.root.getObjectByName('ArmouredCab'));assert.ok(model.root.getObjectByName('LauncherElevation'));
  assert.equal(model.muzzles.length,statsFor({kind:'rocket',level}).burst);
  model.root.updateMatrixWorld(true);const bounds=new T.Box3().setFromObject(model.root);assert.ok(bounds.min.y>=-.01);assert.ok(bounds.getSize(new T.Vector3()).x<2.2);assert.ok(bounds.getSize(new T.Vector3()).z<4.0);
  const paint=model.palette.army.color.clone();model.palette.teal.color.set('#e54f37');assert.ok(model.palette.army.color.equals(paint));
  packBattleModel(model);triangles.push(model.battleCost.triangles);assert.equal(model.battleCost.draws,1);assert.ok(model.battleCost.triangles<22000);
  model.update(.7,true,.8);model.root.updateMatrixWorld(true);for(const w of model.wheels)assert.equal(w.rotation.x,.7*4.5);
  for(const m of model.muzzles)assert.ok(m.getWorldPosition(new T.Vector3()).toArray().every(Number.isFinite));model.dispose();
 }
 assert.ok(triangles[1]>triangles[0]&&triangles[2]>triangles[1]);
});
