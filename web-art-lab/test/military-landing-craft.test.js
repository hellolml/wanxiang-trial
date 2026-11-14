import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';
import {statsFor} from '../src/rts/definitions.js';
test('landing craft exposes an actual open vehicle well and operational ramp assemblies at each upgrade',()=>{
 const costs=[];
 for(const level of[1,2,3]){
  const m=makeUnitModel('landing_craft',{level}),front=m.root.getObjectByName('ArticulatedBowRamp'),sides=[];m.root.traverse(o=>{if(o.name==='SideDispersalRamp')sides.push(o);});
  assert.equal(m.root.userData.navalHull,'shallow-open-well-with-bow-ramp');assert.equal(m.muzzles.length,0);assert.equal(statsFor({kind:'landing_craft',level}).transportCapacity,[8,10,12][level-1]);assert.equal(sides.length,2);
  for(const name of['OpenVehicleWell','SternNavigationCabin','LandingNavigationMast','BowLoadingPortal','BowRampWinch','CargoTieDown','FactionIdentification'])assert.ok(m.root.getObjectByName(name),name);
  const bounds=new T.Box3().setFromObject(m.root),size=bounds.getSize(new T.Vector3());assert.ok(bounds.min.y>=0);assert.ok(size.x<2.1&&size.z<4.3&&size.y<2.4);
  m.root.updateMatrixWorld(true);const top=front.localToWorld(new T.Vector3(0,.72,0));m.root.rotation.y=.4;m.update(1,true,0,{unloading:true});m.root.updateMatrixWorld(true);const lowered=front.localToWorld(new T.Vector3(0,.72,0));assert.ok(lowered.y<top.y-.8);assert.equal(m.root.rotation.y,.4);for(const side of sides)assert.equal(Math.abs(side.rotation.z),level===3?2.12:0);
  m.update(2,false,0,{});assert.equal(front.rotation.x,0);for(const side of sides)assert.equal(side.rotation.z,0);
  const meshes=[];m.root.traverse(o=>{if(o.isMesh)meshes.push(o);});m.root.updateMatrixWorld(true);
  // An unobstructed vertical ray reaches the cargo floor instead of a fake roof.
  const ray=new T.Raycaster(new T.Vector3(0,5,.35).applyAxisAngle(new T.Vector3(0,1,0),.4),new T.Vector3(0,-1,0));const hit=ray.intersectObjects(meshes,false)[0];assert.ok(hit&&hit.point.y<.76);
  if(level===3){m.root.rotation.y=0;m.update(2,false,0,{unloading:true});m.root.updateMatrixWorld(true);for(const sign of[-1,1]){const across=new T.Raycaster(new T.Vector3(0,.98,.22),new T.Vector3(sign,0,0),0,1.05);assert.equal(across.intersectObjects(meshes,false).length,0,'opened side ramp leaves an actual hull passage');}}
  packBattleModel(m);assert.equal(m.battleCost.draws,1);assert.ok(m.battleCost.triangles<18000);costs.push(m.battleCost.triangles);m.update(3,true,0,{unloading:true});assert.equal(front.rotation.x,2.12);m.dispose();
 }
 assert.ok(costs[1]>costs[0]&&costs[2]>costs[1]);
});
