import test from 'node:test';
import assert from 'node:assert/strict';
import {findRoute} from '../src/rts/navigation.js';
import {findRoute as referenceRoute} from './support/navigation-reference.js';
import {createNavigationWorkspace} from '../src/rts/navigation-workspace.js';
import {createAdaptiveResolution} from '../src/rts/adaptive-resolution.js';
import {renderProfile,applyRenderSettings} from '../src/rts/legion-settings.js';
import {battleFrameLimit} from '../src/rts/battle-render-budget.js';
import {BaseBattle,executeCommand} from '../src/rts/base-battle.js';
import {serializeBattle,deserializeBattle} from '../src/rts/serialization.js';
import {createHash} from 'node:crypto';

test('pooled dense search preserves original stable tie routes and visit limits over repeated requests',()=>{
 let seed=27491;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 for(const offset of [-100000,0,100000])for(const step of [1.5,2]){
  const bounds={minX:offset-30,maxX:offset+30,minZ:-30,maxZ:30},workspace=createNavigationWorkspace(bounds,step),accessible=point=>Math.abs(point.x-offset)<=24&&Math.abs(point.z)<=24;
  for(let index=0;index<30;index++){
   const obstacles=Array.from({length:index%7},()=>({x:offset+random()*24-12,z:random()*24-12,radius:1+random()*3})),start={x:offset+random()*36-18,z:random()*36-18},end={x:offset+random()*36-18,z:random()*36-18},options={step,maxVisits:[0,5,20,2200][index%4]},segmentClear=(first,last)=>!(first.x===offset&&last.x>offset&&first.z>8);
   assert.deepEqual(findRoute(start,end,obstacles,accessible,new Map(),{...options,workspace,segmentClear}),findRoute(start,end,obstacles,accessible,new Map(),{...options,segmentClear}));
   if(step===1.5)assert.deepEqual(findRoute(start,end,obstacles,accessible,new Map(),{step,workspace}),referenceRoute(start,end,obstacles,accessible));
  }
 }
});

test('navigation reuses node and heap storage without corrupting prior paths or generation rollover',()=>{
 const workspace=createNavigationWorkspace({minX:-30,maxX:30,minZ:-30,maxZ:30},2),accessible=point=>Math.abs(point.x)<=24&&Math.abs(point.z)<=24,obstacles=[{x:0,z:0,radius:5}],start={x:-20,z:0},end={x:20,z:0},options={step:2,workspace};
 const first=findRoute(start,end,obstacles,accessible,new Map(),options),saved=structuredClone(first),pool=[...workspace.pool],heap=workspace.heap;
 assert.ok(pool.length>10);for(let index=0;index<12;index++)assert.deepEqual(findRoute(start,end,obstacles,accessible,new Map(),options),first);
 assert.equal(workspace.heap,heap);assert.equal(heap.length,0);assert.equal(workspace.pool.length,pool.length);for(let index=0;index<pool.length;index++)assert.equal(workspace.pool[index],pool[index]);assert.deepEqual(first,saved);
 workspace.epoch=0xffffffff;workspace.seen.fill(1);workspace.closed.fill(1);assert.deepEqual(findRoute(start,end,obstacles,accessible,new Map(),options),first);assert.equal(workspace.epoch,1);
 assert.equal(createNavigationWorkspace({minX:-1e9,maxX:1e9,minZ:-1e9,maxZ:1e9}),null);assert.equal(createNavigationWorkspace({}),null);
 assert.deepEqual(findRoute({x:40,z:0},{x:60,z:0},[],()=>true,new Map(),options),findRoute({x:40,z:0},{x:60,z:0},[],()=>true,new Map(),{step:2}));
});

test('twenty-tank move retains the v0.75 authoritative state and never serializes pooled search memory',()=>{
 const sim=new BaseBattle({ai:false}),home=sim.spawnLocations[0],units=[];
 for(let index=0;index<20;index++)units.push(sim.spawn('tank',0,sim.project('tank',{x:home.x-8+(index%5)*2,z:home.z+12+Math.floor(index/5)*2})));
 assert.equal(executeCommand(sim,{type:'move',payload:{ids:units.map(unit=>unit.id),point:{x:180,z:130}}},0).ok,true);
 for(let frame=0;frame<40;frame++)sim.tick(.05);
 const save=serializeBattle(sim);assert.equal(createHash('sha256').update(JSON.stringify(save)).digest('hex'),'dbebd65a907f94c839f9d321f21b8ddeff9a215a79f30aca4242a8903caec27b');
 const cache=sim.navigationObstacles();assert.ok(cache.workspace.pool.length>0);assert.equal(save.state.navigationCache,undefined);assert.equal(deserializeBattle(save).navigationCache,undefined);
 sim.world.topologyVersion++;sim.time+=.05;const changed=sim.navigationObstacles();assert.notEqual(changed,cache);assert.equal(changed.workspace,cache.workspace);assert.equal(changed.grids.size,0);assert.equal(changed.edges.size,0);assert.equal(changed.routes.size,0);assert.equal(changed.regions.size,0);
});

test('mobile battle bounds sustained pixels and shadow work without reducing gallery or desktop clarity',()=>{
 const viewport={width:844,height:390},original=renderProfile({quality:'balanced'},3,true,viewport),battle=renderProfile({quality:'balanced'},3,true,viewport,{mode:'rts'});
 assert.equal(original.pixelBudget,2500000);assert.equal(original.shadowSize,2048);assert.ok(Math.abs(viewport.width*viewport.height*battle.pixelRatio**2-1200000)<1);assert.equal(battle.shadowSize,1024);assert.equal(battle.samples,0);
 assert.ok(battle.pixelRatio<original.pixelRatio);assert.equal(battle.shadows,true);
 for(const quality of ['performance','balanced','high']){
  const normal=renderProfile({quality},3,true,viewport,{mode:'rts'}),limited=renderProfile({quality},3,true,viewport,{mode:'rts',renderScale:.6});assert.ok(limited.pixelRatio<=normal.pixelRatio);assert.equal(limited.shadows,false);
  assert.deepEqual(renderProfile({quality},2,false,viewport,{mode:'rts',renderScale:.6}),renderProfile({quality},2,false,viewport));
  assert.deepEqual(renderProfile({quality},3,true,viewport,{mode:'gallery',renderScale:.6}),renderProfile({quality},3,true,viewport));
 }
 assert.equal(renderProfile({quality:'balanced'},1,true,viewport,{mode:'rts'}).pixelRatio,1);
});

test('adaptive resolution filters isolated stalls, lowers sustained load with hysteresis and recovers slowly',()=>{
 const adaptive=createAdaptiveResolution();let changes=0;
 for(let now=0;now<=30000;now+=1000/30)if(adaptive.sample(now,{enabled:true,elapsedMs:Math.abs(now-1000)<1?240:1000/30,costMs:8}))changes++;
 assert.equal(changes,0);assert.equal(adaptive.scale,1);
 for(let now=30100;now<62000;now+=50)if(adaptive.sample(now,{enabled:true,elapsedMs:50,costMs:30}))changes++;
 assert.equal(adaptive.scale,.6);assert.equal(changes,3);
 for(let now=62100;now<68000;now+=1000/30)adaptive.sample(now,{enabled:true,elapsedMs:1000/30,costMs:5});assert.equal(adaptive.scale,.6);
 for(let now=68100;now<90000;now+=1000/30)adaptive.sample(now,{enabled:true,elapsedMs:1000/30,costMs:5});assert.ok(adaptive.scale>.6&&adaptive.scale<1);
 adaptive.reset();assert.equal(adaptive.scale,1);
 for(let now=0;now<30000;now+=50)adaptive.sample(now,{enabled:false,elapsedMs:50,costMs:30});assert.equal(adaptive.scale,1);
 for(const now of [NaN,0,-10,Infinity])assert.equal(adaptive.sample(now,{enabled:true,elapsedMs:Infinity,costMs:30}),false);
});

test('renderer and composer apply the same adaptive scale and restore shadows and profile on exit',()=>{
 let ratio=1,composerRatio=1,resizes=0,disposed=0;const renderer={getPixelRatio:()=>ratio,setPixelRatio:value=>ratio=value,shadowMap:{}},sun={shadow:{mapSize:{x:2048,set(width){this.x=width;}},map:{dispose(){disposed++;}}}},composer={setPixelRatio:value=>composerRatio=value},dependencies={renderer,composer,sun,ao:{},bloom:{},mobile:true,mode:'rts',deviceRatio:3,viewport:{width:844,height:390},onResize:()=>resizes++};
 applyRenderSettings({quality:'balanced'},dependencies);const normal=ratio;assert.equal(sun.shadow.mapSize.x,1024);assert.equal(disposed,1);assert.equal(ratio,composerRatio);
 applyRenderSettings({quality:'balanced'},{...dependencies,renderScale:.6});assert.ok(Math.abs(ratio-normal*.6)<1e-12);assert.equal(ratio,composerRatio);assert.equal(renderer.shadowMap.enabled,false);assert.equal(sun.castShadow,false);
 applyRenderSettings({quality:'balanced'},{...dependencies,mode:'gallery',renderScale:.6});assert.equal(sun.shadow.mapSize.x,2048);assert.equal(renderer.shadowMap.enabled,true);assert.equal(ratio,renderProfile({quality:'balanced'},3,true,dependencies.viewport).pixelRatio);assert.equal(resizes,3);
});

test('paused mobile battles lower render cadence but live matches and camera interaction retain thirty fps',()=>{
 assert.equal(battleFrameLimit(60,true,'rts',{active:false}),10);assert.equal(battleFrameLimit(60,true,'rts',{active:false,interactive:true}),30);assert.equal(battleFrameLimit(60,true,'rts',{active:true}),30);
 assert.equal(battleFrameLimit(60,false,'rts',{active:false}),0);assert.equal(battleFrameLimit(60,true,'gallery',{active:false}),60);
});
