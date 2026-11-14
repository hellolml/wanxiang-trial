import test from 'node:test';
import assert from 'node:assert/strict';
import {SpatialIndex} from '../src/rts/visibility.js';

test('single-team spatial cells skip per-unit work for excluded teams including seat 32',()=>{
 for(const team of[0,15,31]){
  let reads=0;const units=Array.from({length:60},(_,index)=>({id:index+1,hp:100,x:1,z:1,get team(){reads++;return team;}})),spatial=new SpatialIndex(units);
  reads=0;assert.deepEqual(spatial.query({x:1,z:1},6,team),[]);assert.equal(reads,0);
 }
});

test('spatial team summaries rebuild correctly and preserve exact mixed-cell query ordering',()=>{
 const units=[{id:1,team:0,hp:100,x:1,z:1},{id:2,team:31,hp:100,x:2,z:1},{id:3,team:4,hp:100,x:20,z:1}],spatial=new SpatialIndex(units);
 assert.deepEqual(spatial.query({x:1,z:1},8,0).map(unit=>unit.id),[2]);assert.deepEqual(spatial.query({x:1,z:1},8,31).map(unit=>unit.id),[1]);
 units[1].team=0;spatial.rebuild(units);assert.deepEqual(spatial.query({x:1,z:1},8,0),[]);
 units[1].x=19;units[1].team=31;units[0].hp=0;spatial.rebuild(units);assert.deepEqual(spatial.query({x:20,z:1},8,4).map(unit=>unit.id),[2]);assert.deepEqual(spatial.query({x:20,z:1},8,undefined,2).map(unit=>unit.id),[3]);
});
