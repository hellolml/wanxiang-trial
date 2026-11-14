import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';
test('patrol boat has an outward planing hull, independent waterjets and refit-specific cannon/radar equipment',()=>{
 let previous=0;
 for(const level of [1,2,3]){
  const model=makeUnitModel('patrol',{level}),root=model.root;
  for(const name of ['PlaningPatrolHull','NonSlipPatrolDeck','ArmouredPatrolWheelhouse','PatrolEngineHatches','PatrolAutocannon','PatrolRadioAerial','FactionIdentification'])assert.ok(root.getObjectByName(name),name);
  assert.equal(model.muzzles.length,level===1?1:2);
  const rotors=[];root.traverse(o=>{if(o.name==='PatrolImpeller')rotors.push(o);});assert.equal(rotors.length,2);
  root.rotation.y=.71;model.update(0,false,0);const rest=model.barrel.position.z;model.update(1,true,1);
  assert.equal(root.rotation.y,.71);assert.ok(model.barrel.position.z<rest-.045);assert.equal(rotors[0].rotation.z,14);
  if(level===3){assert.ok(root.getObjectByName('QuickReactionRadarMast'));assert.ok(root.getObjectByName('PatrolTrackingRadar').rotation.y>.7);}
  else assert.equal(root.getObjectByName('QuickReactionRadarMast'),undefined);
  model.update(0,false,0);root.rotation.y=0;root.updateMatrixWorld(true);
  let triangles=0;root.traverse(o=>{if(!o.isMesh)return;triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;for(const attribute of ['position','normal','color'])assert.ok(o.geometry.attributes[attribute].array.every(Number.isFinite));});
  assert.ok(triangles>previous&&triangles<16000,`Mk${level}: ${triangles}`);previous=triangles;
  const hull=root.getObjectByName('PlaningPatrolHull');assert.ok(new T.Raycaster(new T.Vector3(0,.3,-4),new T.Vector3(0,0,1)).intersectObject(hull,true)[0]);
  const bounds=new T.Box3().setFromObject(root),size=bounds.getSize(new T.Vector3());assert.ok(bounds.min.y>=0&&bounds.max.y<1.9);assert.ok(size.x<1.4&&size.z<3.4);
  for(const muzzle of model.muzzles){const p=muzzle.getWorldPosition(new T.Vector3());assert.ok(p.toArray().every(Number.isFinite));assert.ok(p.z>1.35,'shots leave the bow cannon rather than the bridge');}
  packBattleModel(model);assert.equal(model.battleCost.draws,1);model.dispose();
 }
});
