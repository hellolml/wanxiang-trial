import test from 'node:test';
import assert from 'node:assert/strict';
import {BaseBattle} from '../src/rts/base-battle.js';
import {TERRAIN,terrainPassable,terrainLineClear} from '../src/rts/maps.js';
import {ENTITIES} from '../src/rts/definitions.js';

function cornerWorld(fill=TERRAIN.LAND,blocked=TERRAIN.ROCK){const world={mapId:'jade-plains',topologyVersion:1,minX:-16,maxX:16,minZ:-16,maxZ:16,cellSize:4,cols:8,rows:8,terrain:Array(64).fill(fill),spawnLocations:[],oil:[],nodes:[]};world.terrain[3*8+4]=blocked;return world;}
// The route passes 0.6m from a tile corner, but the old four samples miss the
// brief collision. A 0.35m centre trace also incorrectly permits a 0.65m unit.
const q={x:-.6/Math.sqrt(2),z:.6/Math.sqrt(2)},a={x:q.x-2.025/Math.sqrt(2),z:q.z-2.025/Math.sqrt(2)},b={x:q.x+3.375/Math.sqrt(2),z:q.z+3.375/Math.sqrt(2)};

test('swept unit radius rejects brief corner grazing between old line samples',()=>{
 const world=cornerWorld();assert.equal(terrainLineClear(world,a,b,'ground',.35),true);for(let i=0;i<=4;i++)assert.equal(terrainPassable(world,{x:a.x+(b.x-a.x)*i/4,z:a.z+(b.z-a.z)*i/4},'ground',.65),true);
 assert.equal(terrainLineClear(world,a,b,'ground',.65),false,'a full-size unit must not clip the corner between samples');assert.equal(terrainPassable(world,q,'ground',.65),false);assert.equal(terrainPassable(world,q,'ground',.35),true);
});

test('ground, hover and naval orders use their full clearance from projection through waypoints and movement',()=>{
 for(const [kind,mobility,fill,blocked]of [['tank','ground',TERRAIN.LAND,TERRAIN.ROCK],['hover','hover',TERRAIN.LAND,TERRAIN.LAVA],['patrol','naval',TERRAIN.WATER,TERRAIN.LAND]]){
  const sim=new BaseBattle({ai:false});sim.world=cornerWorld(fill,blocked);sim.bounds=sim.world;sim.units=[];const unit=sim.spawn(kind,0,a),clearance=sim.navigationClearance(kind),goal=sim.project(kind,b),path=sim.navigationRoute(unit,goal,sim.navigationObstacles());
  assert.ok(path.length>0);for(let i=1;i<path.length;i++)assert.ok(terrainLineClear(sim.world,path[i-1],path[i],mobility,clearance));
  const projected=sim.project(kind,q);assert.ok(sim.isAccessible(kind,projected),'an order on a shoreline must project to a fully valid footprint');
  for(let i=0;i<200&&Math.hypot(unit.x-goal.x,unit.z-goal.z)>.25;i++){const previous={x:unit.x,z:unit.z};sim.time+=.05;sim.move(unit,goal,.05);assert.ok(sim.isAccessible(kind,unit),`${kind}: movement clipped a tile corner`);assert.ok(Math.hypot(unit.x-previous.x,unit.z-previous.z)<=ENTITIES[kind].speed*.05+1e-8,'route following must not teleport');}
  assert.ok(Math.hypot(unit.x-goal.x,unit.z-goal.z)<.3,`${kind}: route did not arrive`);
 }
});

test('real opposing AI armies retain legal footprints at canyon and river-bridge corners',()=>{
 for(const mapId of ['red-canyon','river-crossing']){const sim=new BaseBattle({mapId,opening:'standard',ai:true,aiTeams:[0,1],fogEnabled:true});let shots=0,maxTravel=0;
  while(sim.time<300&&!sim.result){sim.tick(.1);shots+=sim.events.filter(e=>e.type==='shot').length;for(const unit of sim.units.filter(u=>u.hp>0&&!u.embarkedIn)){assert.ok(sim.isAccessible(unit.kind,unit),`${mapId} ${unit.kind} ${unit.id} at t=${sim.time}: ${unit.x},${unit.z}`);if(!ENTITIES[unit.kind].structure)maxTravel=Math.max(maxTravel,Math.hypot(unit.x-sim.spawnLocations[unit.team].x,unit.z-sim.spawnLocations[unit.team].z));}}
  assert.ok(shots>100,'must exercise an actual opposing battle');assert.ok(maxTravel>100,'must exercise cross-map marching, not stationary mocks');
 }
});
