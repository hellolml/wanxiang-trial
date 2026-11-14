import test from 'node:test';
import assert from 'node:assert/strict';
import {BaseBattle,executeCommand} from '../src/rts/base-battle.js';
import {serializeBattle,deserializeBattle,snapshotForTeam,saveBattle} from '../src/rts/serialization.js';
import {NetworkClient} from '../src/rts/network-client.js';
import {createRTSServer} from '../server/rts-server.js';
import {ENTITIES,REFITS,UNIT_CAP,statsFor} from '../src/rts/definitions.js';
import {rebuildSpatial,updateVisibility} from '../src/rts/visibility.js';
const advance=(s,time)=>{for(let i=0;i<Math.ceil(time/.05);i++)s.tick(.05);};
const own=(s,kind,team=0)=>s.units.find(u=>u.team===team&&u.kind===kind&&u.hp>0);
const fresh=options=>new BaseBattle({ai:false,opening:'standard',mapId:'legacy-frontier',...options});

test('damaged saves are rejected before installation while normal filtered snapshots remain readable',()=>{
 const original=fresh(),valid=serializeBattle(original),before=saveBattle(original);
 const invalidations=[s=>delete s.world,s=>s.world.coastZ=s.world.minZ,s=>delete s.oil,s=>delete s.nodes,s=>delete s.spawnLocations,s=>delete s.teams,s=>delete s.aiTeams,s=>delete s.events,s=>delete s.units[0].queue,s=>s.units[0].level=0,s=>s.units[0].buildRemaining='bad',s=>s.units[0].upgrade={remaining:1,total:0},s=>s.units[0].refit={remaining:1,total:4,cost:'bad'},s=>s.units[0].goal={x:0},s=>s.units[0].queue=[{kind:'tank',remaining:NaN,total:4,cost:1}]];
 for(const corrupt of invalidations){const damaged=structuredClone(valid);corrupt(damaged.state);assert.throws(()=>deserializeBattle(damaged));assert.equal(saveBattle(original),before,'failed import must not mutate the active simulation');}
 assert.ok(deserializeBattle(snapshotForTeam(original,0)) instanceof BaseBattle);
});

test('versioned save restores dynamic state, frozen projectiles, Sets, typed fog and identical continuation',()=>{
 const s=fresh();s.wallet[0]=10000;s.spawn('lab',0,{x:-34,z:-2});s.spawn('repair_bay',0,{x:-25,z:16});
 const refit=s.spawn('tank',0,{x:-21,z:16});s.refitUnit(refit.id);assert.ok(s.build('factory',{x:-24,z:5}).ok);
 const a=s.spawn('destroyer',0,{x:0,z:0}),b=s.spawn('tank',1,{x:12,z:0});a.level=2;a.hp=statsFor(a).hp;assert.equal(s.attack(a,b),true);assert.ok(s.projectiles.length);
 s.projectiles[0].hitIds.add(987);a.modules=['heat_armor'];a.burnUntil=20;a.burnBy=1;a.slowUntil=30;a.ammo=2;a.cargoIds=[];s.fog={0:new Uint8Array([0,1,2]),1:new Set(['a'])};s.explored={0:{'0,0':true}};s.nextAI=Infinity;s.paused=true;
 const restored=deserializeBattle(saveBattle(s));assert.deepEqual(serializeBattle(restored),serializeBattle(s));assert.ok(restored.projectiles[0].hitIds instanceof Set);assert.ok(Object.isFrozen(restored.projectiles[0].profile));assert.ok(Object.isFrozen(restored.projectiles[0].profile.targets));assert.ok(restored.fog[0] instanceof Uint8Array);assert.equal(restored.refitCheck(refit.id),'已在改装队列中');
 restored.tick(.1);assert.equal(restored.time,s.time);s.paused=false;restored.paused=false;advance(s,1);advance(restored,1);assert.deepEqual(serializeBattle(restored),serializeBattle(s));assert.throws(()=>deserializeBattle({...serializeBattle(s),version:999}),/版本/);
});

test('network snapshots exclude hidden enemies, private economy and other player fog/queues',()=>{
 const s=fresh({playerCount:32});advance(s,.05);s.wallet[31]=99999;own(s,'hq',31).queue=[{kind:'tank',remaining:1,total:1,cost:1}];
 const filtered=deserializeBattle(snapshotForTeam(s,0));assert.equal(filtered.playerCount,32);assert.equal(filtered.wallet[31],0);assert.ok(filtered.units.every(u=>u.team===0));assert.deepEqual(Object.keys(filtered.visibility),['0']);assert.deepEqual(Object.keys(filtered.explored),['0']);
 const enemy=s.spawn('tank',31,{x:s.spawnLocations[0].x+7,z:10});enemy.goal={x:500,z:5};enemy.queue=[{kind:'scout'}];rebuildSpatial(s);updateVisibility(s);const visible=deserializeBattle(snapshotForTeam(s,0)).units.find(u=>u.id===enemy.id);assert.ok(visible);assert.equal(visible.goal,undefined);assert.deepEqual(visible.queue,[]);
});

test('legacy saves retain 32 coastal slots, equal resources, independent team orders, cap reservations and core HQ elimination',()=>{
 const s=fresh({playerCount:32});assert.equal(s.units.length,32*4);assert.equal(new Set(s.spawnLocations.map(p=>p.x)).size,32);for(const team of s.teams){assert.equal(s.wallet[team],1800);assert.equal(s.population(team),3);assert.equal(s.spawnLocations[team].z-s.world.coastZ,16.5);assert.equal(s.oil[team].x,s.spawnLocations[team].x);}
 const unit=own(s,'scout',31),foreign=own(s,'scout',0);assert.equal(executeCommand(s,{type:'move',payload:{ids:[unit.id],point:{x:unit.x-6,z:6}}},31).ok,true);assert.ok(unit.goal);assert.equal(foreign.goal,null);assert.equal(executeCommand(s,{type:'stop',payload:{ids:[foreign.id]}},31).ok,false);assert.equal(executeCommand(s,{type:'build',payload:{kind:'turret',point:{x:NaN,z:0}}},31).ok,false);
 s.wallet[31]=100000;for(let i=s.population(31);i<UNIT_CAP-1;i++)s.spawn('scout',31,{x:unit.x,z:24});const hq=own(s,'hq',31);assert.equal(s.enqueue(hq.id,'scout',31).ok,true);assert.equal(s.enqueue(hq.id,'scout',31).ok,false);
 hq.hp=0;s.checkResult();assert.ok(s.eliminated.includes(31));assert.equal(s.result,null);assert.equal(s.population(31),0);for(const u of s.units)if(u.kind==='hq'&&u.team!==5)u.hp=0;s.checkResult();assert.equal(s.winnerTeam,5);assert.equal(s.result,'team:5');
});

test('refit batches deduplicate IDs, quote aggregate funds and retain three seconds of combat pause',()=>{
 const s=fresh();s.wallet[0]=10000;s.spawn('lab',0,{x:-34,z:-2});const bay=s.spawn('repair_bay',0,{x:-25,z:16});const a=s.spawn('tank',0,{x:-21,z:16}),b=s.spawn('tank',0,{x:-22,z:21});const quote=s.quoteRefit([a.id,a.id,b.id]);assert.equal(quote.eligible.length,2);assert.equal(quote.cost,REFITS.tank.cost[0]*2);s.wallet[0]=quote.cost-1;assert.equal(s.refitBatch([a.id,b.id]).ok,false);assert.equal(a.refit,null);s.wallet[0]=quote.cost;assert.equal(s.refitBatch([a.id,b.id]).ok,true);assert.equal(s.wallet[0],0);advance(s,.2);s.damage({team:1},a,10);const remaining=a.refit.remaining;advance(s,2.9);assert.equal(a.refit.remaining,remaining);advance(s,.2);assert.ok(a.refit.remaining<remaining);bay.hp=0;const expected=Math.floor(a.refit.cost*a.refit.remaining/a.refit.total);assert.equal(s.cancelRefit(a.id).refund,expected);assert.equal(a.hold,true);
});

test('air, sea and experimental refits use their respective service facilities',()=>{
 const s=fresh();s.wallet[0]=50000;s.spawn('lab',0,{x:-34,z:-2}).level=3;
 for(const [kind,facility,point]of [['gunship','airfield',{x:-30,z:-4}],['patrol','shipyard',{x:-10,z:-14}],['bastion','experimental',{x:6,z:5}]]){const u=s.spawn(kind,0,point);assert.match(s.refitCheck(u.id),new RegExp(ENTITIES[facility].name));const b=s.spawn(facility,0,{x:point.x,z:facility==='shipyard'?-8.5:point.z+5});assert.equal(s.refitUnit(u.id).ok,true,kind);assert.equal(u.refit.facilityId,b.id);}
});

test('mobile factories produce only while deployed, carrier drones pay funds and reserve limited capacity',()=>{
 const s=fresh();s.wallet[0]=100000;s.spawn('lab',0,{x:-34,z:-2}).level=3;s.spawn('experimental',0,{x:-12,z:5});const mobile=s.spawn('mobile_fortress',0,{x:-20,z:17});assert.equal(s.enqueue(mobile.id,'tank').ok,true);const first=mobile.queue[0].remaining;mobile.goal={x:10,z:17};advance(s,1);assert.equal(mobile.queue[0].remaining,first);s.stop([mobile.id]);advance(s,4);assert.ok(mobile.queue[0].remaining<first);
 const carrier=s.spawn('carrier',0,{x:15,z:-20});const before=s.wallet[0];for(let i=0;i<statsFor(carrier).carrierDrones;i++)assert.equal(s.enqueue(carrier.id,'light_gunship').ok,true);assert.equal(s.wallet[0],before-ENTITIES.light_gunship.cost*statsFor(carrier).carrierDrones);assert.equal(s.enqueue(carrier.id,'light_gunship').ok,false);advance(s,20);const drones=s.units.filter(u=>u.carrierId===carrier.id);assert.equal(drones.length,statsFor(carrier).carrierDrones);assert.equal(s.enqueue(carrier.id,'light_gunship').ok,false);drones[0].hp=0;assert.equal(s.enqueue(carrier.id,'light_gunship').ok,true);
});

test('factory auto refit orders reserve upgrade funds once and restore paid progress from save',()=>{
 const s=fresh();s.wallet[0]=10000;s.spawn('lab',0,{x:-34,z:-2}).level=3;const bay=s.spawn('repair_bay',0,{x:-25,z:16});bay.level=2;const factory=s.spawn('factory',0,{x:-24,z:5});s.setAutoRefit(factory.id,3);const cost=ENTITIES.tank.cost+REFITS.tank.cost[0]+REFITS.tank.cost[1],before=s.wallet[0];assert.equal(s.enqueue(factory.id,'tank').ok,true);assert.equal(s.wallet[0],before-cost);assert.equal(factory.queue[0].cost,cost);const copy=deserializeBattle(saveBattle(s));const spent=copy.spent[0];advance(copy,60);const recruit=copy.units.find(u=>u.kind==='tank'&&u.team===0);assert.ok(recruit);assert.equal(recruit.level,3);assert.equal(copy.spent[0],spent);assert.equal(recruit.hold,true);const cancelBefore=s.wallet[0];assert.equal(s.cancelQueue(factory.id,0).ok,true);assert.equal(s.wallet[0],cancelBefore+cost);
});

function prepaidRecruitFixture(destroy=null){
 const s=fresh();s.wallet[0]=10000;const lab=s.spawn('lab',0,{x:-34,z:-2});lab.level=3;const bay=s.spawn('repair_bay',0,{x:-25,z:16});bay.level=2;const factory=s.spawn('factory',0,{x:-24,z:5});factory.rally={x:-8,z:16};s.setAutoRefit(factory.id,3);assert.equal(s.enqueue(factory.id,'tank').ok,true);
 if(destroy)s.damage({team:1},destroy==='lab'?lab:bay,100000);
 let recruit;for(let i=0;i<600&&!recruit;i++){s.tick(.05);recruit=s.units.find(u=>u.kind==='tank'&&u.team===0);}assert.ok(recruit);return{s,recruit,rally:{...factory.rally}};
}

test('cancelling a travelling prepaid Mk III refit returns both levels and restores the factory rally',()=>{
 const {s,recruit,rally}=prepaidRecruitFixture(),copy=deserializeBattle(saveBattle(s)),u=copy.units.find(v=>v.id===recruit.id),wallet=copy.wallet[0],spent=copy.spent[0];assert.ok(u.refit);assert.equal(u.refit.remaining,u.refit.total);assert.equal(u.prepaidRefits[1],REFITS.tank.cost[1]);
 const refund=REFITS.tank.cost[0]+REFITS.tank.cost[1],result=executeCommand(copy,{type:'cancelRefit',payload:{id:u.id}},0);assert.equal(result.refund,refund);assert.equal(copy.wallet[0],wallet+refund);assert.equal(copy.spent[0],spent-refund);assert.deepEqual(u.goal,rally);assert.equal(u.hold,true);assert.equal(u.refit,null);assert.equal(u.autoRefitTarget,null);assert.deepEqual(u.prepaidRefits,[]);assert.equal(u.autoRefitReason,'');assert.equal(copy.cancelRefit(u.id).ok,false,'cancellation cannot refund twice');
});

test('cancelling partial prepaid refit refunds unused current work and all future-level fees',()=>{
 const {s,recruit,rally}=prepaidRecruitFixture();for(let i=0;i<600&&recruit.refit?.remaining>recruit.refit?.total-1;i++)s.tick(.05);assert.equal(recruit.level,1);assert.ok(recruit.refit.remaining<recruit.refit.total);
 const expected=Math.floor(recruit.refit.cost*recruit.refit.remaining/recruit.refit.total)+REFITS.tank.cost[1],wallet=s.wallet[0],spent=s.spent[0];assert.equal(s.cancelRefit(recruit.id).refund,expected);assert.equal(s.wallet[0],wallet+expected);assert.equal(s.spent[0],spent-expected);assert.deepEqual(recruit.goal,rally);advance(s,1);assert.equal(recruit.level,1);assert.equal(recruit.refit,null);assert.equal(recruit.autoRefitTarget,null);
});

test('cancelling prepaid waiting refit works after research or service destruction before recruitment',()=>{
 for(const destroyed of ['lab','bay']){const {s,recruit,rally}=prepaidRecruitFixture(destroyed);assert.equal(recruit.refit,null);assert.equal(recruit.autoRefitTarget,3);assert.ok(recruit.autoRefitReason);const copy=deserializeBattle(saveBattle(s)),u=copy.units.find(v=>v.id===recruit.id),wallet=copy.wallet[0],spent=copy.spent[0],refund=REFITS.tank.cost[0]+REFITS.tank.cost[1];
  assert.equal(executeCommand(copy,{type:'cancelRefit',payload:{id:u.id}},1).ok,false);assert.equal(executeCommand(copy,{type:'cancelRefit',payload:{id:u.id}},0).refund,refund);assert.equal(copy.wallet[0],wallet+refund);assert.equal(copy.spent[0],spent-refund);assert.deepEqual(u.goal,rally);assert.deepEqual(u.prepaidRefits,[]);assert.equal(u.autoRefitReason,'');assert.equal(u.autoRefitTarget,null);assert.equal(copy.cancelRefit(u.id).ok,false);
 }
});

test('32 actual HTTP clients join, ready, start, receive own state, command, reconnect and enforce room authority',async t=>{
 const app=createRTSServer({port:0});await app.start();t.after(()=>app.close());const baseUrl=`http://127.0.0.1:${app.address().port}`,clients=Array.from({length:32},()=>new NetworkClient({baseUrl,pollMs:10000,storage:null}));t.after(()=>clients.forEach(c=>c.disconnect()));
 const created=await clients[0].create({name:'host',maxPlayers:32});const roomId=created.room.id;await Promise.all(clients.slice(1).map((c,i)=>c.join({roomId,name:`client-${i+1}`})));assert.equal(app.rooms.get(roomId).players.length,32);assert.equal(new Set(clients.map(c=>c.playerTeam)).size,32);
 const extra=new NetworkClient({baseUrl,storage:null});await assert.rejects(extra.join({roomId,name:'overflow'}),/房间已满/);await assert.rejects(clients[1].start(),/仅房主/);await assert.rejects(clients[0].start(),/准备/);await Promise.all(clients.map(c=>c.ready(true)));const started=await clients[0].start();assert.equal(started.room.playerCount,32);assert.equal(started.snapshot.state.playerCount,32);
 const states=await Promise.all(clients.map(c=>c.request(`/rooms/${roomId}/state?token=${c.token}`)));const ownIds=states.map(d=>deserializeBattle(d.snapshot).units.find(u=>u.team===d.playerTeam&&u.kind==='scout').id);
 const acks=await Promise.all(clients.map((c,i)=>c.command('order',{ids:[ownIds[i]],point:{x:app.rooms.get(roomId).sim.spawnLocations[c.playerTeam].x,z:7}})));assert.ok(acks.every(a=>a.ok&&a.tick>0));
 await assert.rejects(clients[0].command('stop',{ids:[ownIds[1]]}),/其他玩家/);const recovering=new NetworkClient({baseUrl,storage:null,pollMs:10000});t.after(()=>recovering.disconnect());const restored=await recovering.reconnect({roomId,token:clients[31].token,baseUrl});assert.equal(restored.playerTeam,clients[31].playerTeam);assert.ok(restored.snapshot);assert.equal(restored.nextSequence,1);const impostor=new NetworkClient({baseUrl,storage:null});t.after(()=>impostor.disconnect());await assert.rejects(impostor.reconnect({roomId,token:'spoofed-token',baseUrl}),/令牌/);
 const paid=app.rooms.get(roomId).sim.wallet[0];const command=await clients[0].command('enqueue',{id:own(app.rooms.get(roomId).sim,'hq').id,kind:'scout'});const same=await clients[0].request(`/rooms/${roomId}/command`,{token:clients[0].token,sequence:command.sequence,command:{type:'enqueue',payload:{id:own(app.rooms.get(roomId).sim,'hq').id,kind:'scout'}}});assert.deepEqual(same,command);assert.ok(app.rooms.get(roomId).sim.wallet[0]>=paid-ENTITIES.scout.cost);
 const construction=await clients[0].command('build',{kind:'extractor',point:app.rooms.get(roomId).sim.oil[0]});const restoredHost=new NetworkClient({baseUrl,storage:null,pollMs:10000});t.after(()=>restoredHost.disconnect());const recovery=await restoredHost.reconnect({roomId,token:clients[0].token,baseUrl}),rejoined=deserializeBattle(recovery.snapshot);assert.equal(own(rejoined,'hq').queue[0].kind,'scout');assert.ok(rejoined.units.find(u=>u.id===construction.unitId).buildRemaining>0);assert.ok(rejoined.units.some(u=>u.buildJobs.includes(construction.unitId)));const current=app.rooms.get(roomId).sim;assert.equal(rejoined.spent[0],current.spent[0]);assert.ok(Math.abs(rejoined.wallet[0]+current.earned[0]-rejoined.earned[0]-current.wallet[0])<1e-6,'reconnect preserves spend and income at the snapshot time');
});

test('disconnected lobby slots remain reserved and expire before replacement joins',async t=>{
 const app=createRTSServer({port:0,disconnectMs:60,reservationMs:220,tickMs:20});await app.start();t.after(()=>app.close());const baseUrl=`http://127.0.0.1:${app.address().port}`,a=new NetworkClient({baseUrl,storage:null,pollMs:25}),b=new NetworkClient({baseUrl,storage:null,pollMs:25}),replacement=new NetworkClient({baseUrl,storage:null,pollMs:25});t.after(()=>[a,b,replacement].forEach(c=>c.disconnect()));
 const room=await a.create({maxPlayers:2});await b.join({roomId:room.room.id});const token=b.token;b.disconnect();await new Promise(r=>setTimeout(r,110));assert.equal(app.rooms.get(a.roomId).players.find(p=>p.token===token).connected,false);await assert.rejects(replacement.join({roomId:a.roomId}),/房间已满/);await new Promise(r=>setTimeout(r,160));await replacement.join({roomId:a.roomId});assert.equal(app.rooms.get(a.roomId).players.length,2);await assert.rejects(b.reconnect({roomId:a.roomId,token,baseUrl}),/令牌|保留/);
});

test('amphibious builder reaches shore construction; malformed commands cannot corrupt economy',()=>{
 const s=fresh();s.wallet[0]=10000;const builder=s.spawn('amphibious_builder',0,{x:-31,z:-18});const site=s.build('shipyard',{x:-31,z:-8.5});assert.ok(site.ok,site.reason);for(const u of s.units)if(statsFor(u).builder&&u.team===0)s.stop([u.id]);assert.equal(s.assignBuilder(site.unit.id,0,builder.id).ok,true);advance(s,30);assert.equal(site.unit.buildRemaining,0);assert.ok(builder.z>-13);
 const before=s.wallet[0];for(const kind of ['__proto__','constructor','unknown'])assert.equal(executeCommand(s,{type:'build',payload:{kind,point:{x:-10,z:10}}},0).ok,false);assert.equal(s.wallet[0],before);assert.ok(Number.isFinite(before));assert.equal(executeCommand(s,{type:'order',payload:{ids:[builder.id,builder.id],point:{x:0,z:1}}},0).ok,false);
});


test('expired remote room still clears local identity and permits creating a fresh room',async t=>{
 const values=new Map([['wanxiang.rts.session','old-session']]),storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 const calls=[],fetchImpl=async(url,options)=>{calls.push({url,signal:options.signal});return url.endsWith('/leave')?new Response(JSON.stringify({ok:false,reason:'房间不存在'}),{status:404}):new Response(JSON.stringify({ok:true,token:'new-token',playerTeam:0,revision:1,room:{id:'NEWROOM',status:'lobby',players:[]}}),{status:201});};
 const c=new NetworkClient({storage,fetchImpl,pollMs:10000});t.after(()=>c.disconnect());c.roomId='OLDROOM';c.token='old-token';c.room={id:'OLDROOM'};c.running=true;await assert.rejects(c.leave(),/房间不存在/);assert.equal(c.roomId,null);assert.equal(c.token,null);assert.equal(c.room,null);assert.equal(c.running,false);assert.equal(values.has('wanxiang.rts.session'),false);await c.create();assert.equal(c.roomId,'NEWROOM');assert.equal(c.token,'new-token');assert.ok(calls.every(c=>c.signal instanceof AbortSignal));
});


test('failed reconnect cannot turn an offline client into a ghost online session',async()=>{
 const fetchImpl=async()=>new Response(JSON.stringify({ok:false,reason:'席位保留时间已到'}),{status:410}),c=new NetworkClient({storage:null,fetchImpl,baseUrl:'http://current'});await assert.rejects(c.reconnect({roomId:'EXPIRED',token:'expired-token',baseUrl:'http://old-server'}),/保留/);assert.equal(c.roomId,null);assert.equal(c.token,null);assert.equal(c.baseUrl,'http://current');assert.equal(c.running,false);
 c.roomId='LIVE';c.token='valid';c.sequence=8;await assert.rejects(c.reconnect({roomId:'EXPIRED',token:'expired-token'}),/先离开/);assert.equal(c.roomId,'LIVE');assert.equal(c.token,'valid');assert.equal(c.sequence,8);
});

test('a stale in-flight room poll cannot reinstall the session after leaving',async()=>{
 const states=[],c=new NetworkClient({storage:null,onState:s=>states.push(s)});c.roomId='OLD';c.token='old-token';c.running=true;let release;c.request=()=>new Promise(resolve=>release=resolve);const pending=c.poll();c.disconnect();c.roomId=null;c.token=null;release({ok:true,revision:2,room:{id:'OLD'},snapshot:{state:{time:10}}});await pending;assert.equal(states.length,0);assert.equal(c.roomId,null);
});
