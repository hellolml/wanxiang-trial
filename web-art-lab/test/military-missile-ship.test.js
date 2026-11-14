import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';
import {statsFor} from '../src/rts/definitions.js';
test('missile escort upgrades replace launch cells and retain independent hatches matching every salvo',()=>{
 const costs=[];
 for(const level of[1,2,3]){
  const m=makeUnitModel('missile_ship',{level});assert.equal(m.root.userData.navalHull,'flared-escort-with-vertical-launch-cells');
  assert.equal(m.muzzles.length,statsFor({kind:'missile_ship',level}).burst);
  const hatches=[],batteries=[];m.root.traverse(o=>{if(o.name==='LaunchHatch')hatches.push(o);if(o.name==='VerticalLaunchBattery')batteries.push(o);});assert.equal(batteries.length,1);assert.equal(hatches.length,m.muzzles.length);
  m.root.updateMatrixWorld(true);const b=new T.Box3().setFromObject(m.root),size=b.getSize(new T.Vector3());assert.ok(b.min.y>=0);assert.ok(size.x<1.7&&size.z<4.5&&size.y<2.8);
  for(const name of['MissileControlBridge','MissileFireControlMast','MissileShipEngineRoom','FactionIdentification'])assert.ok(m.root.getObjectByName(name));
  packBattleModel(m);assert.equal(m.battleCost.draws,1);assert.ok(m.battleCost.triangles<18000);costs.push(m.battleCost.triangles);
  m.root.rotation.y=.5;m.update(1,true,1);assert.equal(m.root.rotation.y,.5);for(const hatch of hatches)assert.ok(hatch.rotation.x< -1);
  m.root.updateMatrixWorld(true);for(const socket of m.muzzles)assert.ok(socket.getWorldPosition(new T.Vector3()).toArray().every(Number.isFinite));m.update(2,false,0);for(const hatch of hatches)assert.ok(Math.abs(hatch.rotation.x)<1e-9);m.dispose();
 }
 assert.ok(costs[1]>costs[0]&&costs[2]>costs[1]);
});
