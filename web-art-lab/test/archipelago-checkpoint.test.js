import test from 'node:test';
import assert from 'node:assert/strict';
import {BaseBattle} from '../src/rts/base-battle.js';
import {serializeBattle,deserializeBattle,saveBattle,snapshotForTeam} from '../src/rts/serialization.js';
import {updateVisibility,rebuildSpatial} from '../src/rts/visibility.js';
import {SimulationWorkerRuntime} from '../src/rts/simulation-worker-runtime.js';
import {WorkerViewDecoder} from '../src/rts/worker-view.js';
import {createSaveSlots} from '../src/rts/save-slots.js';

const options={mapId:'four-continents',playerCount:4,deployment:'encounter',allianceIds:[0,1,0,1],ai:false};
test('secondary-only weapon state is canonical after actual JSON file I/O',()=>{
 const s=fresh(),a=s.units.find(u=>u.kind==='hq');
 a.weaponState=[];a.weaponState[1]={cooldown:1.5};
 const restored=deserializeBattle(saveBattle(s));
 assert.equal(0 in a.weaponState,false);
 assert.deepEqual(serializeBattle(restored),serializeBattle(s));
 for(let i=0;i<65;i++){s.tick(.05);restored.tick(.05);}
 assert.deepEqual(serializeBattle(restored),serializeBattle(s));
});

function fresh(extra={}){
 const game=new BaseBattle({...options,...extra});
 rebuildSpatial(game);updateVisibility(game);
 return game;
}

test('large-map checkpoint retains exact v1 state, alliance aliasing, typed terrain and deterministic continuation',()=>{
 for(const fogEnabled of [true,false]){
  const sim=fresh({fogEnabled});
  for(let i=0;i<6;i++)sim.tick(.05);
  const v1=serializeBattle(sim),text=saveBattle(sim),v2=JSON.parse(text);
  assert.equal(v2.version,2);assert.equal(v1.version,1);
  assert.ok(text.length<JSON.stringify(v1).length*.5);
  assert.equal(v2.checkpoint.explored.length,2);
  for(const snapshot of [v1,v2]){
   const restored=deserializeBattle(snapshot);
   assert.ok(restored.world.terrain instanceof Uint8Array&&restored.world.elevation instanceof Int8Array);
   for(const field of ['visibilityCells','explored']){
    assert.equal(restored[field][0],restored[field][2]);
    assert.notEqual(restored[field][0],restored[field][1]);
    assert.notEqual(restored[field][0],sim[field][0]);
   }
   assert.equal(JSON.stringify(serializeBattle(restored)),JSON.stringify(v1));
  }
  const a=deserializeBattle(text),b=deserializeBattle(v1);
  for(let i=0;i<40;i++){a.tick(.05);b.tick(.05);}
  assert.deepEqual(serializeBattle(a),serializeBattle(b));
  assert.deepEqual(serializeBattle(sim),v1);
 }
});

test('malformed checkpoints cannot share enemy fog, duplicate seats, expand invalid grids or inject views',()=>{
 const original=JSON.parse(saveBattle(fresh()));
 for(const corrupt of [
  p=>p.checkpoint.explored[0].seats.push(1),
  p=>p.checkpoint.explored[1].seats.push(1),
  p=>p.checkpoint.grid.pop(),
  p=>p.checkpoint.visibilityCells[0].runs=[2047,2],
  p=>p.checkpoint.explored[0].runs=[1,5,3,2],
  p=>p.checkpoint.explored[0].runs=[1,Number.MAX_SAFE_INTEGER],
  p=>p.state.networkView=true,p=>p.state.world.terrain=[],
  p=>p.state.world.elevation={$type:'Int8Array',values:2**31},
  p=>p.state.explored={},p=>p.version=1,p=>p.version=99
 ]){
  const bad=structuredClone(original);corrupt(bad);
  assert.throws(()=>deserializeBattle(bad));
 }
 const v1=serializeBattle(fresh());
 v1.state.explored[2]={'2,4':true};
 const sim=deserializeBattle(v1);
 assert.notEqual(sim.explored[0],sim.explored[2]);
 assert.deepEqual(sim.explored[2],{'2,4':true});
 v1.state.explored[2]={'20000000,4':true};
 assert.throws(()=>deserializeBattle(v1),/视野/);
});

test('alliance fog snapshots outlive observer loss, regained sight and lazy union replacement',()=>{
 const sim=fresh(),old=sim.visibilityCells,prior=structuredClone(old[0]);
 const units=sim.units.filter(u=>u.team===2);
 const sample=units.find(u=>u.kind==='hq'),key=Math.floor(sample.x/4)+','+Math.floor(sample.z/4);
 assert.equal(prior[key],true);
 for(const u of units)u.hp=0;
 rebuildSpatial(sim);updateVisibility(sim);
 const missing=sim.visibilityCells;
 for(const u of units)u.hp=100;
 rebuildSpatial(sim);updateVisibility(sim);
 assert.equal(missing[0][key],undefined);
 assert.equal(missing[0],missing[2]);
 assert.equal(sim.visibilityCells[0][key],true);
 assert.equal(sim.explored[0][key],true);
 assert.deepEqual(old[2],prior);
});

function harness(){
 const output=[],runtime=new SimulationWorkerRuntime({post:(m,transfer)=>output.push(structuredClone(m,{transfer})),now:()=>0,schedule:()=>1,cancel(){}});
 let sequence=0;
 const send=(type,extra={})=>runtime.handle({type,sequence:++sequence,generation:1,...extra});
 const latest=()=>output.findLast(m=>m.type==='snapshot');
 const ack=()=>runtime.handle({type:'snapshotAck',generation:1,id:latest().id});
 return {runtime,output,send,latest,ack};
}

test('commands behind an ACK coalesce without replaying terrain, exploration, or unchanged unit metadata',()=>{
 const {runtime,output,send,latest,ack}=harness(),decoder=new WorkerViewDecoder();
 send('reset',{options});
 const initial=latest(),first=decoder.decode(initial.state);
 const factory=first.units.find(u=>u.kind==='factory'&&u.team===0);
 const command={commandType:'enqueue',team:0,payload:{id:factory.id,kind:'tank'}};
 send('command',command);send('command',command);
 assert.equal(latest(),initial);
 assert.equal(output.filter(m=>m.type==='reply').length,1);
 ack();
 const next=latest(),view=decoder.decode(next.state);
 assert.equal(next.state.keyframe,false);assert.equal(next.state.world,undefined);
 assert.equal(view.world,first.world);
 assert.equal(next.state.unitMetadata.length,0);
 assert.equal(next.state.discovery.ids.length,0);
 assert.deepEqual(output.slice(-2).map(m=>[m.sequence,m.snapshotId]),[[2,2],[3,2]]);
 assert.equal(view.units.find(u=>u.id===factory.id).queue.length,2);
 send('run',{running:false});send('command',command);ack();
 assert.equal(latest().state.keyframe,true,'a later command must not cancel a queued resync');
 ack();runtime.sim.world={...runtime.sim.world};send('command',command);
 assert.equal(latest().state.keyframe,true);
 runtime.dispose();
});

test('worker verifies raw JSON and slot envelopes before replacing an existing authority',()=>{
 const {runtime,output,send,ack}=harness();
 send('reset',{options});ack();runtime.debt=.37;
 send('saveText');const text=output.at(-1).result.text;
 send('saveRecord',{savedAt:100});const {record,header}=output.at(-1).result;
 assert.equal(JSON.stringify(JSON.parse(record).snapshot),text);
 assert.deepEqual(header,{savedAt:100,time:0,mapId:options.mapId,fogEnabled:true});
 const original=runtime.sim;
 for(const save of ['{',JSON.stringify(snapshotForTeam(original,0)),JSON.stringify({snapshot:{}})]){
  send('load',{save,generation:2});assert.ok(output.at(-1).error);
  assert.equal(runtime.sim,original);
 }
 send('load',{save:record,generation:2});
 assert.notEqual(runtime.sim,original);assert.equal(runtime.debt,.37);assert.equal(runtime.sim.paused,true);
 runtime.dispose();
});

// Minimal transactional test double. Writes become visible only on commit.
function fakeDatabase(){
 let tables;
 const stats={reads:[],aborts:0};
 const db={close(){},createObjectStore(name){tables[name]=new Map();},transaction(names,mode){
  const draft=structuredClone(tables),requests=[];
  const tx={abort(){this.aborted=true;},objectStore(name){
   assert.ok(names.includes(name));
   return {get(key){const req={};requests.push(()=>{
    stats.reads.push(name);req.result=draft[name].get(key);
    if(stats.badRead&&name==='bodies')req.result='corrupt';
    req.onsuccess?.();
   });return req;},put(value,key){assert.equal(mode,'readwrite');requests.push(()=>draft[name].set(key,value));}};
  }};
  queueMicrotask(()=>{
   for(const run of requests){if(tx.aborted)break;run();}
   if(stats.quota&&mode==='readwrite'){tx.error=new Error('QuotaExceededError');tx.abort();}
   if(tx.aborted){stats.aborts++;tx.onabort();return;}
   tables=draft;tx.oncomplete();
  });
  return tx;
 }};
 return {stats,open(){
  const req={result:db};
  queueMicrotask(()=>{if(!tables){tables={};req.onupgradeneeded();}req.onsuccess();});
  return req;
 }};
}

test('save directory reads headers only and retains the prior body on quota, stale writes and failed verification',async()=>{
 const db=fakeDatabase(),slots=createSaveSlots(db),header={savedAt:71,time:21,mapId:options.mapId,fogEnabled:true};
 await slots.write(0,header,'record-one');
 db.stats.reads.length=0;
 assert.deepEqual(await slots.headers([0,1,'auto']),[{...header,length:10},null,null]);
 assert.deepEqual(db.stats.reads,['headers','headers','headers']);
 db.stats.badRead=true;
 await assert.rejects(slots.write('0',{...header,savedAt:73},'record-two'),/回读/);db.stats.badRead=false;
 db.stats.quota=true;await assert.rejects(slots.write(0,{...header,savedAt:74},'third'),/Quota/);db.stats.quota=false;
 await assert.rejects(slots.write(0,{...header,savedAt:30},'stale'),/更新/);
 assert.equal(await slots.read('0'),'record-one');
 assert.equal(await slots.read('auto'),null);
 assert.equal(db.stats.aborts,3);
});
