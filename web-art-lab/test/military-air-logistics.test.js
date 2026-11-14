import test from 'node:test';import assert from 'node:assert/strict';import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';import {withGeometryDetail} from '../src/geometry.js';import {packBattleModel} from '../src/units/battle-model-packing.js';
test('bomber, survey drone and cargo plane keep distinct functional equipment and stable flight at every mark',()=>{
 for(const id of['bomber','recon_drone','air_transport'])for(const detail of['inspection','tactical'])for(const level of[1,2,3]){
  const m=withGeometryDetail(detail,()=>makeUnitModel(id,{level}));assert.ok(m.root.getObjectByName(id==='bomber'?'RecessedBombBay':id==='recon_drone'?'StabilisedObservationGimbal':'HydraulicCargoRamp'));
  for(const time of[0,.43,1.7]){m.update(time,true,.8,{unloading:false});m.root.updateMatrixWorld(true);const b=new T.Box3().setFromObject(m.root);assert.ok(b.min.y>.5&&b.max.y<3.0,'aircraft keeps intended altitude');assert.ok(b.max.x-b.min.x<6&&b.max.z-b.min.z<5.5,'aircraft stays within a bounded visible footprint');}
  m.root.traverse(o=>{if(o.isMesh)for(const a of Object.values(o.geometry.attributes))assert.ok(a.array.every(Number.isFinite));});
  if(id==='air_transport'){const ramp=m.root.getObjectByName('HydraulicCargoRamp');m.update(.5,false,0,{unloading:true});assert.ok(Math.abs(ramp.rotation.x)<1e-8);m.update(.5,false,0,{unloading:false});assert.ok(ramp.rotation.x>1);}
  if(id==='bomber'){const door=m.root.getObjectByName('ArticulatedBombBayDoor');m.update(0,false,1);assert.ok(Math.abs(door.rotation.z)>.5);m.update(0,false,0);assert.ok(Math.abs(door.rotation.z)<1e-8);}
  if(id==='recon_drone'){const optic=m.root.getObjectByName('StabilisedObservationGimbal'),prop=m.root.getObjectByName('DronePusherPropeller');m.update(0,false);const start=prop.rotation.z;m.update(.5,true);assert.notEqual(prop.rotation.z,start);assert.ok(Math.abs(optic.rotation.y)<.4);}
  if(detail==='tactical'){packBattleModel(m);assert.equal(m.battleCost.drawCalls,1);assert.ok(m.battleCost.triangles<18000);m.update(.6,true,.8,{unloading:true});m.root.updateMatrixWorld(true);}
  for(const muzzle of m.muzzles)assert.ok(muzzle.getWorldPosition(new T.Vector3()).toArray().every(Number.isFinite));m.dispose();
 }
});
