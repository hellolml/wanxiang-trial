import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {BaseBattle} from '../src/rts/base-battle.js';
import {FRONTLINE_RULES,tickFrontlineSites,validateFrontlineSites,projectFrontlineSites} from '../src/rts/frontline-sites.js';
import {FrontlineSiteView,frontlineSummary} from '../src/rts/frontline-site-view.js';
import {statsFor} from '../src/rts/definitions.js';
import {buildableGround} from '../src/rts/maps.js';
import {rebuildSpatial,updateVisibility,visibilityAt,isVisibleTo} from '../src/rts/visibility.js';
import {serializeBattle,deserializeBattle,snapshotForTeam} from '../src/rts/serialization.js';
import {WorkerViewEncoder,WorkerViewDecoder,projectWorkerView} from '../src/rts/worker-view.js';
import {runStrategicAI} from '../src/rts/strategic-ai.js';
import {clearRoute} from '../src/rts/navigation.js';

const fixture=()=>{const sim=new BaseBattle({ai:false});return{sim,site:sim.frontlineSites[0]};};
const advance=(sim,seconds)=>{for(let step=0;step<Math.round(seconds*10);step++){sim.time+=.1;tickFrontlineSites(sim,.1);}};
const refresh=sim=>{rebuildSpatial(sim);updateVisibility(sim);};

test('duel relay sites have symmetric walkable foundations away from starts and oil; other modes remain unchanged',()=>{
 const {sim}=fixture();assert.equal(sim.frontlineSites.length,2);const [west,east]=sim.frontlineSites;
 assert.equal(west.x,-east.x);assert.equal(west.z,east.z);
 for(const site of sim.frontlineSites){assert.ok(buildableGround(sim.world,site,3));assert.ok(sim.spawnLocations.every(home=>Math.hypot(home.x-site.x,home.z-site.z)>60));}
 for(const options of [{mapId:'legacy-frontier'},{mapId:'jade-plains'},{playerCount:4},{campaignId:'oil-frontier'}])assert.deepEqual(new BaseBattle({ai:false,...options}).frontlineSites,[]);
});

test('stationary ground presence captures in twelve seconds without swarm acceleration or economic rewards',()=>{
 const {sim,site}=fixture(),wallet=[...sim.wallet];sim.spawn('tank',0,site);sim.spawn('scout',0,{x:site.x+2,z:site.z});
 advance(sim,11);assert.equal(site.owner,null);assert.ok(site.progress>10.9);advance(sim,1);assert.equal(site.owner,0);assert.equal(site.progress,0);assert.deepEqual(sim.wallet,wallet);
 assert.equal(sim.events.at(-1).type,'frontlineCapture');
});

test('enemy ground presence contests support; capture pauses, then neutralizes before changing ownership',()=>{
 const {sim,site}=fixture(),defender=sim.spawn('tank',0,site);advance(sim,12);const enemy=sim.spawn('tank',1,site);
 advance(sim,5);assert.equal(site.owner,0);assert.equal(site.contested,true);assert.equal(site.progress,0);
 defender.x+=30;advance(sim,12);assert.equal(site.owner,null);advance(sim,12);assert.equal(site.owner,1);
 enemy.x+=30;advance(sim,1);assert.equal(site.contested,false);
});

test('departing, moving, embarked, airborne, refitting and EMP-disabled units cannot capture',()=>{
 for(const kind of ['scout','gunship','patrol']){
  const {sim,site}=fixture(),unit=sim.spawn(kind,0,site);if(kind==='scout')unit.moving=true;advance(sim,15);assert.equal(site.owner,null,kind);
 }
 for(const state of [{embarkedIn:999},{empUntil:100},{refit:{remaining:10}}]){const {sim,site}=fixture();Object.assign(sim.spawn('tank',0,site),state);advance(sim,15);assert.equal(site.owner,null);}
 const {sim,site}=fixture(),unit=sim.spawn('tank',0,site);advance(sim,6);unit.x+=40;advance(sim,6);assert.equal(site.progress,0);assert.equal(site.claimant,null);
});

test('allied soldiers cooperate without contesting or multiplying capture speed',()=>{
 const {sim,site}=fixture();sim.allianceIds=[0,0];sim.spawn('tank',0,site);sim.spawn('tank',1,site);advance(sim,12);assert.equal(site.owner,0);assert.equal(site.contested,false);
 sim.eliminated=[0];advance(sim,1);assert.equal(site.owner,null);
});

test('relay repair is capped, out of combat, stationary and ground-only; enemy presence shuts it off',()=>{
 const {sim,site}=fixture();site.owner=0;sim.time=20;
 const wounded=Array.from({length:5},()=>{const unit=sim.spawn('tank',0,site);unit.hp=100;return unit;});
 const aircraft=sim.spawn('gunship',0,site);aircraft.hp=100;
 const hit=sim.spawn('tank',0,site);hit.hp=80;hit.lastHitAt=20;
 const moving=sim.spawn('tank',0,site);moving.hp=80;moving.moving=true;
 advance(sim,.1);assert.equal(wounded.filter(unit=>unit.hp>100).length,4);advance(sim,.9);assert.ok(Math.abs(wounded.reduce((sum,unit)=>sum+unit.hp-100,0)-24)<1e-6);assert.equal(aircraft.hp,100);assert.equal(hit.hp,80);assert.equal(moving.hp,80);
 sim.spawn('tank',1,site);const before=wounded[0].hp;advance(sim,1);assert.equal(wounded[0].hp,before);
});

test('owned relays reveal a limited area but not stealth or submerged units; contested vision stops',()=>{
 const {sim,site}=fixture();site.owner=0;
 const enemy=sim.spawn('tank',1,{x:site.x+28,z:site.z}),sub=sim.spawn('submarine',1,{x:site.x+27,z:site.z}),hidden=sim.spawn('tank',1,{x:site.x+26,z:site.z});hidden.smokeUntil=100;
 refresh(sim);assert.equal(visibilityAt(sim,0,site),2);assert.equal(isVisibleTo(sim,0,enemy),true);assert.equal(isVisibleTo(sim,0,sub),false);assert.equal(isVisibleTo(sim,0,hidden),false);
 site.contested=true;refresh(sim);assert.equal(isVisibleTo(sim,0,enemy),false);assert.equal(visibilityAt(sim,0,site),1);
});

test('fog-filtered network and worker views hide remote ownership, progress and contest status',()=>{
 const {sim,site}=fixture();site.owner=1;site.claimant=0;site.progress=4;site.contested=true;refresh(sim);
 const view=deserializeBattle(snapshotForTeam(sim,0));assert.equal(view.frontlineSites[0].known,false);assert.equal(view.frontlineSites[0].owner,null);assert.equal(view.frontlineSites[0].progress,0);assert.equal(view.frontlineSites[0].contested,false);
 const encoder=new WorkerViewEncoder(),decoder=new WorkerViewDecoder();let worker=decoder.decode(structuredClone(encoder.encode(sim,0).state));assert.deepEqual(worker.frontlineSites,projectWorkerView(sim,0).state.frontlineSites);
 sim.spawn('scout',0,site);refresh(sim);worker=decoder.decode(structuredClone(encoder.encode(sim,0).state));assert.equal(worker.frontlineSites[0].owner,1);assert.equal(worker.frontlineSites[0].progress,4);
 assert.equal(projectFrontlineSites(sim,null,visibilityAt)[0].owner,1);
});

test('capture progress survives save/reload deterministically; legacy saves do not gain new sites',()=>{
 const {sim,site}=fixture();sim.spawn('tank',0,site);advance(sim,5);const restored=deserializeBattle(serializeBattle(sim));advance(sim,7);advance(restored,7);assert.deepEqual(restored.frontlineSites,sim.frontlineSites);
 delete restored.frontlineSites;const legacy=deserializeBattle(serializeBattle(restored));assert.equal(legacy.frontlineSites,undefined);tickFrontlineSites(legacy,.1);assert.equal(legacy.frontlineSites,undefined);
 for(const mutation of [site=>site.progress=99,site=>site.owner=99,site=>site.x=NaN,site=>site.claimant=null]){const broken=deserializeBattle(serializeBattle(sim));broken.frontlineSites[0].progress=3;broken.frontlineSites[0].claimant=0;mutation(broken.frontlineSites[0]);assert.throws(()=>validateFrontlineSites(broken));}
});

test('AI sends a bounded squad to public sites without changing plans based on hidden ownership',()=>{
 const left=fixture().sim,right=fixture().sim;
 for(const sim of [left,right]){sim.time=40;const home=sim.units.find(unit=>unit.team===1&&unit.kind==='hq');for(let index=0;index<5;index++)sim.spawn('tank',1,{x:home.x+index,z:home.z+5});refresh(sim);}
 right.frontlineSites[0].owner=0;right.frontlineSites[0].contested=true;refresh(right);
 runStrategicAI(left,1);runStrategicAI(right,1);
 const assignments=sim=>sim.units.filter(unit=>unit.team===1&&unit.orderQueue?.[0]?.type==='attackMove').map(unit=>({id:unit.id,point:unit.orderQueue[0].point}));
 assert.ok(assignments(left).length>=1&&assignments(left).length<=2);assert.deepEqual(assignments(left),assignments(right));assert.equal(left.aiState[1].mode,'frontline');
});

test('relay models expose capture progress without leaking unknown status, and dispose their resources',()=>{
 const {sim,site}=fixture(),parent=new T.Group(),view=new FrontlineSiteView(parent);site.owner=1;site.claimant=0;site.progress=6;
 view.update(sim,0);assert.equal(view.entries.size,2);const entry=view.entries.get(site.id);assert.equal(entry.progress.geometry.drawRange.count,192);assert.equal(entry.progress.visible,true);
 let disposed=0;entry.progress.geometry.addEventListener('dispose',()=>disposed++);site.known=false;view.update(sim,0);assert.equal(entry.progress.visible,false);assert.equal(entry.root.userData.owner,null);assert.match(frontlineSummary(sim,0),/待侦察/);
 view.dispose();assert.equal(disposed,1);assert.equal(parent.children.length,0);assert.equal(view.entries.size,0);
});

test('real battle ticks capture and preserve the original headquarters victory condition',()=>{
 const {sim,site}=fixture(),unit=sim.spawn('tank',0,site);unit.hold=true;
 for(let step=0;step<125;step++)sim.tick(.1);
 assert.equal(site.owner,0);assert.equal(sim.result,null);assert.ok(unit.hp<=statsFor(unit).hp);
 sim.units.find(enemy=>enemy.kind==='hq'&&enemy.team===1).hp=0;sim.tick(.1);assert.equal(sim.result,'player');
});

test('movement targets the capture ring instead of the station machinery and routes around its foundation',()=>{
 const {sim,site}=fixture(),destination=sim.project('tank',site);
 assert.ok(Math.hypot(destination.x-site.x,destination.z-site.z)>3.5);assert.ok(Math.hypot(destination.x-site.x,destination.z-site.z)<FRONTLINE_RULES.radius);
 assert.equal(clearRoute({x:site.x-10,z:site.z},{x:site.x+10,z:site.z},sim.navigationObstacles().obstacles),false);
 const unit=sim.spawn('tank',0,{x:site.x-12,z:site.z+5});sim.order([unit.id],site,0);
 for(let step=0;step<200;step++){sim.tick(.1);assert.ok(Math.hypot(unit.x-site.x,unit.z-site.z)>2.7);}
 assert.equal(site.owner,0);
});

test('either AI side reaches and captures its nearby site when its base is not under attack',()=>{
 for(const team of [0,1]){
  const sim=new BaseBattle({ai:true,aiTeams:[team]});
  for(let step=0;step<600&&!sim.result;step++)sim.tick(.1);
  assert.equal(sim.frontlineSites[team].owner,team);
 }
});
