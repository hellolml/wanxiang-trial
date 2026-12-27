import test from 'node:test';
import assert from 'node:assert/strict';
import {BaseBattle} from '../src/rts/base-battle.js';
import {serializeBattle,deserializeBattle,snapshotForTeam,snapshotForObserver} from '../src/rts/serialization.js';
import {rebuildSpatial,updateVisibility} from '../src/rts/visibility.js';
import {WorkerViewEncoder,WorkerViewDecoder} from '../src/rts/worker-view.js';
import {FogRaster} from '../src/rts/fog-raster.js';
import {createRoomEngine} from '../src/rts/room-engine.js';
import {NetworkClient} from '../src/rts/network-client.js';

const mapId='four-continents',battle=(opts={})=>new BaseBattle({mapId,ai:false,playerCount:4,...opts});
const refresh=sim=>{rebuildSpatial(sim);updateVisibility(sim);};
const copy=value=>JSON.parse(JSON.stringify(value));

test('compact team and observer packets retain exact layouts, elevation, vision and private team boundaries',()=>{
 for(const deployment of ['classic','encounter']){
  const sim=battle({deployment});refresh(sim);
  const initial=serializeBattle(sim);
  for(const team of [0,1,null]){
   const make=options=>team===null?snapshotForObserver(sim,options):snapshotForTeam(sim,team,options);
   const ordinary=make({}),compact=make({compact:true});
   assert.ok(JSON.stringify(compact).length<JSON.stringify(ordinary).length/6);
   const view=deserializeBattle(copy(compact)),full=deserializeBattle(copy(ordinary));
   assert.deepEqual(view.world,full.world);
   assert.equal(view.world,full.world,'switching wire formats must not rebuild the scene');
   assert.equal(view.world,deserializeBattle(copy(compact)).world);
   assert.ok(Object.isFrozen(view.world.terrain)&&Object.isFrozen(view.world.elevation));
   assert.deepEqual(view.explored,full.explored);assert.deepEqual(view.visibilityCells,full.visibilityCells);
   assert.deepEqual(view.units,full.units);
   if(team!==null)assert.deepEqual(Object.keys(view.explored),[String(team)]);
   else assert.deepEqual(view.explored,{});
  }
  assert.deepEqual(serializeBattle(sim),initial);
 }
});

test('compressed projections reject mixed, overflowing, incomplete or invalid grids and malformed visibility',()=>{
 const sim=battle();refresh(sim);
 const packet=snapshotForTeam(sim,0,{compact:true});
 for(const runs of [[-44],[0],[10],[63],[Number.MAX_SAFE_INTEGER],[],[32],[(218624+1)*32]]){
  const bad=copy(packet);bad.state.world.archipelagoRuns=runs;
  assert.throws(()=>deserializeBattle(bad),/地形/);
 }
 for(const runs of [[0],[0,-1],[-1,2],[0,Number.MAX_SAFE_INTEGER],[2047,2],[.1,2]]){
  const bad=copy(packet);bad.state.exploredRuns=runs;
  assert.throws(()=>deserializeBattle(bad),/探索/);
 }
 const conflict=copy(packet);conflict.state.world.terrain=[];assert.throws(()=>deserializeBattle(conflict),/编码/);
 const bad=copy(packet);bad.state.networkView=false;assert.throws(()=>deserializeBattle(bad),/编码/);
 const cached=deserializeBattle(copy(packet));
 const spoof=copy(packet);spoof.state.world.cellSize=4;assert.throws(()=>deserializeBattle(spoof),/拓扑/);
 assert.equal(cached.world.cellSize,8);
});

test('live poll exploration reuses only a verified prefix and isolates prior sessions and team changes',()=>{
 const sim=battle(),poll={roomId:'A'};refresh(sim);
 const read=(team=0,context=poll)=>deserializeBattle(snapshotForTeam(sim,team,{compact:true}),{poll:context}).explored[team];
 sim.explored[0]={'2,3':true,'3,3':true};
 const first=read();assert.equal(read(),first);
 const original=deserializeBattle(snapshotForTeam(sim,0,{compact:true}));
 sim.explored[0]={...sim.explored[0],'4,3':true,'5,3':true,'9,4':true};
 sim.time+=5;
 const later=read();
 assert.equal(later,first);assert.deepEqual(later,sim.explored[0]);
 assert.deepEqual(original.explored[0],{'2,3':true,'3,3':true});
 const other=read(0,{roomId:'A'});assert.notEqual(later,other);
 sim.explored[1]={...sim.explored[0],'10,4':true};
 const rival=read(1);assert.notEqual(rival,later);assert.equal(later['10,4'],undefined);
 poll.roomId='B';const newRoom=read(1);assert.notEqual(newRoom,rival);
 sim.time=0;const rewind=read(1);assert.notEqual(rewind,newRoom);
 sim.explored[1]={'2,3':true};
 const shorter=read(1);assert.notEqual(shorter,rewind);assert.deepEqual(shorter,sim.explored[1]);
 sim.explored[1]={'6,6':true,'7,6':true};
 const isolated=read(1);assert.notEqual(isolated,shorter);assert.deepEqual(isolated,sim.explored[1]);
 const bad=snapshotForTeam(sim,1,{compact:true});bad.state.exploredRuns.push(1,0);
 assert.throws(()=>deserializeBattle(bad,{poll}),/探索/);assert.equal(read(1),isolated);
 deserializeBattle(snapshotForObserver(sim,{compact:true}),{poll});
 assert.notEqual(read(1),isolated);
});

test('real poll client negotiates self-contained snapshots, while older requests still receive the full grid',async t=>{
 const server=createRoomEngine(),requests=[];
 const fetchImpl=async(path,init={})=>{
  const url=new URL(path,'http://localhost');requests.push(url);
  return server.handle({method:init.method??'GET'},{reply:(status,data)=>new Response(JSON.stringify(data),{status})},url,init.body?JSON.parse(init.body):{});
 };
 const client=new NetworkClient({fetchImpl,storage:null,pollMs:60000});
 t.after(()=>{client.disconnect();server.close();});
 await client.create({mapId,aiCount:1,deployment:'encounter'});await client.start();
 server.advance();clearTimeout(client.timer);await client.poll();
 const url=requests.at(-1);assert.equal(url.searchParams.get('grid'),'runs');
 const fresh=await fetchImpl(url).then(r=>r.json());
 assert.ok(fresh.snapshot.state.world.archipelagoRuns);
 const first=deserializeBattle(fresh.snapshot);
 assert.equal(first.world.deployment,'encounter');
 url.searchParams.delete('grid');
 const compatible=await fetchImpl(url).then(r=>r.json());
 assert.ok(compatible.snapshot.state.world.terrain);
 assert.deepEqual(deserializeBattle(compatible.snapshot).world,first.world);
 for(let i=0;i<30;i++)server.advance();
 url.searchParams.set('grid','runs');
 const later=deserializeBattle((await fetchImpl(url).then(r=>r.json())).snapshot);
 assert.ok(later.time>first.time);assert.equal(first.world,later.world);
});

test('worker frames append newly explored cells in discovery order, and reseed on resets and team changes',()=>{
 const sim=battle({allianceIds:[0,0,1,2]}),encoder=new WorkerViewEncoder(),decoder=new WorkerViewDecoder();
 const receive=(team,keyframe=false)=>{
  const frame=encoder.encode(sim,team,{keyframe});
  const packet=structuredClone(frame.state,{transfer:frame.transfer}),view=decoder.decode(packet);
  assert.deepEqual(view.explored[team],sim.explored[team]);
  assert.equal(JSON.stringify(view.explored[team]),JSON.stringify(sim.explored[team]));
  assert.deepEqual(view.visibilityCells[team],sim.visibilityCells[team]);
  return packet;
 };
 refresh(sim);
 const initial=receive(0);assert.ok(initial.discovery.ids.length>0);
 const idle=receive(0);assert.equal(idle.discovery.ids.length,0);
 assert.throws(()=>new WorkerViewDecoder().decode(idle),/前序/);
 for(let i=0;i<20;i++){
  for(const u of sim.units)if(u.kind==='scout')u.z+=6;
  refresh(sim);
  const packet=receive(0);assert.ok(packet.discovery.offset>0);assert.ok(packet.discovery.ids.length);
 }
 assert.equal(receive(2).discovery.offset,0);assert.equal(receive(0,true).discovery.offset,0);
 sim.explored={};refresh(sim);assert.equal(receive(0).discovery.offset,0);
});

test('4 km fog remains pixel-exact across contact motion, shared exploration, map edges, reset and spectator changes',()=>{
 const sim=battle({allianceIds:[0,1,0,1]}),encoder=new WorkerViewEncoder(),decoder=new WorkerViewDecoder();
 const {world}=sim,width=(world.maxX-world.minX)/4,height=(world.maxZ-world.minZ)/4;
 const data=new Uint8Array(width*height*4),raster=new FogRaster(world,width,height,data);
 assert.equal(raster.indices.size,0);
 const expected=new Uint8Array(data.length);
 for(let frame=0;frame<14;frame++){
  const team=frame>=10?1:0,full=frame===6||frame===7;
  for(const u of sim.units)if(u.kind==='scout'){u.x+=17;u.z-=6;}
  refresh(sim);
  const packet=encoder.encode(sim,team,{keyframe:frame===9}),view=decoder.decode(structuredClone(packet.state,{transfer:packet.transfer}));
  raster.clearContacts();
  const x=frame%2?-512:511,z=frame%2?426:-427;
  raster.markCell(x,z);raster.markCell(x,z);raster.markPoint(-5000,4900);
  const changed=raster.update(view.visibilityCells[team],view.explored[team],full);
  if(frame===7)assert.equal(changed,false);
  const paint=(cx,cz,value)=>{
   const index=((426-cz)*width+(cx+512))*4;
   expected[index]=value===1?39:19;expected[index+1]=value===1?60:35;
   expected[index+2]=value===1?65:48;expected[index+3]=value===1?145:value===2?0:249;
  };
  for(let i=0;i<expected.length;i+=4){
   expected[i]=19;expected[i+1]=35;expected[i+2]=48;expected[i+3]=full?0:249;
  }
  if(!full){
   for(const key in sim.explored[team])paint(...key.split(',').map(Number),1);
   for(const key in sim.visibilityCells[team])paint(...key.split(',').map(Number),2);
   paint(x,z,2);
  }
  assert.deepEqual(data,expected);
 }
});
