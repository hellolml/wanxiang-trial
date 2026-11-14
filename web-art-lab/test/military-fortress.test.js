import test from 'node:test';import assert from 'node:assert/strict';import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';import {withGeometryDetail} from '../src/geometry.js';import {packBattleModel} from '../src/units/battle-model-packing.js';
test('six-leg bastion and mobile workshop retain grounded animation, unique machinery and recoil at every mark',()=>{
 for(const id of['bastion','mobile_fortress'])for(const detail of['inspection','tactical'])for(const level of[1,2,3]){
  const m=withGeometryDetail(detail,()=>makeUnitModel(id,{level})),legs=[],wheels=[],jacks=[],doors=[];m.root.traverse(o=>{if(o.name==='BastionHydraulicLeg')legs.push(o);if(o.name==='FortressRoadWheel')wheels.push(o);if(o.name==='DeployableOutrigger')jacks.push(o);if(o.name==='WorkshopSlidingDoor')doors.push(o);});
  assert.equal(legs.length,id==='bastion'?6:0);assert.equal(wheels.length,id==='bastion'?0:12);assert.equal(m.muzzles.length,id==='bastion'?2:1);assert.ok(m.root.getObjectByName('ProtectedShieldGenerator'));if(id==='mobile_fortress')assert.ok(m.root.getObjectByName('WorkshopAssemblyCrane'));
  for(const time of[0,.29,.93,1.7]){m.update(time,true,.8);m.root.updateMatrixWorld(true);const bounds=new T.Box3().setFromObject(m.root);assert.ok(bounds.min.y>-.02,`${id}: machinery stays above ground ${bounds.min.y}`);assert.ok(bounds.getSize(new T.Vector3()).x<4&&bounds.getSize(new T.Vector3()).z<5);m.root.traverse(o=>{if(o.isMesh)for(const a of Object.values(o.geometry.attributes))assert.ok(a.array.every(Number.isFinite));});}
  const muzzle=m.muzzles[0].getWorldPosition(new T.Vector3());m.update(1.7,false,0);m.root.updateMatrixWorld(true);assert.ok(muzzle.distanceTo(m.muzzles[0].getWorldPosition(new T.Vector3()))>.10,'weapon anchors follow recoil');
  if(id==='mobile_fortress'){const x=jacks[0].position.x,z=doors[0].position.z;m.update(2,false,0,{stillFor:3,queue:[{}]});assert.ok(Math.abs(jacks[0].position.x)>Math.abs(x));assert.ok(doors[0].position.z>z);m.root.updateMatrixWorld(true);assert.ok(Math.abs(new T.Box3().setFromObject(jacks[0]).min.y-.001)<.005,'deployed stabilizer actually meets the ground');m.update(2,true,0,{stillFor:3,queue:[{}]});assert.equal(jacks[0].position.x,x);assert.equal(doors[0].position.z,z);}
  if(detail==='tactical'){packBattleModel(m);assert.equal(m.battleCost.drawCalls,1);assert.ok(m.battleCost.triangles<18000,`${id}: ${m.battleCost.triangles}`);m.update(.6,true,.7);}
  m.dispose();
 }
});
