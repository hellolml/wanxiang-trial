import test from 'node:test';
import assert from 'node:assert/strict';
import {createMapWorld,buildableGround,terrainAt} from '../src/rts/maps.js';
import {VALLEY_ISLANDS} from '../src/rts/valley-maritime.js';
import {terrainElevation} from '../src/rts/terrain-elevation.js';
import {BaseBattle,executeCommand} from '../src/rts/base-battle.js';
import {ENTITIES} from '../src/rts/definitions.js';
import {serializeBattle,deserializeBattle,snapshotForTeam} from '../src/rts/serialization.js';
import {WorkerViewEncoder,WorkerViewDecoder} from '../src/rts/worker-view.js';
import {rebuildSpatial,updateVisibility,isVisibleTo} from '../src/rts/visibility.js';
import {mapPreviewSVG} from '../src/rts/map-picker.js';

const distance=(first,second)=>Math.hypot(first.x-second.x,first.z-second.z);
const islandOil=sim=>(sim.oil??sim.world.oil).filter(oil=>oil.islandId!==undefined);
const until=(sim,predicate,seconds=200)=>{for(let step=0;step<seconds*10&&!predicate()&&!sim.result;step++)sim.tick(.1);assert.ok(predicate(),`condition not reached at ${sim.time}`);};
const advance=(sim,seconds)=>{for(let step=0;step<seconds*10;step++)sim.tick(.1);};
const beach=(sim,islandId)=>{
 const island=VALLEY_ISLANDS[islandId],direction=-Math.sign(island.x);
 for(let offset=island.rx;offset<island.rx+10;offset+=.5){
  const sea={x:island.x+direction*offset,z:island.z},land={x:sea.x-direction*5,z:sea.z};
  if(sim.isAccessible('landing_craft',sea)&&sim.isAccessible('builder',land))return{sea,land};
 }
 throw new Error(`no landing beach for island ${islandId}`);
};

test('all six islands have symmetric neutral flat oil pads for every 2–32-seat deployment',()=>{
 for(let count=2;count<=32;count++){
  const world=createMapWorld('jade-valley',count),oil=islandOil({world});
  assert.equal(world.layoutRevision,18);assert.equal(oil.length,6);assert.equal(world.oil.length,count*2+12);
  assert.equal(new Set(world.oil.map(point=>point.id)).size,world.oil.length);
  for(const [index,point]of oil.entries()){
   assert.equal(point.islandId,index);assert.equal(point.contested,true);assert.equal(point.homeTeam,undefined);
   assert.ok(distance(point,VALLEY_ISLANDS[index])<VALLEY_ISLANDS[index].rx);assert.ok(buildableGround(world,point,3));
   assert.equal(terrainAt(world,VALLEY_ISLANDS[index]),'rock');
   for(let step=0;step<16;step++){const angle=step*Math.PI/8;assert.ok(Math.abs(terrainElevation(world,{x:point.x+Math.cos(angle)*ENTITIES.extractor.radius,z:point.z+Math.sin(angle)*ENTITIES.extractor.radius})-terrainElevation(world,point))<.001);}
  }
  for(let index=0;index<oil.length;index+=2){assert.equal(oil[index].x,-oil[index+1].x);assert.equal(oil[index].z,oil[index+1].z);}
  assert.deepEqual(oil.slice(0,2).map(point=>({x:point.x,z:-point.z})),oil.slice(2,4).map(point=>({x:point.x,z:point.z})));
  if([2,32].includes(count)){const preview=mapPreviewSVG(world);for(const point of oil)assert.ok(preview.includes(`data-oil="${point.id}"`));}
 }
});

test('unoccupied islands do not grant free income or allow mainland engineers to construct across the sea',()=>{
 const sim=new BaseBattle({ai:false,fogEnabled:false}),before=sim.wallet[0],income=sim.income(0);
 for(const oil of islandOil(sim)){
  const result=sim.build('extractor',oil,0);assert.equal(result.ok,false);assert.match(result.reason,/运输工程车/);
 }
 assert.equal(sim.wallet[0],before);assert.equal(sim.spent[0],0);assert.equal(sim.units.filter(unit=>unit.kind==='extractor').length,2);
 advance(sim,10);assert.equal(sim.income(0),income);assert.ok(Math.abs(sim.wallet[0]-before-income*10)<1e-6);
});

test('an unloaded engineer can reach and finish a normally paid extractor on each island',()=>{
 for(const oilIndex of[0,1,2,3,4,5]){
  const sim=new BaseBattle({ai:false,fogEnabled:false}),oil=islandOil(sim)[oilIndex],landing=beach(sim,oilIndex),craft=sim.spawn('landing_craft',0,landing.sea),builder=sim.spawn('builder',0,landing.land);
  assert.ok(sim.isAccessible(craft.kind,craft));assert.ok(sim.isAccessible(builder.kind,builder));
  assert.ok(executeCommand(sim,{type:'transportLoad',payload:{id:craft.id,ids:[builder.id]}},0).ok);
  assert.equal(sim.placement('extractor',oil,0).ok,false);
  assert.ok(executeCommand(sim,{type:'transportUnload',payload:{id:craft.id,point:landing.land}},0).ok);
  const before=sim.wallet[0],income=sim.income(0),built=sim.build('extractor',oil,0);assert.ok(built.ok,built.reason);
  assert.equal(sim.wallet[0],before-ENTITIES.extractor.cost);assert.equal(sim.income(0),income);
  assert.ok(builder.buildJobs.includes(built.unit.id));until(sim,()=>sim.finished(built.unit),60);
  assert.ok(sim.isAccessible('builder',builder));assert.equal(sim.income(0),income+8);
  assert.equal(sim.placement('extractor',oil,1).ok,false);
 }
});

test('a paid shipyard and landing craft transport an original mainland engineer to earn actual island income',()=>{
 const sim=new BaseBattle({ai:false,fogEnabled:false}),oil=islandOil(sim)[0],income=sim.income(0);
 const built=sim.build('shipyard',sim.world.harbors[0],0);assert.ok(built.ok,built.reason);until(sim,()=>sim.finished(built.unit));
 assert.ok(sim.enqueue(built.unit.id,'landing_craft',0).ok);until(sim,()=>sim.units.some(unit=>unit.team===0&&unit.kind==='landing_craft'));
 const craft=sim.units.find(unit=>unit.team===0&&unit.kind==='landing_craft'),builder=sim.units.find(unit=>unit.team===0&&unit.kind==='builder');
 const origin={sea:{x:-252,z:-80},land:{x:-247,z:-80}},landing=beach(sim,0);
 assert.ok(sim.isAccessible('landing_craft',origin.sea));assert.ok(sim.isAccessible('builder',origin.land));
 assert.ok(sim.order([builder.id],origin.land,0).ok);assert.ok(sim.order([craft.id],origin.sea,0).ok);
 until(sim,()=>distance(builder,origin.land)<.6&&distance(craft,origin.sea)<.6,240);
 assert.ok(executeCommand(sim,{type:'transportLoad',payload:{id:craft.id,ids:[builder.id]}},0).ok);
 assert.ok(sim.order([craft.id],landing.sea,0).ok);until(sim,()=>distance(craft,landing.sea)<.6&&!craft.goal,180);
 assert.equal(builder.embarkedIn,craft.id);assert.equal(sim.placement('extractor',oil,0).ok,false);
 assert.ok(executeCommand(sim,{type:'transportUnload',payload:{id:craft.id,point:landing.land}},0).ok);
 const extracted=sim.build('extractor',oil,0);assert.ok(extracted.ok,extracted.reason);until(sim,()=>sim.finished(extracted.unit),60);
 assert.equal(sim.income(0),income+8);const before=sim.wallet[0];advance(sim,5);assert.ok(Math.abs(sim.wallet[0]-before-(income+8)*5)<1e-6);
 assert.equal(sim.spent[0],ENTITIES.shipyard.cost+ENTITIES.landing_craft.cost+ENTITIES.extractor.cost);
 assert.ok(Math.abs(sim.wallet[0]-(1800+sim.earned[0]-sim.spent[0]))<1e-5);
});

test('amphibious builders can cross from the mainland and construct at every island well',()=>{
 for(const oilIndex of[0,1,2,3,4,5]){
  const sim=new BaseBattle({ai:false,fogEnabled:false}),oil=islandOil(sim)[oilIndex];
  const builder=sim.spawn('amphibious_builder',0,sim.world.harbors[0]);assert.ok(sim.isAccessible(builder.kind,builder));
  const built=sim.build('extractor',oil,0);assert.ok(built.ok,built.reason);until(sim,()=>sim.finished(built.unit),240);
  assert.ok(sim.isAccessible(builder.kind,builder));assert.ok(distance(builder,oil)<=sim.buildReach(builder,built.unit));
  assert.equal(sim.units.filter(unit=>unit.team===0&&unit.kind==='extractor').length,2);
 }
});

test('island oil can be upgraded, destroyed and rebuilt by the opposing team with no income duplication',()=>{
 const sim=new BaseBattle({ai:false,fogEnabled:false}),oil=islandOil(sim)[4],landing=beach(sim,4),builder=sim.spawn('builder',0,landing.land);
 const built=sim.build('extractor',oil,0);assert.ok(built.ok,built.reason);until(sim,()=>sim.finished(built.unit));
 const homeIncome=sim.income(0)-8;assert.ok(sim.upgradeBuilding(built.unit.id,0).ok);until(sim,()=>built.unit.level===2);assert.equal(sim.income(0),homeIncome+16);
 const hq=sim.units.find(unit=>unit.team===0&&unit.kind==='hq');assert.ok(sim.upgradeBuilding(hq.id,0).ok);until(sim,()=>hq.level===2);
 until(sim,()=>sim.wallet[0]>=1000);assert.ok(sim.upgradeBuilding(built.unit.id,0).ok);until(sim,()=>built.unit.level===3);assert.equal(sim.income(0),homeIncome+1+28);
 const hostile=sim.spawn('tank',1,{x:oil.x,z:oil.z+6});sim.damage(hostile,built.unit,100000);assert.ok(built.unit.hp<=0);assert.equal(sim.income(0),homeIncome+1);
 builder.hp=0;const opponent=sim.spawn('builder',1,landing.land),before=sim.wallet[1],opponentIncome=sim.income(1),rebuilt=sim.build('extractor',oil,1);assert.ok(rebuilt.ok,rebuilt.reason);assert.equal(sim.wallet[1],before-450);
 assert.ok(opponent.buildJobs.includes(rebuilt.unit.id));until(sim,()=>sim.finished(rebuilt.unit));assert.equal(sim.income(1),opponentIncome+8);assert.equal(sim.income(0),homeIncome+1);
});

test('island resources and unfinished ownership survive save/worker sync while revision 17 saves stay resource-free',()=>{
 const sim=new BaseBattle({ai:false}),oil=islandOil(sim)[0],landing=beach(sim,0);sim.spawn('builder',0,landing.land);
 const built=sim.build('extractor',oil,0);assert.ok(built.ok);advance(sim,3);
 const loaded=deserializeBattle(serializeBattle(sim));assert.deepEqual(loaded.oil,sim.oil);assert.deepEqual(loaded.world.oil,sim.world.oil);
 const encoder=new WorkerViewEncoder(),decoder=new WorkerViewDecoder(),view=decoder.decode(structuredClone(encoder.encode(sim,0).state));assert.deepEqual(view.oil,sim.oil);const {route,routeKey,...displayedBuilding}=sim.units.find(unit=>unit.id===built.unit.id);assert.deepEqual(view.units.find(unit=>unit.id===built.unit.id),displayedBuilding);assert.equal(view.units.find(unit=>unit.id===built.unit.id).route,undefined);
 until(loaded,()=>loaded.finished(loaded.units.find(unit=>unit.id===built.unit.id)));assert.equal(loaded.income(0),sim.income(0)+8);
 const old=new BaseBattle({ai:false});old.world.layoutRevision=17;old.world.oil=old.world.oil.filter(point=>point.islandId===undefined);old.oil=old.oil.filter(point=>point.islandId===undefined);
 const legacy=deserializeBattle(serializeBattle(old));assert.equal(legacy.world.layoutRevision,17);assert.equal(islandOil(legacy).length,0);assert.deepEqual(legacy.world,old.world);assert.deepEqual(legacy.oil,old.oil);
});

test('island wells preserve network enemy filtering and local worker fog visibility',()=>{
 const sim=new BaseBattle({ai:false}),oil=islandOil(sim)[0],hostile=sim.spawn('extractor',1,oil);
 rebuildSpatial(sim);updateVisibility(sim);
 const network=deserializeBattle(snapshotForTeam(sim,0)),encoder=new WorkerViewEncoder(),decoder=new WorkerViewDecoder(),worker=decoder.decode(structuredClone(encoder.encode(sim,0).state));
 assert.equal(islandOil(network).length,6);assert.equal(islandOil(worker).length,6);assert.ok(!network.units.some(unit=>unit.id===hostile.id));assert.equal(isVisibleTo(worker,0,worker.units.find(unit=>unit.id===hostile.id)),false);
 sim.spawn('scout',0,beach(sim,0).land);rebuildSpatial(sim);updateVisibility(sim);
 const seen=deserializeBattle(snapshotForTeam(sim,0)),updated=decoder.decode(structuredClone(encoder.encode(sim,0).state));
 assert.ok(seen.units.some(unit=>unit.id===hostile.id&&unit.team===1));assert.equal(isVisibleTo(updated,0,updated.units.find(unit=>unit.id===hostile.id)),true);
});
