import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';
test('four-foot induction platform preserves moving leg articulation, real discharge tips and upgrade budget',()=>{
 let previous=0;
 for(const level of [1,2,3]){
  const m=makeUnitModel('tesla',{level});
  assert.equal(m.muzzles.length,level===3?4:2);
  for(const name of ['TeslaArmouredPowerCabinet','TeslaLeftDischargeCoil','TeslaRightDischargeCoil','TeslaForwardOptics','FactionIdentification'])assert.ok(m.root.getObjectByName(name));
  const foot=m.root.getObjectByName('TeslaSegmentedFoot');m.root.updateMatrixWorld(true);const before=foot.getWorldPosition(new T.Vector3());
  m.update(.3,true,1);m.root.updateMatrixWorld(true);assert.ok(before.distanceTo(foot.getWorldPosition(new T.Vector3()))>.025);
  m.update(1,false,0);assert.equal(m.root.getObjectByName('Leg_0').rotation.x,0);
  let tris=0;m.root.traverse(o=>{if(!o.isMesh)return;tris+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;for(const a of ['position','normal','color'])assert.ok(o.geometry.attributes[a].array.every(Number.isFinite));});
  assert.ok(tris>previous&&tris<18000);previous=tris;
  const bounds=new T.Box3().setFromObject(m.root);assert.ok(bounds.max.x<1.6&&bounds.max.z<1.6&&bounds.max.y<3.05);
  for(const muzzle of m.muzzles){const p=muzzle.getWorldPosition(new T.Vector3());assert.ok(p.y>2.4&&p.y<3.0);}
  packBattleModel(m);assert.equal(m.battleCost.draws,1);m.dispose();
 }
});
