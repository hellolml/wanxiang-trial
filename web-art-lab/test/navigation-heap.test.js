import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../src/rts/navigation.js',import.meta.url),'utf8'),begin=source.indexOf('class OpenHeap {'),end=source.indexOf('\nfunction findDenseRoute',begin),OpenHeap=vm.runInNewContext(`${source.slice(begin,end)};OpenHeap`);

test('navigation heap preserves stable sorted priority order through interleaved insertions and removals',()=>{
 const heap=new OpenHeap(),expected=[];let seed=74123,sequence=0;
 const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 const pop=()=>{expected.sort((left,right)=>left.f-right.f||left.sequence-right.sequence);assert.equal(heap.pop(),expected.shift());assert.equal(heap.length,expected.length);};
 for(let iteration=0;iteration<12000;iteration++){
  if(expected.length&&random()<.45)pop();else{const node={f:Math.floor(random()*32),sequence:sequence++};heap.push(node);expected.push(node);}
 }
 while(expected.length)pop();assert.equal(heap.pop(),undefined);
});

test('navigation heap handles singleton, equal priorities and reused backing storage',()=>{
 const storage=[],heap=new OpenHeap(storage),nodes=Array.from({length:1000},(_,index)=>({f:3,id:index}));
 for(const node of nodes)heap.push(node);for(const node of nodes)assert.equal(heap.pop(),node);
 const reused=new OpenHeap(storage),node={f:0};reused.push(node);assert.equal(reused.pop(),node);assert.equal(storage.length,0);
});
