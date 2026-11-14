import test from 'node:test';
import assert from 'node:assert/strict';
import {TERRAIN,MAPS,createMapWorld,nearestTerrainPoint} from '../src/rts/maps.js';
import {referenceNearestTerrainPoint} from './support/terrain-nearest-reference.js';

const world=(cols=16,rows=16)=>({mapId:'jade-valley',layoutRevision:18,topologyVersion:1,minX:-32,maxX:-32+cols*4,minZ:100,maxZ:100+rows*4,cellSize:4,cols,rows,terrain:Array(cols*rows).fill(TERRAIN.ROCK)});

test('perimeter projection matches the prior square search including tied choices and failed searches',()=>{
 for(const mobility of ['ground','hover','naval','air','flying'])for(const clearance of [0,.35,.65,1.2])for(const maxRadius of [0,1,4,12,Infinity]){
  const map=world();for(const index of [2*16+2,2*16+13,13*16+2,13*16+13])map.terrain[index]=mobility==='naval'?TERRAIN.WATER:TERRAIN.LAND;
  for(const point of [{x:0,z:132},{x:-3.3,z:130.7},{x:-90,z:190}])assert.deepEqual(nearestTerrainPoint(map,point,mobility,maxRadius,clearance),referenceNearestTerrainPoint(map,point,mobility,maxRadius,clearance));
 }
 const blocked=world(48,48);assert.deepEqual(nearestTerrainPoint(blocked,{x:0,z:130}),referenceNearestTerrainPoint(blocked,{x:0,z:130}));
});

test('projection preserves candidate evaluation order and never reads discarded interior candidates',()=>{
 const map=world(10,12),tiles=[...map.terrain],reads=[];map.terrain=new Proxy(tiles,{get(target,key){if(/^\d+$/.test(String(key)))reads.push(key);return target[key];}});tiles[2*10+8]=TERRAIN.BRIDGE;tiles[9*10+1]=TERRAIN.WATER;
 for(const mobility of ['ground','hover','naval']){
  reads.length=0;const actual=nearestTerrainPoint(map,{x:-12,z:122},mobility,Infinity,.65),optimizedReads=[...reads];reads.length=0;const expected=referenceNearestTerrainPoint(map,{x:-12,z:122},mobility,Infinity,.65);assert.deepEqual(actual,expected);assert.deepEqual(optimizedReads,reads);
 }
});

test('random thin maps, ford rules and real maps retain exact projected endpoints',()=>{
 let seed=65713;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 for(let iteration=0;iteration<60;iteration++){
  const map=world(iteration%9+1,iteration%13+1);map.layoutRevision=iteration%2?18:3;map.terrain=map.terrain.map(()=>Math.floor(random()*5));
  for(const mobility of ['ground','hover','naval'])for(let pointIndex=0;pointIndex<4;pointIndex++){
   const point={x:map.minX-2+random()*(map.maxX-map.minX+4),z:map.minZ-2+random()*(map.maxZ-map.minZ+4)},radius=pointIndex%2?Infinity:12;
   assert.deepEqual(nearestTerrainPoint(map,point,mobility,radius,.65),referenceNearestTerrainPoint(map,point,mobility,radius,.65));
  }
 }
 for(const definition of MAPS){const map=createMapWorld(definition.id,2);for(const mobility of ['ground','hover','naval'])for(const point of [map.spawnLocations[0],{x:0,z:0},{x:map.minX+3,z:map.minZ+3}])assert.deepEqual(nearestTerrainPoint(map,point,mobility,24,.65),referenceNearestTerrainPoint(map,point,mobility,24,.65));}
});
