import test from 'node:test';
import assert from 'node:assert/strict';
import {terrainLineClear,terrainConnected,TERRAIN} from '../src/rts/maps.js';
import {findRoute} from '../src/rts/navigation.js';
import {BaseBattle} from '../src/rts/base-battle.js';
import {serializeBattle,deserializeBattle} from '../src/rts/serialization.js';
import {referenceTerrainLineClear} from './support/terrain-line-reference.js';

function world(size=32){return{mapId:'jade-plains',minX:-size,maxX:size,minZ:-size,maxZ:size,cols:size,rows:size,cellSize:2,terrain:Array(size*size).fill(TERRAIN.LAND)};}

test('swept-strip broad phase preserves exact blocked-cell results for random directions, radii and mobility',()=>{
 let seed=57391;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 for(let layout=0;layout<20;layout++){
  const map=world();for(let index=0;index<map.terrain.length;index++)if(random()<.16)map.terrain[index]=[TERRAIN.WATER,TERRAIN.ROCK,TERRAIN.BRIDGE,TERRAIN.LAVA][index%4];
  if(layout%2){map.mapId='jade-valley';map.layoutRevision=18;}
  for(let sample=0;sample<300;sample++){
   const start={x:(random()-.5)*62,z:(random()-.5)*62},end={x:(random()-.5)*62,z:(random()-.5)*62},mobility=['ground','hover','naval','air'][sample%4],radius=[0,.35,.65,1.4,4.25][sample%5];
   assert.equal(terrainLineClear(map,start,end,mobility,radius),referenceTerrainLineClear(map,start,end,mobility,radius),`${layout}/${sample}`);
  }
 }
});

test('strip bounds retain tangent, reversed, axis-aligned and near-horizontal corner contacts',()=>{
 const map=world();map.terrain[16*map.cols+16]=TERRAIN.ROCK;
 for(const radius of [0,.35,.65,1,2])for(const epsilon of [-1e-10,-1e-14,0,1e-14,1e-10])for(const [start,end]of [[{x:-20,z:-radius+epsilon},{x:20,z:-radius+epsilon}],[{x:-radius+epsilon,z:-20},{x:-radius+epsilon,z:20}],[{x:-20,z:-radius+epsilon},{x:20,z:-radius+epsilon+1e-13}],[{x:-20,z:-20-radius*Math.SQRT2+epsilon},{x:20,z:20-radius*Math.SQRT2+epsilon}]]){
  assert.equal(terrainLineClear(map,start,end,'ground',radius),referenceTerrainLineClear(map,start,end,'ground',radius));assert.equal(terrainLineClear(map,end,start,'ground',radius),referenceTerrainLineClear(map,end,start,'ground',radius));
 }
});

test('long diagonal travel inspects a narrow strip rather than a full rectangular field',()=>{
 const map=world(256);let reads=0;map.terrain=new Proxy(map.terrain,{get(target,key){if(typeof key==='string'&&/^\d+$/.test(key))reads++;return Reflect.get(target,key);}});
 const start={x:-240,z:-240},end={x:240,z:240};assert.equal(referenceTerrainLineClear(map,start,end,'ground',.65),true);const original=reads;reads=0;assert.equal(terrainLineClear(map,start,end,'ground',.65),true);assert.ok(reads<original/20,`${reads} vs ${original}`);
});

test('shared directed edge checks preserve routes and reuse both clear and blocked terrain edges',()=>{
 const grid=new Map(),edgeValidity=new Map(),obstacles=[{x:0,z:0,radius:3}],accessible=point=>Math.abs(point.x)<=24&&Math.abs(point.z)<=24;let checks=0;
 const options={step:2,edgeValidity,segmentClear:(start,end)=>{checks++;return !(start.x===0&&end.x===2&&start.z>4);}},start={x:-12,z:0},goal={x:12,z:0};
 const route=findRoute(start,goal,obstacles,accessible,grid,options),first=checks;assert.ok(edgeValidity.size>0);assert.deepEqual(findRoute(start,goal,obstacles,accessible,grid,options),route);assert.ok(checks-first<=4);
 for(const destination of [{x:12,z:2},{x:8,z:8},{x:0,z:14}])assert.deepEqual(findRoute(start,destination,obstacles,accessible,grid,options),findRoute(start,destination,obstacles,accessible,new Map(),{...options,edgeValidity:undefined}));
});

test('authority scopes edge caches by movement clearance and discards them for topology changes and saves',()=>{
 const sim=new BaseBattle({ai:false}),unit=sim.spawn('tank',0,{x:-50,z:-86}),goal={x:32,z:-82},cache=sim.navigationObstacles();sim.navigationRoute(unit,goal,cache);const edges=cache.edges.get('ground:0.65');assert.ok(edges?.size>0);
 const hover=sim.spawn('hover',0,{x:-50,z:-86});sim.navigationRoute(hover,goal,sim.navigationObstacles());assert.notEqual(cache.edges.get('hover:0.65'),edges);
 const saved=serializeBattle(sim);assert.equal(saved.state.navigationCache,undefined);assert.equal(deserializeBattle(saved).navigationCache,undefined);
 sim.world.topologyVersion++;sim.time+=.05;assert.notEqual(sim.navigationObstacles(),cache);assert.equal(sim.navigationObstacles().edges.size,0);
});

test('disconnected land is rejected without A* while hover, air and restored bridge connections remain usable',()=>{
 const map=world(16),cache=new Map();map.topologyVersion=1;for(let row=0;row<map.rows;row++)map.terrain[row*map.cols+8]=TERRAIN.WATER;
 const start={x:-8,z:0},end={x:8,z:0};assert.equal(terrainConnected(map,start,end,'ground',cache),false);assert.equal(terrainConnected(map,start,end,'hover',cache),true);assert.equal(terrainConnected(map,start,end,'air',cache),true);
 const old=cache.get('ground');assert.equal(terrainConnected(map,start,end,'ground',cache),false);assert.equal(cache.get('ground'),old);
 map.terrain[8*map.cols+8]=TERRAIN.BRIDGE;map.topologyVersion++;assert.equal(terrainConnected(map,start,end,'ground',cache),true);assert.notEqual(cache.get('ground'),old);
 const sim=new BaseBattle({ai:false});sim.world=world(16);for(let row=0;row<16;row++)sim.world.terrain[row*16+8]=TERRAIN.WATER;sim.units=[];const unit=sim.spawn('tank',0,start),navigation=sim.navigationObstacles();assert.deepEqual(sim.navigationRoute(unit,end,navigation),[]);assert.equal(navigation.edges.get('ground:0.65').size,0);assert.equal(navigation.grids.get('ground:0.65').size,0);
});

test('coarse connectivity never joins diagonal-only land or rejects a valid exact terrain segment',()=>{
 const map=world(16);map.terrain.fill(TERRAIN.WATER);map.terrain[4*16+4]=TERRAIN.LAND;map.terrain[5*16+5]=TERRAIN.LAND;assert.equal(terrainConnected(map,{x:-7,z:-7},{x:-5,z:-5}),false);
 const open=world(16),cache=new Map();for(const mobility of ['ground','hover','naval'])for(let index=0;index<64;index++){
  const start={x:-12+(index%8)*3,z:-12+Math.floor(index/8)*3},end={x:-start.x,z:-start.z};if(terrainLineClear(open,start,end,mobility,.65))assert.equal(terrainConnected(open,start,end,mobility,cache),true);
 }
});
