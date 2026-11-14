import test from 'node:test';
import assert from 'node:assert/strict';
import {BaseBattle} from '../src/rts/base-battle.js';
import {serializeBattle,deserializeBattle} from '../src/rts/serialization.js';
import {SimulationWorkerRuntime} from '../src/rts/simulation-worker-runtime.js';
import {SimulationWorkerClient} from '../src/rts/simulation-worker-client.js';
import {projectWorkerView,restoreWorkerView,WorkerViewEncoder,WorkerViewDecoder} from '../src/rts/worker-view.js';

function harness(){
 let now=0,next=1;const output=[],timers=new Map(),runtime=new SimulationWorkerRuntime({post:(m,transfer)=>output.push(structuredClone(m,{transfer})),now:()=>now,schedule:(fn,delay)=>{const id=next++;timers.set(id,{fn,delay});return id;},cancel:id=>timers.delete(id)});let sequence=0;
 return{runtime,output,timers,send(type,fields={}){runtime.handle({type,generation:1,sequence:++sequence,...fields});},ack(){const latest=output.findLast(m=>m.type==='snapshot');if(latest)runtime.handle({type:'snapshotAck',generation:latest.generation,id:latest.id});},advance(ms){now+=ms;if(runtime.timer!==null)timers.delete(runtime.timer);runtime.pump();},bump(ms){now+=ms;},get now(){return now;}};
}
const settled=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
function linkedClient(options={}){
 const workers=[];let now=0;
 const workerFactory=()=>{const worker={terminated:false,postMessage(message){queueMicrotask(()=>{if(!worker.terminated)worker.runtime.handle(structuredClone(message));});},terminate(){this.terminated=true;this.runtime.dispose();}};worker.runtime=new SimulationWorkerRuntime({post:(message,transfer)=>{const copy=structuredClone(message,{transfer});queueMicrotask(()=>{if(!worker.terminated)worker.onmessage?.({data:copy});});},now:()=>now,schedule:()=>1,cancel(){}});workers.push(worker);return worker;};
 const client=new SimulationWorkerClient({...options,workerFactory});return{client,workers,advance(ms){now+=ms;workers.at(-1).runtime.pump();},get runtime(){return workers.at(-1).runtime;}};
}

test('worker clock preserves all 20 Hz ticks and yields catch-up with explicit debt',()=>{
 const h=harness();h.send('reset',{options:{ai:false}});h.ack();h.send('run',{running:true});h.ack();h.advance(1000);assert.equal(h.runtime.steps,4);assert.ok(Math.abs(h.runtime.debt-.8)<1e-9);
 for(let i=0;i<4;i++)h.advance(0);assert.equal(h.runtime.steps,20);assert.ok(Math.abs(h.runtime.sim.time-1)<1e-9);assert.ok(h.runtime.debt<1e-9);
 // An expensive atomic tick consumes the entire slice but its duration is debt.
 const tick=h.runtime.sim.tick.bind(h.runtime.sim);h.runtime.sim.tick=dt=>{tick(dt);h.bump(12);};h.advance(500);assert.equal(h.runtime.steps,21);assert.ok(Math.abs(h.runtime.debt-.462)<1e-9);assert.equal(h.runtime.metrics().ticks.max,12);h.runtime.dispose();
});

test('one in-flight projection buffers every substep event and preserves authoritative state',()=>{
 const original=new BaseBattle({ai:false,opening:'standard'});original.units=original.units.filter(u=>u.kind==='hq');original.spawn('tank',0,{x:0,z:0});original.spawn('tank',1,{x:8,z:0});const save=serializeBattle(original),control=deserializeBattle(save),h=harness();h.send('load',{save});h.ack();h.send('run',{running:true});h.ack();const startMessages=h.output.filter(m=>m.type==='snapshot').length;let shots=0,impacts=0;
 for(let i=0;i<50;i++){control.tick(.05);shots+=control.events.filter(e=>e.type==='shot').length;impacts+=control.events.filter(e=>e.type==='impact').length;h.advance(50);}
 assert.equal(h.output.filter(m=>m.type==='snapshot').length,startMessages+1,'backpressure keeps just one snapshot in flight');assert.ok(h.runtime.pendingEvents.length>0);assert.ok(shots>0);assert.ok(impacts>0);
 h.send('run',{running:false});h.ack();h.ack();const events=h.output.filter(m=>m.type==='snapshot').flatMap(m=>m.events);assert.equal(events.filter(e=>e.type==='shot').length,shots);assert.equal(events.filter(e=>e.type==='impact').length,impacts);
 control.paused=true;assert.deepEqual(serializeBattle(h.runtime.sim),serializeBattle(control));h.runtime.dispose();
});

test('pause, resume, complete save and reload retain unpaid simulation debt and AI',()=>{
 const h=harness();h.send('reset',{options:{ai:true,aiTeams:[1]}});h.ack();h.send('run',{running:true});h.ack();h.advance(975);h.send('run',{running:false});h.ack();const time=h.runtime.sim.time,debt=h.runtime.debt;h.bump(10000);h.send('save');const save=h.output.findLast(m=>m.type==='reply'&&m.result?.save).result.save;assert.equal(save.workerClock.backlog,debt);assert.equal(save.state.ai,true);
 h.send('load',{generation:2,save});h.ack();assert.equal(h.runtime.sim.time,time);assert.equal(h.runtime.debt,debt);h.send('run',{generation:2,running:true});h.ack();h.advance(0);assert.ok(h.runtime.sim.time>time);assert.ok(h.runtime.debt<debt);h.runtime.dispose();
});

test('encoded worker records retain exact complete save bytes, tick debt and resumable state',async()=>{
 const h=linkedClient(),savedAt=1777000000000;
 try{
  await h.client.reset({ai:true,aiTeams:[1]});await h.client.setRunning(true);h.advance(975);await settled();await h.client.setRunning(false);
  const save=await h.client.save(),record=await h.client.saveRecord(savedAt);assert.equal(record,JSON.stringify({savedAt,snapshot:save}));const parsed=JSON.parse(record);assert.ok(parsed.snapshot.workerClock.backlog>0);assert.equal(Object.hasOwn(h.workers[0].runtime.sim,'saveRecord'),false);
  const restored=await h.client.load(parsed.snapshot);assert.equal(restored.sim.time,save.state.time);assert.equal(restored.metrics.backlogSeconds,save.workerClock.backlog);await h.client.setRunning(true);h.advance(100);await settled();assert.ok(h.client.sim.time>save.state.time);
 }finally{h.client.dispose();}
});

test('encoded records reject invalid timestamps and stale generations without stopping a valid authority',async()=>{
 const h=linkedClient();try{
  await h.client.reset({ai:false});for(const savedAt of [NaN,Infinity,'today',1e100])await assert.rejects(h.client.saveRecord(savedAt),/存档时间/);assert.equal(h.client.failed,false);
  const waiting=h.client.saveRecord(1777000000000),rejected=assert.rejects(waiting,/替换/),reset=h.client.reset({ai:false,playerCount:3});await rejected;await reset;assert.equal(h.client.sim.playerCount,3);assert.equal(JSON.parse(await h.client.saveRecord(0)).savedAt,0);
 }finally{h.client.dispose();}
});

test('client refuses malformed encoded replies instead of treating them as complete saves',async()=>{
 const client=new SimulationWorkerClient();try{for(const record of [undefined,{},'']){client.request=async()=>({record});await assert.rejects(client.saveRecord(0),/无效存档记录/);}}finally{client.dispose();}
});

test('record encoding errors reject only the save request and leave the simulation available',async()=>{
 const h=linkedClient();try{await h.client.reset({ai:false});h.runtime.sim.unsupported=1n;await assert.rejects(h.client.saveRecord(0),/BigInt/);assert.equal(h.client.failed,false);assert.equal(h.client.pending.size,0);delete h.runtime.sim.unsupported;assert.equal(JSON.parse(await h.client.saveRecord(0)).savedAt,0);assert.equal((await h.client.setRunning(true)).running,true);}finally{h.client.dispose();}
});

test('worker presentation retains native fog Sets and own jobs but omits heavy projectile authority',()=>{
 const h=harness();h.send('reset',{options:{ai:false}});const sim=h.runtime.sim,u=sim.units.find(u=>u.team===0);u.moduleJob={id:'radar',remaining:8,total:10,cost:10};sim.projectiles.push({id:999,x:0,y:1,z:2,fx:'shell',source:{id:u.id,kind:u.kind,team:0},profile:{pierce:2,hugeArray:Array(1000).fill(2)},hitIds:new Set([3])});
 const {state}=projectWorkerView(sim,0),copy=structuredClone(state),view=restoreWorkerView(copy);assert.ok(view.visibility[0] instanceof Set);assert.deepEqual(view.units.find(v=>v.id===u.id).moduleJob,u.moduleJob);assert.equal(view.units.length,sim.units.length);assert.equal(view.projectiles[0].profile.hugeArray,undefined);assert.equal(view.projectiles[0].hitIds,undefined);assert.equal(view.spatial,undefined);assert.equal(view.navigationCache,undefined);assert.equal(view.population(0),sim.population(0));assert.throws(()=>view.tick(.05),/cannot run/);assert.equal(view.networkView,true);h.runtime.dispose();
});

test('client awaits snapshots before init/run ACK and validates ownership through executeCommand',async()=>{
 const snapshots=[],h=linkedClient({onSnapshot:(sim,events,metrics)=>snapshots.push({sim,events,metrics})});const result=await h.client.reset({ai:false});assert.equal(result.sim,h.client.sim);assert.equal(snapshots.length,1);const enemy=result.sim.units.find(u=>u.team===1),own=result.sim.units.find(u=>u.team===0&&u.kind==='builder');assert.equal((await h.client.command('stop',{ids:[enemy.id]},0)).ok,false);assert.equal((await h.client.command('order',{ids:[own.id],point:{x:-20,z:8}},0)).ok,true);assert.deepEqual(h.client.sim.units.find(u=>u.id===own.id).goal,h.runtime.sim.units.find(u=>u.id===own.id).goal);
 const run=await h.client.setRunning(true);assert.equal(run.metrics.running,true);h.advance(100);await settled();const pause=await h.client.setRunning(false);assert.equal(pause.metrics.running,false);assert.equal(pause.sim.time,.1);assert.equal((await h.client.save()).state.time,.1);h.client.dispose();
});

test('malformed load restores the prior epoch and match for command/save/resume',async()=>{
 const h=linkedClient();await h.client.reset({ai:false});const ids=h.client.sim.units.map(u=>u.id);await h.client.setRunning(true);h.advance(100);await settled();const before=(await h.client.save()).state.time;await assert.rejects(h.client.load({format:'invalid'}),/存档/);assert.deepEqual(h.client.sim.units.map(u=>u.id),ids);assert.equal(h.client.metrics.running,false);assert.equal((await h.client.save()).state.time,before);const id=h.client.sim.units.find(u=>u.team===0&&u.kind==='tank').id;assert.equal((await h.client.command('stop',{ids:[id]})).ok,true);await h.client.setRunning(true);h.advance(50);await settled();assert.ok((await h.client.save()).state.time>before);h.client.dispose();
});

test('reset races, late old snapshots and dispose never resurrect or mutate an old match',async()=>{
 const h=linkedClient(),first=h.client.reset({ai:false,playerCount:2});const rejected=assert.rejects(first,/替换/);const second=h.client.reset({ai:false,playerCount:4});await rejected;await second;assert.equal(h.client.sim.playerCount,4);const old=h.client.sim;h.client.receive({type:'snapshot',generation:1,id:999,state:{time:100},events:[],metrics:{}});assert.equal(h.client.sim,old);
 const waiting=h.client.command('stop',{ids:[old.units[0].id]});h.client.dispose();await assert.rejects(waiting,/关闭/);await settled();assert.equal(h.client.sim,null);assert.equal(h.workers[0].terminated,true);await assert.rejects(h.client.reset(),/关闭/);
});

test('worker faults fail closed and can restart explicitly; no main-thread ticking fallback',async()=>{
 const errors=[],h=linkedClient({onError:error=>errors.push(error)});await h.client.reset({ai:false});const waiting=h.client.save();h.workers[0].onerror({message:'worker crash',preventDefault(){}});await assert.rejects(waiting,/worker crash/);assert.equal(h.client.failed,true);assert.equal(h.workers[0].terminated,true);await assert.rejects(h.client.setRunning(true),/已停止/);assert.equal(errors.length,1);await h.client.reset({ai:false,playerCount:3});assert.equal(h.client.sim.playerCount,3);assert.equal(h.workers.length,2);h.client.dispose();
});

test('duplicate command sequence cannot spend money or enqueue production twice',()=>{
 const h=harness();h.send('reset',{options:{ai:false}});h.ack();const factory=h.runtime.sim.units.find(u=>u.team===0&&u.kind==='factory'),message={type:'command',generation:1,sequence:10,commandType:'enqueue',payload:{id:factory.id,kind:'tank'},team:0};h.runtime.handle(message);const money=h.runtime.sim.wallet[0];h.runtime.handle(message);assert.equal(h.runtime.sim.wallet[0],money);assert.equal(factory.queue.length,1);assert.equal(h.output.at(-1).result.ok,false);h.runtime.dispose();
});

test('real worker thread exchanges native snapshots, commands, pause and complete saves',async()=>{
 const {Worker}=await import('node:worker_threads'),entry=new URL('../src/rts/simulation-worker.js',import.meta.url).href;
 const code=`import {parentPort} from 'node:worker_threads';globalThis.self={postMessage:(m,t)=>parentPort.postMessage(m,t)};await import(${JSON.stringify(entry)});parentPort.on('message',data=>self.onmessage({data}));`;
 const client=new SimulationWorkerClient({workerFactory:()=>{const worker=new Worker(new URL(`data:text/javascript,${encodeURIComponent(code)}`));const bridge={postMessage:m=>worker.postMessage(m),terminate:()=>worker.terminate()};worker.on('message',data=>bridge.onmessage?.({data}));worker.on('error',error=>bridge.onerror?.({message:error.message}));return bridge;}});
 try{const init=await client.reset({ai:false});assert.ok(init.sim.visibility[0] instanceof Set);await client.setRunning(true);await new Promise(resolve=>setTimeout(resolve,130));const paused=await client.setRunning(false);assert.ok(paused.sim.time>=.1);const frozenTime=paused.sim.time,save=await client.save();assert.equal(save.state.time,frozenTime);assert.equal(save.state.paused,true);const record=await client.saveRecord(1777000000000);assert.equal(record,JSON.stringify({savedAt:1777000000000,snapshot:save}));const restored=await client.load(JSON.parse(record).snapshot);assert.equal(restored.sim.time,frozenTime);assert.equal(restored.metrics.running,false);}finally{client.dispose();}
});

test('transferable complete frames preserve exact public/own fields and update cached identities',()=>{
 const sim=new BaseBattle({ai:false}),encoder=new WorkerViewEncoder(),decoder=new WorkerViewDecoder(),enemy=sim.units.find(u=>u.team===1&&u.kind==='tank'),own=sim.units.find(u=>u.team===0&&u.kind==='builder');
 Object.assign(enemy,{x:Math.PI,z:-Math.E,hp:123.123456789,modules:['radar'],shieldPool:0,empUntil:Infinity,emergencyPool:450,emergencyRadius:8,emergencyUntil:12,weaponState:[{heading:Math.PI/3,cooldown:.124}],strikeJob:{remaining:1,total:3},unloadJob:{remaining:2,entries:[{id:7}]},moving:false,mining:true,charging:true});own.goal={x:5,z:6};own.route=[{x:2,z:3}];own.moduleJob={id:'heat_armor',remaining:4,total:5,cost:100};
 sim.projectiles=[{id:101,fx:'shell',x:Math.PI,y:1,z:Math.E,vx:2,vy:undefined,vz:4,age:.2,speed:22,to:{x:5,y:1,z:8},source:{id:enemy.id,kind:'tank',team:1,level:1,x:44,z:22,conductive:true},profile:{pierce:2,hugeArray:Array(100).fill(1)},dead:false}];
 const expected=structuredClone(projectWorkerView(sim,0).state),packet=encoder.encode(sim,0),view=decoder.decode(structuredClone(packet.state,{transfer:packet.transfer}));assert.equal(packet.state.unitData.byteLength,0,'only temporary outbound buffers are detached');assert.ok(sim.units.length>0);assert.deepEqual(view.units,expected.units);assert.deepEqual(view.projectiles[0],{...expected.projectiles[0],source:{id:enemy.id,kind:'tank',team:1,level:1}});const {route,routeKey,...ownPresentation}=own;assert.deepEqual(view.units.find(u=>u.id===own.id),ownPresentation);assert.deepEqual(own.route,[{x:2,z:3}]);
 enemy.level=3;enemy.kind='heavy_tank';enemy.modules.push('heat_armor');enemy.weaponState=[];enemy.strikeJob=null;enemy.hp=55;sim.projectiles=[];
 const second=encoder.encode(sim,0);assert.equal(second.state.world,undefined);assert.equal(second.state.unitMetadata.length,1);const next=decoder.decode(structuredClone(second.state,{transfer:second.transfer}));assert.deepEqual(next.units,structuredClone(projectWorkerView(sim,0).state.units));assert.equal(next.projectiles.length,0);assert.equal(next.world,view.world);assert.equal(view.units.find(u=>u.id===enemy.id).hp,123.123456789,'old snapshots remain immutable');
 const repeat=encoder.encode(sim,0);assert.equal(repeat.state.unitMetadata.length,0);assert.equal(repeat.state.projectileMetadata.length,0);const keyframe=encoder.encode(sim,0,{keyframe:true});assert.equal(keyframe.state.unitMetadata.length,sim.units.length);assert.deepEqual(new WorkerViewDecoder().decode(structuredClone(keyframe.state,{transfer:keyframe.transfer})).units,next.units);
});

test('a forced keyframe repairs missed metadata after replacement rollback without dropping entities',()=>{
 const sim=new BaseBattle({ai:false}),encoder=new WorkerViewEncoder(),decoder=new WorkerViewDecoder();let packet=encoder.encode(sim,null);decoder.decode(structuredClone(packet.state,{transfer:packet.transfer}));
 const newcomer=sim.spawn('battleship',1,{x:20,z:-18});newcomer.level=3;sim.projectiles.push({id:707,fx:'shell',x:20,y:1,z:-17,source:{id:newcomer.id,kind:newcomer.kind,team:1,level:3},profile:{pierce:2}});
 // This packet can be ACKed but ignored while a replacement epoch is pending.
 packet=encoder.encode(sim,null);structuredClone(packet.state,{transfer:packet.transfer});
 packet=encoder.encode(sim,null,{keyframe:true});const view=decoder.decode(structuredClone(packet.state,{transfer:packet.transfer}));assert.equal(view.units.length,sim.units.length);assert.equal(view.units.find(u=>u.id===newcomer.id).level,3);assert.equal(view.projectiles[0].source.kind,'battleship');assert.equal(view.projectiles[0].vy,undefined);assert.equal(view.projectiles[0].to,undefined);
});

test('decoder fast shape and exceptional fallback preserve missing versus undefined properties',()=>{
 const sim=new BaseBattle({ai:false}),enemy=sim.units.find(u=>u.team===1);delete enemy.heading;delete enemy.moving;delete enemy.upgrade;enemy.shieldPool=0;enemy.emergencyUntil=Infinity;enemy.weaponState=[];
 const expected=structuredClone(projectWorkerView(sim,0).state.units),packet=new WorkerViewEncoder().encode(sim,0),view=new WorkerViewDecoder().decode(structuredClone(packet.state,{transfer:packet.transfer}));assert.deepEqual(view.units,expected);const actual=view.units.find(u=>u.id===enemy.id);for(const key of ['heading','moving','upgrade'])assert.equal(Object.hasOwn(actual,key),false,key);assert.equal(Object.hasOwn(actual,'shieldPool'),true);assert.equal(actual.emergencyUntil,Infinity);assert.deepEqual(actual.weaponState,[]);
});
