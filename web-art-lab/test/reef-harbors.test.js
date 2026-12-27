import test from 'node:test';
import assert from 'node:assert/strict';
import {BaseBattle,executeCommand} from '../src/rts/base-battle.js';
import {REEF_HARBORS,SALVAGE_GROUNDS,serviceVessel,SALVAGE_VALUE} from '../src/rts/reef-harbors.js';
import {tickFrontlineSites,projectFrontlineSites} from '../src/rts/frontline-sites.js';
import {isVisibleTo,rebuildSpatial,updateVisibility,visibilityAt} from '../src/rts/visibility.js';
import {serializeBattle,deserializeBattle,snapshotForTeam,snapshotForObserver} from '../src/rts/serialization.js';
import {WorkerViewEncoder,WorkerViewDecoder,projectWorkerView} from '../src/rts/worker-view.js';
import {tacticalStatus} from '../src/rts/tactical-systems.js';
import {archipelagoProduction,commandArchipelago} from '../src/rts/archipelago-ai.js';
import {runStrategicAI} from '../src/rts/strategic-ai.js';
import {islandBeaches} from '../src/rts/archipelago-shores.js';
import {straitControls} from '../src/rts/strait-ui.js';
import {contextCommand} from '../src/rts/command-intent.js';
import {statsFor} from '../src/rts/definitions.js';

const make=(options={})=>new BaseBattle({mapId:'four-continents',playerCount:4,ai:false,fogEnabled:true,...options});
const near=(p,x=0,z=0)=>({x:p.x+x,z:p.z+z});
const refresh=sim=>{rebuildSpatial(sim);updateVisibility(sim);};
const advance=(s,seconds)=>{for(let j=0;j<seconds*10;j++)s.tick(.1);};
const restore=s=>deserializeBattle(serializeBattle(s,{storage:true}));
const reclaim=(s,u,w)=>executeCommand(s,{type:'reclaim',payload:{id:u.id,wreckId:w.id}},u.team);
const enemies=s=>s.units.filter(u=>u.team===2);

for(const [i,dock] of REEF_HARBORS.entries())test(dock.name+' protects a coastal approach without replacing sonar or detecting smoke',()=>{
 const s=make({allianceIds:[0,0,1,2]}),site=s.frontlineSites[6+i];
 const patrol=s.spawn('patrol',2,near(dock,0,90)),sub=s.spawn('submarine',2,near(dock,1,86));
 const far=s.spawn('patrol',2,near(dock,0,126)),smoke=s.spawn('frigate',2,near(dock,4,80));
 smoke.smokeUntil=90;
 refresh(s);
 assert.equal(isVisibleTo(s,0,patrol),false);
 const funds=[...s.wallet];
 s.spawn('tank',0,near(site,4));
 tickFrontlineSites(s,11.9);assert.equal(site.owner,null);
 tickFrontlineSites(s,.1);refresh(s);
 assert.equal(site.owner,0);
 for(const team of [0,1]){
  assert.ok(isVisibleTo(s,team,patrol));
  for(const u of [sub,far,smoke])assert.equal(isVisibleTo(s,team,u),false);
 }
 assert.deepEqual(s.wallet,funds);
 s.spawn('tank',2,near(site,-4));tickFrontlineSites(s,.1);refresh(s);
 assert.equal(site.contested,true);
 assert.equal(isVisibleTo(s,0,patrol),false);
 assert.equal(visibilityAt(s,0,patrol),1);
 assert.ok(enemies(s).length);
});

test('the berth locks onto one allied surface ship until full, moving or in combat, including across saves',()=>{
 const s=make({allianceIds:[0,0,1,2]}),p=REEF_HARBORS[0],site=s.frontlineSites[6];
 site.owner=0;s.time=30;
 const a=s.spawn('patrol',0,p),b=s.spawn('patrol',1,near(p,4)),third=s.spawn('frigate',0,near(p,1));
 a.hp=b.hp=10;third.hp=1;third.lastGunfire=23;
 for(const [kind,team,where] of [['patrol',2,p],['submarine',0,p],['tank',0,p],['patrol',0,near(p,19)]]){
  const u=s.spawn(kind,team,where);u.hp=1;
 }
 const blocked=s.units.filter(u=>u.hp===1);
 serviceVessel(s,site,p,.5);serviceVessel(s,site,p,.5);
 assert.equal(a.hp,16);assert.equal(b.hp,10);assert.equal(site.berthId,a.id);
 assert.ok(blocked.every(u=>u.hp===1));
 refresh(s);
 assert.equal(projectFrontlineSites(s,2,visibilityAt)[6].berthId,undefined);
 assert.equal(restore(s).frontlineSites[6].berthId,a.id);
 a.moving=true;serviceVessel(s,site,p,1);
 assert.equal(b.hp,16);
 b.lastHitAt=27;serviceVessel(s,site,p,1);assert.equal(site.berthId,undefined);
 s.time=31;third.hp=statsFor(third).hp-.2;serviceVessel(s,site,p,1);
 assert.equal(third.hp,statsFor(third).hp);
 s.spawn('tank',2,near(site,-4));a.moving=false;tickFrontlineSites(s,1);
 assert.equal(site.contested,true);assert.equal(a.hp,16);assert.equal(site.berthId,undefined);
});

test('marine salvage is absent behind fog, including command previews, client packets and quick actions',()=>{
 const s=make(),p=SALVAGE_GROUNDS[0],tender=s.spawn('repair_ship',0,near(p,180));
 const enc=new WorkerViewEncoder(),dec=new WorkerViewDecoder();
 const frame=()=>dec.decode(structuredClone(enc.encode(s,0).state));
 refresh(s);
 assert.equal(visibilityAt(s,0,p),0);
 assert.equal(reclaim(s,tender,p).ok,false);
 assert.equal(frame().wrecks.length,0);assert.equal(projectWorkerView(s).state.wrecks.length,0);
 assert.equal(deserializeBattle(snapshotForTeam(s,0,{compact:true})).wrecks.length,0);
 assert.equal(deserializeBattle(snapshotForObserver(s)).wrecks.length,2);
 assert.equal(contextCommand(s,0,[tender.id],p).type,'move');
 Object.assign(tender,near(p,5));refresh(s);
 assert.equal(frame().wrecks.length,1);
 assert.equal(deserializeBattle(snapshotForTeam(s,0)).wrecks.length,1);
 assert.equal(contextCommand(s,0,[tender.id],p).type,'reclaim');
 assert.equal(contextCommand(s,0,[tender.id],p,null,{append:true}).type,'move');
 assert.match(straitControls(s,0,tender,(_,label)=>label),/北海峡残骸/);
 assert.ok(tacticalStatus(s,'reclaim',{id:tender.id,wreckId:p.id}).ok);
 assert.ok(!tender.reclaimJob);
 const miner=s.spawn('miner',0,near(p,1));
 assert.equal(reclaim(s,miner,p).ok,false);
 tender.x+=192;miner.x+=192;refresh(s);
 assert.equal(visibilityAt(s,0,p),1);assert.equal(frame().wrecks.length,0);
 assert.doesNotMatch(straitControls(s,0,tender,(_,label)=>label),/北海峡残骸/);
});

test('two workers can race for a wreck, but get a single finite payment, preserved through storage checkpoints',()=>{
 const s=make(),p=SALVAGE_GROUNDS[1],a=s.spawn('repair_ship',0,near(p,4)),b=s.spawn('amphibious_builder',0,near(p,-4));
 refresh(s);
 const money=s.banked[0];
 assert.ok(reclaim(s,a,p).ok&&reclaim(s,b,p).ok);
 advance(s,2);assert.equal(reclaim(s,a,p).ok,false);
 const other=restore(s);
 for(const game of [s,other]){
  advance(game,4);
  assert.equal(game.banked[0]-money,SALVAGE_VALUE);
  assert.equal(game.wrecks.filter(w=>w.salvage).length,1);
  assert.equal(reclaim(game,game.units.find(u=>u.id===a.id),p).ok,false);
  assert.ok(game.units.every(u=>!u.reclaimJob));
  assert.equal(restore(game).wrecks.filter(w=>w.salvage).length,1);
 }
});

test('reclaiming pauses under fire and does not reserve a second payout by cancelling or replaying a command',()=>{
 const s=make(),p=SALVAGE_GROUNDS[0],a=s.spawn('repair_ship',0,p);
 refresh(s);assert.ok(reclaim(s,a,p).ok);
 a.lastHitAt=s.time;advance(s,2);assert.equal(a.reclaimJob.remaining,5);
 assert.ok(s.stop([a.id],0).ok);advance(s,5);
 assert.equal(s.wrecks[0].amount,200);
 for(const f of [w=>w.amount++,w=>w.x++,w=>w.salvage=false]){
  const copy=serializeBattle(s);f(copy.state.wrecks[0]);
  assert.throws(()=>deserializeBattle(copy),/残骸/);
 }
 const data=serializeBattle(s);data.state.wrecks.push({...data.state.wrecks[0]});
 assert.throws(()=>deserializeBattle(data),/残骸/);
});

test('a transport lost between unloading and the AI decision does not recall the landing party',()=>{
 const s=make({ai:true,aiTeams:[0]});refresh(s);runStrategicAI(s,0);
 const state=s.aiState[0],p=islandBeaches[1],site=s.frontlineSites[7];
 const soldier=s.spawn('tank',0,p.land);
 state.landing={carrier:9000,beach:1,ids:[soldier.id],sailing:true,pier:near(p.sea),started:0};
 const order=sim=>{
  const units=sim.units.filter(u=>u.team===0&&u.hp>0);
  commandArchipelago(sim,0,units,units.find(u=>u.kind==='hq'),sim.aiState[0],{raidInterval:45,attackAt:105,armySize:7},[]);
 };
 order(s);assert.deepEqual(state.beachhead.ids,[soldier.id]);assert.ok(!state.landing);
 const loaded=restore(s);
 assert.deepEqual(loaded.aiState[0].beachhead,state.beachhead);
 Object.assign(soldier,near(site,5));s.stop([soldier.id],0);
 order(s);assert.equal(soldier.orderQueue.length,0);
 tickFrontlineSites(s,12);order(s);assert.equal(site.owner,0);assert.ok(!state.beachhead);
 const record=serializeBattle(loaded);record.state.aiState[0].beachhead.until+=2000;
 assert.throws(()=>deserializeBattle(record),/登陆驻守/);
 loaded.aiState[0].retreating.push(soldier.id);order(loaded);
 assert.ok(!loaded.aiState[0].beachhead);
});

test('the first repair ship gets a patrol escort without filling the yard with tenders',()=>{
 const s=make({ai:true,aiTeams:[0]}),p=SALVAGE_GROUNDS[0];
 const ship=s.spawn('repair_ship',0,near(p,13)),escort=s.spawn('patrol',0,near(p,9));
 refresh(s);runStrategicAI(s,0);
 assert.equal(ship.reclaimJob.wreckId,p.id);
 assert.equal(escort.orderQueue[0].targetId,ship.id);
 const choices=archipelagoProduction(s,{kind:'shipyard',level:2},()=>1,{},['frigate','repair_ship']);
 assert.ok(!choices.includes('repair_ship'));
 assert.equal(new BaseBattle({mapId:'jade-valley',ai:false}).wrecks?.some(w=>w.salvage)??false,false);
});
