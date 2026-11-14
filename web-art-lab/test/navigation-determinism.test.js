import test from 'node:test';
import assert from 'node:assert/strict';
import {clearRoute,findRoute} from '../src/rts/navigation.js';
import {clearRoute as originalClearRoute,findRoute as originalFindRoute} from './support/navigation-reference.js';

// Keep the former stable-sort implementation as an independent reference for
// path choice: equal-cost alternatives must not change replay or combat results.
test('heap navigation and broad-phase collisions preserve the original exact route choices',()=>{
 let seed=97311;const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 for(let i=0;i<96;i++){
  const offset=i%12===0?100000:i%11===0?-100000:0;
  const obstacles=Array.from({length:i%9},()=>({x:offset+random()*24-12,z:random()*24-12,radius:.4+random()*3}));
  const start={x:offset+random()*36-18,z:random()*36-18},goal={x:offset+random()*36-18,z:random()*36-18};
  const accessible=p=>Math.abs(p.x-offset)<=24&&p.z>=-21&&p.z<=24;
  assert.equal(clearRoute(start,goal,obstacles),originalClearRoute(start,goal,obstacles),`line ${i}`);
  assert.deepEqual(findRoute(start,goal,obstacles,accessible),originalFindRoute(start,goal,obstacles,accessible),`route ${i}`);
 }
 const obstacles=[{x:0,z:0,radius:3}],accessible=p=>Math.abs(p.x)<=24&&Math.abs(p.z)<=24;
 for(const [start,goal]of [[{x:-12,z:0},{x:12,z:0}],[{x:0,z:0},{x:12,z:12}],[{x:0,z:0},{x:0,z:0}],[{x:0,z:3.6},{x:0,z:3.6}]]){
  assert.equal(clearRoute(start,goal,obstacles),originalClearRoute(start,goal,obstacles));
  assert.deepEqual(findRoute(start,goal,obstacles,accessible),originalFindRoute(start,goal,obstacles,accessible));
 }
});

test('shared grid memoizes accessibility including blocked cells without changing different endpoint routes',()=>{
 const obstacles=[{x:0,z:0,radius:3}],grid=new Map();let checks=0;
 const accessible=p=>{checks++;return Math.abs(p.x)<=24&&Math.abs(p.z)<=24;};
 const start={x:-12,z:0},goal={x:12,z:0},first=findRoute(start,goal,obstacles,accessible,grid),before=checks;
 assert.ok(before>0);assert.deepEqual(findRoute(start,goal,obstacles,accessible,grid),first);assert.equal(checks,before);
 const different={x:10,z:4};assert.deepEqual(findRoute(start,different,obstacles,accessible,grid),originalFindRoute(start,different,obstacles,accessible));
});
