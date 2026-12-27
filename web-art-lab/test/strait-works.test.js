import test from 'node:test';
import assert from 'node:assert/strict';
import {BaseBattle,executeCommand} from '../src/rts/base-battle.js';
import {terrainAt} from '../src/rts/maps.js';
import {CROSSINGS,CROSSING_RULES,ROCK_PASSES,nearbyWorks,validateCrossings} from '../src/rts/strait-works.js';
import {archipelagoRegion,sameArchipelagoRegion} from '../src/rts/archipelago-navigation.js';
import {snapshotForTeam,snapshotForObserver,serializeBattle,deserializeBattle} from '../src/rts/serialization.js';
import {WorkerViewEncoder,WorkerViewDecoder} from '../src/rts/worker-view.js';
import {tacticalStatus} from '../src/rts/tactical-systems.js';

const make=()=>new BaseBattle({mapId:'four-continents',playerCount:4,ai:false});
const command=(s,u,type,b,team=u.team)=>executeCommand(s,{type,payload:{id:u.id,siteId:b.id}},team);
function advance(s,seconds){for(let i=0;i<Math.round(seconds*10);i++)s.tick(.1);}
function post(s,b,side=0,team=0){
 const gate=s.frontlineSites.find(g=>g.id===b.stations[side]);
 gate.owner=team;
 return s.spawn('builder',team,{x:gate.x+5,z:gate.z});
}
function regions(s){return s.spawnLocations.map(p=>archipelagoRegion(s.world,p,'ground'));}
function frame(s,encoder,decoder){
 const packet=encoder.encode(s,0);
 return decoder.decode(structuredClone(packet.state,{transfer:packet.transfer}));
}

test('controlled bridgeheads can set charges, either bank can disarm, and repeated payments are rejected',()=>{
 const s=make(),b=CROSSINGS[0],u=post(s,b),other=post(s,b,1,1);
 const cash=s.wallet[0],gate=s.frontlineSites[0];
 assert.equal(command(s,u,'bridgeCharge',b,1).ok,false);
 assert.equal(command(s,u,'bridgeCharge',CROSSINGS[1]).ok,false);
 gate.owner=null;assert.equal(command(s,u,'bridgeCharge',b).ok,false);
 gate.owner=0;gate.contested=true;
 assert.equal(command(s,u,'bridgeCharge',b).ok,false);
 gate.contested=false;
 assert.equal(tacticalStatus(s,'bridgeCharge',{id:u.id,siteId:b.id},0).ok,true);
 assert.equal(s.wallet[0],cash);
 assert.equal(command(s,u,'bridgeCharge',b).ok,true);
 assert.equal(command(s,u,'bridgeCharge',b).ok,false);
 assert.equal(s.wallet[0],cash-CROSSING_RULES.charge);
 assert.equal(s.crossings[0].phase,'warning');
 assert.equal(command(s,other,'bridgeService',b).ok,true);
 assert.equal(s.crossings[0].phase,'open');
 assert.equal(command(s,u,'bridgeCharge',b).ok,false);
 advance(s,13);assert.equal(terrainAt(s.world,b),'bridge');
});

for(const [i,b] of CROSSINGS.entries())test(b.name+' keeps the sea open, withdraws vehicles and reconnects after repairs',()=>{
 const s=make(),u=post(s,b);
 const old=s.world,encoder=new WorkerViewEncoder(),decoder=new WorkerViewDecoder();
 const tank=s.spawn('tank',0,b),boat=s.spawn('patrol',0,b);
 const a={x:b.x-50*b.dx,z:b.z-50*b.dz},z={x:b.x+50*b.dx,z:b.z+50*b.dz};
 assert.equal(new Set(regions(s)).size,1);
 assert.equal(terrainAt(frame(s,encoder,decoder).world,b),'bridge');
 assert.ok(command(s,u,'bridgeCharge',b).ok);
 advance(s,11.9);assert.equal(s.crossings[i].phase,'warning');
 const loaded=deserializeBattle(serializeBattle(s));
 advance(s,.1);advance(loaded,.1);
 assert.equal(terrainAt(old,b),'bridge');
 assert.equal(s.crossings[i].phase,'closed');
 assert.deepEqual(s.crossings,loaded.crossings);
 assert.equal(terrainAt(s.world,b),'water');
 const saved=deserializeBattle(JSON.stringify(serializeBattle(s,{storage:true})));
 assert.equal(terrainAt(saved.world,b),'water');
 assert.deepEqual(saved.crossings,s.crossings);
 assert.deepEqual(saved.rockPasses,s.rockPasses);
 assert.equal(terrainAt(frame(s,encoder,decoder).world,b),'water');
 assert.equal(terrainAt(deserializeBattle(snapshotForTeam(s,1,{compact:true})).world,b),'water');
 assert.equal(terrainAt(deserializeBattle(snapshotForObserver(s,{compact:true})).world,b),'water');
 assert.equal(sameArchipelagoRegion(s.world,a,z,'ground'),false);
 assert.equal(sameArchipelagoRegion(s.world,a,z,'naval'),true);
 assert.equal(sameArchipelagoRegion(s.world,a,z,'hover'),true);
 assert.equal(s.isAccessible('tank',tank),true);
 assert.equal(s.isAccessible('patrol',boat),true);
 assert.ok(tank.hp>0&&boat.hp>0);
 const far=sameArchipelagoRegion(s.world,tank,z,'ground')?a:z;
 assert.equal(s.order([tank.id],far,0).ok,false);
 assert.ok(command(s,u,'bridgeService',b).ok);
 assert.equal(command(s,u,'bridgeService',b).ok,false);
 advance(s,10);assert.equal(s.crossings[i].phase,'open');
 assert.deepEqual(s.world.terrain,old.terrain);
 assert.equal(terrainAt(frame(s,encoder,decoder).world,b),'bridge');
 assert.ok(s.order([tank.id],far,0).ok);
 advance(s,1);assert.ok(tank.moving);
 if(i===0){advance(loaded,75);assert.equal(loaded.crossings[i].phase,'open');assert.deepEqual(loaded.world.terrain,old.terrain);}
});

test('each side ramp has a detour before demolition and an accessible shortcut afterwards',()=>{
 const s=make();
 for(const p of ROCK_PASSES){
  const vertical=p.blocks[0].x===p.blocks[1].x;
  const a={x:p.x-(vertical?12:0),z:p.z-(vertical?0:12)},z={x:p.x*2-a.x,z:p.z*2-a.z};
  assert.equal(terrainAt(s.world,p),'rock');
  assert.ok(sameArchipelagoRegion(s.world,a,z,'ground'),p.name);
  const u=s.spawn('builder',0,a);
  assert.equal(nearbyWorks(s,u).site.id,p.id);
  assert.ok(command(s,u,'clearPass',p).ok);
  assert.equal(command(s,u,'clearPass',p).ok,false);
  advance(s,5);validateCrossings(s);
  assert.equal(terrainAt(s.world,p),'land');
  assert.ok(s.isAccessible('tank',p));
  assert.equal(nearbyWorks(s,u),null);
 }
 assert.equal(s.spent[0],CROSSING_RULES.passCharge*4);
 assert.ok(deserializeBattle(serializeBattle(s)).rockPasses.every(s=>s.phase==='open'));
});

test('invalid terrain phases cannot be loaded and old games without them keep their original rules',()=>{
 const s=make(),snapshot=serializeBattle(s);
 snapshot.state.crossings[0].phase='closed';
 assert.throws(()=>deserializeBattle(snapshot),/桥梁/);
 snapshot.state.crossings[0].phase='open';
 snapshot.state.rockPasses[1].until=-8;
 assert.throws(()=>deserializeBattle(snapshot),/坡道/);
 delete snapshot.state.rockPasses;delete snapshot.state.crossings;
 const legacy=deserializeBattle(snapshot);
 assert.equal(legacy.crossings,undefined);
 assert.equal(new BaseBattle({ai:false,mapId:'jade-valley'}).crossings,undefined);
});
