import test from 'node:test';
import assert from 'node:assert/strict';
import {pruneSelection} from '../src/rts/selection-pruning.js';

test('selection pruning preserves order and removes dead, missing and no longer controllable units',()=>{
 const selected=new Set([5,3,8,1,2]),units=[{id:1,hp:20,team:0},{id:2,hp:0,team:0},{id:3,hp:10,team:1},{id:5,hp:10,team:0},{id:8,hp:10,team:2}];
 const canControl=unit=>unit.hp>0&&unit.team!==2;
 assert.deepEqual([...pruneSelection(selected,units,canControl)],[5,3,1]);
 assert.deepEqual([...selected],[5,3,8,1,2]);
 assert.deepEqual([...pruneSelection(new Set([5,99,1]),units,canControl)],[5,1]);
});

test('valid and empty selections retain their identity without rebuilding every frame',()=>{
 const selected=new Set([3,1]),units=[{id:1},{id:2},{id:3}];let checks=0;
 assert.equal(pruneSelection(selected,units,()=>{checks++;return true;}),selected);assert.equal(checks,2);
 const empty=new Set();assert.equal(pruneSelection(empty,null,()=>{throw new Error('empty selection must skip work');}),empty);
});

test('group validation scales with units rather than selected units times units',()=>{
 let reads=0;const units=Array.from({length:1000},(_,index)=>({get id(){reads++;return index;}})),selected=new Set(Array.from({length:100},(_,index)=>900+index));
 const optimized=pruneSelection(selected,units,()=>true),optimizedReads=reads;reads=0;
 const reference=new Set([...selected].filter(id=>units.some(unit=>unit.id===id)));
 assert.deepEqual([...optimized],[...reference]);assert.equal(optimizedReads,1100);assert.equal(reads,95050);
});

test('pruning matches the prior selection semantics across changing ownership and unit lists',()=>{
 for(let iteration=0;iteration<200;iteration++){
  const units=Array.from({length:iteration%47},(_,index)=>({id:index*3,hp:(index+iteration)%4,team:(index+iteration)%3})),selected=new Set(Array.from({length:iteration%31},(_,index)=>(index*7+iteration)%160)),canControl=unit=>unit.hp>0&&(unit.team===0||unit.team===1&&iteration%2===0);
  const expected=new Set([...selected].filter(id=>units.some(unit=>unit.id===id&&canControl(unit))));assert.deepEqual([...pruneSelection(selected,units,canControl)],[...expected]);
 }
});
