import test from 'node:test';
import assert from 'node:assert/strict';
import {BaseBattle,executeCommand} from '../src/rts/base-battle.js';
import {statsFor,ENTITIES,canProduce} from '../src/rts/definitions.js';
import {serializeBattle,deserializeBattle} from '../src/rts/serialization.js';
import {tacticalStatus} from '../src/rts/tactical-systems.js';
import {contextCommand} from '../src/rts/command-intent.js';
const fresh=()=>new BaseBattle({ai:false,fogEnabled:false,mapId:'legacy-frontier'});
const advance=(s,t)=>{for(let i=0;i<Math.ceil(t/.05);i++)s.tick(.05);};
test('selected-unit recycling waits, refunds condition-weighted base cost once, frees population and creates no salvage wreck',()=>{
 const s=fresh(),u=s.spawn('tank',0,{x:-20,z:15});u.hp=statsFor(u).hp*.5;const refund=Math.floor(statsFor(u).cost*.25),population=s.population(0),bank=s.banked[0];
 assert.equal(tacticalStatus(s,'recycle',{id:u.id}).refund,refund);assert.equal(u.recycleJob,undefined);assert.equal(executeCommand(s,{type:'recycle',payload:{id:u.id}}).ok,true);assert.equal(executeCommand(s,{type:'recycle',payload:{id:u.id}}).ok,false);
 advance(s,2);assert.ok(u.hp>0);assert.equal(s.banked[0],bank);const restored=deserializeBattle(serializeBattle(s));advance(restored,3.2);assert.equal(restored.units.find(v=>v.id===u.id).hp,0);assert.equal(restored.banked[0],bank+refund);assert.equal(restored.population(0),population-1);assert.ok(!restored.wrecks.some(w=>w.sourceId===u.id));advance(restored,3);assert.equal(restored.banked[0],bank+refund);
});
test('recycling protects foreign units, loaded passengers and active refits; movement and damage cancel dismantling',()=>{
 const s=fresh(),u=s.spawn('tank',0,{x:-20,z:15}),foreign=s.spawn('tank',1,{x:25,z:15});assert.equal(executeCommand(s,{type:'recycle',payload:{id:foreign.id}}).ok,false);
 u.refit={total:10,remaining:10};assert.equal(executeCommand(s,{type:'recycle',payload:{id:u.id}}).ok,false);u.refit=null;
 u.cargoIds=[foreign.id];assert.equal(executeCommand(s,{type:'recycle',payload:{id:u.id}}).ok,false);u.cargoIds=[];
 assert.equal(executeCommand(s,{type:'recycle',payload:{id:u.id}}).ok,true);s.order([u.id],{x:-18,z:15});assert.equal(u.recycleJob,null);advance(s,6);assert.ok(u.hp>0);
 s.stop([u.id]);assert.equal(executeCommand(s,{type:'recycle',payload:{id:u.id}}).ok,true);u.lastHitAt=s.time;advance(s,.1);assert.equal(u.recycleJob,null);assert.equal(s.banked[0],0);
});
test('explicit and contextual repair orders approach allies, spend tool energy and survive saves',()=>{
 const s=fresh(),engineer=s.spawn('engineer',0,{x:-28,z:15}),target=s.spawn('tank',0,{x:-8,z:15});target.hp=100;
 assert.equal(canProduce(ENTITIES.factory,ENTITIES.engineer),true);assert.equal(contextCommand(s,0,[engineer.id],target,target).type,'repair');
 assert.equal(executeCommand(s,{type:'repair',payload:{ids:[target.id],targetId:engineer.id}}).ok,false);assert.equal(executeCommand(s,{type:'repair',payload:{ids:[engineer.id],targetId:target.id}}).ok,true);
 const restored=deserializeBattle(serializeBattle(s));const repairEvents=[];for(let i=0;i<160;i++){restored.tick(.05);repairEvents.push(...restored.events.filter(event=>event.type==='repair'));}const e=restored.units.find(u=>u.id===engineer.id),tank=restored.units.find(u=>u.id===target.id);assert.ok(tank.hp>100);assert.ok(Math.hypot(e.x-tank.x,e.z-tank.z)<8);assert.ok(e.energy<statsFor(e).energy);assert.ok(repairEvents.some(event=>event.target===target.id));assert.equal(e.orderQueue[0].type,'repair');
 const foe=s.units.find(u=>u.team===1);assert.equal(executeCommand(s,{type:'repair',payload:{ids:[engineer.id],targetId:foe.id}}).ok,false);
});
test('naval repair respects target domains; engineers can reclaim damaged own combat units without duplicate payouts',()=>{
 const s=fresh(),ship=s.spawn('repair_ship',0,{x:-20,z:-20}),tank=s.spawn('tank',0,{x:-20,z:15}),builder=s.spawn('builder',0,{x:-21,z:15});
 assert.equal(executeCommand(s,{type:'repair',payload:{ids:[ship.id],targetId:tank.id}}).ok,false);tank.hp=statsFor(tank).hp*.5;
 assert.equal(executeCommand(s,{type:'reclaim',payload:{id:builder.id,targetId:tank.id}}).ok,true);advance(s,7);assert.equal(tank.hp,0);assert.equal(s.banked[0],Math.floor(ENTITIES.tank.cost*.25));
});
