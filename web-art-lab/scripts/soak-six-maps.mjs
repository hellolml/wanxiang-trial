import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {performance} from 'node:perf_hooks';
import {BaseBattle,executeCommand} from '../src/rts/base-battle.js';
import {MAPS} from '../src/rts/maps.js';
import {ENTITIES,UNIT_CAP} from '../src/rts/definitions.js';
import {serializeBattle,deserializeBattle} from '../src/rts/serialization.js';

// Extended deterministic simulation audit, intentionally separate from the fast
// unit suite. Both real AI economies build, produce and fight without free funds.
const output=resolve(process.argv[2]??'../work/android-legion-v029/qa-soak');
await mkdir(output,{recursive:true});
const started=performance.now(),report={scope:'Authoritative simulation only; not Android frame rate or visual QA',requestedSecondsPerMap:600,stepSeconds:.1,maps:[],failures:[]};
function invariant(sim){
 const w=sim.world,ids=new Set();
 for(const u of sim.units){
  assert.ok(!ids.has(u.id),'duplicate unit id');ids.add(u.id);
  assert.ok([u.x,u.z,u.hp,u.shield].every(Number.isFinite),`non-finite unit ${u.id}/${u.kind}`);
  assert.ok(u.x>=w.minX-.001&&u.x<=w.maxX+.001&&u.z>=w.minZ-.001&&u.z<=w.maxZ+.001,`outside world ${u.id}/${u.kind}`);
  if(u.hp>0&&!u.embarkedIn&&!ENTITIES[u.kind].structure)assert.ok(sim.isAccessible(u.kind,u),`impassable terrain ${u.id}/${u.kind}`);
  assert.ok(u.queue.length<=8,'queue cap');
 }
 for(const team of sim.teams){
  for(const field of ['wallet','earned','spent','banked'])assert.ok(Number.isFinite(sim[field][team])&&sim[field][team]>=-.00001,`${field}/${team}`);
  assert.ok(Math.abs(sim.wallet[team]-(1800+sim.earned[team]-sim.spent[team]))<1e-6,'economy conservation');
  assert.ok(sim.population(team)<=UNIT_CAP,'population cap');
 }
 for(const p of sim.projectiles)assert.ok([p.x,p.y,p.z].every(Number.isFinite),'non-finite projectile');
 assert.ok((sim.navigationCache?.routes.size??0)<=512,'navigation cache bound');
}
function measure(sim){return {time:Math.round(sim.time*10)/10,units:sim.units.length,alive:sim.units.filter(u=>u.hp>0).length,dead:sim.units.filter(u=>u.hp<=0).length,wrecks:sim.wrecks?.length??0,projectiles:sim.projectiles.length,pendingShots:sim.pendingShots.length,firePatches:sim.firePatches.length,events:sim.events.length,saveBytes:Buffer.byteLength(JSON.stringify(serializeBattle(sim))),wallet:[...sim.wallet]};}
for(const [index,map]of MAPS.entries()){
 const entry={id:map.id,fogEnabled:index%2===0,samples:[],roundtrips:0,continuedCommands:0},clock=performance.now();report.maps.push(entry);
 let sim=new BaseBattle({mapId:map.id,opening:'standard',ai:true,aiTeams:[0,1],fogEnabled:entry.fogEnabled}),step=0;
 try{
  const hq=sim.units.find(u=>u.team===0&&u.kind==='hq');
  assert.equal(executeCommand(sim,{type:'build',payload:{kind:'extractor',point:sim.oil[0]}},0).ok,true);
  assert.equal(executeCommand(sim,{type:'enqueue',payload:{id:hq.id,kind:'scout'}},0).ok,true);
  for(;step<6000&&!sim.result;step++){
   sim.tick(.1);
   if(step%50===49)invariant(sim);
   if(step%600===599)entry.samples.push(measure(sim));
   if(step%1200===599){
    const before=serializeBattle(sim),copy=deserializeBattle(JSON.stringify(before));
    assert.deepEqual(serializeBattle(copy),before,'immediate save/restore state');
    // Compare actual commands and sixty subsequent ticks with the unsaved
    // branch, including AI timers, production queues, weapons and terrain.
    const scout=sim.units.find(u=>u.team===0&&u.hp>0&&u.kind==='scout');
    if(scout){const command={type:'order',payload:{ids:[scout.id],point:{x:scout.x+4,z:scout.z+4}}};assert.deepEqual(executeCommand(copy,command,0),executeCommand(sim,command,0));entry.continuedCommands++;}
    for(let n=0;n<60&&!sim.result;n++){sim.tick(.1);copy.tick(.1);step++;}
    invariant(copy);assert.deepEqual(serializeBattle(copy),serializeBattle(sim),'deterministic continuation after restoring');entry.roundtrips++;sim=copy;
   }
  }
  invariant(sim);entry.final=measure(sim);entry.result=sim.result;entry.builtKinds=[...new Set(sim.units.filter(u=>ENTITIES[u.kind].structure).map(u=>u.kind))];entry.producedKinds=[...new Set(sim.units.filter(u=>!ENTITIES[u.kind].structure).map(u=>u.kind))];
  assert.ok(entry.builtKinds.includes('factory')&&entry.builtKinds.includes('extractor'),'economy and factory constructed');
  assert.ok(entry.producedKinds.includes('tank')&&entry.producedKinds.includes('light_gunship'),'ground and air production complete');
  entry.passed=true;
 }catch(error){entry.passed=false;const failure={mapId:map.id,step,time:sim.time,message:String(error.message).slice(0,1000)};report.failures.push(failure);await writeFile(resolve(output,map.id+'-failure.json'),JSON.stringify(serializeBattle(sim)));entry.error=failure.message;}
 entry.wallSeconds=Number(((performance.now()-clock)/1000).toFixed(2));console.log(JSON.stringify({map:entry.id,passed:entry.passed,seconds:sim.time,roundtrips:entry.roundtrips,final:entry.final,error:entry.error}));
 await writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n');
}
report.passed=report.failures.length===0;report.totalSimulatedSeconds=report.maps.reduce((sum,item)=>sum+(item.final?.time??0),0);report.totalRoundtrips=report.maps.reduce((sum,item)=>sum+item.roundtrips,0);report.continuedCommands=report.maps.reduce((sum,item)=>sum+item.continuedCommands,0);report.wallSeconds=Number(((performance.now()-started)/1000).toFixed(2));
report.retentionObservation={deadUnitsRemainInAuthoritativeState:true,largestFinalDeadCount:Math.max(...report.maps.map(item=>item.final?.dead??0)),largestFinalSaveBytes:Math.max(...report.maps.map(item=>item.final?.saveBytes??0)),failureObserved:false,followup:'Measure much longer recurring production/loss workloads before changing historical unit retention, IDs, save compatibility or collectible wreck resources.'};
await writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:report.passed,totalSimulatedSeconds:report.totalSimulatedSeconds,wallSeconds:report.wallSeconds,report:resolve(output,'report.json')}));
if(!report.passed)process.exitCode=1;
