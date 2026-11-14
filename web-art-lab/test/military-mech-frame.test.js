import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';
import {withGeometryDetail} from '../src/geometry.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';
const ids=['assault_mech','flame_mech','aa_mech','plasma_mech','siege_mech','repair_mech','interceptor_mech','minigun_mech'];

test('eight military mech frames retain grounded feet, walking clearance and equipment through all upgrades',()=>{
 for(const id of ids)for(const level of[1,2,3]){
  const model=makeUnitModel(id,{level}),root=model.root,legs=[];
  root.traverse(o=>{if(o.name==='ArticulatedLeg')legs.push(o);});
  assert.equal(legs.length,id==='siege_mech'?4:2);
  for(const name of['MechLayeredArmour','MechCoolingBackpack','MechKneeAssembly','MechShinArmour','MechGroundedFoot','MechHydraulicCylinder'])assert.ok(root.getObjectByName(name),`${id}/${level}: ${name}`);
  model.update(0,false);root.updateMatrixWorld(true);
  const bounds=new T.Box3().setFromObject(root);
  assert.ok(bounds.min.y>=0&&bounds.min.y<.005,`${id}/${level}: feet ${bounds.min.y}`);
  for(const time of[.17,.43,.94,1.63]){
   model.update(time,true,.8);root.updateMatrixWorld(true);
   for(const leg of legs){const foot=leg.getObjectByName('MechGroundedFoot'),b=new T.Box3().setFromObject(foot);assert.ok(b.min.y>=0,`${id}/${level}: walking sole ${b.min.y}`);}
  }
  model.update(2,false);assert.ok(legs.every(l=>l.rotation.x===0));
  for(const m of model.muzzles)assert.ok(m.getWorldPosition(new T.Vector3()).toArray().every(Number.isFinite));
  root.traverse(o=>{if(o.isMesh){assert.ok(o.geometry.attributes.position&&o.geometry.attributes.normal);for(const attr of Object.values(o.geometry.attributes))assert.ok(attr.array.every(Number.isFinite));}});
  model.dispose();
 }
});

test('tactical mech frames keep animated one-draw models with bounded geometry and real cannon recoil',()=>{
 for(const id of ids)for(const level of[1,2,3]){
  const model=withGeometryDetail('tactical',()=>makeUnitModel(id,{level}));
  model.update(0,false,0);model.root.updateMatrixWorld(true);
  const rest=model.muzzles.map(m=>m.getWorldPosition(new T.Vector3()));
  model.update(0,false,1);model.root.updateMatrixWorld(true);
  if(['assault_mech','flame_mech','plasma_mech','siege_mech'].includes(id))for(let i=0;i<(id==='siege_mech'?1:2);i++)assert.ok(rest[i].distanceTo(model.muzzles[i].getWorldPosition(new T.Vector3()))>.15);
  packBattleModel(model);assert.equal(model.battleCost.draws,1);assert.ok(model.battleCost.triangles<16000);
  model.update(.43,true,1);model.root.updateMatrixWorld(true);model.root.traverse(o=>{if(o.isSkinnedMesh){o.skeleton.update();assert.ok(o.skeleton.boneMatrices.every(Number.isFinite));}});
  model.dispose();
 }
});
