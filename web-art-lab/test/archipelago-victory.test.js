import test from 'node:test';
import assert from 'node:assert/strict';
import {BaseBattle} from '../src/rts/base-battle.js';
import {straitReadout,STRAIT_GOAL} from '../src/rts/strait-victory.js';
import {serializeBattle,deserializeBattle,snapshotForTeam,snapshotForObserver} from '../src/rts/serialization.js';
import {projectWorkerView} from '../src/rts/worker-view.js';
import {rebuildSpatial,updateVisibility} from '../src/rts/visibility.js';
import {createRoomEngine} from '../src/rts/room-engine.js';
import {NetworkClient} from '../src/rts/network-client.js';

const mapId='four-continents',victoryMode='straits';
const match=(extra={})=>new BaseBattle({mapId,victoryMode,ai:false,...extra});
const advance=(s,n)=>{for(let i=0;i<n;i++)s.tick(.1);};
const occupy=(s,owner=0)=>{for(const i of [0,1,2,3,6])s.frontlineSites[i].owner=owner;};

test('headquarters stay decisive by default, as well as on the last tick of control',()=>{
 assert.throws(()=>match({mapId:'jade-valley'}),/胜利条件/);
 assert.throws(()=>match({victoryMode:'other'}),/胜利条件/);
 const old=match({victoryMode:undefined});occupy(old);advance(old,1202);
 assert.equal(old.straitVictory,undefined);assert.ok(!old.result);
 assert.equal(deserializeBattle(serializeBattle(old)).straitVictory,undefined);
 const s=match();occupy(s);advance(s,1200);
 assert.ok(!s.result);assert.equal(straitReadout(s,0),'我方控海 · 1 秒');
 s.units.find(u=>u.team===0&&u.kind==='hq').hp=0;s.tick(.1);
 assert.equal(s.winnerTeam,1);assert.equal(s.result,'enemy');
 assert.equal(straitReadout(s,0),'');
});

test('the same living alliance must hold four uncontested gates and a reef for two full minutes',()=>{
 const s=match({playerCount:4,allianceIds:[7,5,7,5]});
 occupy(s);s.frontlineSites[6].owner=null;
 advance(s,2);assert.equal(s.straitVictory.alliance,null);
 s.frontlineSites[6].owner=2;
 advance(s,101);assert.equal(s.straitVictory.alliance,7);assert.match(straitReadout(s,3),/队伍 8.*110/);
 const gate=s.frontlineSites[2],raider=s.spawn('scout',3,{x:gate.x+5,z:gate.z});
 s.tick(.1);assert.ok(gate.contested);assert.deepEqual(s.straitVictory,{alliance:null,seconds:0});
 raider.hp=0;advance(s,601);
 const saved=serializeBattle(s,{storage:true}),restored=deserializeBattle(structuredClone(saved));
 assert.deepEqual(restored.straitVictory,s.straitVictory);
 advance(restored,599);assert.ok(!restored.result);restored.tick(.1);
 assert.equal(restored.result,'team:0');assert.equal(restored.winnerTeam,0);assert.equal(restored.winnerAlliance,7);
 assert.equal(restored.straitVictory.seconds,STRAIT_GOAL.seconds);
 assert.equal(deserializeBattle(serializeBattle(restored)).result,'team:0');
 const time=restored.time;restored.tick(.1);assert.equal(restored.time,time);
 for(const val of [{alliance:8,seconds:60},{alliance:null,seconds:1},{alliance:7,seconds:120},{alliance:7,seconds:-1}]){
  const invalid=structuredClone(saved);invalid.state.straitVictory=val;
  assert.throws(()=>deserializeBattle(invalid),/控制计时/);
 }
});

test('a public clock cannot reveal private posts or inherit the opponent’s time',()=>{
 const s=match();occupy(s,1);advance(s,51);rebuildSpatial(s);updateVisibility(s);
 const views=[projectWorkerView(s,0).state,deserializeBattle(snapshotForTeam(s,0,{compact:true}))];
 for(const view of views){
  assert.deepEqual(view.straitVictory,s.straitVictory);
  assert.deepEqual(Object.keys(view.straitVictory).sort(),['alliance','seconds']);
  assert.ok(view.frontlineSites.every(site=>!site.known&&site.owner===null));
 }
 const observer=deserializeBattle(snapshotForObserver(s,{compact:true}));
 assert.equal(observer.frontlineSites[0].owner,1);
 assert.equal(observer.straitVictory.alliance,1);
 occupy(s,0);s.tick(.1);assert.deepEqual(s.straitVictory,{alliance:0,seconds:0});
});

test('room hosts can opt in, changing victory clears readiness and changing maps restores headquarters',async t=>{
 const engine=createRoomEngine();
 const fetchImpl=async(path,init={})=>engine.handle({method:init.method??'GET'},{
  reply:(status,data)=>new Response(JSON.stringify(data),{status})
 },new URL(path,'http://localhost'),init.body?JSON.parse(init.body):{});
 const client=()=>new NetworkClient({pollMs:60000,storage:null,fetchImpl,streamVision:true});
 const host=client(),guest=client(),observer=client();
 t.after(()=>{for(const c of [host,guest,observer])c.disconnect();engine.close();});
 await assert.rejects(host.create({mapId:'jade-valley',victoryMode}),/胜利条件/);
 await host.create({mapId,victoryMode,maxPlayers:4});
 assert.equal(host.room.victoryMode,victoryMode);
 assert.equal((await host.listRooms()).rooms[0].victoryMode,victoryMode);
 await host.configure({mapId:'jade-valley'});assert.equal(host.room.victoryMode,'hq');
 await host.configure({mapId,deployment:'encounter'});
 const roomId=host.roomId;
 await guest.join({roomId});await guest.ready();
 await assert.rejects(guest.configure({victoryMode}),/房主/);
 await host.configure({victoryMode});
 assert.equal(host.room.players.find(p=>p.team===1).ready,false);
 await assert.rejects(host.configure({victoryMode:'other'}),/胜利条件/);
 await guest.ready();await host.start();
 assert.deepEqual(engine.rooms.get(roomId).sim.straitVictory,{alliance:null,seconds:0});
 await observer.spectate({roomId});assert.equal(observer.room.victoryMode,victoryMode);
 await assert.rejects(host.configure({victoryMode:'hq'}),/开始/);
});
