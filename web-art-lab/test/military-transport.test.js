import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';

test('armoured transport keeps six articulated wheels and a usable rear ramp through all refits',()=>{
 const costs=[];
 for(const level of[1,2,3]){
  const m=makeUnitModel('transport',{level});assert.equal(m.root.userData.utilityBody,'six-wheel-armoured-carrier');assert.equal(m.wheels.length,6);assert.equal(m.muzzles.length,0);
  for(const name of['ArmouredCab','ArmouredPayloadCompartment','PayloadRoofHatches','RearLoadingPortal','TransportRearRamp'])assert.ok(m.root.getObjectByName(name),name);
  m.root.updateMatrixWorld(true);const bounds=new T.Box3().setFromObject(m.root);assert.ok(bounds.min.y>=-.01);assert.ok(bounds.getSize(new T.Vector3()).x<2);assert.ok(bounds.getSize(new T.Vector3()).z<4);
  const ramp=m.root.getObjectByName('TransportRearRamp'),tip=new T.Vector3(0,.70,0);const closed=ramp.localToWorld(tip.clone());
  m.root.rotation.y=.4;m.update(1,true,0,{unloading:true});m.root.updateMatrixWorld(true);assert.ok(ramp.rotation.x< -1);assert.ok(ramp.localToWorld(tip.clone()).y<closed.y-.3);assert.equal(m.root.rotation.y,.4);
  m.update(2,false,0,{});assert.equal(ramp.rotation.x,0);
  packBattleModel(m);assert.equal(m.battleCost.draws,1);assert.ok(m.battleCost.triangles<22000);costs.push(m.battleCost.triangles);
  m.update(2,true,0,{unloading:true});for(const w of m.wheels)assert.equal(w.rotation.x,9);m.dispose();
 }
 assert.ok(costs[1]>costs[0]&&costs[2]>costs[1]);
});
