import test from 'node:test';
import assert from 'node:assert/strict';
import {createRTSServer} from '../server/rts-server.js';
import {NetworkClient} from '../src/rts/network-client.js';

async function fixture(t){
 const app=createRTSServer({port:0});await app.start();const clients=[];
 const make=()=>{const c=new NetworkClient({baseUrl:`http://127.0.0.1:${app.address().port}`,storage:null,pollMs:60000});clients.push(c);return c;};
 t.after(async()=>{clients.forEach(c=>c.disconnect());await app.close();});return{app,make};
}
const state=c=>c.request(`/rooms/${c.roomId}/state?token=${c.token}`);
const fields=r=>({aiCount:r.aiCount,aiDifficulty:r.aiDifficulty,teamMode:r.teamMode,players:r.players,aiPlayers:r.aiPlayers});

test('host changes computer seats after humans join, preserves custom teams and invalidates readiness and cached polls',async t=>{
 const{make}=await fixture(t),host=make(),guest=make();
 await host.create({maxPlayers:6,teamMode:'custom',aiCount:1,aiDifficulty:'easy'});
 await host.setTeam(0,'ai:0');
 await guest.join({roomId:host.roomId});await guest.ready();
 const before=await state(guest);
 const changed=await host.configure({aiCount:3});
 assert.equal(changed.room.aiDifficulty,'easy');assert.equal(changed.room.aiPlayers[0].allianceId,0);
 assert.deepEqual(changed.room.aiPlayers.map(p=>p.id),['ai:0','ai:1','ai:2']);
 assert.deepEqual(changed.room.players.map(p=>p.allianceId),before.room.players.map(p=>p.allianceId));
 assert.equal(changed.room.players.find(p=>p.id!==changed.room.hostId).ready,false);
 const polled=await guest.request(`/rooms/${guest.roomId}/state?token=${guest.token}&after=${before.revision}`);
 assert.equal(polled.room.aiCount,3);assert.ok(polled.revision>before.revision);
 await host.setTeam(0,'ai:1');
 const smaller=await host.configure({aiCount:2});assert.deepEqual(smaller.room.aiPlayers.map(p=>p.allianceId),[0,0]);
 const empty=await host.configure({aiCount:0});assert.deepEqual(empty.room.aiPlayers,[]);
});

test('capacity includes disconnected humans, full rooms allow no extra bot and removing one frees a human seat',async t=>{
 const{app,make}=await fixture(t),host=make(),guest=make(),later=make();
 await host.create({maxPlayers:3,aiCount:1});await guest.join({roomId:host.roomId});
 const room=app.rooms.get(host.roomId);room.players[1].connected=false;
 await assert.rejects(host.configure({aiCount:2}),e=>e.status===400);
 await assert.rejects(later.join({roomId:host.roomId}),e=>e.status===409);
 await host.configure({aiCount:0});const joined=await later.join({roomId:host.roomId});assert.equal(joined.room.players.length,3);
});

test('host can fill all 32 mixed seats and team presets keep the computer sides balanced',async t=>{
 const{make}=await fixture(t),host=make();await host.create({maxPlayers:32,teamMode:'teams'});
 const full=await host.configure({aiCount:31});assert.equal(full.room.playerCount,32);
 const counts=[0,0];for(const p of [...full.room.players,...full.room.aiPlayers])counts[p.allianceId]++;
 assert.deepEqual(counts,[16,16]);await assert.rejects(host.configure({aiCount:32}),e=>e.status===400);
});

test('invalid bot settings are atomic, non-host and observers are denied, unchanged settings retain readiness',async t=>{
 const{make}=await fixture(t),host=make(),guest=make(),observer=make();
 await assert.rejects(host.create({aiDifficulty:'impossible'}),e=>e.status===400);
 await host.create({maxPlayers:4,aiCount:1});await guest.join({roomId:host.roomId});await observer.spectate({roomId:host.roomId});await guest.ready();
 const before=await state(host);
 for(const c of [guest,observer])await assert.rejects(c.configure({aiCount:0,aiDifficulty:'hard'}),e=>e.status===403);
 for(const aiCount of [-1,1.5,'1',null,4])await assert.rejects(host.configure({aiCount,teamMode:'custom'}),e=>e.status===400);
 for(const aiDifficulty of ['unknown',null,true,{},'__proto__'])await assert.rejects(host.configure({aiCount:0,aiDifficulty}),e=>e.status===400);
 assert.deepEqual(fields((await state(host)).room),fields(before.room));
 const noop=await host.configure({aiCount:1,aiDifficulty:'normal'});assert.equal(noop.revision,before.revision);
});

test('mixed human and AI alliances and chosen difficulty reach the authoritative simulation; battle locks setup and reconnect retains it',async t=>{
 const{app,make}=await fixture(t),host=make(),guest=make();
 await host.create({teamMode:'custom',maxPlayers:4});await guest.join({roomId:host.roomId});
 await host.configure({aiCount:2,aiDifficulty:'hard'});
 await host.setTeam(0);await guest.setTeam(0);await host.setTeam(1,'ai:0');await host.setTeam(1,'ai:1');await guest.ready();
 const started=await host.start(),sim=app.rooms.get(host.roomId).sim;
 assert.deepEqual(sim.aiTeams,[2,3]);assert.deepEqual(sim.allianceIds,[0,0,1,1]);assert.equal(sim.aiDifficulty,'hard');
 assert.equal(started.snapshot.state.aiDifficulty,'hard');
 await assert.rejects(host.configure({aiCount:1}),e=>e.status===409);
 await assert.rejects(host.configure({aiDifficulty:'easy'}),e=>e.status===409);
 const resumed=await guest.reconnect({roomId:guest.roomId,token:guest.token,baseUrl:guest.baseUrl});
 assert.equal(resumed.room.aiCount,2);assert.equal(resumed.room.aiDifficulty,'hard');
 assert.deepEqual(resumed.snapshot.state.allianceIds,[0,0,1,1]);
});
