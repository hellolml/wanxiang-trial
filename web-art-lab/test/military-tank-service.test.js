import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';
import {withGeometryDetail} from '../src/geometry.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';

test('tank family rear recovery and exhaust equipment stays mounted to the hull through articulation',()=>{
 for(const id of ['tank','heavy_tank','destroyer','flamer','laser','shield_tank','cryo'])for(const level of [1,2,3]){
  const model=withGeometryDetail('tactical',()=>makeUnitModel(id,{level}));
  const hull=model.root.getObjectByName('Hull'),service=model.root.getObjectByName('TankRearService');
  assert.equal(service.parent,hull,`${id} Mk${level}: rear equipment belongs to the chassis`);
  model.root.updateMatrixWorld(true);
  const sources=hull.children.filter(part=>part.isMesh);
  for(const part of service.children){
   const origin=new T.Vector3(part.position.x,part.position.y,-3).applyMatrix4(hull.matrixWorld);
   const direction=new T.Vector3(0,0,1).transformDirection(hull.matrixWorld);
   const contact=new T.Raycaster(origin,direction).intersectObjects(sources,false)[0];
   assert.ok(contact,`${id}: rear mounting has a physical hull surface`);
   const local=contact.point.clone().applyMatrix4(hull.matrixWorld.clone().invert());
   const bounds=new T.Box3().setFromObject(part).applyMatrix4(hull.matrixWorld.clone().invert());
   assert.ok(bounds.min.z<local.z&&bounds.max.z>=local.z-.005,`${id}: mount intersects the rear armour`);
  }
  const before=new T.Box3().setFromObject(service);
  model.turret.rotation.y=.6;model.update(.4,false,1);model.root.updateMatrixWorld(true);
  const after=new T.Box3().setFromObject(service);
  assert.ok(before.min.distanceTo(after.min)<1e-6&&before.max.distanceTo(after.max)<1e-6,`${id}: turret and recoil leave rear equipment fixed`);
  let triangles=0;
  service.traverse(part=>{if(part.isMesh){triangles+=(part.geometry.index?.count??part.geometry.attributes.position.count)/3;assert.notEqual(part.material,model.palette.teal);}});
  assert.ok(triangles>100&&triangles<=500,`${id}: broad hardware stays within its tactical budget`);
  packBattleModel(model);assert.equal(model.battleCost.draws,1);model.dispose();
 }
});
