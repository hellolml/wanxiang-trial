import test from 'node:test';
import assert from 'node:assert/strict';
import {BaseBattle} from '../src/rts/base-battle.js';
import {shores} from '../src/rts/archipelago-shores.js';
import {selectPort,portPlans,portEstimate,portPlacement} from '../src/rts/port-planner.js';
import {projectWorkerView,restoreWorkerView} from '../src/rts/worker-view.js';
import {deserializeBattle,snapshotForTeam} from '../src/rts/serialization.js';
import {rebuildSpatial,updateVisibility} from '../src/rts/visibility.js';

const make=(opts={})=>new BaseBattle({mapId:'four-continents',ai:false,opening:'outpost',...opts});
const home=(s,i)=>s.units.find(u=>u.kind==='hq'&&u.team===i);

test('each starting seat has a viable fallback and an explicit choice of launch or voyage',()=>{
 assert.equal(new Set(shores.map(s=>s.land.x+','+s.land.z)).size,shores.length);
 for(const [playerCount,deployment] of [[16,'classic'],[4,'encounter']]){
  const s=make({playerCount,deployment});
  rebuildSpatial(s);updateVisibility(s);
  const yards=new Set();
  for(const i of s.teams){
   const plans=portPlans(s,i,home(s,i));
   assert.ok(plans.length>=3);
   for(const key of ['launch','best','north','south']){
    const plan=selectPort(plans,key);
    assert.equal(plan[key],Math.min(...plans.map(p=>p[key])));
    assert.ok(plan.launch<plan.best&&Number.isFinite(plan.south+plan.north));
   }
   const first=selectPort(plans,'launch');
   for(const key of ['launch','best','north','south']){
    const order=plans.map((_,rank)=>selectPort(plans,key,rank));
    assert.equal(new Set(order).size,plans.length);
    assert.ok(order.every((p,i)=>!i||p[key]>=order[i-1][key]));
    assert.equal(selectPort(plans,key,plans.length),order[0]);
   }
   assert.ok(first.launch<90);
   yards.add(first.yard);
   if(i===14){
    const north=selectPort(plans,'north');
    assert.ok(north.north<330&&first.north>430&&north.launch>first.launch);
    assert.match(portEstimate(north,'north'),/出艇.*抵北礁/);
   }
  }
  assert.equal(yards.size,playerCount);
 }
});

test('a port quote is private, read-only and available in both live views',()=>{
 const s=make({deployment:'encounter'});rebuildSpatial(s);updateVisibility(s);
 const plans=portPlans(s,0,home(s,0)),favoured=selectPort(plans,'launch');
 assert.ok(favoured);
 const enemy=s.spawn('shipyard',1,favoured.yard);
 rebuildSpatial(s);updateVisibility(s);
 const local=restoreWorkerView(structuredClone(projectWorkerView(s,0).state));
 const online=deserializeBattle(snapshotForTeam(s,0,{compact:true}));
 for(const sim of [local,online]){
  assert.deepEqual(portPlans(sim,0,home(sim,0)),plans);
  assert.equal(portPlacement(sim,0,favoured.yard).ok,true);
  assert.equal(portPlacement(sim,0,favoured.yard).ok,true);
  assert.equal(sim.wallet[0],1800);
 }
 assert.equal(s.build('shipyard',favoured.yard,0).ok,false);
 assert.equal(s.wallet[0],1800);
 const alternative=selectPort(plans,'launch',1);
 assert.notDeepEqual(alternative.yard,favoured.yard);
 assert.ok(s.placement('shipyard',alternative.yard,0).ok);
 assert.equal(s.wallet[0],1800);
 s.scans=[{team:0,...favoured.yard,radius:36,until:3}];
 updateVisibility(s);
 const revealed=restoreWorkerView(structuredClone(projectWorkerView(s,0).state));
 assert.equal(portPlacement(revealed,0,favoured.yard).ok,false);
 assert.equal(portPlacement(local,0,favoured.yard).ok,true);
 enemy.hp=0;
 assert.equal(s.build('shipyard',favoured.yard,0).ok,true);
 assert.ok(!portPlans(s,0,home(s,0)).some(p=>p.yard===favoured.yard));
 assert.equal(selectPort([],'south'),null);
});
