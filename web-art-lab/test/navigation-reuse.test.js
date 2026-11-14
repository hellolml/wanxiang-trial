import test from 'node:test';
import assert from 'node:assert/strict';
import {BaseBattle,executeCommand} from '../src/rts/base-battle.js';
import {terrainConnected,createMapWorld,MAPS,TERRAIN} from '../src/rts/maps.js';
import {createNavigationWorkspace} from '../src/rts/navigation-workspace.js';
import {serializeBattle,deserializeBattle} from '../src/rts/serialization.js';
import {ENTITIES} from '../src/rts/definitions.js';
import {referenceTerrainRegions} from './support/terrain-region-reference.js';

test('coarse connectivity labels match the prior flood fill for random thin maps and every terrain domain',()=>{
 let seed=71359;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 for(let layout=0;layout<80;layout++){
  const cols=layout%5?17:1,rows=layout%7?13:1,world={mapId:layout%2?'jade-valley':'jade-plains',layoutRevision:layout%3?18:3,topologyVersion:1,minX:-34,minZ:96,cols,rows,cellSize:4,terrain:Array.from({length:cols*rows},()=>Math.floor(random()*5))};
  for(const mobility of ['ground','hover','naval']){const cache=new Map();terrainConnected(world,{x:0,z:110},{x:4,z:114},mobility,cache);assert.deepEqual(cache.get(mobility).labels,referenceTerrainRegions(world,mobility),`${layout}/${mobility}`);}
 }
 for(const definition of MAPS){const world=createMapWorld(definition.id,2);for(const mobility of ['ground','hover','naval']){const cache=new Map();terrainConnected(world,world.spawnLocations[0],world.spawnLocations[1],mobility,cache);assert.deepEqual(cache.get(mobility).labels,referenceTerrainRegions(world,mobility),`${definition.id}/${mobility}`);}}
});

test('connectivity detects changed ford rules, geometry, terrain buffers and topology versions',()=>{
 const world={mapId:'jade-valley',layoutRevision:18,topologyVersion:1,minX:0,minZ:110,cols:3,rows:1,cellSize:4,terrain:[TERRAIN.WATER,TERRAIN.BRIDGE,TERRAIN.WATER]},cache=new Map(),start={x:2,z:112},goal={x:10,z:112};
 assert.equal(terrainConnected(world,start,goal,'naval',cache),false);let previous=cache.get('naval');world.layoutRevision=3;assert.equal(terrainConnected(world,start,goal,'naval',cache),true);assert.notEqual(cache.get('naval'),previous);
 for(const mutate of [()=>world.terrain=[...world.terrain],()=>world.topologyVersion++,()=>world.minZ=106,()=>world.cellSize=2,()=>{world.cols=1;world.rows=3;}]){previous=cache.get('naval');mutate();terrainConnected(world,start,goal,'naval',cache);assert.notEqual(cache.get('naval'),previous);assert.deepEqual(cache.get('naval').labels,referenceTerrainRegions(world,'naval'));}
});

test('construction and destruction retain geometry-independent storage but discard building-sensitive grids and routes',()=>{
 const sim=new BaseBattle({ai:false}),unit=sim.spawn('tank',0,{x:-50,z:-86}),goal={x:32,z:-82};sim.navigationRoute(unit,goal,sim.navigationObstacles());const first=sim.navigationObstacles(),workspace=first.workspace,pool=workspace.pool,costs=workspace.costs,seen=workspace.seen,closed=workspace.closed,edges=first.edges,regions=first.regions,region=regions.get('ground'),grid=first.grids.get('ground:0.65');
 const site=sim.spawn('factory',0,{x:-180,z:80},{construction:true}),built=sim.navigationObstacles();assert.notEqual(built,first);assert.equal(built.workspace,workspace);assert.equal(built.edges,edges);assert.equal(built.regions,regions);assert.equal(built.grids.size,0);assert.equal(built.routes.size,0);
 sim.navigationRoute(unit,goal,built);assert.notEqual(built.grids.get('ground:0.65'),grid);assert.equal(built.regions.get('ground'),region);assert.equal(workspace.pool,pool);assert.equal(workspace.costs,costs);assert.equal(workspace.seen,seen);assert.equal(workspace.closed,closed);
 sim.damage({team:1},site,100000);const destroyed=sim.navigationObstacles();assert.notEqual(destroyed,built);assert.equal(destroyed.workspace,workspace);assert.equal(destroyed.edges,edges);assert.equal(destroyed.regions,regions);assert.equal(destroyed.grids.size,0);assert.equal(destroyed.routes.size,0);
});

test('retained terrain edges cannot make a new building footprint passable and removal opens it again',()=>{
 const sim=new BaseBattle({mapId:'legacy-frontier',opening:'standard',ai:false});sim.units=[];sim.frontlineSites=[];sim.world={minX:-32,maxX:32,minZ:-32,maxZ:32,cellSize:2,cols:32,rows:32,topologyVersion:1,terrain:Array(1024).fill(TERRAIN.LAND)};
 const unit=sim.spawn('tank',0,{x:-20,z:0}),goal={x:20,z:0},initial=sim.navigationObstacles(),direct=sim.navigationRoute(unit,goal,initial),edges=initial.edges;assert.ok(direct.every(point=>point.z===0));
 const site=sim.spawn('factory',0,{x:0,z:0},{construction:true}),blocked=sim.navigationObstacles(),detour=sim.navigationRoute(unit,goal,blocked);assert.equal(blocked.edges,edges);assert.ok(detour.length>0);assert.ok(detour.every(point=>Math.hypot(point.x,point.z)>ENTITIES.factory.radius+.65));sim.navigationRoute({...unit,x:0,z:0},goal,blocked);assert.equal(blocked.grids.get('ground:0.65').values[blocked.workspace.index(0,0)],2);
 sim.damage({team:1},site,100000);const opened=sim.navigationObstacles();assert.deepEqual(sim.navigationRoute(unit,goal,opened),direct);assert.equal(opened.edges,edges);assert.equal(opened.grids.get('ground:0.65').values[opened.workspace.index(0,0)],1);
});

test('terrain changes invalidate shared geometry, while changed bounds replace the search workspace',()=>{
 const sim=new BaseBattle({ai:false}),unit=sim.spawn('tank',0,{x:-50,z:-86}),goal={x:32,z:-82};sim.navigationRoute(unit,goal,sim.navigationObstacles());const first=sim.navigationObstacles();sim.world.topologyVersion++;
 const topology=sim.navigationObstacles();assert.notEqual(topology,first);assert.equal(topology.workspace,first.workspace);assert.notEqual(topology.edges,first.edges);assert.notEqual(topology.regions,first.regions);assert.equal(topology.grids.size,0);sim.navigationRoute(unit,goal,topology);
 sim.world.terrain=[...sim.world.terrain];const buffer=sim.navigationObstacles();assert.notEqual(buffer,topology);assert.equal(buffer.workspace,first.workspace);assert.notEqual(buffer.edges,topology.edges);assert.notEqual(buffer.regions,topology.regions);
 sim.world.maxX+=2;sim.time+=.05;const bounds=sim.navigationObstacles();assert.equal(bounds.workspace,undefined);sim.navigationRoute(unit,goal,bounds);assert.notEqual(bounds.workspace,first.workspace);
 const workspace=createNavigationWorkspace({minX:-8,maxX:8,minZ:-8,maxZ:8},1.5);assert.equal(workspace.matches({minX:-8,maxX:8,minZ:-8,maxZ:8},1.5),true);assert.equal(workspace.matches({minX:-8,maxX:8,minZ:-8,maxZ:8}),false);
});

test('restored cold caches and retained live caches agree through repeated construction and terrain updates',()=>{
 const live=new BaseBattle({ai:false}),home=live.spawnLocations[0],units=[];for(let index=0;index<20;index++)units.push(live.spawn('tank',0,live.project('tank',{x:home.x-8+(index%5)*2,z:home.z+12+Math.floor(index/5)*2})));
 executeCommand(live,{type:'move',payload:{ids:units.map(unit=>unit.id),point:{x:180,z:130}}},0);live.tick(.05);const restored=deserializeBattle(serializeBattle(live));assert.equal(restored.navigationCache,undefined);
 for(let tick=0;tick<80;tick++){
  if(tick%10===0)for(const sim of [live,restored])sim.spawn('factory',0,{x:-240+(tick/10)*10,z:180},{construction:true});
  if(tick===40)for(const sim of [live,restored])sim.world.topologyVersion++;
  live.tick(.05);restored.tick(.05);
 }
 assert.deepEqual(serializeBattle(live),serializeBattle(restored));assert.equal(serializeBattle(live).state.navigationCache,undefined);
});
