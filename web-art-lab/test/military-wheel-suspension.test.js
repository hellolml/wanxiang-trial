import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';
import {withGeometryDetail} from '../src/geometry.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';

const fourWheel=new Set(['builder','scout','engineer','antiair']);
const units=[...fourWheel,'artillery','rocket','command','jammer','base_vehicle','miner','heavy_miner','transport'];

test('four and six wheel chassis have paired load-bearing axles aligned to actual rolling tyre centres',()=>{
 for(const detail of ['inspection','tactical'])for(const id of units)for(const level of [1,2,3]){
  const model=withGeometryDetail(detail,()=>makeUnitModel(id,{level}));
  const suspension=model.root.getObjectByName('WheelSuspension'),chassis=model.root.getObjectByName('Chassis');
  assert.equal(suspension.parent,chassis,`${id}: suspension is mounted on the physical chassis`);
  assert.equal(suspension.userData.axleCount,fourWheel.has(id)?2:3);
  const validate=()=>{
   model.root.updateMatrixWorld(true);
   const tyres=[];
   model.root.traverse(part=>{
    if(!part.userData.rollingGeometry)return;
    const bounds=new T.Box3();
    part.traverse(mesh=>{if(mesh.isMesh&&mesh.material===model.palette.rubber){mesh.geometry.computeBoundingBox();bounds.union(mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld));}});
    tyres.push(bounds.getCenter(new T.Vector3()));
   });
   assert.equal(tyres.length,suspension.userData.axleCount*2,`${id}: each axle connects two rolling tyres`);
   for(const axle of suspension.children)for(const center of axle.userData.wheelCenters){
    const endpoint=new T.Vector3().fromArray(center).applyMatrix4(chassis.matrixWorld);
    assert.ok(tyres.some(tyre=>tyre.distanceTo(endpoint)<.005),`${id}: axle endpoint meets the tyre hub`);
   }
   assert.ok(new T.Box3().setFromObject(suspension).min.y>.12,`${id}: differential retains ground clearance`);
  };
  validate();model.update(.8,true,.6,{unloading:true});validate();
  let triangles=0;suspension.traverse(part=>{if(part.isMesh)triangles+=(part.geometry.index?.count??part.geometry.attributes.position.count)/3;});
  assert.ok(triangles<=(detail==='tactical'?216:624),`${id}: complete mechanical undercarriage has a bounded ${detail} cost`);
  packBattleModel(model);assert.equal(model.battleCost.draws,1);model.dispose();
 }
});
