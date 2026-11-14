import test from 'node:test';
import assert from 'node:assert/strict';
import {BaseBattle,executeCommand} from '../src/rts/base-battle.js';
import {WorkerViewEncoder,WorkerViewDecoder,projectWorkerView} from '../src/rts/worker-view.js';
import {serializeBattle,deserializeBattle} from '../src/rts/serialization.js';

test('moving formations retain authority/save routes while both worker views omit only private path fields',()=>{
 const sim=new BaseBattle({ai:false}),home=sim.spawnLocations[0],units=[];for(let index=0;index<20;index++)units.push(sim.spawn('tank',0,sim.project('tank',{x:home.x-8+(index%5)*2,z:home.z+12+Math.floor(index/5)*2})));
 executeCommand(sim,{type:'move',payload:{ids:units.map(unit=>unit.id),point:{x:180,z:130}}},0);sim.tick(.05);assert.ok(units.reduce((sum,unit)=>sum+(unit.route?.length??0),0)>1000);
 const before=serializeBattle(sim),encoder=new WorkerViewEncoder(),decoder=new WorkerViewDecoder(),packet=encoder.encode(sim,0),copy=structuredClone(packet.state,{transfer:packet.transfer}),view=decoder.decode(copy),legacy=structuredClone(projectWorkerView(sim,0).state);
 for(const unit of sim.units.filter(unit=>unit.team===0)){
  const {route,routeKey,...expected}=unit,actual=view.units.find(candidate=>candidate.id===unit.id);assert.deepEqual(actual,expected);assert.deepEqual(legacy.units.find(candidate=>candidate.id===unit.id),expected);assert.equal(Object.hasOwn(actual,'route'),false);assert.equal(Object.hasOwn(actual,'routeKey'),false);
 }
 assert.deepEqual(serializeBattle(sim),before);const restored=deserializeBattle(before);for(let step=0;step<40;step++){sim.tick(.05);restored.tick(.05);}assert.deepEqual(serializeBattle(restored),serializeBattle(sim));
 assert.equal(copy.ownUnits.reduce((sum,unit)=>sum+(unit.route?.length??0),0),0);assert.throws(()=>view.tick(.05),/authoritative/);
});

test('shared-control allies keep full command/job data without copying their navigation internals',()=>{
 const sim=new BaseBattle({ai:false,allianceIds:[0,0],sharedControl:true}),ally=sim.units.find(unit=>unit.team===1);ally.route=Array.from({length:1000},(_,index)=>({x:index,z:index}));ally.routeKey='private';ally.moduleJob={id:'radar',remaining:1,total:2};const packet=new WorkerViewEncoder().encode(sim,0),record=packet.state.ownUnits.find(unit=>unit.id===ally.id);assert.ok(record);assert.deepEqual(record.moduleJob,ally.moduleJob);assert.equal(record.route,undefined);assert.equal(record.routeKey,undefined);assert.equal(ally.route.length,1000);
});
