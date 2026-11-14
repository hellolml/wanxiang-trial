import test from 'node:test';
import assert from 'node:assert/strict';
import {DistanceRanking} from '../src/rts/distance-ranking.js';

const reference=(units,focus,preferred,bias)=>[...units].sort((left,right)=>{const score=unit=>Math.hypot(unit.x-focus.x,unit.z-focus.z)-(preferred.has(unit.id)?bias:0);return score(left)-score(right)||left.id-right.id;});

test('cached per-frame scores retain exact distance, hysteresis and ID tie ordering',()=>{
 const ranking=new DistanceRanking();let seed=18623;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 for(let frame=0;frame<80;frame++){
  const units=Array.from({length:frame%31},(_,index)=>({id:index+1,x:Math.round(random()*20-10),z:Math.round(random()*20-10)})),focus={x:random()*4,z:random()*4},preferred=new Set(units.filter(unit=>unit.id%3===0).map(unit=>unit.id)),authority=structuredClone(units);
  assert.deepEqual(ranking.rank(units,focus,preferred,8).map(entry=>entry.unit.id),reference(units,focus,preferred,8).map(unit=>unit.id));assert.deepEqual(units,authority);
 }
 const tied=[{id:4,x:3,z:4},{id:1,x:-3,z:4},{id:2,x:3,z:-4}];assert.deepEqual(ranking.rank(tied,{x:0,z:0}).map(entry=>entry.unit.id),[1,2,4]);
});

test('distance is evaluated once per candidate rather than twice per sort comparison',()=>{
 const units=Array.from({length:1000},(_,index)=>({id:index+1,x:Math.sin(index*2.3)*30,z:Math.cos(index*1.7)*25})),focus={x:1,z:3},preferred=new Set(),ranking=new DistanceRanking(),original=Math.hypot;let calls=0;
 try{Math.hypot=(...args)=>{calls++;return original(...args);};const actual=ranking.rank(units,focus,preferred,8).map(entry=>entry.unit.id),optimizedCalls=calls;calls=0;const expected=reference(units,focus,preferred,8).map(unit=>unit.id);assert.deepEqual(actual,expected);assert.equal(optimizedCalls,units.length);assert.ok(calls>optimizedCalls*10);}finally{Math.hypot=original;}
});

test('ranking storage is reused, shrinks with its live candidates and clears all unit references',()=>{
 const ranking=new DistanceRanking(),units=Array.from({length:30},(_,index)=>({id:index+1,x:index,z:0})),entries=ranking.rank(units,{x:0,z:0}),allocated=new Set(entries);
 for(let frame=0;frame<20;frame++){for(const unit of units)unit.x=-unit.x;assert.equal(ranking.rank(units,{x:frame,z:2}),entries);assert.ok(entries.every(entry=>allocated.has(entry)));}
 ranking.rank(units.slice(0,3),{x:0,z:0});assert.equal(entries.length,3);assert.ok(entries.every(entry=>entry.unit.id<=3));ranking.rank([],{x:0,z:0});assert.equal(entries.length,0);ranking.rank(units,{x:0,z:0});ranking.clear();assert.equal(entries.length,0);
});
