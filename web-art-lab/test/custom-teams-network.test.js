import test from 'node:test';
import assert from 'node:assert/strict';
import {createRTSServer} from '../server/rts-server.js';
import {NetworkClient} from '../src/rts/network-client.js';

async function fixture(t) {
 const app=createRTSServer({port:0});
 await app.start();
 const baseUrl=`http://127.0.0.1:${app.address().port}`,clients=[];
 const client=()=>{const value=new NetworkClient({baseUrl,storage:null,pollMs:60000});clients.push(value);return value;};
 t.after(async()=>{clients.forEach(value=>value.disconnect());await app.close();});
 return {app,baseUrl,client};
}

const assignments=room=>({
 teamMode:room.teamMode,
 humans:room.players.map(({id,team,allianceId,ready})=>({id,team,allianceId,ready})),
 ai:room.aiPlayers.map(({id,team,allianceId})=>({id,team,allianceId})),
});
const allAlliances=room=>[...room.players,...room.aiPlayers].map(player=>player.allianceId);
const rejectedWith=status=>error=>error.status===status;

test('custom rooms expose stable AI identities and initially assign distinct human and AI alliances',async t=>{
 const {client}=await fixture(t),host=client(),guest=client();
 const created=await host.create({teamMode:'custom',aiCount:2,maxPlayers:8});
 assert.equal(created.room.teamMode,'custom');
 assert.deepEqual(created.room.players.map(player=>player.allianceId),[0]);
 assert.deepEqual(created.room.aiPlayers,[
  {id:'ai:0',name:'电脑 1',team:1,allianceId:1,eliminated:false},
  {id:'ai:1',name:'电脑 2',team:2,allianceId:2,eliminated:false},
 ]);
 const joined=await guest.join({roomId:host.roomId});
 assert.deepEqual(joined.room.players.map(player=>player.allianceId),[0,3]);
 assert.deepEqual(joined.room.aiPlayers,[
  {id:'ai:0',name:'电脑 1',team:2,allianceId:1,eliminated:false},
  {id:'ai:1',name:'电脑 2',team:3,allianceId:2,eliminated:false},
 ]);
 assert.equal(new Set(allAlliances(joined.room)).size,4);
});

test('only the host may change other humans or AI; observers and forged targets are rejected',async t=>{
 const {client}=await fixture(t),host=client(),guest=client(),observer=client();
 await host.create({teamMode:'custom',aiCount:1});
 const joined=await guest.join({roomId:host.roomId}),hostId=joined.room.hostId,guestId=joined.room.players.find(player=>player.id!==hostId).id;
 await observer.spectate({roomId:host.roomId});
 let changed=await guest.setTeam(12);
 assert.equal(changed.room.players.find(player=>player.id===guestId).allianceId,12);
 changed=await host.setTeam(20,guestId);
 assert.equal(changed.room.players.find(player=>player.id===guestId).allianceId,20);
 changed=await host.setTeam(31,'ai:0');
 assert.equal(changed.room.aiPlayers[0].allianceId,31);
 const before=assignments(changed.room);
 for(const playerId of [hostId,'ai:0'])await assert.rejects(guest.setTeam(4,playerId),rejectedWith(403));
 await assert.rejects(guest.configure({teamMode:'teams'}),rejectedWith(403));
 for(const playerId of [undefined,guestId,'ai:0'])await assert.rejects(observer.setTeam(4,playerId),rejectedWith(403));
 for(const playerId of ['missing-player','ai:1','ai:-1','ai:0extra'])await assert.rejects(host.setTeam(4,playerId),rejectedWith(404));
 const after=await host.request(`/rooms/${host.roomId}/state?token=${host.token}`);
 assert.deepEqual(assignments(after.room),before);
});

test('alliance IDs must be integers from 0 through 31 without coercion or partial changes',async t=>{
 const {client}=await fixture(t),host=client(),guest=client();
 await host.create({teamMode:'teams',aiCount:1});
 await guest.join({roomId:host.roomId});
 const ready=await guest.ready(),before=assignments(ready.room);
 for(const allianceId of [-1,32,0.5,'0','31',null,true]){
  for(const playerId of [undefined,'ai:0'])await assert.rejects(host.setTeam(allianceId,playerId),error=>error.status===400&&/0—31/.test(error.message));
 }
 const after=await host.request(`/rooms/${host.roomId}/state?token=${host.token}`);
 assert.deepEqual(assignments(after.room),before);
});

test('actual manual changes switch teams to custom while no-ops and unrelated assignments are preserved',async t=>{
 const {client}=await fixture(t),host=client(),guest=client();
 await host.create({teamMode:'teams',aiCount:2});
 await guest.join({roomId:host.roomId});
 const ready=await guest.ready(),before=assignments(ready.room);
 let state=await host.setTeam(ready.room.players[0].allianceId);
 assert.deepEqual(assignments(state.room),before);
 state=await host.setTeam(ready.room.aiPlayers[0].allianceId,'ai:0');
 assert.deepEqual(assignments(state.room),before);
 state=await host.setTeam(17,'ai:0');
 assert.equal(state.room.teamMode,'custom');
 assert.deepEqual(state.room.players.map(player=>player.allianceId),ready.room.players.map(player=>player.allianceId));
 assert.equal(state.room.aiPlayers[0].allianceId,17);
 assert.equal(state.room.aiPlayers[1].allianceId,ready.room.aiPlayers[1].allianceId);
 assert.equal(state.room.players.find(player=>player.id!==state.room.hostId).ready,false);
 state=await host.configure({teamMode:'teams'});
 const resetHumanAlliances=state.room.players.map(player=>player.allianceId),resetAIAlliances=state.room.aiPlayers.map(player=>player.allianceId);
 assert.equal(resetHumanAlliances[1],1);
 state=await guest.setTeam(0);
 assert.equal(state.room.teamMode,'custom');
 assert.equal(state.room.players[0].allianceId,resetHumanAlliances[0]);
 assert.equal(state.room.players[1].allianceId,0);
 assert.deepEqual(state.room.aiPlayers.map(player=>player.allianceId),resetAIAlliances);
});

test('changing an AI alliance invalidates cached room state and the next poll sees every assignment',async t=>{
 const {app,client}=await fixture(t),host=client(),guest=client();
 await host.create({teamMode:'teams',aiCount:2});
 await guest.join({roomId:host.roomId});
 await guest.ready();
 const path=`/rooms/${host.roomId}/state?token=${guest.token}&after=-1`;
 const before=await guest.request(path),hits=app.responseStats().cacheHits;
 const cached=await guest.request(path);
 assert.deepEqual(cached,before);
 assert.equal(app.responseStats().cacheHits,hits+1);
 assert.equal(app.responseStats().entries,1);
 guest.receive(cached);
 const changed=await host.setTeam(17,'ai:0');
 assert.ok(changed.revision>cached.revision);
 assert.equal(app.responseStats().entries,0);
 clearTimeout(guest.timer);
 await guest.poll();
 assert.equal(guest.lastRevision,changed.revision);
 assert.equal(guest.room.teamMode,'custom');
 assert.deepEqual(allAlliances(guest.room),[0,1,17,1]);
 assert.deepEqual(assignments(guest.room),assignments(changed.room));
});

test('custom and shared-control configuration preserve alliances; teams rebuilds sorted humans and balanced AI',async t=>{
 const {client}=await fixture(t),host=client(),leaving=client(),later=client(),replacement=client();
 await host.create({teamMode:'custom',aiCount:2});
 await leaving.join({roomId:host.roomId});
 await later.join({roomId:host.roomId});
 await leaving.leave();
 const joined=await replacement.join({roomId:host.roomId});
 assert.deepEqual(joined.room.players.map(player=>player.team),[0,2,1]);
 for(const [index,player] of joined.room.players.entries())await host.setTeam(8+index,player.id);
 await host.setTeam(21,'ai:0');
 let state=await host.setTeam(31,'ai:1'),before=allAlliances(state.room);
 state=await host.configure({teamMode:'custom'});
 assert.deepEqual(allAlliances(state.room),before);
 for(const sharedControl of [true,false]){
  state=await host.configure({sharedControl});
  assert.equal(state.room.sharedControl,sharedControl);
  assert.deepEqual(allAlliances(state.room),before);
 }
 state=await host.configure({teamMode:'teams'});
 assert.deepEqual([...state.room.players].sort((a,b)=>a.team-b.team).map(player=>player.allianceId),[0,1,0]);
 assert.deepEqual(state.room.aiPlayers.map(player=>player.allianceId),[1,0]);
 before=allAlliances(state.room);
 state=await host.configure({teamMode:'custom'});
 assert.deepEqual(allAlliances(state.room),before);
});

test('new custom humans take the lowest alliance unused by every human and AI',async t=>{
 const {client}=await fixture(t),host=client(),guest=client(),third=client();
 await host.create({teamMode:'custom',aiCount:2});
 await host.setTeam(4);
 await host.setTeam(0,'ai:0');
 await host.setTeam(2,'ai:1');
 const joined=await guest.join({roomId:host.roomId});
 assert.deepEqual(joined.room.players.map(player=>player.allianceId),[4,1]);
 assert.deepEqual(joined.room.aiPlayers.map(player=>player.allianceId),[0,2]);
 await guest.leave();
 const reused=await third.join({roomId:host.roomId});
 assert.deepEqual(reused.room.players.map(player=>player.allianceId),[4,1]);
 assert.deepEqual(reused.room.aiPlayers.map(player=>player.allianceId),[0,2]);
});

test('explicit teams configuration reapplies the preset after a departing human leaves an uneven lobby',async t=>{
 const {client}=await fixture(t),host=client(),leaving=client(),later=client();
 await host.create({teamMode:'teams',aiCount:2});
 await leaving.join({roomId:host.roomId});
 await later.join({roomId:host.roomId});
 await leaving.leave();
 const before=await host.request(`/rooms/${host.roomId}/state?token=${host.token}`);
 assert.equal(before.room.teamMode,'teams');
 assert.deepEqual(before.room.players.map(player=>player.allianceId),[0,0]);
 const reset=await host.configure({teamMode:'teams'});
 assert.deepEqual(reset.room.players.map(player=>player.team),[0,2]);
 assert.deepEqual(reset.room.players.map(player=>player.allianceId),[0,1]);
 assert.deepEqual(reset.room.aiPlayers.map(player=>player.allianceId),[0,1]);
});

test('custom starts preserve three or more alliances in human seat order then AI order and reconnect restores them',async t=>{
 const {app,baseUrl,client}=await fixture(t),host=client(),leaving=client(),later=client(),replacement=client(),observer=client();
 await host.create({teamMode:'custom',aiCount:2});
 await leaving.join({roomId:host.roomId});
 await later.join({roomId:host.roomId});
 await leaving.leave();
 const joined=await replacement.join({roomId:host.roomId}),laterId=joined.room.players.find(player=>player.team===2).id,replacementId=joined.room.players.find(player=>player.team===1).id;
 await host.setTeam(7);
 await host.setTeam(9,laterId);
 await host.setTeam(11,replacementId);
 await host.setTeam(9,'ai:0');
 await host.setTeam(31,'ai:1');
 await observer.spectate({roomId:host.roomId});
 await Promise.all([later.ready(),replacement.ready()]);
 await assert.rejects(later.start(),rejectedWith(403));
 const started=await host.start(),room=app.rooms.get(host.roomId),expected=[7,11,9,9,31];
 assert.equal(started.room.teamMode,'custom');
 assert.deepEqual(started.room.players.map(player=>player.id),[started.room.hostId,replacementId,laterId]);
 assert.deepEqual(started.room.players.map(player=>player.team),[0,1,2]);
 assert.deepEqual(started.room.aiPlayers.map(player=>player.team),[3,4]);
 assert.deepEqual(room.sim.allianceIds,expected);
 assert.deepEqual(room.sim.aiTeams,[3,4]);
 assert.deepEqual(started.snapshot.state.allianceIds,expected);
 for(const playerId of [undefined,replacementId,'ai:0'])await assert.rejects(host.setTeam(5,playerId),rejectedWith(409));
 await assert.rejects(host.configure({teamMode:'teams'}),rejectedWith(409));
 await assert.rejects(observer.setTeam(5,'ai:0'),rejectedWith(403));
 const resumed=await client().reconnect({roomId:host.roomId,token:later.token,baseUrl});
 assert.equal(resumed.playerTeam,2);
 assert.equal(resumed.room.players.find(player=>player.id===laterId).allianceId,9);
 assert.deepEqual(resumed.room.aiPlayers,started.room.aiPlayers);
 assert.deepEqual(resumed.snapshot.state.allianceIds,expected);
});

test('AI elimination follows its actual battle seat and is exposed by the next room poll',async t=>{
 const {app,client}=await fixture(t),host=client(),leaving=client(),guest=client();
 await host.create({teamMode:'custom',aiCount:2});
 await leaving.join({roomId:host.roomId});
 await guest.join({roomId:host.roomId});
 await leaving.leave();
 await guest.ready();
 const started=await host.start(),room=app.rooms.get(host.roomId),ai=started.room.aiPlayers[1];
 assert.deepEqual(started.room.aiPlayers.map(player=>player.eliminated),[false,false]);
 assert.equal(ai.team,3);
 room.sim.units.find(unit=>unit.kind==='hq'&&unit.team===ai.team).hp=0;
 room.sim.checkResult();
 app.advance();
 clearTimeout(host.timer);
 await host.poll();
 assert.ok(host.lastRevision>started.revision);
 assert.deepEqual(host.room.aiPlayers.map(player=>player.eliminated),[false,true]);
 assert.equal(host.room.aiPlayers[1].id,ai.id);
 assert.equal(host.room.aiPlayers[1].team,ai.team);
 assert.equal(host.room.players.some(player=>player.eliminated),false);
});

test('a one-alliance start is rejected before human seats are compacted or a simulation is created',async t=>{
 const {app,baseUrl,client}=await fixture(t),host=client(),leaving=client(),later=client();
 await host.create({teamMode:'custom',aiCount:1});
 await leaving.join({roomId:host.roomId});
 const joined=await later.join({roomId:host.roomId}),laterId=joined.room.players.find(player=>player.team===2).id;
 await leaving.leave();
 await host.setTeam(17);
 await host.setTeam(17,laterId);
 await host.setTeam(17,'ai:0');
 const ready=await later.ready(),before=assignments(ready.room),room=app.rooms.get(host.roomId);
 assert.deepEqual(before.humans.map(player=>player.team),[0,2]);
 await assert.rejects(host.start(),error=>error.status===409&&/两支敌对联盟/.test(error.message));
 const failed=await host.request(`/rooms/${host.roomId}/state?token=${host.token}`);
 assert.deepEqual(assignments(failed.room),before);
 assert.equal(room.status,'lobby');
 assert.equal(room.sim,null);
 await host.setTeam(31,'ai:0');
 await later.ready();
 const started=await host.start();
 assert.deepEqual(started.snapshot.state.allianceIds,[17,17,31]);
 const resumed=await client().reconnect({roomId:host.roomId,token:later.token,baseUrl});
 assert.equal(resumed.playerTeam,1);
 assert.equal(resumed.room.players.find(player=>player.id===laterId).allianceId,17);
});

test('FFA denies manual assignment and keeps human and AI alliances unique across gaps and start',async t=>{
 const {app,client}=await fixture(t),host=client(),leaving=client(),later=client();
 await host.create({teamMode:'custom',aiCount:2});
 await leaving.join({roomId:host.roomId});
 await later.join({roomId:host.roomId});
 await leaving.leave();
 await host.setTeam(15);
 await host.setTeam(15,'ai:0');
 let state=await host.configure({teamMode:'ffa'});
 assert.deepEqual(state.room.players.map(player=>player.team),[0,2]);
 assert.equal(new Set(allAlliances(state.room)).size,4);
 for(const playerId of [undefined,'ai:0'])await assert.rejects(host.setTeam(0,playerId),rejectedWith(409));
 await assert.rejects(later.setTeam(0),rejectedWith(409));
 await later.ready();
 state=await host.start();
 assert.deepEqual(state.snapshot.state.allianceIds,[0,1,2,3]);
 assert.deepEqual(app.rooms.get(host.roomId).sim.allianceIds,[0,1,2,3]);
 assert.deepEqual(state.room.aiPlayers.map(player=>player.allianceId),[2,3]);
});
