import test from 'node:test';
import assert from 'node:assert/strict';
import {createNavigationWorkspace,createNavigationField} from '../src/rts/navigation-workspace.js';
import {findRoute} from '../src/rts/navigation.js';
import {BaseBattle} from '../src/rts/base-battle.js';
import {serializeBattle,deserializeBattle} from '../src/rts/serialization.js';

test('navigation fields bound allocation and keep unknown, blocked and directed edge states separate',()=>{
 const workspace=createNavigationWorkspace({minX:-30,maxX:30,minZ:-30,maxZ:30}),grid=createNavigationField(workspace),edges=createNavigationField(workspace,true);
 assert.ok(grid.values instanceof Uint8Array);assert.ok(edges.values instanceof Uint32Array);assert.equal(grid.values.byteLength+edges.values.byteLength,workspace.costs.length*5);assert.equal(grid.size,0);assert.equal(edges.size,0);
 assert.ok(createNavigationField(null) instanceof Map);assert.ok(createNavigationField(createNavigationWorkspace({minX:-700,maxX:700,minZ:-700,maxZ:700})) instanceof Map);
 const accessible=point=>Math.abs(point.x)<=24&&Math.abs(point.z)<=24&&!(point.x===0&&point.z===0),options={step:2,workspace,edgeValidity:edges,segmentClear:(start,end)=>!(start.x===0&&end.x===2&&start.z>=4)},start={x:-12,z:0},goal={x:12,z:0};
 assert.deepEqual(findRoute(start,goal,[],accessible,grid,options),findRoute(start,goal,[],accessible,new Map(),{...options,workspace:null,edgeValidity:new Map()}));
 assert.equal(grid.values[workspace.index(0,0)],2);assert.ok(grid.values.includes(1));assert.ok(edges.size>0);assert.equal(grid.size,grid.count+grid.overflow.size);
});

test('dense and sparse geometry caches choose identical paths across offsets, steps and visit caps',()=>{
 let seed=97531;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 for(const offset of [-100000,0,100000])for(const step of [1.5,2]){
  const workspace=createNavigationWorkspace({minX:offset-30,maxX:offset+30,minZ:-30,maxZ:30},step);
  for(let request=0;request<24;request++){
   const obstacles=Array.from({length:request%8},()=>({x:offset+random()*28-14,z:random()*28-14,radius:.4+random()*3})),start={x:offset+random()*40-20,z:random()*40-20},goal={x:offset+random()*40-20,z:random()*40-20},accessible=point=>Math.abs(point.x-offset)<=24&&Math.abs(point.z)<=24,segmentClear=(first,last)=>!(first.x===offset&&last.x>offset&&first.z>8),options={step,maxVisits:[0,5,30,2200][request%4],segmentClear};
   assert.deepEqual(findRoute(start,goal,obstacles,accessible,createNavigationField(workspace),{...options,workspace,edgeValidity:createNavigationField(workspace,true)}),findRoute(start,goal,obstacles,accessible,new Map(),{...options,edgeValidity:new Map()}),`${offset}/${step}/${request}`);
  }
 }
});

test('dense geometry survives search epochs and reuses both clear and blocked checks',()=>{
 const workspace=createNavigationWorkspace({minX:-30,maxX:30,minZ:-30,maxZ:30}),grid=createNavigationField(workspace),edges=createNavigationField(workspace,true),start={x:-18,z:0},goal={x:18,z:0},obstacles=[{x:0,z:0,radius:4}];let checks=0,segments=0;
 const accessible=point=>{checks++;return Math.abs(point.x)<=24&&Math.abs(point.z)<=24;},options={step:2,workspace,edgeValidity:edges,segmentClear:()=>{segments++;return true;}};
 const first=findRoute(start,goal,obstacles,accessible,grid,options),initialChecks=checks,initialSegments=segments,initialCells=grid.size,initialEdges=edges.size;assert.ok(first.length>0);
 for(let repeat=0;repeat<6;repeat++)assert.deepEqual(findRoute(start,goal,obstacles,accessible,grid,options),first);
 assert.equal(checks,initialChecks);assert.equal(grid.size,initialCells);assert.equal(edges.size,initialEdges);assert.equal(segments-initialSegments,12);
 workspace.epoch=0xffffffff;workspace.seen.fill(1);workspace.closed.fill(1);assert.deepEqual(findRoute(start,goal,obstacles,accessible,grid,options),first);assert.equal(workspace.epoch,1);assert.equal(checks,initialChecks);
});

test('out-of-workspace endpoints safely fall back without confusing dense and sparse keys',()=>{
 const workspace=createNavigationWorkspace({minX:-8,maxX:8,minZ:-8,maxZ:8}),grid=createNavigationField(workspace),edges=createNavigationField(workspace,true),accessible=point=>Math.abs(point.x)<=32&&Math.abs(point.z)<=32,options={step:2,workspace,edgeValidity:edges,segmentClear:()=>true};
 for(const [start,goal] of [[{x:-20,z:0},{x:20,z:0}],[{x:0,z:0},{x:20,z:0}],[{x:0,z:0},{x:6,z:6}]])assert.deepEqual(findRoute(start,goal,[],accessible,grid,options),findRoute(start,goal,[],accessible,new Map(),{step:2,segmentClear:()=>true}));
 assert.ok(grid.overflow.size>0);assert.ok(edges.overflow.size>0);assert.ok(grid.count>0);assert.ok(edges.count>0);
});

test('bounded dense validity retains more than the old 65536-entry sparse eviction limit',()=>{
 const workspace=createNavigationWorkspace({minX:-256,maxX:256,minZ:-256,maxZ:256}),grid=createNavigationField(workspace);let checks=0;const accessible=()=>{checks++;return true;},options={step:2,workspace,maxVisits:0};
 for(let column=-128;column<=128;column++)for(let row=-128;row<=128;row++){const point={x:column*2,z:row*2};findRoute(point,point,[],accessible,grid,options);}
 assert.equal(grid.size,257*257);assert.ok(grid.size>65536);assert.equal(grid.overflow.size,0);const before=checks;findRoute({x:-256,z:-256},{x:-256,z:-256},[],accessible,grid,options);assert.equal(checks,before);assert.equal(grid.values.byteLength,workspace.costs.length);
});

test('authority scopes dense fields by mobility and topology and excludes them from saves',()=>{
 const sim=new BaseBattle({ai:false}),tank=sim.spawn('tank',0,{x:-50,z:-86}),hover=sim.spawn('hover',0,{x:-50,z:-86}),goal={x:32,z:-82},cache=sim.navigationObstacles();
 sim.navigationRoute(tank,goal,cache);sim.navigationRoute(hover,goal,cache);const ground=cache.grids.get('ground:0.65'),water=cache.grids.get('hover:0.65');assert.notEqual(ground,water);assert.ok(ground.values instanceof Uint8Array);assert.ok(cache.edges.get('ground:0.65').values instanceof Uint32Array);
 const saved=serializeBattle(sim);assert.equal(saved.state.navigationCache,undefined);assert.equal(deserializeBattle(saved).navigationCache,undefined);
 sim.world.topologyVersion++;sim.time+=.05;const changed=sim.navigationObstacles();assert.notEqual(changed,cache);sim.navigationRoute(tank,goal,changed);assert.notEqual(changed.grids.get('ground:0.65'),ground);
 const previous=sim.navigationObstacles();sim.spawn('factory',0,{x:-35,z:-85},{construction:true});assert.notEqual(sim.navigationObstacles(),previous);
});
