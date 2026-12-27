import test from 'node:test';
import assert from 'node:assert/strict';
import {BaseBattle} from '../src/rts/base-battle.js';
import {ENTITIES} from '../src/rts/definitions.js';
import {terrainLineClear,terrainPassable,shorePoint,mapPlayerLimit} from '../src/rts/maps.js';
import {createFourContinentsWorld,sampleFourContinentsGrid,unpackFourContinentsGrid} from '../src/rts/four-continents.js';
import {sameArchipelagoRegion} from '../src/rts/archipelago-navigation.js';
import {islandBeaches,nearestShore,shipyardSites} from '../src/rts/archipelago-shores.js';
import {clearRoute} from '../src/rts/navigation.js';
import {mapSummary} from '../src/rts/map-picker.js';
import {terrainRectangles} from '../src/rts/terrain-grid.js';
import {serializeBattle,deserializeBattle,snapshotForTeam} from '../src/rts/serialization.js';
import {rebuildSpatial,updateVisibility,visibilityAt,SpatialIndex} from '../src/rts/visibility.js';
import {tickFrontlineSites,FRONTLINE_RULES} from '../src/rts/frontline-sites.js';
import {createRoomEngine} from '../src/rts/room-engine.js';

const mapId='four-continents',battle=(opts={})=>new BaseBattle({mapId,ai:false,playerCount:4,...opts});
const unit=(sim,kind,team=0)=>sim.units.find(u=>u.team===team&&u.kind===kind);
const pos=({x,z})=>({x,z});
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const advance=(s,n,dt=.05)=>{for(let k=0;k<n;k++)s.tick(dt);};

test('baked grid matches the source terrain and heights byte for byte and is private to each match',()=>{
 assert.deepEqual(unpackFourContinentsGrid(),sampleFourContinentsGrid());
 const a=createFourContinentsWorld(4),b=createFourContinentsWorld(4);
 assert.notEqual(a.terrain,b.terrain);assert.notEqual(a.elevation,b.elevation);
 assert.notEqual(a.spawnLocations[0],b.spawnLocations[0]);
 a.terrain.fill(0);a.elevation.fill(2);a.oil[0].x+=100;
 const c=createFourContinentsWorld(4);
 assert.deepEqual(c.terrain,b.terrain);assert.deepEqual(c.elevation,b.elevation);assert.deepEqual(c.oil,b.oil);
});

test('classic and encounter have independent previews with exact terrain, resources and seat limits',()=>{
 for(const [deployment,limit] of [['classic',16],['encounter',4]]){
  assert.equal(mapPlayerLimit(mapId,deployment),limit);
  for(const n of [2,3,4,8,16,17,32]){
   const {world,preview}=mapSummary(mapId,n,deployment);
   assert.equal(world.deployment,deployment);assert.equal(world.spawnLocations.length,Math.min(n,limit));
   assert.equal(preview.match(/data-spawn=/g).length,Math.min(n,limit));
   assert.equal(preview.match(/data-oil=/g).length,world.oil.length);
   assert.ok(preview.match(/data-terrain=/g).length<=5);
   for(const {minX,minZ,maxX,maxZ} of terrainRectangles(world)){
    assert.ok(preview.includes('M'+minX+' '+minZ+'H'+maxX+'V'+maxZ+'H'+minX+'Z'));
   }
   if(n>limit)assert.throws(()=>battle({playerCount:n,deployment}),/最多支持/);
   else assert.equal(battle({playerCount:n,deployment}).teams.length,n);
  }
 }
 assert.equal(mapPlayerLimit('jade-valley'),32);
 const a=mapSummary(mapId,2).world,b=mapSummary(mapId,2,'encounter').world;
 assert.ok(distance(...a.spawnLocations)>2000);assert.ok(distance(...b.spawnLocations)<750);
 assert.equal(b.spawnLocations[0].continent,'NE');assert.equal(b.spawnLocations[1].continent,'SE');
});

test('room creation, switching limits and filtered start snapshots use the same deployment',async t=>{
 const engine=createRoomEngine();t.after(()=>engine.close());
 const post=(path,body)=>engine.handle({method:'POST'},{reply:(_code,data)=>data},new URL('/api/rts/rooms'+path,'http://localhost'),body);
 await assert.rejects(post('',{mapId,maxPlayers:17}),/2—16/);
 await assert.rejects(post('',{mapId,deployment:'encounter',aiCount:4}),/2—4/);
 await assert.rejects(post('',{mapId:'jade-valley',deployment:'encounter'}),/布局/);
 const a=await post('',{mapId,aiCount:1});assert.equal(a.room.maxPlayers,16);
 const b=await post('',{mapId:'jade-valley',maxPlayers:32,aiCount:4});
 const call=(action,settings={})=>post('/'+b.room.id+'/'+action,{token:b.token,...settings});
 const classic=await call('configure',{mapId});assert.equal(classic.room.maxPlayers,16);
 await assert.rejects(call('configure',{deployment:'encounter'}),/最多支持 4/);
 assert.equal(engine.rooms.get(b.room.id).deployment,'classic');
 assert.equal((await call('configure',{mapId:'jade-valley'})).room.maxPlayers,32);
 const quick=await call('configure',{mapId,deployment:'encounter',aiCount:3});
 assert.equal(quick.room.maxPlayers,4);assert.equal(quick.room.deployment,'encounter');
 const launched=await call('start'),view=deserializeBattle(launched.snapshot);
 assert.equal(view.playerCount,4);assert.equal(view.world.deployment,'encounter');
 assert.deepEqual(view.spawnLocations,mapSummary(mapId,4,'encounter').world.spawnLocations);
 assert.ok(!view.aiState);assert.equal(view.frontlineSites.length,8);
});

test('all twelve cross-continent routes start and the entire corridor clears shores and buildings',()=>{
 const sim=battle(),nav=sim.navigationObstacles();
 for(const i of sim.teams)for(const j of sim.teams)if(i!==j){
  const tank=unit(sim,'tank',i),p=pos(tank),home=sim.spawnLocations[j],goal={x:home.x,z:home.z+60};
  assert.ok(sim.order([tank.id],goal,i).ok);
  const path=sim.navigationRoute(tank,goal,nav);
  assert.deepEqual(path.at(-1),goal);
  // Independent coarse-grid reference lengths, rounded up per direction.
  // Keep the bridge on the correct side of the bay, even in reverse.
  const maxMetres=[[0,3500,2250,2050],[3500,0,1450,5550],[2200,1600,0,4250],[2000,5600,4250,0]];
  let prev=p,metres=0;
  for(const q of path){
   metres+=distance(prev,q);
   assert.ok(terrainLineClear(sim.world,prev,q,'ground',sim.navigationClearance('tank')));
   assert.ok(clearRoute(prev,q,nav.obstacles,.65));prev=q;
  }
  assert.ok(metres<=maxMetres[i][j],`${i+1} to ${j+1}: ${metres} metres`);
  sim.tick(.05);assert.ok(distance(p,tank)>.18);
  sim.stop([tank.id],i);Object.assign(tank,p);
 }
 assert.ok(nav.cacheHits>=12);
});

test('sixty destinations share corridors and wait for planning slots without losing orders, including across a save',()=>{
 const sim=battle(),a=sim.spawnLocations[0],b=sim.spawnLocations[2],goal={x:b.x,z:b.z+60};
 const tanks=Array.from({length:60},(_,i)=>sim.spawn('tank',0,{x:a.x-6+i%4*4,z:a.z-12-Math.floor(i/4)*4}));
 const initial=tanks.map(pos);
 assert.equal(sim.order(tanks.map(u=>u.id),goal,0).count,60);
 sim.tick(.05);const nav=sim.navigationObstacles();
 assert.equal(nav.plans,16);assert.ok(nav.corridorHits>0);
 assert.equal(tanks.filter(u=>u.route?.length).length,nav.plans);
 const saved=deserializeBattle(serializeBattle(sim));
 advance(sim,9);advance(saved,9);
 assert.deepEqual(saved.units,sim.units);
 assert.ok(tanks.every((u,i)=>distance(u,initial[i])>.1&&u.orderQueue.length===1));
 assert.ok(nav.corridorSearches<30);
});

test('all sixteen players get routes on the first tick even when every army marches at once',()=>{
 const s=battle({playerCount:16});
 const groups=s.spawnLocations.map((p,i)=>{
  const group=Array.from({length:12},(_,j)=>s.spawn('tank',i,{x:p.x-12+j%4*4,z:p.z-12-Math.floor(j/4)*4}));
  const other=s.spawnLocations[(i+2)%16];
  assert.equal(s.order(group.map(u=>u.id),{x:other.x,z:other.z+50},i).count,12);
  return group;
 });
 s.tick(.05);
 assert.ok(groups.every(g=>g.some(u=>u.moving)));assert.equal(s.navigationObstacles().plans,64);
 advance(s,3);assert.ok(groups.every(g=>g.every(u=>u.moving)));
});

test('terrain disconnection rejects a whole order, and mixed groups still dispatch eligible units',()=>{
 const sim=battle(),tank=unit(sim,'tank'),island=islandBeaches[0].land;
 assert.equal(sim.order([tank.id],island).ok,false);assert.equal(tank.goal,null);
 assert.equal(sim.attackMove([tank.id],island).ok,false);
 assert.equal(sim.patrol([tank.id],[pos(tank),island]).ok,false);
 const air=sim.spawn('recon_drone',0,tank);
 const command=sim.order([tank.id,air.id],island);
 assert.equal(command.count,1);assert.equal(command.skipped,1);assert.ok(air.goal);assert.equal(tank.goal,null);
});

test('adding a building invalidates only affected legs and a moving column detours cleanly',()=>{
 const sim=battle(),home=sim.spawnLocations[0],p=(x,z)=>({x:home.x+x,z:home.z+z});
 const a=sim.spawn('tank',0,p(-30,-24)),b=sim.spawn('tank',0,p(-30,-42));
 const end=p(30,-24);
 sim.order([a.id],end);sim.order([b.id],p(30,-42));advance(sim,4);
 const unaffected=b.route;assert.ok(a.route&&unaffected);
 sim.spawn('turret',0,p(0,-24),{construction:true});
 const nav=sim.navigationObstacles();assert.equal(a.route,null);assert.equal(b.route,unaffected);
 for(let i=0;i<450&&a.orderQueue.length;i++){
  const previous=pos(a);sim.tick(.05);assert.ok(clearRoute(previous,a,nav.obstacles,.65));
 }
 assert.equal(a.orderQueue.length,0);assert.ok(distance(a,end)<.5);
});

function closeRoad(sim,centre){
 const ring=[];
 for(let i=0;i<14;i++){
  const angle=i*Math.PI/7;
  ring.push(sim.spawn('turret',0,{x:centre.x+7.5*Math.sin(angle),z:centre.z+7.5*Math.cos(angle)}));
 }
 return ring;
}

test('a packed base offers both a factory exit and an accessible attack approach',()=>{
 const s=battle(),h=s.spawnLocations[0],p=(x,z)=>({x:h.x+x,z:h.z+z});
 const f=unit(s,'factory');
 s.spawn('airfield',0,p(-3.5,-6));s.spawn('repair_bay',0,p(3.5,-6));
 const exit=s.spawnPoint(f,'tank');
 assert.ok(exit);
 const recruit=s.spawn('tank',0,exit),opponent=s.spawn('tank',1,p(-35,-30)),nav=s.navigationObstacles();
 const rally=p(120,-30),aim=p(-1.8,-1.8);
 assert.deepEqual(s.navigationRoute(recruit,rally,nav).at(-1),rally);
 const attack=s.navigationRoute(opponent,aim,nav);
 assert.ok(attack.length&&distance(attack.at(-1),aim)<=6);
 for(let i=0;i<attack.length;i++)assert.ok(clearRoute(i?attack[i-1]:opponent,attack[i],nav.obstacles,.65));
});

test('a closed road reports a failed move once and dispatches the next queued order',()=>{
 const s=battle(),h=s.spawnLocations[0],p=(x,z)=>({x:h.x+x,z:h.z+z});
 const u=s.spawn('tank',0,p(-30,-34)),target=p(28,-34),exit=p(-30,-22);
 assert.ok(s.order([u.id],target).ok);
 assert.ok(s.order([u.id],exit,0,{append:true}).ok);
 s.tick(.05);assert.equal(u.orderQueue.length,2);
 closeRoad(s,target);s.tick(.05);
 assert.deepEqual(s.events.filter(e=>e.type==='routeBlocked'),[{type:'routeBlocked',source:u.id,team:0}]);
 assert.deepEqual(u.orderQueue.map(o=>o.point),[exit]);
 for(let step=0;step<80;step++){
  s.tick(.05);assert.ok(!s.events.some(e=>e.type==='routeBlocked'));
 }
 assert.ok(!u.orderQueue.length&&distance(u,exit)<.5);
});

test('a blocked paid construction job waits behind the next job and resumes when the road opens',()=>{
 const s=battle(),p=(x,z)=>({x:s.spawnLocations[0].x+x,z:s.spawnLocations[0].z+z});
 const workers=s.units.filter(u=>u.kind==='builder'&&u.team===0);
 workers[1].hp=0;
 const first=s.build('turret',p(28,-34)),next=s.build('turret',p(8,-14));
 assert.ok(first.ok&&next.ok);
 const a=first.unit,b=next.unit,spent=s.spent[0];
 assert.match(s.constructionStatus(b).label,/等待/);
 s.tick(.05);assert.match(s.constructionStatus(a).label,/前往/);
 const ring=closeRoad(s,a);
 s.tick(.05);assert.deepEqual(workers[0].buildJobs,[b.id,a.id]);
 advance(s,310);
 assert.equal(b.buildRemaining,0);assert.equal(a.buildRemaining,ENTITIES.turret.buildTime);
 assert.match(s.constructionStatus(a).label,/受阻/);
 for(const u of ring)u.hp=0;
 advance(s,410);
 assert.equal(a.buildRemaining,0);assert.equal(s.spent[0],spent);
 assert.deepEqual(workers[0].buildJobs,[]);
});

test('the nearest expansion is distinct, buildable and on a similar clock at every seat',()=>{
 for(const [playerCount,deployment] of [[16,'classic'],[4,'encounter']]){
  const s=battle({playerCount,deployment}),fields=s.oil.filter(o=>o.tier==='expansion');
  const chosen=s.spawnLocations.map(h=>[...fields].sort((a,b)=>distance(a,h)-distance(b,h))[0]);
  assert.equal(new Set(chosen).size,playerCount);
  const sites=chosen.map((p,i)=>{const b=s.build('extractor',p,i);assert.ok(b.ok,b.reason);return b.unit;});
  const times=[];
  for(let i=0;i<650&&times.filter(Boolean).length<playerCount;i++){
   s.tick(.1);sites.forEach((site,j)=>{if(!site.buildRemaining)times[j]??=s.time;});
  }
  assert.equal(times.filter(Boolean).length,playerCount);assert.ok(Math.max(...times)-Math.min(...times)<=10);
 }
});

test('every seat can concurrently build its own port, embark and reach both neutral islands by water',()=>{
 for(const [playerCount,deployment] of [[16,'classic'],[4,'encounter']]){
  const s=battle({playerCount,deployment}),w=s.world;
  const yards=s.teams.map(i=>shipyardSites(s,i,s.spawnLocations[i]).find(p=>s.placement('shipyard',p,i).ok));
  assert.equal(new Set(yards).size,playerCount);
  const sites=yards.map((p,i)=>{
   assert.ok(p&&shorePoint(w,p,12));const result=s.build('shipyard',p,i);assert.ok(result.ok,result.reason);
   const {land,sea}=nearestShore(p),launch=s.spawnPoint(result.unit,'landing_craft');
   assert.ok(launch&&sameArchipelagoRegion(w,launch,sea,'naval'));
   assert.ok(distance(sea,land)<=7&&terrainPassable(w,land,'ground',.65));
   assert.ok(sameArchipelagoRegion(w,s.spawnLocations[i],land,'ground'));
   for(const beach of islandBeaches.slice(0,2)){
    assert.ok(sameArchipelagoRegion(w,sea,beach.sea,'naval'));
    assert.ok(distance(beach.sea,beach.land)<=7);
   }
   return result.unit;
  });
  advance(s,1250,.1);
  assert.ok(sites.every(u=>!u.buildRemaining));
 }
});

test('stationary ground forces capture, scout and repair at the crossing without passive income or fog leaks',()=>{
 const s=battle(),station=s.frontlineSites[0],income=s.income(0),tank=unit(s,'tank');
 Object.assign(tank,{x:station.x+5,z:station.z,moving:false,hp:100});
 for(let i=0;i<120;i++)tickFrontlineSites(s,.1);
 assert.equal(station.owner,0);assert.equal(s.income(0),income);
 rebuildSpatial(s);updateVisibility(s);
 assert.equal(visibilityAt(s,0,{x:station.x-30,z:station.z}),2);
 const enemy=snapshotForTeam(s,1).state.frontlineSites[0];assert.equal(enemy.owner,null);assert.equal(enemy.known,false);
 const hp=tank.hp;tank.lastHitAt=s.time;tickFrontlineSites(s,.1);assert.equal(tank.hp,hp);
 s.time+=FRONTLINE_RULES.combatDelay;tickFrontlineSites(s,.1);assert.ok(tank.hp>hp);
 const enemyUnit=unit(s,'tank',1);Object.assign(enemyUnit,{x:station.x-5,z:station.z});
 const contestedHp=tank.hp;tickFrontlineSites(s,.1);assert.ok(station.contested);assert.equal(tank.hp,contestedHp);
});

test('a full set of eight paired stations is required in current saves',()=>{
 const s=battle();
 for(const mutate of [a=>a.pop(),a=>a.reverse(),a=>a[1].x++,a=>a[2].name='invalid']){
  const record=serializeBattle(s);
  mutate(record.state.frontlineSites);
  assert.throws(()=>deserializeBattle(record),/据点/);
 }
});

test('reusing spatial buckets tracks ordering, state, reference identity and movement within a cell',()=>{
 const a={id:1,x:1,z:1,hp:1,team:0},b={...a,id:2},grid=new SpatialIndex([a,b]);
 const check=units=>{
  grid.rebuild(units);
  const fresh=new SpatialIndex(units);
  for(const excluded of [0,1,undefined])assert.deepEqual(grid.query(a,2,excluded),fresh.query(a,2,excluded));
  assert.deepEqual(grid.byId,fresh.byId);assert.deepEqual(grid.teamMasks,fresh.teamMasks);
 };
 b.x=7;check([a,b]);assert.deepEqual(grid.query(a,2),[a]);
 b.x=1;b.team=1;check([a,b]);check([b,a]);
 b.embarkedIn=8;check([a,b]);b.embarkedIn=null;a.hp=0;check([a,b]);
 const replacement={...b};check([replacement]);assert.equal(grid.byId.get(2),replacement);
 replacement.id=10;check([replacement]);assert.equal(grid.byId.get(10),replacement);
 check([]);
});

test('coarse sensor rejection agrees with the ordered cell scan across borders, team 32 and irregular team IDs',()=>{
 const units=Array.from({length:144},(_,i)=>({
  id:i+1,x:(i%12-6)*64+(i%2?-.1:.1),z:(Math.floor(i/12)-6)*64+(i%3?-1:1),
  team:[31,1,0,1,31,1,undefined,38][i%8],hp:1
 }));
 const index=new SpatialIndex(units),exact=new SpatialIndex(units);exact.sectors.clear();
 assert.ok(index.sectors.size);
 for(const u of units)for(const team of [31,1,0])for(const radius of [12,31.9,64,94,192]){
  const ids=grid=>grid.query(u,radius,team,u.id%51).map(v=>v.id);
  assert.deepEqual(ids(index),ids(exact));
 }
 for(const u of units)u.team=31;
 index.rebuild(units);
 assert.deepEqual(index.query(units[0],80,31),[]);
 units[0].team=0;index.rebuild(units);
 assert.deepEqual(index.query(units[0],80,31),[units[0]]);
});

test('spatial storage depends on current occupancy, not distance travelled',()=>{
 const u={x:0,z:0,id:1,hp:100,team:0},index=new SpatialIndex([u]);
 for(let i=0;i<6000;i++){u.x+=8;index.rebuild([u]);}
 assert.equal(index.cells.size,1);assert.equal(index.pool.length,0);assert.deepEqual(index.query(u,1),[u]);
});
