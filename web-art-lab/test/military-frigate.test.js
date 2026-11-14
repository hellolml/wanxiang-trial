import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';
import {statsFor} from '../src/rts/definitions.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';
test('escort retains independent air and underwater mounts, outward flared hull and moving radar at every refit',()=>{
 let previous=0;
 for(const level of [1,2,3]){
  const m=makeUnitModel('frigate',{level}),root=m.root;
  for(const name of ['FlaredEscortHull','EnclosedEscortBridge','RotatingEscortRadar','EscortAntiSubmarineTubes','EscortSternSonar','FactionIdentification'])assert.ok(root.getObjectByName(name));
  assert.equal(m.muzzles.length,2);for(const slot of statsFor({kind:'frigate',level}).weaponSlots){assert.ok(m.muzzles[slot.muzzleSlot]);}assert.equal(statsFor({kind:'frigate',level}).weaponSlots[0].targets.join(','),'air');root.rotation.y=.8;m.update(0,false,0);root.updateMatrixWorld(true);const rest=m.barrel.position.z;
  m.update(1,true,1);assert.equal(root.rotation.y,.8);assert.ok(root.getObjectByName('RotatingEscortRadar').rotation.y>.5);assert.ok(m.barrel.position.z<rest-.06);
  m.update(0,false,0);root.rotation.y=0;root.updateMatrixWorld(true);
  let tris=0;root.traverse(o=>{if(!o.isMesh)return;tris+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;for(const k of ['position','normal','color'])assert.ok(o.geometry.attributes[k].array.every(Number.isFinite));});
  assert.ok(tris>previous&&tris<18000,`Mk${level}: ${tris}`);previous=tris;const b=new T.Box3().setFromObject(root),size=b.getSize(new T.Vector3());assert.ok(b.min.y>=0&&b.max.y<2.6);assert.ok(size.x<1.8&&size.z<4.4);
  const hull=root.getObjectByName('FlaredEscortHull'),hit=new T.Raycaster(new T.Vector3(0,.4,-4),new T.Vector3(0,0,1)).intersectObject(hull,true)[0];assert.ok(hit,'external transom face has outward normals');
  if(level===3)assert.ok(root.getObjectByName('IndependentDepthChargeRail'));
  packBattleModel(m);assert.equal(m.battleCost.draws,1);m.dispose();
 }
});
