import test from 'node:test';
import assert from 'node:assert/strict';
import {BaseBattle,executeCommand} from '../src/rts/base-battle.js';
import {commandEngineers} from '../src/rts/archipelago-engineering.js';
import {CROSSINGS,ROCK_PASSES,CROSSING_RULES} from '../src/rts/strait-works.js';
import {snapshotForTeam,snapshotForObserver,deserializeBattle,saveBattle} from '../src/rts/serialization.js';
import {rebuildSpatial,updateVisibility} from '../src/rts/visibility.js';
import {WorkerViewEncoder} from '../src/rts/worker-view.js';

const make=(options={})=>new BaseBattle({mapId:'four-continents',playerCount:4,ai:false,...options});
const near=(p,x=0,z=0)=>({x:p.x+x,z:p.z+z});
const advance=(s,time)=>{for(let i=0;i<time*10;i++)s.tick(.1);};
const visible=s=>{rebuildSpatial(s);updateVisibility(s);};
const friends=(s,team)=>s.units.filter(u=>u.team===team&&u.hp>0);
const order=(s,team=0,contacts=[])=>commandEngineers(s,team,friends(s,team),friends(s,team).find(u=>u.kind==='hq'),contacts);
function charge(s){
 const gate=s.frontlineSites[1];gate.owner=1;
 const u=s.spawn('builder',1,near(gate,6));
 assert.ok(executeCommand(s,{type:'bridgeCharge',payload:{id:u.id,siteId:CROSSINGS[0].id}},1).ok);
}

test('engineers travel to disarm a reachable threat and leave friendly fuses and busy builders alone',()=>{
 const s=make(),gate=s.frontlineSites[0];gate.owner=0;
 const u=s.spawn('engineer',0,near(gate,26)),busy=s.spawn('builder',0,near(gate,5));
 busy.buildJobs=[12345];charge(s);
 const paid=s.spent[0];
 assert.ok(order(s).has(u.id));assert.equal(s.crossings[0].phase,'warning');
 assert.deepEqual(busy.buildJobs,[12345]);
 busy.hp=0;advance(s,3);assert.ok(order(s).has(u.id));assert.equal(s.crossings[0].phase,'open');assert.equal(s.spent[0],paid);
 const ally=make({allianceIds:[0,0,1,1]});ally.frontlineSites[0].owner=0;
 ally.spawn('engineer',0,near(ally.frontlineSites[0],4));charge(ally);
 order(ally);assert.equal(ally.crossings[0].phase,'warning');
 visible(ally);
 assert.equal(snapshotForTeam(ally,0).state.crossings[0].chargedBy,1);
 assert.equal(snapshotForTeam(ally,2).state.crossings[0].chargedBy,undefined);
 assert.equal(snapshotForObserver(ally).state.crossings[0].chargedBy,undefined);
 assert.equal(new WorkerViewEncoder().encode(ally,2).state.crossings[0].chargedBy,undefined);
 assert.equal(deserializeBattle(saveBattle(ally)).crossings[0].chargedBy,1);
});

test('a stranded column pays once for early reopening and ignores repairs slower than natural recovery',()=>{
 const s=make(),gate=s.frontlineSites[0],u=s.spawn('engineer',0,near(gate,5));gate.owner=0;
 for(const z of [-6,6]){
  const tank=s.spawn('tank',0,{x:-118,z:CROSSINGS[0].z+z});
  assert.ok(s.order([tank.id],{x:160,z:CROSSINGS[0].z}).ok);
 }
 charge(s);advance(s,13);assert.equal(s.crossings[0].phase,'closed');
 const wallet=s.wallet[0],late=deserializeBattle(saveBattle(s));
 late.time=late.crossings[0].until-5;
 order(late);assert.equal(late.wallet[0],wallet);
 assert.ok(order(s).has(u.id));assert.equal(s.crossings[0].phase,'repairing');
 order(s);assert.equal(s.wallet[0],wallet-CROSSING_RULES.repair);
 advance(s,10);assert.equal(s.crossings[0].phase,'open');
});

test('AI denies a visible superior column only with a clear deck and no allied withdrawal',()=>{
 for(const blocked of [true,false]){
  const s=make({allianceIds:[0,1,0,2]}),gate=s.frontlineSites[0],b=CROSSINGS[0];gate.owner=0;
  s.spawn('engineer',0,near(gate,6));
  const enemies=[s.spawn('tank',1,near(b,126)),s.spawn('tank',1,near(b,134))];
  if(blocked)s.spawn('tank',2,near(b,12));
  const wallet=s.wallet[0];order(s,0,[]);
  assert.equal(s.crossings[0].phase,'open');
  order(s,0,enemies);
  assert.equal(s.crossings[0].phase,blocked?'open':'warning');
  assert.equal(s.wallet[0],wallet-(blocked?0:CROSSING_RULES.charge));
 }
});

test('a spare field engineer opens the home pass for the posted cost without interrupting construction',()=>{
 const s=make(),hq=s.units.find(u=>u.team===0&&u.kind==='hq');
 const i=ROCK_PASSES.findIndex(p=>Math.sign(p.x)===Math.sign(hq.x)&&Math.sign(p.z)===Math.sign(hq.z));
 const p=ROCK_PASSES[i],u=s.spawn('engineer',0,s.project('engineer',p.blocks[0]));
 s.time=300;const wallet=s.wallet[0];order(s);
 assert.equal(s.rockPasses[i].phase,'clearing');
 assert.equal(s.wallet[0],wallet-CROSSING_RULES.passCharge);
 advance(s,5);assert.equal(s.rockPasses[i].phase,'open');assert.ok(u.hp>0);
});

import {landingZone,chooseLanding,commandFleet,defendLanding} from '../src/rts/archipelago-naval.js';
import {archipelagoProduction,commandArchipelago} from '../src/rts/archipelago-ai.js';
import {runStrategicAI,validateStrategicAIState} from '../src/rts/strategic-ai.js';
import {islandBeaches,shores} from '../src/rts/archipelago-shores.js';
import {REEF_HARBORS} from '../src/rts/reef-harbors.js';
import {statsFor} from '../src/rts/definitions.js';

const intelligence=(u,s)=>({id:u.id,kind:u.kind,x:u.x,z:u.z,team:u.team,lastSeen:s.time,level:1});

test('landing choice ignores an unseen garrison and weighs observed defenses, friendly support and a charted flank',()=>{
 const s=make(),state={intel:[],retreating:[]},origin=shores[24].sea,site=s.frontlineSites[6];
 const defenders=Array.from({length:4},(_,i)=>s.spawn('tank',1,near(islandBeaches[0].land,i)));
 visible(s);
 assert.equal(chooseLanding(s,0,state,origin).beach,0);
 site.owner=1;site.contested=true;
 assert.equal(chooseLanding(s,0,state,origin).beach,0);
 state.intel=defenders.map(u=>intelligence(u,s));
 assert.equal(chooseLanding(s,0,state,origin).beach,1);
 site.owner=0;site.contested=false;state.intel=[];
 assert.equal(chooseLanding(s,0,state,origin).beach,1);
 site.contested=true;assert.equal(chooseLanding(s,0,state,origin).beach,0);
 site.contested=false;s.frontlineSites[7].owner=0;
 assert.equal(chooseLanding(s,0,state,origin),null);
 s.time=350;
 const target=s.spawn('shipyard',1,shores[0].yard);
 state.intel=[intelligence(target,s)];
 const pick=chooseLanding(s,0,state,origin);
 assert.ok(pick.beach>=2);assert.ok(landingZone(pick.beach));
 const aim=structuredClone(pick.objective);target.x+=400;
 assert.deepEqual(chooseLanding(s,0,state,origin).objective,aim);
});

test('AI persists coastal landing coordinates, avoids a known blockade and rejects forged destination indices',()=>{
 const s=make(),craft=s.spawn('landing_craft',0,shores[24].sea),passenger=s.spawn('tank',0,shores[24].land);
 s.spawn('shipyard',0,shores[24].yard);s.time=420;
 visible(s);runStrategicAI(s,0);
 const state=s.aiState[0],hq=friends(s,0).find(u=>u.kind==='hq');
 const other=s.spawn('shipyard',1,shores[0].yard);
 state.intel=[intelligence(other,s)];s.frontlineSites[6].owner=0;s.frontlineSites[7].owner=0;
 const plan=chooseLanding(s,0,state,craft);
 state.landing={carrier:craft.id,ids:[passenger.id],pier:near(shores[24].yard),...plan,started:s.time,sailing:true};
 if(!passenger.embarkedIn)assert.ok(executeCommand(s,{type:'load',payload:{id:craft.id,ids:[passenger.id]}},0).ok);
 const restored=deserializeBattle(saveBattle(s));
 assert.deepEqual(restored.aiState[0].landing,state.landing);
 const saved=restored.aiState[0].landing;
 for(const k of [-1,5000,'0',1.5]){saved.beach=k;assert.throws(()=>validateStrategicAIState(restored),/登陆/);}
 saved.beach=plan.beach;delete saved.objective;assert.throws(()=>validateStrategicAIState(restored),/登陆/);
 const beach=landingZone(plan.beach);s.frontlineSites[7].owner=null;
 state.intel=[0,1,2].map(i=>intelligence(s.spawn('frigate',1,near(beach.sea,i)),s));
 commandArchipelago(s,0,friends(s,0),hq,state,{attackAt:105,armySize:7,raidInterval:45},[]);
 assert.equal(state.landing.beach,1);assert.equal(state.landing.rerouted,true);
 assert.ok(!state.landing.objective);validateStrategicAIState(s);
});

test('fleet intercepts a visible transport, breaks a lost lock, delegates anti-submarine fire and escorts a tender',()=>{
 const s=make(),origin={x:0,z:0},patrol=s.spawn('patrol',0,origin),escort=s.spawn('frigate',0,near(origin,1));
 const transport=s.spawn('landing_craft',1,near(origin,8)),sub=s.spawn('submarine',1,near(origin,6));
 const state={intel:[intelligence(transport,s),intelligence(sub,s)],retreating:[]};
 visible(s);
 commandFleet(s,0,friends(s,0),state,null,null,[transport,sub]);
 assert.equal(patrol.orderQueue[0].targetId,transport.id);
 assert.equal(escort.orderQueue[0].targetId,transport.id);
 const known=near(transport);transport.x=800;visible(s);advance(s,.1);
 assert.equal(patrol.targetId,null);assert.deepEqual(patrol.orderQueue[0].lastKnownPoint,known);
 commandFleet(s,0,friends(s,0),state,null,null,[sub]);
 assert.equal(escort.orderQueue[0].targetId,sub.id);
 assert.notEqual(patrol.orderQueue[0]?.targetId,sub.id);
 const need=archipelagoProduction(s,{kind:'shipyard',level:2},k=>k==='sonar_boat'?0:1,{submarines:true},['frigate']);
 assert.deepEqual(need,['sonar_boat']);
 const sonar=s.spawn('sonar_boat',0,near(origin,5));sonar.level=3;
 commandFleet(s,0,friends(s,0),state,null,null,[sub]);
 assert.equal(s.sonarBuoys.length,1);
});

test('defenders cover a threatened home shore and only sea-capable weapons lock onto a transport',()=>{
 const s=make(),pier=shores[24],enemy=s.spawn('landing_craft',1,pier.sea);
 s.spawn('shipyard',0,pier.yard);
 const tank=s.spawn('tank',0,near(pier.land,19)),heavy=s.spawn('heavy_tank',0,pier.land),reserved=new Set();
 visible(s);
 defendLanding(s,0,friends(s,0),[],reserved,{retreating:[]});
 assert.equal(reserved.size,0);
 defendLanding(s,0,friends(s,0),[enemy],reserved,{retreating:[]});
 assert.ok(reserved.has(heavy.id)&&reserved.has(tank.id));
 assert.equal(heavy.orderQueue[0].targetId,enemy.id);
 assert.equal(tank.orderQueue[0].type,'attackMove');
});

test('an injured surface ship returns to a held quay and rejoins the fleet on recovery',()=>{
 const s=make(),dock=REEF_HARBORS[0],unit=s.spawn('patrol',0,s.project('patrol',near(dock,35)));
 unit.hp=55;s.frontlineSites[6].owner=0;visible(s);
 runStrategicAI(s,0);assert.ok(s.aiState[0].retreating.includes(unit.id));
 assert.ok(Math.hypot(unit.goal.x-dock.x,unit.goal.z-dock.z)<18);
 advance(s,56);runStrategicAI(s,0);
 assert.ok(unit.hp>statsFor(unit).hp*.8);
 assert.ok(!s.aiState[0].retreating.includes(unit.id));
});
