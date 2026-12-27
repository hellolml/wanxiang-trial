import test from 'node:test';
import assert from 'node:assert/strict';
import {BaseBattle} from '../src/rts/base-battle.js';
import {deserializeBattle,snapshotForTeam,snapshotForObserver} from '../src/rts/serialization.js';
import {rebuildSpatial,updateVisibility,visibilityAt,packedCoverage} from '../src/rts/visibility.js';
import {watchExploration,revealCell} from '../src/rts/exploration-log.js';
import {NetworkClient} from '../src/rts/network-client.js';
import {createRoomEngine} from '../src/rts/room-engine.js';

const mapId='four-continents';
const source=()=>{
 const sim=new BaseBattle({mapId,ai:false,playerCount:2});
 rebuildSpatial(sim);updateVisibility(sim);
 sim.explored[0]={'4,4':true,'2,4':true,'3,4':true,'1,-4':true};
 sim.visibilityCells[0]={'2,4':true,'1,-4':true};
 return sim;
};
const send=(sim,revision,base=null,offset=0)=>snapshotForTeam(sim,0,{compact:true,vision:{revision,base,offset}});

test('row snapshots sort a cold join and only apply acknowledged deltas to the matching room, team and time',()=>{
 const sim=source(),poll={roomId:'one'},first=send(sim,7);
 assert.equal(first.state.visionRows.discovered.length,4);
 const view=deserializeBattle(first,{poll}),independent=deserializeBattle(first);
 assert.deepEqual(view.visibilityCells[0],sim.visibilityCells[0]);
 assert.deepEqual(view.explored[0],sim.explored[0]);
 const log=watchExploration(sim.explored[0]);
 revealCell(sim.explored[0],5,4,log);revealCell(sim.explored[0],-7,-6,log);
 sim.time=1;sim.visibilityCells[0]={'-7,-6':true};
 const next=send(sim,12,7,4);
 assert.equal(next.state.visionRows.count,6);
 assert.throws(()=>deserializeBattle(next),/进度/);
 for(const corrupt of [
  s=>s.visionRows.base=1,s=>s.visionRows.count=55,s=>s.visionRows.offset=9,
  s=>s.playerTeam=1,s=>s.time=-1,s=>s.visionRows.discovered=[0,1,0,1],
  s=>s.visionRows.discovered=[0,1,first.state.visionRows.discovered[0],1],
  s=>s.visionRows.visible=[100,2049],s=>s.exploredRuns=[],s=>s.observer=true
 ]){
  const bad=structuredClone(next);corrupt(bad.state);
  assert.throws(()=>deserializeBattle(bad,{poll}));
  assert.deepEqual(view.explored,independent.explored,'must validate the whole packet first');
 }
 poll.roomId='two';assert.throws(()=>deserializeBattle(next,{poll}),/进度/);poll.roomId='one';
 const updated=deserializeBattle(next,{poll});
 assert.equal(updated.explored[0],view.explored[0]);
 assert.deepEqual(updated.explored[0],sim.explored[0]);
 assert.deepEqual(updated.visibilityCells[0],sim.visibilityCells[0]);
 assert.equal(independent.explored[0]['-7,-6'],undefined);
 assert.throws(()=>deserializeBattle(next,{poll}),/进度/);
 deserializeBattle(snapshotForObserver(sim,{compact:true}),{poll});
 assert.throws(()=>deserializeBattle(send(sim,13,12,6),{poll}),/进度/);
});

test('overlapping allied sight stays as rows for server and client, with exact compatibility on demand',()=>{
 const s=new BaseBattle({mapId,ai:false,playerCount:4,allianceIds:[0,1,0,1]});
 s.scans=[{team:0,x:0,z:-1,radius:56,until:30},{team:2,x:18,z:2,radius:61,until:30}];
 const poll={roomId:'allies'};
 let revision=0,offset=0;
 for(let i=0;i<4;i++){
  s.time=i;s.scans[0].x+=17;s.scans[1].z-=12;
  rebuildSpatial(s);updateVisibility(s);
  const lazy=Object.getOwnPropertyDescriptor(s.visibilityCells,0).get;
  assert.equal(typeof lazy,'function');
  const packet=send(s,revision+1,revision||null,offset);
  const ally=snapshotForTeam(s,2,{compact:true,vision:{revision:revision+1}});
  assert.deepEqual(ally.state.visionRows.visible,packet.state.visionRows.visible);
  assert.equal(Object.getOwnPropertyDescriptor(s.visibilityCells,0).get,lazy);
  const view=deserializeBattle(JSON.parse(JSON.stringify(packet)),{poll});
  const coverage=packedCoverage(view,0);
  assert.ok(coverage);
  for(const p of [...s.scans,...s.units,{x:-2048,z:-1700}])assert.equal(visibilityAt(view,0,p),visibilityAt(s,0,p));
  assert.equal(packedCoverage(view,0),coverage);
  assert.deepEqual(view.visibilityCells[0],s.visibilityCells[0]);
  assert.equal(packedCoverage(view,0),null);
  // A materialized table has a different internal representation.
  assert.deepEqual(send(s,revision+1,revision||null,offset),packet);
  revision++;offset=packet.state.visionRows.count;
 }
});

test('real room stream recovers dropped responses, invalid acknowledgements, reconnects and failed client installs',async t=>{
 const engine=createRoomEngine(),frames=[],errors=[];
 let drop=false,damage=false,latest;
 const fetchImpl=async(path,init={})=>{
  const url=new URL(path,'http://localhost');
  const res=await engine.handle({method:init.method??'GET'},{reply:(status,data)=>{
   const copy=structuredClone(data);
   if(copy.snapshot){frames.push(copy.snapshot.state.visionRows);if(damage)copy.snapshot.state.visionRows.count=-4;}
   return new Response(JSON.stringify(copy),{status});
  }},url,init.body?JSON.parse(init.body):{});
  if(drop)throw new Error('lost reply');
  return res;
 };
 const client=new NetworkClient({streamVision:true,storage:null,pollMs:60000,fetchImpl,onState:data=>{
  if(data.snapshot)latest=deserializeBattle(data.snapshot,{poll:client});
 },onError:e=>errors.push(e.message)});
 t.after(()=>{client.disconnect();engine.close();});
 await client.create({mapId,aiCount:1});await client.start();
 const room=engine.rooms.get(client.roomId),poll=async()=>{clearTimeout(client.timer);engine.advance();await client.poll();};
 assert.equal(frames.at(-1).base,null);
 await poll();await poll();
 assert.equal(frames.at(-1).base,frames.at(-2).revision);
 const cells=room.sim.explored[0];
 revealCell(cells,400,-310,watchExploration(cells));await poll();
 assert.equal(latest.explored[0]['400,-310'],true);
 assert.deepEqual(latest.explored[0],room.sim.explored[0]);
 drop=true;await poll();drop=false;
 assert.equal(client.lastRevision,-1);await poll();assert.equal(frames.at(-1).base,null);
 client.visionAck=234567;await poll();assert.equal(frames.at(-1).base,null);
 damage=true;await poll();damage=false;assert.equal(client.visionAck,null);
 await poll();assert.equal(frames.at(-1).base,null);
 assert.equal(errors.length,2);assert.match(errors[1],/进度/);
 await client.reconnect({roomId:client.roomId,token:client.token});
 assert.equal(frames.at(-1).base,null);
 assert.deepEqual(latest.explored[0],room.sim.explored[0]);
 assert.deepEqual(Object.keys(latest.explored),['0']);
 assert.equal(latest.wallet[1],0);
});

test('late-game effects preserve strict visibility boundaries and never expose enemy plans',()=>{
 const sim=source();
 sim.units=sim.units.filter(u=>u.kind==='hq');
 const home=sim.units.find(u=>u.team===0);
 const point=x=>({x:home.x+x,z:home.z});
 sim.wrecks=[point(15.99999),point(16),point(16.01),point(-16)];
 sim.events=sim.wrecks.map(p=>({...p,type:'impact'}));
 const view=deserializeBattle(send(sim,1));
 assert.deepEqual(view.wrecks,[point(15.99999)]);
 assert.deepEqual(view.events,[sim.events[0]]);
 assert.equal(view.aiState,undefined);
});
