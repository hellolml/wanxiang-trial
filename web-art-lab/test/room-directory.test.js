import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoomEngine} from '../src/rts/room-engine.js';
import {NetworkClient} from '../src/rts/network-client.js';
function fixture(t,options={}){
 const engine=createRoomEngine(options),clients=[];
 const fetchImpl=async(path,options={})=>{let response;try{await engine.handle({method:options.method??'GET'},{reply(status,data){response=new Response(JSON.stringify(data),{status});}},new URL(path,'http://localhost'),options.body?JSON.parse(options.body):{});}catch(e){response=new Response(JSON.stringify({ok:false,reason:e.message}),{status:e.status??500});}return response;};
 const client=()=>{const c=new NetworkClient({fetchImpl,storage:null,pollMs:100000});clients.push(c);return c;};
 t.after(()=>{clients.forEach(c=>c.disconnect());engine.close();});return{engine,client};
}
test('portable Android and desktop room engine lists public rooms without exposing private rooms or secrets',async t=>{
 const {client}=fixture(t),host=client(),privateHost=client(),viewer=client();
 await host.create({roomName:'青玉集结',password:'jade-secret',maxPlayers:8,aiCount:2});await privateHost.create({visibility:'private',password:'private-secret'});
 const list=await viewer.listRooms();assert.equal(list.rooms.length,1);assert.equal(list.rooms[0].roomName,'青玉集结');assert.equal(list.rooms[0].mapId,'jade-valley');assert.equal(list.rooms[0].passwordRequired,true);assert.equal(list.rooms[0].playerCount,3);
 assert.doesNotMatch(JSON.stringify(list),/jade-secret|private-secret|passwordHash|passwordSalt|token/);
 await assert.rejects(viewer.join({roomId:host.roomId,password:'wrong'}),/密码/);await viewer.join({roomId:host.roomId,password:'jade-secret'});assert.equal(viewer.room.players.length,2);
 const observer=client();await assert.rejects(observer.spectate({roomId:host.roomId}),/密码/);await observer.spectate({roomId:host.roomId,password:'jade-secret'});assert.equal(observer.observer,true);
});
test('host map and fog edits reset guest readiness, propagate revision, lock newcomers, and preserve reconnects',async t=>{
 const {client,engine}=fixture(t),host=client(),guest=client(),newcomer=client();await host.create({password:'secret',maxPlayers:4,aiCount:1,teamMode:'teams'});await guest.join({roomId:host.roomId,password:'secret'});await guest.ready();const revision=engine.rooms.get(host.roomId).revision;
 await assert.rejects(guest.configure({mapId:'azure-islands'}),/房主/);const edited=await host.configure({mapId:'azure-islands',fogEnabled:false,locked:true});assert.ok(edited.revision>revision);assert.equal(edited.room.mapId,'azure-islands');assert.equal(edited.room.fogEnabled,false);assert.equal(edited.room.players.find(p=>p.id!==edited.room.hostId).ready,false);
 await assert.rejects(newcomer.join({roomId:host.roomId,password:'secret'}),/锁定/);await assert.rejects(newcomer.spectate({roomId:host.roomId,password:'secret'}),/锁定/);
 await guest.reconnect({roomId:guest.roomId,token:guest.token,baseUrl:''});await guest.ready();await host.start();const sim=engine.rooms.get(host.roomId).sim;assert.equal(sim.playerCount,3);assert.equal(sim.mapId,'azure-islands');assert.equal(sim.fogEnabled,false);assert.equal(sim.aiTeams.length,1);
 await assert.rejects(host.configure({mapId:'jade-valley'}),/开始/);
});
test('private rooms support invitations and password hashing cannot overbook the server',async t=>{
 const {client,engine}=fixture(t,{maxRooms:1}),a=client(),b=client();const results=await Promise.allSettled([a.create({visibility:'private',password:'a'}),b.create({password:'b'})]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(engine.rooms.size,1);const winner=a.roomId?a:b,guest=client();assert.equal((await guest.listRooms()).rooms.length,winner===a?0:1);await guest.join({roomId:winner.roomId,password:winner===a?'a':'b'});assert.equal(guest.room.players.length,2);
});

test('portable multiplayer host accepts repair/recycle, mirrors orders, and refuses foreign recycling',async t=>{
 const {client,engine}=fixture(t),host=client(),guest=client();await host.create({mapId:'jade-plains',fogEnabled:false,maxPlayers:2});await guest.join({roomId:host.roomId});await guest.ready();await host.start();
 let view;host.onState=data=>{if(data.snapshot)view=data.snapshot.state;};const room=engine.rooms.get(host.roomId),sim=room.sim,target=sim.units.find(u=>u.team===0&&u.kind==='scout'),repairer=sim.spawn('engineer',0,{x:target.x+2,z:target.z});target.hp=20;
 const send=async(c,type,payload)=>{const ack=c.command(type,payload);engine.advance();return ack;};
 assert.equal((await send(host,'repair',{ids:[repairer.id],targetId:target.id})).ok,true);for(let i=0;i<20;i++)engine.advance();assert.ok(target.hp>20);
 view=(await host.request(`/rooms/${host.roomId}/state?token=${host.token}`)).snapshot.state;assert.equal(view.units.find(u=>u.id===repairer.id).orderQueue[0].type,'repair');
 await assert.rejects(send(guest,'recycle',{id:target.id}),/其他玩家/);assert.ok(target.hp>0);
 const bank=sim.banked[0];assert.equal((await send(host,'recycle',{id:target.id})).ok,true);view=(await host.request(`/rooms/${host.roomId}/state?token=${host.token}`)).snapshot.state;assert.ok(view.units.find(u=>u.id===target.id).recycleJob);
 for(let i=0;i<101;i++)engine.advance();assert.equal(target.hp,0);assert.ok(sim.banked[0]>bank);view=(await host.request(`/rooms/${host.roomId}/state?token=${host.token}`)).snapshot.state;assert.ok(!view.units.some(u=>u.id===target.id&&u.hp>0));
});
