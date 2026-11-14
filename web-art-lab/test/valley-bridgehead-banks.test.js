import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createMapWorld,terrainAt,terrainLineClear} from '../src/rts/maps.js';
import {jadeRiverProfile,valleyWorkingYardClear} from '../src/rts/jade-valley.js';
import {roadDistance} from '../src/rts/valley-vegetation.js';
import {touchesBridgeheadBank} from '../src/rts/valley-bank-layout.js';
import {valleyCliffs,valleyRockHeight,valleyRockSurfaceHeight} from '../src/rts/valley-surfaces.js';
import {BaseBattle} from '../src/rts/base-battle.js';
import {serializeBattle,deserializeBattle} from '../src/rts/serialization.js';

test('bridge shoulders are real rock terraces while roads, yards, resources and naval water remain open',()=>{
 for(const count of [2,4,8,16,32]){
  const world=createMapWorld('jade-valley',count),banks=world.bridgeheadBanks;
  assert.ok(banks.length>=100&&banks.length<180);
  for(const crossing of [-112,0,112])for(const side of [-1,1]){
   assert.ok(banks.some(p=>p.crossing===crossing&&Math.sign(p.x)===side),`${count}/${crossing}/${side}: missing rock shoulder`);
   assert.ok(terrainLineClear(world,{x:-160,z:crossing},{x:160,z:crossing},'ground',1.5));
  }
  for(const p of banks){
   assert.equal(terrainAt(world,p),'rock');assert.equal(touchesBridgeheadBank(world,p.x,p.z),true);
   const river=jadeRiverProfile(p.z,world);assert.ok(Math.abs(p.x-river.center)>=river.halfWidth);
   assert.ok(world.roads.every(r=>roadDistance(p,r)>=r.width/2+3));
   assert.ok([...world.oil,...world.nodes].every(r=>Math.hypot(p.x-r.x,p.z-r.z)>=8));
   for(const b of world.spawnLocations)for(const dx of [-2,2])for(const dz of [-2,2]){
    assert.equal(valleyWorkingYardClear({x:p.x+dx,z:p.z+dz},b,world),false);
   }
  }
  assert.equal(terrainLineClear(world,{x:0,z:-128},{x:0,z:-96},'naval',1),true);
  assert.equal(terrainLineClear(world,{x:0,z:-16},{x:0,z:16},'naval',1),true);
  assert.equal(terrainLineClear(world,{x:0,z:96},{x:0,z:128},'naval',1),false,'southern ford still blocks ships');
 }
});

test('new bank terraces use actual joined top geometry and saved worlds retain their bank markers',()=>{
 const sim=new BaseBattle({mapId:'jade-valley',ai:false}),world=sim.world;
 const stored=deserializeBattle(serializeBattle(sim));
 assert.deepEqual(stored.world.bridgeheadBanks,world.bridgeheadBanks);
 assert.deepEqual(stored.world.terrain,world.terrain);
 const legacy={...world};delete legacy.bridgeheadBanks;
 const p=world.bridgeheadBanks[0];
 assert.ok(valleyRockHeight(p.x,p.z,world)-valleyRockHeight(p.x,p.z,legacy)>.9);
 assert.equal(touchesBridgeheadBank(legacy,p.x,p.z),false);
 const geometry=valleyCliffs(world),material=new T.MeshBasicMaterial({side:T.DoubleSide}),mesh=new T.Mesh(geometry,material);
 mesh.updateMatrixWorld();
 for(const p of world.bridgeheadBanks.filter((_,i)=>i%17===0)){
  const hit=new T.Raycaster(new T.Vector3(p.x,40,p.z),new T.Vector3(0,-1,0)).intersectObject(mesh)[0];
  assert.ok(hit);assert.ok(Math.abs(hit.point.y-valleyRockSurfaceHeight(world,p.x,p.z))<.001);
 }
 geometry.dispose();material.dispose();
});
