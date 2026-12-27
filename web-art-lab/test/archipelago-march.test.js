import test from 'node:test';
import assert from 'node:assert/strict';
import {BaseBattle,executeCommand} from '../src/rts/base-battle.js';
import {CROSSINGS,tickCrossings} from '../src/rts/strait-works.js';
import {bridgeOnRoute} from '../src/rts/bridge-orders.js';
import {shores,islandBeaches} from '../src/rts/archipelago-shores.js';
import {saveBattle,serializeBattle,deserializeBattle,snapshotForTeam,snapshotForObserver} from '../src/rts/serialization.js';
import {marchView,marchSummary,recentAttack,quickSelection,liftSelection,updateMarchControls,transitFeedback,drawMarch} from '../src/rts/march-view.js';
import {rebuildSpatial,updateVisibility} from '../src/rts/visibility.js';

const make=(options={})=>new BaseBattle({mapId:'four-continents',playerCount:4,ai:false,...options});
const advance=(s,seconds)=>{for(let i=0;i<Math.round(seconds*10);i++)s.tick(.1);};
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const cmd=(s,type,payload,team=0)=>executeCommand(s,{type,payload},team);
const end=(b,d)=>({x:b.x+b.dx*d,z:b.z+b.dz*d});
const vessel=(s,i=24)=>s.spawn('landing_craft',0,shores[i].sea);
const find=(s,u)=>s.units.find(v=>v.id===u.id);
function charge(s,i){
 const gate=s.frontlineSites[2*i],b=CROSSINGS[i];gate.owner=0;
 const worker=s.spawn('builder',0,{x:gate.x+5,z:gate.z});
 const action=type=>cmd(s,type,{id:worker.id,siteId:b.id});
 assert.ok(action('bridgeCharge').ok);return action;
}

for(const [i,b]of CROSSINGS.entries())test(b.name+' resumes a saved march after repairs, including its queued follow-up',()=>{
 const sim=make(),u=sim.spawn('tank',0,end(b,-118)),goal=end(b,118),after=end(b,135);
 assert.ok(sim.attackMove([u.id],goal).ok);assert.ok(sim.order([u.id],after,0,{append:true}).ok);
 const work=charge(sim,i);advance(sim,12.5);
 assert.equal(u.orderQueue.length,2);assert.equal(u.orderQueue[0].bridgeWait.id,b.id);
 assert.match(marchSummary(sim,u),/等待复通/);
 assert.ok(work('bridgeService').ok);advance(sim,.2);
 const loaded=deserializeBattle(saveBattle(sim)),copy=find(loaded,u);
 assert.equal(copy.orderQueue[0].bridgeWait.id,b.id);
 assert.ok(deserializeBattle(snapshotForTeam(sim,0,{compact:true})).units.find(v=>v.id===u.id).orderQueue[0].bridgeWait);
 const events=[];
 for(let n=0;n<650;n++){
  loaded.tick(.1);
  events.push(...loaded.events.filter(e=>e.type==='bridgeResume'&&e.source===u.id));
 }
 assert.equal(events.length,1);assert.equal(copy.orderQueue.length,0);
 assert.ok(distance(copy,after)<1);
});

test('two closures make a traversable chain, never a route across open water, and explicit skip keeps later orders',()=>{
 const s=make(),u=s.spawn('tank',0,end(CROSSINGS[0],-120));
 for(const i of [0,2])Object.assign(s.crossings[i],{phase:'warning',until:0});
 tickCrossings(s);
 const target=s.frontlineSites[5],same=end(CROSSINGS[0],-142);
 assert.equal(bridgeOnRoute(s,u,target).span.id,CROSSINGS[0].id);
 assert.equal(bridgeOnRoute(s,u,islandBeaches[0].land),null);
 assert.equal(s.order([u.id],target).ok,false);
 assert.equal(s.order([u.id],islandBeaches[0].land,0,{waitForBridge:true}).ok,false);
 assert.ok(s.order([u.id],target,0,{waitForBridge:true}).ok);
 assert.ok(s.order([u.id],same,0,{append:true}).ok);
 assert.equal(cmd(s,'skipBridge',{ids:[u.id]},1).ok,false);
 assert.equal(cmd(s,'skipBridge',{ids:[u.id]}).count,1);
 assert.equal(u.orderQueue.length,1);advance(s,6);assert.ok(distance(u,same)<1);
 assert.ok(s.order([u.id],target,0,{waitForBridge:true}).ok);
 assert.ok(s.stop([u.id]).ok);advance(s,1);assert.equal(u.orderQueue.length,0);
 assert.ok(s.order([u.id],target,0,{waitForBridge:true}).ok);
 assert.ok(s.order([u.id],end(CROSSINGS[0],-155)).ok);assert.ok(!u.orderQueue[0].bridgeWait);
});

test('formation facing rotates, same-domain pace only slows faster units and march outline is bounded',()=>{
 const s=make(),h=s.bases[0],units=['tank','scout','antiair'].map((kind,i)=>s.spawn(kind,0,{x:h.x-30,z:h.z+25+4*i}));
 const ids=units.map(u=>u.id),goal={x:h.x-74,z:h.z+29};
 assert.equal(s.order(ids,goal,0,{formation:'circle'}).ok,false);
 assert.equal(s.order(ids,goal,0,{keepPace:1}).ok,false);
 assert.ok(s.order(ids,goal,0,{formation:'line',keepPace:true}).ok);
 const destinations=units.map(u=>u.orderQueue[0].point);
 assert.equal(new Set(destinations.map(p=>p.x)).size,1);
 assert.equal(new Set(destinations.map(p=>p.z)).size,3);
 assert.equal(new Set(units.map(u=>u.orderQueue[0].pace)).size,1);
 const before=units.map(u=>({x:u.x,z:u.z}));advance(s,1);
 units.forEach((u,i)=>assert.ok(Math.abs(distance(before[i],u)-u.orderQueue[0].pace)<.01));
 assert.ok(s.order(ids,goal,0,{formation:'column'}).ok);
 assert.ok(s.order(ids,goal,0,{formation:'wedge'}).ok);
 const u=units[0];u.route=Array.from({length:99},(_,i)=>({x:u.x+i+1,z:u.z}));
 const view=marchView(u);assert.equal(view.route,undefined);assert.equal(view.march.length,99);
 assert.ok(view.march.path.length<=12);assert.deepEqual(view.march.path.at(-1),u.route.at(-1));
 assert.match(marchSummary(s,view),/99 米/);
 const damaged=serializeBattle(s);damaged.state.units.find(v=>v.id===u.id).orderQueue[0].pace=-1;
 assert.throws(()=>deserializeBattle(damaged),/行军/);
});

test('mixed-control selections cannot put allied units aboard or offer a detour to an undefined destination',()=>{
 const s=make({allianceIds:[0,1,0,1],sharedControl:true});
 const tank=t=>s.units.find(u=>u.kind==='tank'&&u.team===t);
 const a=tank(0),b=tank(2),ids=new Set([a.id,b.id]);
 assert.match(liftSelection(s,0,ids).reason,/空舱/);
 const ship=vessel(s);
 assert.deepEqual(liftSelection(s,0,ids).ids,[a.id]);
 ship.goal={x:0,z:0};assert.match(liftSelection(s,0,ids).reason,/空舱/);
 ship.goal=null;
 const controls=new Map(),root={querySelector(key){if(!controls.has(key))controls.set(key,{});return controls.get(key);}};
 s.time=10.2;s.crossings[0].until=20.200000000000003;
 const wait={id:s.crossings[0].id,since:0};
 b.orderQueue=[{type:'move',point:{x:80,z:0},bridgeWait:wait}];
 a.orderQueue=[{type:'patrol',points:[{x:12,z:0}],waypoint:0,bridgeWait:wait}];
 updateMarchControls(root,s,0,ids,a);
 assert.equal(root.querySelector('[data-march=skip]').disabled,false);
 assert.equal(root.querySelector('[data-march=detour]').hidden,true);
 assert.match(marchSummary(s,a),/复通 10 秒/);
 a.orderQueue=[{type:'move',point:{x:80,z:0},bridgeWait:wait}];
 updateMarchControls(root,s,0,ids,a);
 assert.deepEqual(liftSelection(s,0,ids,true).ids,[a.id]);
 assert.equal(root.querySelector('[data-march=detour]').hidden,false);
 assert.equal(b.orderQueue[0].bridgeWait,wait);
});

test('two empty craft carry a weighted squad, restore mid-sea and continue inland without free cargo',()=>{
 const sim=make(),point=sim.frontlineSites[7],ships=[vessel(sim),vessel(sim)];
 const squad=Array.from({length:8},(_,i)=>sim.spawn('tank',0,sim.project('tank',{x:346+i*1.5,z:-304+i*1.5})));
 const ids=squad.map(u=>u.id);
 assert.deepEqual(cmd(sim,'seaLift',{ids,point}),{ok:true,count:8,skipped:0,ships:2});
 const next={x:point.x+7,z:point.z};
 assert.ok(sim.order([squad[0].id],next,0,{append:true}).ok);
 advance(sim,8);
 for(const ship of ships){
  assert.equal(ship.orderQueue[0].ferry.stage,'sailing');
  assert.equal(ship.cargoIds.length,4);
  for(const id of ship.cargoIds)assert.equal(sim.units.find(v=>v.id===id).embarkedIn,ship.id);
 }
 const s=deserializeBattle(saveBattle(sim));advance(s,238);
 for(const u of squad){
  assert.ok(!find(s,u).embarkedIn);assert.equal(find(s,u).orderQueue.length,0);
  assert.ok(distance(find(s,u),point)<11);
 }
 for(const ship of ships)assert.equal(find(s,ship).cargoIds.length,0);
 assert.equal(s.frontlineSites[7].owner,0);
});

test('ferry override, cancellation, weight limits, ownership and a sinking ship retain normal transport rules',()=>{
 const s=make({allianceIds:[0,0,1,2],sharedControl:true}),ship=vessel(s);
 const tank=s.spawn('tank',0,shores[24].land),point=s.frontlineSites[6];
 const send=()=>cmd(s,'seaLift',{ids:[tank.id],point});
 assert.equal(cmd(s,'seaLift',{ids:[tank.id],point},1).ok,false);
 assert.equal(cmd(s,'seaLift',{ids:[tank.id],point,carrierId:9999}).ok,false);
 assert.ok(send().ok);assert.ok(s.stop([ship.id]).ok);advance(s,.2);
 assert.equal(tank.orderQueue.length,0);assert.ok(!tank.embarkedIn);
 assert.ok(send().ok);assert.ok(s.stop([tank.id]).ok);advance(s,.2);
 assert.equal(ship.orderQueue.length,0);assert.ok(!tank.embarkedIn);
 assert.ok(send().ok);advance(s,.4);assert.equal(tank.embarkedIn,ship.id);
 assert.equal(s.stop([ship.id]).ok,true);advance(s,.2);
 assert.equal(tank.embarkedIn,ship.id);
 ship.hp=0;advance(s,.2);assert.equal(tank.hp,0);
});

test('explicit sea detour keeps a suspended march and can fall back to it after cancellation',()=>{
 const s=make(),b=CROSSINGS[0],u=s.spawn('tank',0,end(b,-106)),goal=end(b,115),ship=vessel(s,0);
 assert.ok(s.order([u.id],goal).ok);charge(s,0);advance(s,12.3);
 assert.ok(s.order([u.id],end(b,127),0,{append:true,waitForBridge:true}).ok);
 const orders=structuredClone(u.orderQueue);
 assert.equal(cmd(s,'seaLift',{ids:[u.id]}).ok,true);assert.equal(u.orderQueue[0].boarding,ship.id);
 const bad=JSON.parse(saveBattle(s));bad.state.units.find(v=>v.id===ship.id).orderQueue[0].ferry.pier='unknown';
 assert.throws(()=>deserializeBattle(bad),/海运/);
 s.stop([ship.id]);advance(s,.1);assert.deepEqual(u.orderQueue,orders);
});

test('navigation notices, quick selections and chart routes respect ownership and recent damage',()=>{
 const s=make(),ship=vessel(s),u=s.units.find(u=>u.kind==='builder'&&u.team===0);
 assert.ok(quickSelection(s,0,'engineer',new Set()).includes(u));
 assert.deepEqual(quickSelection(s,0,'fleet',new Set()),[ship]);
 const b=s.units.find(u=>u.team===1);b.lastHitAt=0;
 assert.equal(recentAttack(s,0),undefined);
 u.lastHitAt=0;assert.equal(recentAttack(s,0),u);
 const events=[0,0,1].map(team=>({type:'bridgeWait',team,source:u.id}));
 assert.equal(transitFeedback(events,0).length,1);
 s.events=events;rebuildSpatial(s);updateVisibility(s);
 assert.equal(snapshotForTeam(s,1).state.events.length,1);
 assert.equal(snapshotForObserver(s).state.events.length,0);
 s.time=31;assert.equal(recentAttack(s,0),undefined);
 u.orderQueue=[{type:'move',point:{x:20,z:20}}];b.orderQueue=[{type:'move',point:{x:20,z:20}}];
 const lines=[],ctx={save(){},restore(){},setLineDash(){},beginPath(){},moveTo(){},lineTo(...p){lines.push(p);},stroke(){},strokeRect(){}};
 drawMarch(ctx,s,0,new Set([u.id,b.id]),p=>({x:p.x,y:p.z}));
 assert.equal(lines.length,1);
});
