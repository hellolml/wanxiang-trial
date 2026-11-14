import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {StrategicView} from '../src/rts/strategic-view.js';
import {BattleView} from '../src/units/battle-view.js';
import {statsFor} from '../src/rts/definitions.js';

test('LOD ranking retains near-detail hysteresis and does not rank or build tactical models with zero budget',()=>{
 const view=new StrategicView(new T.Group()),units=Array.from({length:20},(_,index)=>({id:index+1,kind:'tank',level:1,team:0,x:index,z:0,hp:300}));
 try{
  view.update(units,0,{cameraHeight:36,actorBudget:0});assert.equal(view.tacticalGeometries.size,0);assert.equal(view.ranking.entries.length,0);assert.equal(view.detailKeys.size,0);
  view.update(units,0,{cameraHeight:36,actorBudget:4});assert.deepEqual([...view.detailKeys],[1,2,3,4]);view.update(units,0,{cameraHeight:90,actorBudget:4});assert.deepEqual([...view.detailKeys],[1,2,3,4]);
  view.update(units,0,{cameraHeight:104,actorBudget:4});assert.equal(view.detailKeys.size,0);assert.equal(view.ranking.entries.length,0);
 }finally{view.clear();}assert.equal(view.ranking.entries.length,0);
});

test('ordinary, exhausted and disabled shields skip frustum queries while active shield visuals remain unchanged',()=>{
 const view=new BattleView(new T.Scene()),unit=(id,kind='tank',extra={})=>({id,kind,level:1,team:0,x:id,z:0,hp:300,...extra}),units=[unit(1),unit(2,'shield_generator'),unit(3,'shield_generator',{shieldPool:0}),unit(4,'shield_generator'),unit(5,'shield_generator',{shieldDisabledUntil:10}),unit(6,'shield_generator',{empUntil:10}),unit(7,'tank',{emergencyUntil:10,emergencyPool:100,emergencyRadius:9}),unit(8,'tank',{emergencyUntil:10,emergencyPool:0})],queries=[];
 view.onScreen=(current,radius)=>{queries.push([current.id,radius]);return current.id!==4;};
 try{
  view.syncShields(units,{time:0,world:null});assert.deepEqual(queries.map(([id])=>id),[2,4,7]);assert.deepEqual([...view.shields.keys()],[2,7]);assert.equal(view.shields.get(2).userData.poolRatio,1);assert.equal(view.shields.get(2).scale.x,statsFor(units[1]).shieldAura);assert.equal(view.shields.get(7).userData.poolRatio,100/900);assert.equal(view.shields.get(7).scale.x,9);
  view.syncShields([],{time:11,world:null});assert.equal(view.shields.size,0);
 }finally{view.dispose();}
});
