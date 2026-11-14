import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';
test('teardrop submarine preserves torpedo exits, independently rotating screw and stable root transforms at all refits',()=>{
 let previous=0;
 for(const level of [1,2,3]){
  const m=makeUnitModel('submarine',{level}),root=m.root;
  for(const name of ['TeardropPressureHull','StreamlinedConningTower','RetractablePeriscopes','SweptSubmarineTail','ShroudedSternPropulsor','ForwardSonarSkin','FactionIdentification'])assert.ok(root.getObjectByName(name));
  assert.equal(m.muzzles.length,level===1?2:4);root.position.y=.24;root.rotation.y=.7;m.update(1,true,1);assert.equal(root.position.y,.24);assert.equal(root.rotation.y,.7);assert.ok(root.getObjectByName('SubmarinePropeller').rotation.z>10);
  root.position.y=0;root.rotation.y=0;root.updateMatrixWorld(true);let triangles=0;
  root.traverse(o=>{if(!o.isMesh)return;triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;for(const key of ['position','normal','color'])assert.ok(o.geometry.attributes[key].array.every(Number.isFinite));});
  assert.ok(triangles>previous&&triangles<18000,`Mk${level}: ${triangles}`);previous=triangles;
  const box=new T.Box3().setFromObject(root),size=box.getSize(new T.Vector3());assert.ok(box.min.y>=0&&box.max.y<2.2);assert.ok(size.x<1.7&&size.z<4.3);
  const pressure=root.getObjectByName('TeardropPressureHull'),hit=new T.Raycaster(new T.Vector3(2,.58,0),new T.Vector3(-1,0,0)).intersectObject(pressure,true)[0];assert.ok(hit&&hit.point.x>.45,'pressure hull faces outside');
  for(const muzzle of m.muzzles)assert.ok(muzzle.getWorldPosition(new T.Vector3()).toArray().every(Number.isFinite));
  if(level===3)assert.ok(root.getObjectByName('AnechoicTorpedoFairing')&&root.getObjectByName('PassiveDetectionMast'));
  packBattleModel(m);assert.equal(m.battleCost.draws,1);m.update(2,true);m.dispose();
 }
});
