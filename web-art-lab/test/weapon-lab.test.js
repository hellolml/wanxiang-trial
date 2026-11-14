import test from 'node:test';
import assert from 'node:assert/strict';
import {WeaponLabBattle} from '../src/units/weapon-lab.js';
import {UNITS} from '../src/units/catalog.js';
const tick=(sim,n)=>{for(let i=0;i<n;i++)sim.tick(.1);};
test('laboratory accepts all 50 platforms at every Mk level and each target domain',()=>{
 for(const d of UNITS)for(const level of [1,2,3]){const lab=new WeaponLabBattle({kind:d.id,level,domain:d.category==='air'?'air':d.category==='naval'?'sea':'ground'});assert.equal(lab.subject.kind,d.id);assert.equal(lab.subject.level,level);lab.tick(.1);assert.equal(lab.result,null);assert.ok(Array.isArray(lab.units)&&Array.isArray(lab.events)&&Array.isArray(lab.projectiles));}
 const lab=new WeaponLabBattle();for(const domain of ['ground','air','sea','submerged']){lab.reset({kind:'frigate',domain});assert.equal(lab.config.domain,domain);}assert.throws(()=>lab.reset({kind:'constructor'}),/未知/);
});
test('laboratory measures real impacts, resets cleanly, and replaces destroyed targets',()=>{
 const lab=new WeaponLabBattle({kind:'tank',level:3});const target=lab.targetId;lab.tick(.1);assert.equal(lab.report.damage,0);assert.ok(lab.projectiles.length>0);tick(lab,180);assert.ok(lab.report.damage>0);assert.ok(lab.report.kills>0);assert.notEqual(lab.targetId,target);assert.equal(lab.result,null);lab.reset({kind:'laser',targetMode:'shield'});assert.equal(lab.report.damage,0);assert.equal(lab.projectiles.length,0);tick(lab,20);assert.ok(lab.report.shieldDamage>0);
});
test('moving targets use actual simulation movement and repair/mining/construction use real systems',()=>{
 const moving=new WeaponLabBattle({kind:'artillery',targetMode:'moving'}),target=moving.units.find(u=>u.id===moving.targetId),z=target.z;tick(moving,20);assert.notEqual(target.z,z);
 const repair=new WeaponLabBattle({kind:'engineer'});tick(repair,20);assert.ok(repair.report.repaired>0);assert.ok(repair.subject.energy<100);
 const miner=new WeaponLabBattle({kind:'miner'});tick(miner,120);assert.ok(miner.report.resources>0);
 const builder=new WeaponLabBattle({kind:'builder'});tick(builder,70);assert.ok(builder.report.construction>0);
});
test('laboratory interceptors consume real energy and transport demos use actual cargo state',()=>{
 const interceptor=new WeaponLabBattle({kind:'interceptor_mech'});tick(interceptor,100);assert.ok(interceptor.report.interceptions>0);const transport=new WeaponLabBattle({kind:'transport'});tick(transport,15);assert.ok(transport.subject.cargoIds.length>0);tick(transport,50);assert.equal(transport.subject.cargoIds.length,0);
});
test('instant beams, flame and chain electricity report actual target contacts as hits',()=>{
 for(const kind of ['laser','flamer','tesla']){const lab=new WeaponLabBattle({kind});tick(lab,50);assert.ok(lab.report.damage>0,kind);assert.ok(lab.report.hits>0,kind);}
});
test('mobile fortress laboratory samples both its cannon and repair tools',()=>{
 const lab=new WeaponLabBattle({kind:'mobile_fortress'});assert.ok(lab.targetId);tick(lab,60);assert.ok(lab.report.damage>0);assert.ok(lab.report.shots>0);assert.ok(lab.report.repaired>0);
});


test('weapon lab resets to its independent field/harbor world and moving targets never inherit RTS terrain',()=>{
 const lab=new WeaponLabBattle({kind:'artillery',targetMode:'moving'});
 for(const [kind,domain,map]of [['artillery','ground','field'],['frigate','sea','harbor'],['interceptor','air','field']]){
  lab.reset({kind,domain,targetMode:'moving'});assert.equal(lab.map,map);assert.equal(lab.mapId,`lab-${map}`);assert.equal(lab.world.terrain,undefined);assert.equal(lab.world.mapId,undefined);assert.equal(lab.bounds,lab.world);assert.equal(lab.world.maxX-lab.world.minX,40);
  const target=lab.units.find(u=>u.id===lab.targetId),before={x:target.x,z:target.z};assert.ok(lab.isAccessible(target.kind,target));for(let i=0;i<20;i++){lab.tick(.1);assert.ok(lab.isAccessible(target.kind,target));}assert.notDeepEqual({x:target.x,z:target.z},before);
 }
});
