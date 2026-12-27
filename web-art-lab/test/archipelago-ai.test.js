import test from 'node:test';
import assert from 'node:assert/strict';
import {BaseBattle} from '../src/rts/base-battle.js';
import {serializeBattle,deserializeBattle,snapshotForTeam} from '../src/rts/serialization.js';
import {rebuildSpatial,updateVisibility} from '../src/rts/visibility.js';
import {runStrategicAI,validateStrategicAIState} from '../src/rts/strategic-ai.js';
import {islandBeaches,shores} from '../src/rts/archipelago-shores.js';
import {ENTITIES,REFITS} from '../src/rts/definitions.js';
import {commandArchipelago} from '../src/rts/archipelago-ai.js';

const mapId='four-continents',quick={mapId,playerCount:2,deployment:'encounter',ai:true,aiTeams:[0,1],fogEnabled:true};
const refresh=s=>{rebuildSpatial(s);updateVisibility(s);};
const projection=s=>({
 units:s.units.filter(u=>u.team===1),intel:s.aiState[1],wallet:s.wallet[1],spent:s.spent[1]
});

test('unexplored units never inform the naval plan or the scouts',()=>{
 const a=new BaseBattle(quick),b=new BaseBattle(quick);
 for(const s of [a,b]){
  s.spawn(s===a?'frigate':'bomber',0,{x:10,z:s===a?50:200});
  s.time=40;refresh(s);runStrategicAI(s,1);
 }
 assert.deepEqual(projection(a),projection(b));
 assert.equal(a.aiState[1].intel.length,0);
 assert.ok(a.units.find(u=>u.team===1&&u.kind==='scout').orderQueue.length);
});

test('air scouting follows public resource pairs without reading hidden headquarters or spawn assignments',()=>{
 const a=new BaseBattle(quick),b=new BaseBattle(quick);
 for(const s of [a,b]){
  const home=s.units.find(u=>u.kind==='hq'&&u.team===1);
  const drone=s.spawn('recon_drone',1,home);
  if(s===b){
   const hidden=s.units.find(u=>u.kind==='hq'&&u.team===0);
   hidden.x-=180;hidden.z-=150;
   s.spawnLocations[0]={x:-500,z:10};
   for(const oil of s.oil)delete oil.homeTeam;
  }
  s.time=210;refresh(s);runStrategicAI(s,1);
  assert.deepEqual(s.aiState[1].intel,[]);
  const p=drone.orderQueue[0].point;
  assert.equal(s.oil.filter(o=>Math.hypot(p.x-o.x,p.z-o.z)<30).length,2);
 }
 assert.deepEqual(a.units.find(u=>u.kind==='recon_drone').orderQueue,b.units.find(u=>u.kind==='recon_drone').orderQueue);
});

test('field repair follows the advance and a direct assault loses its live lock when vision is lost',()=>{
 const s=new BaseBattle({...quick,ai:false}),hq=s.units.find(u=>u.kind==='hq'&&u.team===0);
 const tank=s.spawn('tank',1,{x:hq.x+10,z:hq.z}),crew=s.spawn('engineer',1,{x:hq.x+14,z:hq.z});
 const last={x:hq.x,z:hq.z};
 s.time=360;refresh(s);runStrategicAI(s,1);
 assert.deepEqual(tank.orderQueue[0],{type:'attack',targetId:hq.id,lastKnownPoint:last});
 assert.deepEqual(crew.orderQueue[0],{type:'guard',targetId:tank.id});
 hq.x-=250;refresh(s);s.tick(.05);
 assert.deepEqual(tank.goal,last);assert.equal(tank.targetId,null);
 assert.deepEqual(tank.orderQueue[0].lastKnownPoint,last);
});

test('bombers stage as a group and escorts follow real units using a remembered target',()=>{
 const s=new BaseBattle({...quick,ai:false}),hq=s.units.find(u=>u.kind==='hq'&&u.team===1);
 const enemy=s.units.find(u=>u.kind==='hq'&&u.team===0),drone=s.spawn('recon_drone',1,enemy);
 const wing=[s.spawn('bomber',1,hq),s.spawn('bomber',1,hq)],escort=s.spawn('interceptor',1,hq);
 s.time=500;refresh(s);runStrategicAI(s,1);
 assert.ok(wing.every(u=>!u.orderQueue.length));
 const target={x:enemy.x,z:enemy.z};enemy.x-=200;drone.hp=0;
 wing.push(s.spawn('bomber',1,hq));s.time+=4;refresh(s);runStrategicAI(s,1);
 for(const u of wing){
  const order=u.orderQueue[0];assert.equal(order.type,'move');
  assert.ok(Math.hypot(order.point.x-target.x,order.point.z-target.z)<5);
 }
 assert.equal(escort.orderQueue[0].type,'guard');
 assert.ok(wing.some(u=>u.id===escort.orderQueue[0].targetId));
 const loaded=deserializeBattle(serializeBattle(s));
 assert.equal(loaded.aiState[1].nextRaid,s.aiState[1].nextRaid);
 assert.deepEqual(loaded.units.find(u=>u.id===escort.id).orderQueue,escort.orderQueue);
});

test('late refits spend normal prices, keep a rebuilding reserve and wait for a free service bay',()=>{
 const s=new BaseBattle({...quick,ai:false}),team=1,hq=s.units.find(u=>u.kind==='hq'&&u.team===team);
 const offset=(x,z)=>({x:hq.x+x,z:hq.z+z});
 s.spawn('lab',team,offset(-15,-15)).level=3;
 const a=s.spawn('bomber',team,offset(15,-10)),b=s.spawn('bomber',team,offset(15,-11));
 const ai={retreating:[],intel:[],searchCursor:0,scouts:{},nextAttack:0,nextRaid:0};
 const plan=(visible=[])=>commandArchipelago(s,team,s.units.filter(u=>u.team===team),hq,ai,{attackAt:100,armySize:7,raidInterval:45},visible);
 s.time=700;s.wallet[team]=4000;refresh(s);plan();
 assert.ok(!a.refit&&!b.refit,'no airfield');
 const facility=s.spawn('airfield',team,offset(15,-15));
 s.wallet[team]=1700;plan();assert.ok(!a.refit&&!b.refit);
 s.wallet[team]=4000;plan([{...offset(35,0),kind:'tank',team:0,level:1}]);assert.ok(!a.refit&&!b.refit);
 s.stop([a.id,b.id],team);plan();
 assert.equal(a.refit.facilityId,facility.id);assert.ok(!b.refit);
 assert.equal(s.wallet[team],4000-REFITS.bomber.cost[0]);
 assert.equal(a.refit.remaining,REFITS.bomber.time[0]);
 for(let i=0;i<REFITS.bomber.time[0]*10+2;i++)s.tick(.1);
 assert.equal(a.level,2);assert.ok(!a.refit);
});

test('paid, fogged encounter opens by sea and land, survives a mid-voyage save and finishes an offshore rig',()=>{
 const s=new BaseBattle(quick);refresh(s);
 const first={},kinds=new Set(),income=new Set();
 let afterSave=false;
 for(let tick=1;tick<=4800&&!s.result;tick++){
  s.tick(.1);
  for(const e of s.events)first[e.type]??=s.time;
  for(const u of s.units){
   if(u.buildRemaining>0)continue;
   kinds.add(u.kind);
   if(u.kind==='extractor'&&s.oil.some(o=>o.offshore&&o.x===u.x&&o.z===u.z))income.add(u.team);
  }
  if(!afterSave&&s.time>150&&s.units.some(u=>u.embarkedIn)){
   const restored=deserializeBattle(serializeBattle(s));
   assert.deepEqual(restored.aiState,s.aiState);
   for(let i=0;i<100;i++){s.tick(.1);restored.tick(.1);tick++;}
   assert.deepEqual(serializeBattle(restored),serializeBattle(s));
   afterSave=true;
  }
  if(afterSave&&first.unload&&income.size&&kinds.has('recon_drone')&&kinds.has('frigate'))break;
 }
 assert.ok(afterSave,'landing party boarded and continued its voyage');
 for(const k of ['miner','shipyard','patrol','landing_craft','amphibious_builder','frigate','recon_drone'])assert.ok(kinds.has(k),k);
 assert.ok(first.shot<180);assert.ok(first.frontlineCapture<180);assert.ok(first.deposit<60);
 assert.ok(first.load<first.unload);assert.ok(first.unload<445);
 assert.ok(income.size>0);assert.ok(s.banked.every(n=>n>0));
 for(const team of s.teams)assert.ok(Math.abs(s.wallet[team]-(1800+s.earned[team]-s.spent[team]))<1e-5);
 assert.ok(!snapshotForTeam(s,0).state.aiState);
});

test('landing plans reject malformed saves and old layouts preserve their original geometry',()=>{
 const s=new BaseBattle(quick);refresh(s);runStrategicAI(s,0);
 const state=s.aiState[0];
 const job={carrier:10,ids:[15],pier:{x:0,z:0},beach:0,sailing:true,started:0};
 for(const change of [{beach:-1},{ids:[3,3]},{ids:[]},{carrier:-1},{started:Infinity},{pier:{}},{sailing:0}]){
  state.landing={...job,...change};assert.throws(()=>validateStrategicAIState(s),/登陆/);
 }
 const old=new BaseBattle({mapId,ai:false});
 const record=serializeBattle(old);record.state.world.layoutRevision=5;delete record.state.world.deployment;
 record.state.frontlineSites=[];const legacy=deserializeBattle(record);
 assert.equal(legacy.world.layoutRevision,5);
 assert.deepEqual(legacy.oil,old.oil);assert.deepEqual(legacy.world.terrain,old.world.terrain);
 assert.throws(()=>{const bad=serializeBattle(s);bad.state.world.deployment='unknown';deserializeBattle(bad);},/拓扑/);
});

test('blocked drop-offs and nearer disconnected sources do not strand mining vehicles',()=>{
 const s=new BaseBattle({mapId,ai:false}),base=s.bases[0],home=s.nodes[0],target=islandBeaches[0].land;
 s.spawn('turret',0,base);
 const miner=s.spawn('miner',0,home);
 const capacity=ENTITIES.miner.capacity;
 for(let i=0;i<800;i++)s.tick(.1);
 assert.ok(s.banked[0]>=capacity*2,'the alternate side of the HQ accepts repeat trips');
 const remote={...target,id:'other-island',amount:1000};
 const local={...shores[3].land,id:'continent',amount:1000};
 const coast=shores[0].land,d=p=>Math.hypot(p.x-coast.x,p.z-coast.z);
 assert.ok(d(remote)<d(local)&&s.isAccessible('miner',remote));
 Object.assign(miner,coast,{cargo:0,route:null,routeKey:null});
 s.nodes=[remote,local];s.tick(.05);
 assert.deepEqual(miner.route.at(-1),shores[3].land);
 assert.ok(miner.moving);assert.equal(remote.amount,1000);
});

test('deferred cell tables match eager fog for moving, disappeared and allied observers, including saved key order',()=>{
 for(const allianceIds of [[0,1,2,3],[0,0,1,1]]){
  const a=new BaseBattle({mapId,ai:false,playerCount:4,allianceIds}),b=deserializeBattle(serializeBattle(a));
  b.mapId='reference';
  for(let frame=0;frame<30;frame++){
   for(const s of [a,b]){
    s.time=frame*.05;
    for(const u of s.units)if(u.kind==='scout'){u.x+=frame%2?13.25:-9;u.z+=3.75;}
    if(frame===8)s.explored={};
    if(frame===16)s.units.find(u=>u.kind==='scout').hp=0;
    refresh(s);
   }
   if(frame%4===0||frame===29)assert.equal(JSON.stringify(a.visibilityCells),JSON.stringify(b.visibilityCells));
   assert.equal(JSON.stringify(a.explored),JSON.stringify(b.explored));
  }
 }
});
