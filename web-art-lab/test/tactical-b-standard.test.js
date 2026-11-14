import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import archive from '../src/art/tactical-b-data.js';
import {makeUnitModel} from '../src/units/models.js';
import {makeBuildingModel} from '../src/rts/building-models.js';
import {createMapWorld,terrainAt,buildableGround} from '../src/rts/maps.js';

test('Blender B archive has finite triangles, valid normals and actual authored assemblies',()=>{
 assert.equal(Object.keys(archive).length,20);
 for(const [key,parts]of Object.entries(archive)){
  assert.ok(parts.length>=4,key);
  for(const part of parts){assert.equal(part.positions.length%9,0);assert.equal(part.positions.length,part.normals.length);assert.ok(part.positions.every(Number.isFinite));assert.ok(part.normals.every(Number.isFinite));for(let i=0;i<part.normals.length;i+=3)assert.ok(Math.abs(Math.hypot(...part.normals.slice(i,i+3))-1)<.01,`${key}: invalid exported normal`);}
 }
 for(const kind of ['hq','factory','extractor','airfield','lab','repair_bay','turret','aa_tower','artillery_tower']){
  const model=makeBuildingModel(kind);assert.ok(model.root.getObjectByName(`Blender_B_${kind}`));const b=new T.Box3().setFromObject(model.root);assert.ok(b.max.y<8);model.dispose();
 }
 for(const kind of ['tank','scout','builder','engineer','miner','artillery','antiair','flamer']){const model=makeUnitModel(kind,{battle:true});if(['tank','flamer'].includes(kind))assert.equal(model.root.userData.assetSource,'ITHappy Military Free / Tank_006');else if(kind==='miner'){assert.equal(model.root.userData.assetSource,'ITHappy Military Free / Hummer_003');assert.equal(model.wheels.length,6);assert.ok(model.root.getObjectByName('OreHopper'));}else if(kind==='artillery'){assert.equal(model.root.userData.assetSource,'ITHappy Military Free / Hummer_003');assert.equal(model.wheels.length,6);assert.ok(model.root.getObjectByName('ElevatingGun'));}else if(['scout','builder','engineer','antiair'].includes(kind)){assert.equal(model.root.userData.assetSource,'ITHappy Military Free / Hummer_003');assert.ok(model.root.getObjectByName('Chassis'));let wheelPivots=0;model.root.traverse(o=>{if(o.isGroup&&o.name.startsWith('Wheel_001'))wheelPivots++;});assert.equal(wheelPivots,4);}else assert.ok(model.root.getObjectByName(`Blender_B_${kind}_hull`));assert.ok(model.muzzles.length);model.update(1,true,.5);model.dispose();}
});

test('standard forest pockets are authoritative blocked ground and preserve oil sites',()=>{
 for(const count of [2,8,32]){const world=createMapWorld('jade-valley',count);assert.equal(world.layoutRevision,16);for(const grove of world.baseGroves)assert.equal(terrainAt(world,grove),'rock');for(const oil of world.oil)assert.ok(buildableGround(world,oil,3));}
});
