import test from 'node:test';
import assert from 'node:assert/strict';
import {BaseBattle,executeCommand} from '../src/rts/base-battle.js';
import {MAPS} from '../src/rts/maps.js';
import {startingCompound} from '../src/rts/valley-base-layout.js';
import {serializeBattle,deserializeBattle} from '../src/rts/serialization.js';
const advance=(s,seconds)=>{for(let i=0;i<seconds*10;i++)s.tick(.1);};
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

for(const map of MAPS)test(`${map.id}: paid opening, queued production save, rally, move and stop`,()=>{
 const s=new BaseBattle({mapId:map.id,opening:'standard',ai:false}),home=s.spawnLocations[0];
 const oil=s.build('extractor',s.oil[0]),factory=s.build('factory',startingCompound(s.world,home).factory);
 assert.ok(oil.ok,oil.reason);assert.ok(factory.ok,factory.reason);advance(s,60);
 assert.ok(s.finished(oil.unit),'engineer failed to complete home oil');
 assert.ok(s.finished(factory.unit),'engineer failed to complete factory');assert.equal(s.income(0),10);
 const rally={x:home.x+16,z:home.z+10};
 assert.ok(executeCommand(s,{type:'move',payload:{ids:[factory.unit.id],point:rally}},0).ok);
 assert.ok(s.enqueue(factory.unit.id,'tank').ok);advance(s,1);
 const restored=deserializeBattle(serializeBattle(s));advance(restored,25);
 const tank=restored.units.find(u=>u.kind==='tank'&&u.team===0);assert.ok(tank);
 assert.ok(distance(tank,rally)<.5,'production rally did not complete after load');
 const point={x:home.x+16,z:home.z-10};
 assert.ok(executeCommand(restored,{type:'move',payload:{ids:[tank.id],point}},0).ok);
 advance(restored,2);assert.ok(distance(tank,rally)>1,'accepted command did not move the unit');
 assert.ok(executeCommand(restored,{type:'stop',payload:{ids:[tank.id]}},0).ok);
 const stopped={x:tank.x,z:tank.z};advance(restored,2);assert.ok(distance(tank,stopped)<.001);
 assert.equal(tank.orderQueue.length,0);assert.ok(restored.isAccessible(tank.kind,tank));
 assert.ok(Math.abs(restored.wallet[0]-(1800+restored.earned[0]-restored.spent[0]))<1e-6);
});
