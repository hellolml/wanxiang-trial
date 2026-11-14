import test from 'node:test';
import assert from 'node:assert/strict';
import {BaseBattle,executeCommand} from '../src/rts/base-battle.js';
import {ENTITIES,statsFor} from '../src/rts/definitions.js';
import {handleTacticalTask} from '../src/rts/tactical-systems.js';
import {serializeBattle,deserializeBattle,snapshotForTeam} from '../src/rts/serialization.js';
import {dist} from '../src/units/combat.js';

const fresh=()=>new BaseBattle({mapId:'legacy-frontier',ai:false,opening:'standard'});
function reach(sim,unit,goal,obstacle,seconds=15){
 let closest=Infinity;for(let i=0;i<seconds/.05&&dist(unit,goal)>.3;i++){
  const old={x:unit.x,z:unit.z};sim.time+=.05;sim.move(unit,goal,.05);
  assert.ok(dist(old,unit)<=statsFor(unit).speed*.05+1e-8,'navigation must never teleport');
  if(obstacle)closest=Math.min(closest,dist(unit,obstacle));
 }
 assert.ok(dist(unit,goal)<.4,`failed to reach destination from ${unit.x},${unit.z}`);
 if(obstacle)assert.ok(closest>=ENTITIES[obstacle.kind].radius+.5,'route crossed a building footprint');
}

test('ground and hover movement share static obstacle data and route around unfinished construction',()=>{
 const s=fresh(),site=s.spawn('factory',0,{x:0,z:0},{construction:true}),a=s.spawn('tank',0,{x:-10,z:0}),b=s.spawn('hover',0,{x:-10,z:6});
 const cache=s.navigationObstacles();s.move(a,{x:10,z:0},.05);s.move(b,{x:10,z:6},.05);assert.equal(s.navigationObstacles(),cache);assert.ok(cache.obstacles.some(o=>o.id===site.id));
 reach(s,a,{x:10,z:0},site);const before=s.navigationObstacles();site.buildRemaining=0;s.time+=.05;assert.equal(s.navigationObstacles(),before,'finishing a site does not change its occupied geometry');
});

test('new construction invalidates an existing route and lethal damage immediately removes its obstacle',()=>{
 const s=fresh(),u=s.spawn('tank',0,{x:-10,z:0}),goal={x:10,z:0};s.move(u,goal,.05);const empty=s.navigationObstacles(),site=s.spawn('factory',0,{x:0,z:0},{construction:true});
 assert.notEqual(s.navigationObstacles(),empty);reach(s,u,goal,site);s.damage({team:1},site,100000);assert.equal(site.hp,0);assert.ok(!s.navigationObstacles().obstacles.some(o=>o.id===site.id));
 u.x=-10;u.z=0;reach(s,u,goal);assert.ok(Math.abs(u.z)<1e-10,'dead buildings must not force a detour');
});

test('same-tick deployment and reclamation invalidate building geometry without relying on another tick',()=>{
 const s=fresh(),vehicle=s.spawn('base_vehicle',0,{x:0,z:0});assert.equal(executeCommand(s,{type:'deploy',payload:{id:vehicle.id}},0).ok,true);
 const before=s.navigationObstacles();handleTacticalTask(s,vehicle,vehicle.deployJob.total+.01);assert.equal(vehicle.kind,'forward_command');const deployed=s.navigationObstacles();assert.notEqual(deployed,before);assert.ok(deployed.obstacles.some(o=>o.id===vehicle.id));
 const builder=s.spawn('builder',0,{x:4,z:0});assert.equal(executeCommand(s,{type:'reclaim',payload:{id:builder.id,targetId:vehicle.id}},0).ok,true);s.navigationObstacles();handleTacticalTask(s,builder,builder.reclaimJob.total+.01);assert.equal(vehicle.hp,0);assert.ok(!s.navigationObstacles().obstacles.some(o=>o.id===vehicle.id));
});

test('failed A* requests are reused until a real wall changes, then the unit can cross the opened gap',()=>{
 const s=fresh(),wall=[];for(const z of [-8,-3,2,7,12,17,22,26])wall.push(s.spawn('factory',0,{x:0,z}));const u=s.spawn('tank',0,{x:-10,z:2}),goal={x:10,z:2};
 for(let i=0;i<12;i++){s.time+=.05;s.move(u,goal,.05);}
 const blocked=s.navigationObstacles();assert.equal(blocked.searches,1);assert.equal(blocked.cacheHits,11);assert.equal(u.x,-10);assert.equal(u.z,2);
 s.damage({team:1},wall[2],100000);reach(s,u,goal);assert.notEqual(s.navigationObstacles(),blocked);
});

test('a changed or removed structure refreshes topology on the next simulation tick',()=>{
 const s=fresh(),site=s.spawn('factory',0,{x:0,z:0}),before=s.navigationObstacles();site.x=4;s.tick(.05);const moved=s.navigationObstacles();assert.notEqual(moved,before);assert.equal(moved.obstacles.find(o=>o.id===site.id).x,4);site.hp=0;s.tick(.05);assert.ok(!s.navigationObstacles().obstacles.some(o=>o.id===site.id));
});

test('navigation caches contain copied geometry and never enter save files or network snapshots',()=>{
 const s=fresh(),site=s.spawn('factory',0,{x:0,z:0}),u=s.spawn('tank',0,{x:-10,z:0});s.move(u,{x:10,z:0},.05);const geometry=s.navigationObstacles().obstacles.find(o=>o.id===site.id);assert.deepEqual(Object.keys(geometry).sort(),['id','radius','x','z']);assert.notEqual(geometry,site);
 for(const data of [serializeBattle(s),snapshotForTeam(s,0)]){assert.equal(data.state.navigationCache,undefined);const restored=deserializeBattle(data);assert.equal(restored.navigationCache,undefined);assert.ok(restored.navigationObstacles().obstacles.length);}
 const stale=serializeBattle(s);stale.state.navigationCache={valid:true,time:s.time,unitCount:s.units.length,obstacles:[]};assert.equal(deserializeBattle(stale).navigationCache,undefined,'imported caches must never override authoritative geometry');
 const copy=deserializeBattle(serializeBattle(s));for(let i=0;i<20;i++){s.tick(.05);copy.tick(.05);}assert.deepEqual(serializeBattle(copy),serializeBattle(s),'restoring mid-route must preserve deterministic continuation');
});

test('walkability grids are shared per movement domain and replaced after topology or world changes',()=>{
 const s=fresh(),site=s.spawn('factory',0,{x:0,z:0}),u=s.spawn('tank',0,{x:-10,z:0}),hover=s.spawn('hover',0,{x:-10,z:0}),goal={x:10,z:0};
 s.move(u,goal,.05);const cache=s.navigationObstacles(),ground=cache.grids.get('ground');assert.ok(ground.size>0);
 s.move(hover,goal,.05);assert.notEqual(cache.grids.get('hover'),ground,'coast access differs between mobility types');
 s.time+=.05;assert.equal(s.navigationObstacles().grids.get('ground'),ground);
 s.world.coastZ+=1;s.time+=.05;const coast=s.navigationObstacles();assert.notEqual(coast,cache);assert.equal(coast.grids.size,0);
 s.navigationRoute(u,goal,coast);assert.ok(coast.grids.get('ground').size>0);s.damage({team:1},site,100000);assert.equal(s.navigationObstacles().grids.size,0);
});
