import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';
import {makeTacticalGeometry} from '../src/units/tactical-model.js';

test('air defence retains four articulated wheels and independent search radar through all refits and battle packing',()=>{
 const costs=[];
 for(const level of[1,2,3]){
  const m=makeUnitModel('antiair',{level});assert.equal(m.root.userData.utilityBody,'four-wheel-air-defence');assert.equal(m.wheels.length,4);assert.equal(new Set(m.wheels.map(w=>w.position.z)).size,2);assert.equal(m.muzzles.length,2+level*2);
  m.root.updateMatrixWorld(true);const bounds=new T.Box3().setFromObject(m.root),size=bounds.getSize(new T.Vector3());assert.ok(bounds.min.y>=-.01);assert.ok(size.x<2.1&&size.z<3.1&&size.y<2.6);
  const before=m.muzzles.map(s=>s.getWorldPosition(new T.Vector3()));const paint=m.palette.army.color.clone();m.palette.teal.color.set('#e54f37');assert.ok(m.palette.army.color.equals(paint));
  packBattleModel(m);assert.equal(m.battleCost.draws,1);assert.ok(m.battleCost.triangles<21000);costs.push(m.battleCost.triangles);
  const tactical=makeTacticalGeometry('antiair',level);assert.ok(tactical.attributes.position.count/3<10000);tactical.dispose();
  m.update(1,true,1);m.root.updateMatrixWorld(true);assert.equal(m.radar.rotation.y,.85);assert.equal(m.elevation.rotation.x,-.405);assert.equal(m.root.rotation.y,0);
  for(const w of m.wheels)assert.equal(w.rotation.x,4.5);m.muzzles.forEach((s,i)=>{const after=s.getWorldPosition(new T.Vector3());assert.ok(after.toArray().every(Number.isFinite));assert.ok(after.distanceTo(before[i])>.001);});m.dispose();
 }
 assert.ok(costs[1]>costs[0]&&costs[2]>costs[1]);
});
