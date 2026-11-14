import test from 'node:test';
import assert from 'node:assert/strict';
import {BaseBattle,executeCommand} from '../src/rts/base-battle.js';
import {contextCommand,groupMembers,groupShortcut} from '../src/rts/command-intent.js';
import {WorkerViewEncoder,WorkerViewDecoder} from '../src/rts/worker-view.js';
import {rebuildSpatial,updateVisibility} from '../src/rts/visibility.js';

test('context clicks preserve enemy identity, allied guard, queued ground move and factory rally',()=>{
 const sim=new BaseBattle({ai:false,fogEnabled:false,playerCount:4,allianceIds:[0,1,0,1]}),tank=sim.units.find(u=>u.kind==='tank'&&u.team===0),enemy=sim.units.find(u=>u.kind==='tank'&&u.team===1),friend=sim.units.find(u=>u.kind==='tank'&&u.team===2),factory=sim.units.find(u=>u.kind==='factory'&&u.team===0),point={x:0,z:0};
 const attack=contextCommand(sim,0,[tank.id],point,enemy);assert.equal(attack.type,'attack');assert.equal(attack.payload.targetId,enemy.id);assert.equal(executeCommand(sim,attack,0).ok,true);
 assert.equal(contextCommand(sim,0,[tank.id],point,friend).type,'guard');
 const move=contextCommand(sim,0,[tank.id],point,null,{append:true});assert.equal(executeCommand(sim,move,0).ok,true);assert.equal(tank.orderQueue.length,2);assert.equal(tank.orderQueue[0].targetId,enemy.id);
 const rally=contextCommand(sim,0,[factory.id],point,enemy);assert.equal(rally.type,'order');assert.equal(rally.kind,'rally');assert.equal(executeCommand(sim,rally,0).ok,true);assert.ok(factory.rally);
 assert.equal(contextCommand(sim,0,[enemy.id],point),null);
});

test('worker projection retains mission objectives, alliance control and saved group recall across frames',()=>{
 const sim=new BaseBattle({campaignId:'oil-frontier'});rebuildSpatial(sim);updateVisibility(sim);
 const tank=sim.units.find(u=>u.kind==='tank'&&u.team===0);assert.ok(tank);
 assert.equal(executeCommand(sim,{type:'controlGroup',payload:{slot:1,ids:[tank.id]}},0).ok,true);
 const encoder=new WorkerViewEncoder(),decoder=new WorkerViewDecoder();let view=decoder.decode(structuredClone(encoder.encode(sim,0).state));
 assert.equal(view.campaignId,'oil-frontier');assert.ok(view.campaign.progress.objectives.length);assert.deepEqual(groupMembers(view,0,1),[tank.id]);
 sim.tick(.1);tank.hp=0;view=decoder.decode(structuredClone(encoder.encode(sim,0).state));assert.deepEqual(groupMembers(view,0,1),[]);assert.equal(view.campaignId,sim.campaignId);
 assert.deepEqual(groupShortcut({code:'Digit2',ctrlKey:true}),{slot:2,save:true,add:false});assert.equal(groupShortcut({code:'Digit2',metaKey:true}),null);assert.equal(groupShortcut({code:'Digit2',repeat:true}),null);
});
