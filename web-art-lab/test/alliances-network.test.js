import test from 'node:test';
import assert from 'node:assert/strict';
import {BaseBattle,executeCommand} from '../src/rts/base-battle.js';
import {TrainingBattle,canTarget} from '../src/units/combat.js';
import {areAllied,areEnemies,canControl,transferResources} from '../src/rts/alliances.js';
import {rebuildSpatial,updateVisibility,isVisibleTo,visibilityAt,jammerStrength} from '../src/rts/visibility.js';
import {serializeBattle,deserializeBattle,snapshotForTeam,snapshotForObserver} from '../src/rts/serialization.js';
import {createRTSServer} from '../server/rts-server.js';
import {interceptProjectiles} from '../src/rts/tactical-systems.js';
import {NetworkClient} from '../src/rts/network-client.js';
import {LEGACY_MAP_ID,DEFAULT_MAP_ID} from '../src/rts/maps.js';
const fresh=extra=>new BaseBattle({ai:false,playerCount:4,mapId:LEGACY_MAP_ID,allianceIds:[0,0,1,1],...extra});

test('allies share discovery and sensors while opponents remain outside fog',()=>{
 const sim=fresh();sim.units=[];const own=sim.spawn('scout',0,{x:-60,z:0}),ally=sim.spawn('scout',1,{x:0,z:0}),seen=sim.spawn('tank',2,{x:10,z:0}),hidden=sim.spawn('tank',3,{x:70,z:0});rebuildSpatial(sim);updateVisibility(sim);
 assert.equal(isVisibleTo(sim,0,ally),true);assert.equal(isVisibleTo(sim,0,seen),true);assert.equal(isVisibleTo(sim,0,hidden),false);assert.equal(visibilityAt(sim,0,{x:10,z:0}),2);assert.equal(visibilityAt(sim,0,{x:70,z:0}),0);assert.equal(sim.visibilityCells[0],sim.visibilityCells[1]);ally.x=-50;updateVisibility(sim);assert.equal(visibilityAt(sim,0,{x:10,z:0}),1);assert.equal(areEnemies(sim,0,2),true);assert.equal(areAllied(sim,0,1),true);assert.equal(canControl(sim,0,1),false);sim.sharedControl=true;assert.equal(canControl(sim,0,1),true);sim.eliminated=[0];assert.equal(canControl(sim,0,1),false);
});

test('allied targets are excluded from direct, splash, status and persistent flame damage',()=>{
 const sim=fresh();sim.units=[];sim.fogEnabled=false;const source=sim.spawn('flamer',0,{x:0,z:0}),ally=sim.spawn('tank',1,{x:0,z:4}),enemy=sim.spawn('tank',2,{x:0,z:5});rebuildSpatial(sim);updateVisibility(sim);const before=ally.hp;
 assert.equal(canTarget(source,ally,sim),false);assert.equal(canTarget(source,enemy,sim),true);assert.equal(canTarget(source,ally),true);assert.equal(sim.attack(source,ally),false);assert.equal(sim.damage(source,ally,100),0);sim.weaponHit(source,ally,{damage:100,burn:4,slow:.5});assert.equal(ally.hp,before);assert.equal(ally.burnUntil,0);assert.equal(sim.attack(source,enemy),true);assert.equal(ally.hp,before);assert.ok(enemy.hp<720);
 sim.firePatches=[{source:{team:0,kind:'flamer',id:source.id},profile:{targets:['ground']},x:ally.x,z:ally.z,radius:2,damage:100,remaining:2,total:2}];sim.tickProjectiles(.1);assert.equal(ally.hp,before);
 const old=new TrainingBattle(['tank'],['tank']);assert.equal(canTarget(old.units[0],old.units[1]),true);
});

test('alliance victory waits for every hostile headquarters and transfer preserves balances',()=>{
 const sim=fresh(),starting=sim.wallet.reduce((a,b)=>a+b,0);assert.equal(transferResources(sim,0,1,200).ok,true);assert.equal(sim.wallet[0],1600);assert.equal(sim.wallet[1],2000);assert.equal(sim.wallet.reduce((a,b)=>a+b,0),starting);
 for(const [to,amount]of [[2,100],[0,100],[1,0],[1,10001],[1,.5],[1,NaN],[1,9999]])assert.equal(transferResources(sim,0,to,amount).ok,false);
 sim.units.find(u=>u.kind==='hq'&&u.team===2).hp=0;sim.checkResult();assert.equal(sim.result,null);sim.units.find(u=>u.kind==='hq'&&u.team===3).hp=0;sim.checkResult();assert.equal(sim.winnerAlliance,0);assert.equal(sim.winnerTeam,0);assert.equal(transferResources(sim,0,1,1).ok,false);
});

test('alliance saves preserve queued orders and private groups; enemy views strip commands and AI memory',()=>{
 const sim=fresh({sharedControl:true,fogEnabled:false}),own=sim.units.find(u=>u.kind==='scout'&&u.team===0),ally=sim.units.find(u=>u.kind==='scout'&&u.team===1),enemy=sim.units.find(u=>u.kind==='scout'&&u.team===2);
 own.orderQueue=[{type:'move',point:{x:1,z:2}},{type:'patrol',points:[{x:1,z:2},{x:3,z:4}],waypoint:0,direction:1}];ally.orderQueue=[{type:'guard',targetId:own.id}];enemy.orderQueue=[{type:'attack',targetId:own.id,lastKnownPoint:{x:1,z:2}}];enemy.rally={x:8,z:9};sim.controlGroups=Object.fromEntries([own,ally,enemy].map((u,t)=>[t,Array.from({length:10},(_,slot)=>slot===t+1?[u.id]:[])]));sim.aiState={2:{privateEnemyCoordinates:'secret'}};
 // AI state is intentionally not decoded here: the AI module owns its schema.
 const raw=serializeBattle(sim);delete raw.state.aiState;const restored=deserializeBattle(raw);assert.deepEqual(restored.allianceIds,[0,0,1,1]);assert.equal(restored.sharedControl,true);assert.equal(restored.units.find(u=>u.id===own.id).orderQueue.length,2);
 const projected=snapshotForTeam(sim,0);assert.equal(projected.state.aiState,undefined);const view=deserializeBattle(projected);assert.equal(view.units.find(u=>u.id===ally.id).orderQueue[0].type,'guard');assert.equal(view.units.find(u=>u.id===enemy.id).orderQueue,undefined);assert.equal(view.units.find(u=>u.id===enemy.id).rally,undefined);assert.deepEqual(Object.keys(view.controlGroups),['0']);assert.equal(view.wallet[1],0);
 for(const corrupt of [s=>s.allianceIds=[0],s=>s.sharedControl='yes',s=>s.controlGroups={0:{10:[own.id]}},s=>s.units[0].orderQueue=Array(33).fill({type:'move',point:{x:0,z:0}}),s=>s.units[0].orderQueue=[{type:'patrol',points:[],waypoint:0,direction:1}]]){const damaged=structuredClone(raw);corrupt(damaged.state);assert.throws(()=>deserializeBattle(damaged));}
 const legacy=structuredClone(raw);delete legacy.state.allianceIds;delete legacy.state.sharedControl;delete legacy.state.controlGroups;assert.deepEqual(deserializeBattle(legacy).allianceIds,[0,1,2,3]);
});

test('HTTP team rooms enforce host configuration, shared command authority, transfer limits and reconnect settings',async t=>{
 const app=createRTSServer({port:0});await app.start();t.after(()=>app.close());const baseUrl=`http://127.0.0.1:${app.address().port}`,clients=Array.from({length:3},()=>new NetworkClient({baseUrl,storage:null,pollMs:60000}));t.after(()=>clients.forEach(c=>c.disconnect()));const [host,enemy,ally]=clients;
 const created=await host.create({maxPlayers:32,teamMode:'teams',sharedControl:true,mapId:DEFAULT_MAP_ID});await enemy.join({roomId:host.roomId});await ally.join({roomId:host.roomId});assert.equal(created.room.teamMode,'teams');await assert.rejects(enemy.configure({sharedControl:false}),/房主/);await assert.rejects(enemy.setTeam(0,host.room.players[0].id),/房主/);await assert.rejects(host.setTeam(32),/0—31/);await Promise.all([enemy.ready(),ally.ready()]);const started=await host.start();assert.equal(started.room.sharedControl,true);assert.deepEqual(started.room.players.map(p=>p.allianceId),[0,1,0]);
 const sim=app.rooms.get(host.roomId).sim,allyUnit=sim.units.find(u=>u.team===2&&u.kind==='scout'),enemyUnit=sim.units.find(u=>u.team===1&&u.kind==='scout');assert.equal((await host.command('order',{ids:[allyUnit.id],point:{x:allyUnit.x+2,z:allyUnit.z}})).ok,true);await assert.rejects(host.command('order',{ids:[enemyUnit.id],point:{x:0,z:0}}),/指挥|玩家/);await assert.rejects(host.configure({sharedControl:false}),/开始/);const cash=sim.wallet[2];assert.equal((await host.transfer(2,100)).ok,true);assert.ok(sim.wallet[2]>=cash+100);await assert.rejects(host.transfer(1,100),/盟友/);await assert.rejects(host.transfer(2,10001),/10000/);
 const resumed=new NetworkClient({baseUrl,storage:null,pollMs:60000});t.after(()=>resumed.disconnect());const result=await resumed.reconnect({roomId:host.roomId,token:host.token,baseUrl,sequence:host.sequence});assert.equal(result.room.sharedControl,true);assert.equal(result.room.players[2].allianceId,0);assert.deepEqual(result.snapshot.state.allianceIds,[0,1,0]);
});


test('spectators see the full map but have no player identity, private orders or AI state',()=>{
 const sim=fresh(),u=sim.units.find(u=>u.team===3&&u.kind==='scout');u.orderQueue=[{type:'move',point:{x:1,z:2}}];u.rally={x:20,z:30};u.ammoJob={remaining:1,total:2,cost:240};sim.aiState={secret:true};sim.aiSchedule={teams:[1],cursor:0,startedAt:0};const raw=snapshotForObserver(sim),view=deserializeBattle(raw);
 assert.equal(view.playerTeam,null);assert.equal(view.observer,true);assert.equal(view.fullInformation,true);assert.equal(view.units.length,sim.units.length);assert.equal(view.aiState,undefined);assert.equal(view.aiSchedule,undefined);assert.deepEqual(view.controlGroups,{});assert.ok(view.wallet.every(n=>n===0));assert.ok(view.units.every(u=>u.orderQueue===undefined&&u.rally===undefined&&u.ammoJob===undefined&&u.queue.length===0));assert.equal(isVisibleTo(view,null,view.units.find(v=>v.id===u.id)),true);assert.equal(visibilityAt(view,null,{x:900,z:900}),2);assert.equal(canControl(view,null,0),false);
});

test('eight observer seats do not occupy player slots, are read-only, reconnect and expire independently',async t=>{
 const app=createRTSServer({port:0});await app.start();t.after(()=>app.close());const baseUrl=`http://127.0.0.1:${app.address().port}`,clients=Array.from({length:11},()=>new NetworkClient({baseUrl,storage:null,pollMs:60000}));t.after(()=>clients.forEach(c=>c.disconnect()));const [host,guest,...watchers]=clients;await host.create({maxPlayers:2,teamMode:'teams'});const roomId=host.roomId;const watched=await watchers[0].spectate({roomId,name:'全图观战'});assert.equal(watched.playerTeam,null);assert.equal(watched.observer,true);assert.equal(watched.room.maxObservers,8);assert.equal(watched.room.players.length,1);assert.equal(watched.room.observers.length,1);assert.equal(watchers[0].observer,true);
 await guest.join({roomId});await Promise.all(watchers.slice(1,8).map(c=>c.spectate({roomId})));await assert.rejects(watchers[8].spectate({roomId}),/观战席位已满/);await guest.ready();await host.start();const room=app.rooms.get(roomId),before=room.sim.wallet[0],scout=room.sim.units.find(u=>u.team===0&&u.kind==='scout');
 const readonlyCalls=[()=>watchers[0].command('move',{ids:[scout.id],point:{x:1,z:1}}),()=>watchers[0].transfer(1,1),()=>watchers[0].ready(),()=>watchers[0].start(),()=>watchers[0].configure({sharedControl:true}),()=>watchers[0].setTeam(0)];for(const call of readonlyCalls)await assert.rejects(call(),e=>e.status===403&&/观战/.test(e.message));assert.equal(room.sim.spent[0],0);assert.ok(room.sim.wallet[0]>=before);assert.equal(room.players.length,2);assert.equal(room.observers.length,8);
 const stored={roomId,token:watchers[0].token,baseUrl};watchers[0].disconnect();const rejoined=await watchers[8].reconnect(stored);assert.equal(rejoined.observer,true);assert.equal(rejoined.playerTeam,null);assert.ok(rejoined.snapshot.state.fullInformation);assert.equal(rejoined.snapshot.state.units.length,room.sim.units.length);assert.ok(deserializeBattle(rejoined.snapshot));const ownerHQ=room.sim.units.find(u=>u.team===0&&u.kind==='hq');await watchers[8].leave();assert.ok(ownerHQ.hp>0);assert.equal(room.observers.length,7);await watchers[8].spectate({roomId});assert.equal(room.observers.length,8);
 const expiring=room.observers.find(o=>o.token===watchers[7].token);expiring.lastSeen=0;app.advance();assert.equal(room.observers.length,7);await assert.rejects(watchers[7].reconnect({roomId,token:watchers[7].token,baseUrl}),/令牌|保留/);assert.equal(room.hostId,room.players[0].id);
});

test('changing shared control preserves chosen alliances and allied attacks stay denied without shared control',async t=>{
 const app=createRTSServer({port:0});await app.start();t.after(()=>app.close());const baseUrl=`http://127.0.0.1:${app.address().port}`,clients=Array.from({length:3},()=>new NetworkClient({baseUrl,storage:null,pollMs:60000}));t.after(()=>clients.forEach(c=>c.disconnect()));const [host,second,third]=clients;await host.create({teamMode:'teams'});await second.join({roomId:host.roomId});await third.join({roomId:host.roomId});await second.setTeam(0);await third.setTeam(1);let state=await host.configure({sharedControl:true});assert.deepEqual(state.room.players.map(p=>p.allianceId),[0,0,1]);state=await host.configure({sharedControl:false});assert.deepEqual(state.room.players.map(p=>p.allianceId),[0,0,1]);await Promise.all([second.ready(),third.ready()]);await host.start();const sim=app.rooms.get(host.roomId).sim,own=sim.units.find(u=>u.team===0&&u.kind==='scout'),ally=sim.units.find(u=>u.team===1&&u.kind==='scout');await assert.rejects(host.command('move',{ids:[ally.id],point:{x:1,z:1}}),/其他玩家/);await assert.rejects(host.command('attack',{ids:[own.id],targetId:ally.id}),/盟友|敌|目标/);await assert.rejects(host.command('enqueue',{id:sim.units.find(u=>u.team===1&&u.kind==='hq').id,kind:'scout'}),/其他玩家|不属于/);
});


test('allied projectiles pass through friendly armor, chain arcs skip allies, and defenses protect allies',()=>{
 const sim=fresh({fogEnabled:false});sim.units=[];const gun=sim.spawn('tank',0,{x:0,z:0}),ally=sim.spawn('tank',1,{x:0,z:4}),enemy=sim.spawn('tank',2,{x:0,z:8});const allyHP=ally.hp,enemyHP=enemy.hp;rebuildSpatial(sim);updateVisibility(sim);assert.equal(sim.attack(gun,enemy),true);sim.tickProjectiles(1);assert.equal(ally.hp,allyHP);assert.ok(enemy.hp<enemyHP);
 const tesla=sim.spawn('tesla',0,{x:4,z:4}),target=sim.spawn('tank',2,{x:5,z:4}),jump=sim.spawn('tank',3,{x:6,z:4});const friend=sim.spawn('tank',1,{x:5.5,z:4}),before=friend.hp,jumpHP=jump.hp;rebuildSpatial(sim);updateVisibility(sim);assert.equal(sim.attack(tesla,target),true);assert.equal(friend.hp,before);assert.ok(jump.hp<jumpHP);assert.ok(sim.events.filter(e=>e.type==='chain').every(e=>e.target!==friend.id));
 const shield=sim.spawn('shield_generator',1,{x:1,z:0});rebuildSpatial(sim);const protectedHP=gun.hp;sim.damage({team:2},gun,100);assert.ok(gun.hp>protectedHP-100);assert.ok(shield.shieldPool<700);
 const jammer=sim.spawn('jammer',1,{x:1,z:0});updateVisibility(sim);assert.equal(jammerStrength(sim,0,gun),0);jammer.team=2;updateVisibility(sim);assert.ok(jammerStrength(sim,0,gun)>0);
 const interceptor=sim.spawn('laser_interceptor',1,{x:0,z:0});sim.interceptors=[interceptor];sim.projectiles=[{id:42,source:{team:0},profile:{damage:100},fx:'shell',x:0,z:0,dead:false}];interceptProjectiles(sim,.1);assert.equal(sim.projectiles[0].dead,false);sim.projectiles[0].source.team=2;interceptProjectiles(sim,.1);assert.equal(sim.projectiles[0].dead,true);
});

test('save validation rejects malformed queues, scheduling and control group state without mutating the source',()=>{
 const sim=fresh(),raw=serializeBattle(sim);for(const corrupt of [s=>s.sharedControl=null,s=>s.controlGroups={0:Array(11).fill([])},s=>s.controlGroups={0:Array.from({length:10},()=>[1,1])},s=>s.aiSchedule={teams:[1],cursor:0,startedAt:0},s=>s.aiSchedule={teams:[],cursor:1,startedAt:0},s=>s.units[0].orderQueue=[{type:'attackMove',point:{x:1,z:2},leashOrigin:{x:1},combatTargetId:2}],s=>s.units[0].orderQueue=[{type:'attack',targetId:-1}],s=>s.units[0].orderQueue=[{type:'patrol',points:[{x:1,z:2}],waypoint:1,direction:1}],s=>s.aiDifficulty='invalid',s=>s.campaignId='invalid',s=>s.aiState={0:{version:2}}]){const altered=structuredClone(raw);corrupt(altered.state);assert.throws(()=>deserializeBattle(altered));}assert.deepEqual(serializeBattle(sim),raw);
});
