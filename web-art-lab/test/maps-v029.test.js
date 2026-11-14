import test from 'node:test';
import assert from 'node:assert/strict';
import {terrainElevation} from '../src/rts/terrain-elevation.js';
import {MAPS,DEFAULT_MAP_ID,createMapWorld,terrainAt,terrainPassable,shorePoint,terrainLineClear,buildableGround,terrainNear} from '../src/rts/maps.js';
import {SimulationWorkerRuntime} from '../src/rts/simulation-worker-runtime.js';
import {BaseBattle,executeCommand} from '../src/rts/base-battle.js';
import {ENTITIES} from '../src/rts/definitions.js';
import {serializeBattle,deserializeBattle,snapshotForTeam} from '../src/rts/serialization.js';
import {WorkerViewEncoder,WorkerViewDecoder} from '../src/rts/worker-view.js';
import {isVisibleTo,visibilityAt,updateVisibility} from '../src/rts/visibility.js';
import {createRTSServer} from '../server/rts-server.js';
const CLASSIC_MAPS=MAPS.filter(map=>!map.generation);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

test('six large terrain layouts are distinct, 2-D and fair for every 2–32 player count',()=>{
 const hashes=new Set();
 for(const map of CLASSIC_MAPS){
  const world=createMapWorld(map.id,2);assert.ok(world.maxX-world.minX>=224);assert.ok(world.maxZ-world.minZ>=192);hashes.add(JSON.stringify(world.terrain));
  for(const n of Array.from({length:31},(_,i)=>i+2)){
   const s=new BaseBattle({mapId:map.id,playerCount:n,ai:false});assert.ok(new Set(s.spawnLocations.map(p=>p.z)).size>1);assert.equal(s.spawnLocations.length,n);for(const oil of s.oil){assert.ok(buildableGround(s.world,oil,ENTITIES.extractor.radius+.4),`${map.id} oil must accept extractor footprint`);if(oil.contested)assert.equal(terrainNear(s.world,oil,'bridge',10),false);}
   for(const team of s.teams){const home=s.spawnLocations[team];assert.equal(distance(home,s.oil[team]),12);assert.equal(distance(home,s.oil[n+team]),Math.hypot(14,12));assert.equal(s.nodes[team].amount,2400);assert.ok(s.placement('extractor',s.oil[n+team],team).ok);assert.equal(s.income(team),10);for(const unit of s.units.filter(u=>u.team===team))assert.ok(s.isAccessible(unit.kind,unit),`${map.id}/${n}/${unit.kind}`);}
   for(let a=0;a<n;a++)for(let b=a+1;b<n;b++)assert.ok(distance(s.spawnLocations[a],s.spawnLocations[b])>=48);
  }
 }
 assert.equal(hashes.size,6);assert.equal(new BaseBattle({ai:false}).mapId,DEFAULT_MAP_ID);
});

test('ground routes cross every map end to end without crossing water, lava or rocks',()=>{
 for(const map of CLASSIC_MAPS){
  const sim=new BaseBattle({mapId:map.id,ai:false});const tank=sim.units.find(u=>u.kind==='tank'&&u.team===0),end=sim.spawnLocations[1],path=sim.navigationRoute(tank,end,sim.navigationObstacles());
  assert.ok(path.length>30,map.id);assert.ok(distance(path.at(-1),end)<8);
  for(let i=1;i<path.length;i++)assert.ok(terrainLineClear(sim.world,path[i-1],path[i],'ground',.35),`${map.id}: illegal ground shortcut`);
  const before=distance(tank,end);sim.order([tank.id],end);for(let i=0;i<300;i++){sim.tick(.05);assert.ok(sim.isAccessible(tank.kind,tank),`${map.id}: movement left land`);}assert.ok(distance(tank,end)<before-10,`${map.id}: unit did not move`);
  for(let row=0;row<sim.world.rows;row++)for(let col=0;col<sim.world.cols;col++){const p={x:sim.world.minX+(col+.5)*4,z:sim.world.minZ+(row+.5)*4},t=terrainAt(sim.world,p);if(['water','rock','lava'].includes(t))assert.equal(terrainPassable(sim.world,p,'ground'),false);if(['land','rock','lava'].includes(t))assert.equal(terrainPassable(sim.world,p,'naval'),false);}
 }
});

test('32-player maps keep a connected land network and reachable equal starting oil',()=>{
 for(const map of CLASSIC_MAPS){const s=new BaseBattle({mapId:map.id,playerCount:32,ai:false}),w=s.world,start=w.spawnLocations[0],seen=new Set(),queue=[{x:Math.floor((start.x-w.minX)/4),z:Math.floor((start.z-w.minZ)/4)}];
  while(queue.length){const p=queue.pop(),key=p.z*w.cols+p.x;if(seen.has(key)||p.x<0||p.z<0||p.x>=w.cols||p.z>=w.rows)continue;const at={x:w.minX+(p.x+.5)*4,z:w.minZ+(p.z+.5)*4};if(!terrainPassable(w,at,'ground'))continue;seen.add(key);queue.push({x:p.x+1,z:p.z},{x:p.x-1,z:p.z},{x:p.x,z:p.z+1},{x:p.x,z:p.z-1});}
  for(const p of [...s.spawnLocations,...s.oil.filter(p=>p.homeTeam!==undefined)])assert.ok(seen.has(Math.floor((p.z-w.minZ)/4)*w.cols+Math.floor((p.x-w.minX)/4)),`${map.id} disconnected start/resource`);
 }
});

test('naval deployment searches the actual shore and cannot sail over islands',()=>{
 const s=new BaseBattle({mapId:'azure-islands',ai:false}),w=s.world;s.wallet[0]=100000;
 let dock=null;for(let z=w.minZ+6;z<w.maxZ-6&&!dock;z+=2)for(let x=w.minX+6;x<w.maxX-6&&!dock;x+=2){const p={x,z};if(!terrainPassable(w,p,'ground',3.5)||terrainAt(w,p)==='bridge'||!shorePoint(w,p,12))continue;const anchor=s.spawn('forward_command',0,{x:x+8,z});if(s.placement('shipyard',p).ok)dock=s.build('shipyard',p).unit;else anchor.hp=0;}
 assert.ok(dock,'map must have buildable shore');dock.buildRemaining=0;const point=s.spawnPoint(dock,'patrol');assert.ok(point);assert.ok(s.isAccessible('patrol',point));assert.ok(distance(point,dock)<25);
 const ship=s.spawn('patrol',0,point),target={x:w.minX+2,z:w.minZ+2},route=s.navigationRoute(ship,target,s.navigationObstacles());assert.ok(route.length>0);for(let i=1;i<route.length;i++)assert.ok(terrainLineClear(w,route[i-1],route[i],'naval',.35));
});

test('new topology/fog survive saves and worker keyframes; legacy coast is preserved without migration',()=>{
 for(const fogEnabled of [true,false]){const sim=new BaseBattle({mapId:'river-crossing',fogEnabled,ai:false}),restored=deserializeBattle(serializeBattle(sim));assert.deepEqual(restored.world,sim.world);assert.equal(restored.fogEnabled,fogEnabled);assert.equal(restored.mapId,'river-crossing');const one=deserializeBattle(snapshotForTeam(sim,0)),two=deserializeBattle(snapshotForTeam(sim,0));assert.equal(one.world,two.world,'network snapshots must share validated immutable terrain');assert.ok(Object.isFrozen(one.world.terrain));
 const encoder=new WorkerViewEncoder(),decoder=new WorkerViewDecoder(),first=encoder.encode(sim,0,{keyframe:true}),view=decoder.decode(first.state);assert.equal(view.mapId,'river-crossing');assert.equal(view.fogEnabled,fogEnabled);assert.deepEqual(view.world.terrain,sim.world.terrain);const next=encoder.encode(sim,0);assert.equal(next.state.world,undefined,'static topology not repeated every frame');}
 const old=new BaseBattle({mapId:'legacy-frontier',ai:false}),saved=serializeBattle(old);delete saved.state.mapId;delete saved.state.fogEnabled;const restored=deserializeBattle(saved);assert.deepEqual(restored.world,old.world);assert.equal(restored.fogEnabled,true);assert.equal(restored.mapId,'legacy-frontier');
 const bad=serializeBattle(new BaseBattle({ai:false}));bad.state.world.terrain[0]=99;assert.throws(()=>deserializeBattle(bad));
});

test('no-fog really reveals remote enemies and effects, while keeping opponent economy/orders private',()=>{
 for(const enabled of [true,false]){const sim=new BaseBattle({mapId:'frost-frontier',fogEnabled:enabled,ai:false}),enemy=sim.units.find(u=>u.team===1&&u.kind==='tank');enemy.goal={x:0,z:0};sim.wrecks=[{id:'distant',x:enemy.x,z:enemy.z,amount:50}];updateVisibility(sim);assert.equal(isVisibleTo(sim,0,enemy),!enabled);assert.equal(visibilityAt(sim,0,enemy),enabled?0:2);const view=deserializeBattle(snapshotForTeam(sim,0)),remote=view.units.find(u=>u.id===enemy.id);assert.equal(!!remote,!enabled);if(remote){assert.equal(remote.goal,undefined);assert.equal(view.wallet[1],0);assert.equal(view.wrecks.length,1);}if(!enabled)assert.equal(Object.keys(sim.visibilityCells[0]).length,0,'no huge full-map fog allocations');}
});

test('room host selects map and full visibility, all clients receive the same enforced rules',async()=>{
 const server=await createRTSServer({port:0,tickMs:100}).start();try{const url=`http://127.0.0.1:${server.address().port}/api/rts`,post=async(path,body)=>{const r=await fetch(url+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});return{status:r.status,...await r.json()};};
 const host=await post('/rooms',{name:'host',maxPlayers:32,aiCount:1,mapId:'red-canyon',fogEnabled:false,opening:'outpost'});assert.equal(host.status,201);assert.equal(host.room.mapId,'red-canyon');assert.equal(host.room.fogEnabled,false);const joined=await post(`/rooms/${host.room.id}/join`,{name:'guest'});assert.equal(joined.room.fogEnabled,false);await post(`/rooms/${host.room.id}/ready`,{token:joined.token,ready:true});const begun=await post(`/rooms/${host.room.id}/start`,{token:host.token,mapId:'jade-plains',fogEnabled:true});assert.equal(begun.status,200);const view=deserializeBattle(begun.snapshot);assert.equal(view.mapId,'red-canyon');assert.equal(view.fogEnabled,false);assert.equal(new Set(view.units.map(u=>u.team)).size,3);assert.equal((await post('/rooms',{mapId:'invalid'})).status,400);assert.equal((await post('/rooms',{fogEnabled:'false'})).status,400);
 }finally{await server.close();}
});


test('each new-map AI funds a complete economy, builders finish facilities and reserve expansion money',()=>{
 for(const map of CLASSIC_MAPS){const sim=new BaseBattle({mapId:map.id,opening:'standard'});sim.resume=()=>({ok:true});for(let i=0;i<2400;i++)sim.tick(.1);const buildings=sim.units.filter(u=>u.team===1&&sim.finished(u));assert.equal(buildings.filter(u=>u.kind==='extractor').length,2,map.id);assert.ok(buildings.some(u=>u.kind==='factory'));assert.ok(buildings.some(u=>u.kind==='aa_tower'));assert.ok(buildings.some(u=>u.kind==='airfield'));assert.ok(sim.population(1)>6);assert.ok(Math.abs(sim.wallet[1]-(1800+sim.earned[1]-sim.spent[1]))<1e-6);}
});

test('raised bridges move projectile muzzle, aim and collision heights with ground units; ships remain below',()=>{
 const sim=new BaseBattle({mapId:'river-crossing',fogEnabled:false,ai:false}),w=sim.world,index=w.terrain.findIndex(n=>n===3),at={x:w.minX+(index%w.cols+.5)*4,z:w.minZ+(Math.floor(index/w.cols)+.5)*4};assert.ok(index>=0);const mobile=sim.spawn('base_vehicle',0,at);assert.equal(executeCommand(sim,{type:'deploy',payload:{id:mobile.id}},0).ok,false);mobile.hp=0;const attacker=sim.spawn('tank',0,at),target=sim.spawn('tank',1,{x:at.x+6,z:at.z});assert.equal(sim.attack(attacker,target),true);const shot=sim.events.find(e=>e.type==='shot'&&e.source===attacker.id);assert.ok(shot);assert.equal(shot.from.y,.8+terrainElevation(w,at,'ground'));assert.equal(shot.to.y,.8+terrainElevation(w,target,'ground'));assert.ok(shot.from.y>3);
 const ship=sim.spawn('patrol',0,at),navalTarget=sim.spawn('patrol',1,{x:at.x+5,z:at.z});assert.equal(sim.attack(ship,navalTarget),true);const navalShot=sim.events.find(e=>e.type==='shot'&&e.source===ship.id);assert.ok(navalShot);assert.equal(navalShot.from.y,.8);
 const air=sim.spawn('light_gunship',0,at);assert.equal(sim.attack(air,target),true);const airShot=sim.events.find(e=>e.type==='shot'&&e.source===air.id);assert.equal(airShot.from.y,6);
});


test('authoritative worker reset, transfer, save and reload preserve selected map and full-information mode',()=>{
 const messages=[],worker=new SimulationWorkerRuntime({post:m=>messages.push(structuredClone(m)),now:()=>0,schedule:()=>1,cancel(){}});worker.handle({type:'reset',generation:1,sequence:1,options:{mapId:'ember-basin',fogEnabled:false,playerCount:8,ai:false}});const packet=messages.find(m=>m.type==='snapshot'),view=new WorkerViewDecoder().decode(packet.state);assert.equal(view.mapId,'ember-basin');assert.equal(view.fogEnabled,false);assert.equal(view.playerCount,8);const enemy=view.units.find(u=>u.team===7);assert.equal(isVisibleTo(view,0,enemy),true);assert.equal(visibilityAt(view,0,enemy),2);worker.handle({type:'snapshotAck',generation:1,id:packet.id});worker.handle({type:'save',generation:1,sequence:2});const save=messages.findLast(m=>m.result?.save).result.save;worker.handle({type:'load',generation:2,sequence:3,save});assert.equal(worker.sim.mapId,'ember-basin');assert.equal(worker.sim.fogEnabled,false);assert.deepEqual(worker.sim.world.terrain,view.world.terrain);worker.dispose();
});
