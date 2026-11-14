import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';

test('air-cushion tank retains propeller motion, pulse recoil, grounded bounds and one packed draw at all upgrades',()=>{
 let previous=0;
 for(const level of [1,2,3]){
  const m=makeUnitModel('hover',{level}),root=m.root;
  for(const name of ['HoverSegmentedAirCushion','HoverRearPropulsion','HoverTrackingOptics','FactionIdentification'])assert.ok(root.getObjectByName(name));
  assert.equal(m.muzzles.length,1);
  const rotors=[];root.traverse(o=>{if(o.name==='HoverThrustRotor')rotors.push(o);});assert.equal(rotors.length,2);
  root.rotation.y=.8;m.update(0,false,0);root.updateMatrixWorld(true);
  const muzzle=m.muzzles[0].getWorldPosition(new T.Vector3()),rest=m.barrel.position.z;
  m.update(.6,true,1);root.updateMatrixWorld(true);
  assert.equal(root.rotation.y,.8);assert.ok(rotors.every(r=>Math.abs(r.rotation.z)>1));
  assert.ok(Math.abs(m.barrel.position.z-(rest-.09))<1e-6);assert.ok(muzzle.distanceTo(m.muzzles[0].getWorldPosition(new T.Vector3()))>.07);
  m.update(0,false,0);root.rotation.y=0;root.updateMatrixWorld(true);
  let tris=0;root.traverse(o=>{if(!o.isMesh)return;tris+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;for(const key of ['position','normal','color'])assert.ok(o.geometry.attributes[key].array.every(Number.isFinite));});
  assert.ok(tris>previous&&tris<18000,`Mk${level}: ${tris}`);previous=tris;
  const bounds=new T.Box3().setFromObject(root);assert.ok(bounds.min.y>=0&&bounds.max.y<1.95);assert.ok(bounds.getSize(new T.Vector3()).x<2.8&&bounds.getSize(new T.Vector3()).z<4.0);
  if(level===3)assert.ok(root.getObjectByName('HoverNavigationArray'));
  packBattleModel(m);assert.equal(m.battleCost.draws,1);m.dispose();
 }
});
