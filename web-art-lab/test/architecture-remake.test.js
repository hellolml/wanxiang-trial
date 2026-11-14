import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import archive from '../src/art/tactical-b-data.js';
import {makeBuildingModel} from '../src/rts/building-models.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';
import {makeTacticalGeometry,tacticalMaterial} from '../src/units/tactical-model.js';
import {createMapWorld,terrainAt} from '../src/rts/maps.js';

test('command architecture retains baked contact shading in both battle and tactical batches',()=>{
 for(const kind of ['hq','factory']){
  assert.ok(archive[kind].length>100);for(const part of archive[kind]){assert.equal(part.ao.length,part.positions.length/3);assert.equal(part.lodAo.length,part.lodPositions.length/3);assert.ok(part.ao.every(v=>v>=.53&&v<=1));}
  const model=makeBuildingModel(kind);packBattleModel(model);assert.equal(model.battleCost.draws,1);assert.ok(model.battlePacked.mesh.geometry.attributes.battleShade.array.some(v=>v<245));
  const geometry=makeTacticalGeometry(kind);assert.ok(geometry.attributes.lodTeamShade.array.some(v=>v<.95));assert.ok(geometry.attributes.position.count/3<12000);geometry.dispose();model.dispose();
 }
 const shader={vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader},material=tacticalMaterial();material.onBeforeCompile(shader);assert.ok(shader.vertexShader.includes('instanceColor.rgb * lodTeamShade'));material.dispose();
});

test('factory bay has an open portal, with a recessed rear wall and a usable exit',()=>{
 const model=makeBuildingModel('factory');model.root.updateMatrixWorld(true);const ray=new T.Raycaster(new T.Vector3(0,1.20,3),new T.Vector3(0,0,-1));const hit=ray.intersectObject(model.root,true)[0];assert.ok(hit);assert.ok(hit.point.z< -1.4,'front opening is not a solid filled cube');assert.ok(archive.factory.some(p=>p.name.includes('Hall back wall')));model.dispose();
});

test('bridgehead compounds retain full map size and navigable river domains at all small-match seat counts',()=>{
 for(let seats=2;seats<=8;seats++){
  const world=createMapWorld('jade-valley',seats);assert.equal(world.layoutRevision,16);assert.equal(world.maxX-world.minX,512);assert.equal(world.maxZ-world.minZ,384);
  for(const p of world.spawnLocations){assert.equal(Math.abs(p.x),44);assert.equal(terrainAt(world,p),'land');}
 }
 const world=createMapWorld('jade-valley',32);assert.ok(world.spawnLocations.every(p=>Math.abs(p.x)>=156));
});

test('factory exposes manufactured roof and service-side parts, with an authored hoist driven by production',()=>{
 for(const name of ['Cooling angled louver','Roof removable jade panel','Raised shutter lamella','Crane bridge diagonal web'])assert.ok(archive.factory.some(p=>p.name.startsWith(name)),name);
 for(const level of [1,2,3]){
  const m=makeBuildingModel('factory',{level}),hoist=m.root.getObjectByName('FactoryWorkingHoist');assert.ok(hoist);assert.ok(hoist.children.some(o=>o.isMesh));
  const body=m.root.getObjectByName('Blender_B_factory'),rest=body.position.clone();
  m.update(2,true,0,{queue:[]});assert.equal(hoist.position.x,0,'idle factory does not work');
  m.update(2,true,0,{queue:[{kind:'tank'}]});assert.ok(Math.abs(hoist.position.x)>.2,'production moves the actual roof trolley');assert.ok(body.position.equals(rest));
  const bounds=new T.Box3().setFromObject(m.root);assert.ok(bounds.max.y<6);assert.ok(bounds.min.x>=-2.3&&bounds.max.x<=2.3,'hoist travel stays inside the existing building footprint');
  packBattleModel(m);assert.equal(m.battleCost.draws,1);assert.ok(m.battleCost.triangles<45000);
  m.update(5,true,0,{queue:[]});assert.equal(hoist.position.x,0);m.dispose();
 }
});
