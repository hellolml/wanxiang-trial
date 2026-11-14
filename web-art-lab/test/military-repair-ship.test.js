import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';
test('marine support equipment matches refit roles and survives battle packing within the vessel envelope',()=>{
 const costs=[];
 for(const level of[1,2,3]){
  const m=makeUnitModel('repair_ship',{level}),root=m.root;assert.equal(root.userData.artRevision,111);assert.equal(m.muzzles.length,0);
  for(const name of['RepairSupportHull','ForwardServiceBridge','MarineRepairWorkshop','SternRecoveryWinch','DeckMaintenanceBench'])assert.ok(root.getObjectByName(name),name);
  const cranes=[];root.traverse(o=>{if(o.name==='ArticulatedRepairCrane')cranes.push(o);});assert.equal(cranes.length,level===1?1:2);
  assert.equal(!!root.getObjectByName('MarineFireSuppressionPlatform'),level===3);
  root.updateMatrixWorld(true);const b=new T.Box3().setFromObject(root),size=b.getSize(new T.Vector3());assert.ok(b.min.y>=0);assert.ok(size.x<1.7&&size.z<4.5&&size.y<2.4,JSON.stringify(size));
  const crane=cranes[0],rest=crane.getWorldPosition(new T.Vector3());root.rotation.y=.6;m.update(2,true);root.updateMatrixWorld(true);assert.equal(root.rotation.y,.6);assert.ok(crane.getWorldPosition(new T.Vector3()).distanceTo(rest)>.1);
  packBattleModel(m);assert.equal(m.battleCost.draws,1);assert.ok(m.battleCost.triangles<18000);costs.push(m.battleCost.triangles);
  m.update(3,true);assert.equal(root.getObjectByName('RepairShipScrew').rotation.z,36);assert.ok(root.matrixWorld.elements.every(Number.isFinite));m.dispose();
 }
 assert.ok(costs[1]>costs[0]&&costs[2]>costs[1]);
});
