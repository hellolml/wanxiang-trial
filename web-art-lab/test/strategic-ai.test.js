import test from 'node:test';
import assert from 'node:assert/strict';
import {BaseBattle} from '../src/rts/base-battle.js';
import {runStrategicAI,validateStrategicAIState,AI_DIFFICULTIES} from '../src/rts/strategic-ai.js';
import {ENTITIES} from '../src/rts/definitions.js';
import {MAPS,shorePoint} from '../src/rts/maps.js';
import {rebuildSpatial,updateVisibility} from '../src/rts/visibility.js';
import {serializeBattle,deserializeBattle} from '../src/rts/serialization.js';

const own=(sim,kind,team=1)=>sim.units.find(u=>u.kind===kind&&u.team===team&&u.hp>0);
const refresh=sim=>{rebuildSpatial(sim);updateVisibility(sim);};
const advance=(sim,seconds)=>{for(let i=0;i<Math.ceil(seconds*10)&&!sim.result;i++)sim.tick(.1);};
const decisions=sim=>({wallet:sim.wallet[1],spent:sim.spent[1],state:sim.aiState[1],units:sim.units.filter(u=>u.team===1).map(u=>({kind:u.kind,x:u.x,z:u.z,goal:u.goal,orderQueue:u.orderQueue,queue:u.queue,upgrade:u.upgrade,buildRemaining:u.buildRemaining}))});

test('unscouted enemy composition and coordinates cannot change AI decisions',()=>{
 const a=new BaseBattle({ai:false}),b=new BaseBattle({ai:false});
 for(const sim of [a,b]){sim.time=40;refresh(sim);}
 // Keep the number and ids equal while changing only invisible enemy assets.
 for(let i=0;i<8;i++){
  a.spawn('bomber',0,{x:-100+i,z:90});
  b.spawn('heavy_tank',0,{x:-110+i,z:65});
 }
 refresh(a);refresh(b);runStrategicAI(a,1);runStrategicAI(b,1);
 assert.deepEqual(decisions(a),decisions(b));
 assert.deepEqual(a.aiState[1].threat,{air:0,armor:0});assert.equal(a.aiState[1].intel.length,0);
});

test('AI remembers last observed position without tracking a unit through fog',()=>{
 const sim=new BaseBattle({ai:false}),hq=own(sim,'hq');
 const enemy=sim.spawn('bomber',0,{x:hq.x+17,z:hq.z});refresh(sim);runStrategicAI(sim,1);
 const seen=sim.aiState[1].intel.find(u=>u.id===enemy.id);assert.ok(seen);
 enemy.x=-100;enemy.z=90;sim.visibility[1]=new Set(sim.units.filter(u=>u.team===1).map(u=>u.id));sim.visibilityCells[1]={};
 sim.time=4;runStrategicAI(sim,1);
 assert.deepEqual(sim.aiState[1].intel.find(u=>u.id===enemy.id),seen);
 sim.time=50;runStrategicAI(sim,1);assert.ok(!sim.aiState[1].intel.some(u=>u.id===enemy.id));
});

test('observed aircraft cause paid anti-air production; allies are never threats',()=>{
 const sim=new BaseBattle({ai:false}),hq=own(sim,'hq');
 for(let i=0;i<4;i++)sim.spawn('light_gunship',0,{x:hq.x+12,z:hq.z+i});
 refresh(sim);const before=sim.wallet[1];runStrategicAI(sim,1);
 assert.equal(sim.aiState[1].threat.air,4);
 assert.equal(own(sim,'factory').queue[0].kind,'antiair');assert.ok(sim.wallet[1]<before);
 const allied=new BaseBattle({ai:false,allianceIds:[0,0]});
 allied.spawn('bomber',0,{...own(allied,'hq')});refresh(allied);runStrategicAI(allied,1);
 assert.deepEqual(allied.aiState[1].threat,{air:0,armor:0});
});

test('difficulty changes decision timing and aggression without a resource bonus',()=>{
 for(const difficulty of Object.keys(AI_DIFFICULTIES)){
  const sim=new BaseBattle({ai:false,aiDifficulty:difficulty});runStrategicAI(sim,1);
  const count=sim.aiState[1].decisions,wallet=sim.wallet[1];sim.time=2.9;runStrategicAI(sim,1);
  assert.equal(sim.aiState[1].decisions,count);assert.equal(sim.wallet[1],wallet);
  sim.time=3;runStrategicAI(sim,1);
  assert.equal(sim.aiState[1].decisions,count+(difficulty==='easy'?0:1));
  assert.ok(Math.abs(sim.wallet[1]-(1800+sim.earned[1]-sim.spent[1]))<1e-6);
 }
});

test('damaged armor retreats to a real repair provider and re-enters after healing',()=>{
 const sim=new BaseBattle({ai:false}),hq=own(sim,'hq'),tank=own(sim,'tank');
 const bay=sim.spawn('repair_bay',1,{x:hq.x+7,z:hq.z+9});tank.x=hq.x-15;tank.z=hq.z-8;tank.hp=80;
 refresh(sim);runStrategicAI(sim,1);assert.ok(sim.aiState[1].retreating.includes(tank.id));
 assert.ok(Math.hypot(tank.goal.x-bay.x,tank.goal.z-bay.z)<8);
 tank.hp=ENTITIES.tank.hp;sim.time=4;refresh(sim);runStrategicAI(sim,1);
 assert.ok(!sim.aiState[1].retreating.includes(tank.id));
});

test('AI orders do not read unscouted hostile headquarters as a target',()=>{
 const sim=new BaseBattle({ai:false}),hq=own(sim,'hq');sim.time=150;
 for(let i=0;i<9;i++)sim.spawn('tank',1,{x:hq.x-12+i,z:hq.z+9});
 refresh(sim);runStrategicAI(sim,1);
 assert.equal(sim.aiState[1].intel.length,0);assert.notEqual(sim.aiState[1].mode,'attack');
 assert.ok(sim.units.filter(u=>u.team===1&&u.kind==='tank').every(u=>!u.attackGoal));
 assert.ok(own(sim,'scout').goal,'a scout still explores the public terrain');
});

test('immobile scouts abandon an unreachable waypoint after the timeout',()=>{
 const sim=new BaseBattle({ai:false});refresh(sim);runStrategicAI(sim,1);
 const scout=own(sim,'scout'),before={...scout.goal};
 for(const time of [7,14,21,28]){sim.time=time;runStrategicAI(sim,1);}
 assert.notDeepEqual(scout.goal,before);assert.ok(sim.aiState[1].watch[scout.id].at>=28);
});

test('AI save roundtrip preserves fog memory and produces identical next decisions',()=>{
 const original=new BaseBattle({ai:true});advance(original,90);
 const restored=deserializeBattle(serializeBattle(original));validateStrategicAIState(restored);
 // Serialization rebuilds derived geometry, not tactical memory or timers.
 assert.deepEqual(restored.aiState,original.aiState);
 advance(original,10);advance(restored,10);
 assert.deepEqual(restored.aiState,original.aiState);
 assert.deepEqual(restored.wallet,original.wallet);assert.deepEqual(restored.units,original.units);
});

test('all registered terrains support legal paid development and finite units for six minutes',()=>{
 for(const map of MAPS){
  const sim=new BaseBattle({mapId:map.id,ai:true});
  // A durable target keeps this economy/path soak running after a successful
  // attack. It grants no resources, production or vision to the AI under test.
  own(sim,'hq',0).hp=1e7;
  const originalPay=sim.pay.bind(sim);let payments=0;
  sim.pay=(team,amount)=>{assert.ok(Number.isFinite(amount)&&amount>=0);assert.ok(sim.wallet[team]+1e-6>=amount);payments++;originalPay(team,amount);};
  advance(sim,360);
  assert.ok(payments>20,map.id);assert.ok(sim.wallet.every(n=>Number.isFinite(n)&&n>=0),map.id);
  assert.ok(Math.abs(sim.wallet[1]-(1800+sim.earned[1]-sim.spent[1]))<1e-5,map.id);
  assert.ok(sim.units.every(u=>[u.x,u.z,u.hp].every(Number.isFinite)),map.id);
  assert.ok(sim.units.filter(u=>u.team===1&&u.kind==='extractor').length>=2,map.id);
  assert.ok(own(sim,'aa_tower'),map.id);assert.ok(own(sim,'airfield'),map.id);assert.ok(own(sim,'mechworks'),map.id);
  assert.ok(own(sim,'hq').level>=2,map.id);assert.ok(own(sim,'factory').level>=2,map.id);
  for(const yard of sim.units.filter(u=>u.kind==='shipyard'))assert.ok(shorePoint(sim.world,yard,12));
  assert.ok(sim.units.length<250,map.id);validateStrategicAIState(sim);
 }
});

test('AI loader accepts absent legacy memory and rejects malformed clocks and intel',()=>{
 const sim=new BaseBattle({ai:false});assert.doesNotThrow(()=>validateStrategicAIState(sim));runStrategicAI(sim,1);
 const state=structuredClone(sim.aiState);sim.aiState[1].intel=[{id:8,kind:'not-a-unit',team:0,x:0,z:0,lastSeen:0}];
 assert.throws(()=>validateStrategicAIState(sim),/情报/);sim.aiState=state;sim.aiState[1].nextDecision=Infinity;
 assert.throws(()=>validateStrategicAIState(sim),/计时/);
});

test('an impossible base layout has a bounded search and resumes from a different candidate',()=>{
 const sim=new BaseBattle({ai:false});sim.time=240;const hq=own(sim,'hq');hq.level=2;
 sim.wallet[1]=10000;let checks=0;const visited=[];
 sim.placement=(kind,p)=>{checks++;visited.push(`${kind}:${p.x},${p.z}`);return{ok:false,reason:'blocked test terrain'};};
 runStrategicAI(sim,1);assert.ok(checks<=12);const first=[...visited];checks=0;visited.length=0;
 sim.time+=4;runStrategicAI(sim,1);assert.ok(checks<=12);assert.notDeepEqual(visited,first);
});
