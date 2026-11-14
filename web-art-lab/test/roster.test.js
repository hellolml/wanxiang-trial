import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { UNITS,BY_ID,PRESETS } from '../src/units/catalog.js';
import { makeUnitModel } from '../src/units/models.js';
import { TrainingBattle,canTarget,domain,armyCost,BUDGET } from '../src/units/combat.js';
const entity=(kind,team=0,x=0,z=0,id=1)=>({id,kind,team,x,z,hp:BY_ID[kind].hp,cooldown:0,heading:0,goal:null,hold:true,markedUntil:0,markedBy:-1,burnUntil:0,burnBy:-1,cargo:0,mining:false,moving:false});
const battle=(...units)=>{const b=new TrainingBattle([],[]);b.units=units;return b;};
test('50 independent model silhouettes have finite geometry and valid export bounds',()=>{
 const signatures=new Set();
 for(const u of UNITS){const model=makeUnitModel(u.id);let triangles=0,meshes=0;
 model.root.traverse(o=>{if(!o.isMesh)return;meshes++;const p=o.geometry.attributes.position;for(const x of p.array)assert.ok(Number.isFinite(x),u.id);triangles+=(o.geometry.index?.count??p.count)/3;});
 const bounds=new THREE.Box3().setFromObject(model.root),size=bounds.getSize(new THREE.Vector3());
 assert.ok(meshes>3,u.id);assert.ok(bounds.min.y>-.1,`${u.id}: minY ${bounds.min.y}`);assert.ok(size.x<8,`${u.id}: width ${size.x}`);assert.ok(triangles<180000,u.id);if(u.damage>0)assert.ok(model.muzzles.length>0,u.id);
 const wheelX=[];model.root.updateMatrixWorld(true);model.root.traverse(o=>{if(o.name.startsWith('Wheel_'))wheelX.push(o.getWorldPosition(new THREE.Vector3()).x);});if(wheelX.length){assert.ok(wheelX.some(x=>x<-.5),u.id+' left wheels');assert.ok(wheelX.some(x=>x>.5),u.id+' right wheels');}
 signatures.add(`${meshes}:${triangles}:${size.y.toFixed(4)}`);model.update(.7,true,1);model.update(1,false,0);model.dispose();
 }assert.equal(signatures.size,UNITS.length);
});
test('all 2500 targeting combinations enforce team and air/ground rules; presets respect budget',()=>{
 for(const a of UNITS)for(const b of UNITS){assert.equal(canTarget(entity(a.id),entity(b.id,1)),a.targets.includes(domain(b.id)));assert.equal(canTarget(entity(a.id),entity(b.id)),false);}
 assert.throws(()=>new TrainingBattle(Array(12).fill('bastion'),[]),/预算/);
 for(const p of Object.values(PRESETS)){assert.ok(armyCost(p.player)<=BUDGET);assert.ok(armyCost(p.enemy)<=BUDGET);}
});
test('ground guns cannot hit aircraft and anti-air cannot hit ground vehicles',()=>{
 const tank=entity('tank'),air=entity('gunship',1,8,0,2),aa=entity('antiair',0,0,0,3),enemy=entity('tank',1,8,0,4);const b=battle(tank,air,aa,enemy);
 assert.equal(b.attack(tank,air),false);assert.equal(b.attack(aa,enemy),false);assert.equal(b.attack(aa,air),true);b.tickProjectiles(3);assert.ok(air.hp<BY_ID.gunship.hp);
});
test('artillery has a real dead zone and splash excludes allies',()=>{
 const a=entity('artillery'),near=entity('tank',1,3,0,2),main=entity('tank',1,12,0,3),splash=entity('tank',1,13,0,4),friend=entity('tank',0,13,0,5);const b=battle(a,near,main,splash,friend);
 assert.equal(b.attack(a,near),false);assert.equal(b.attack(a,main),true);b.tickProjectiles(3);assert.ok(main.hp<550);assert.ok(splash.hp<550);assert.equal(friend.hp,550);assert.equal(near.hp,550);
});
test('lightning jumps to two distinct enemy ground units without recursive chains',()=>{
 const a=entity('tesla'),targets=[8,9,10,11].map((x,i)=>entity('tank',1,x,0,i+2)),ally=entity('tank',0,8,0,10),air=entity('gunship',1,8,0,11);const b=battle(a,...targets,ally,air);
 b.attack(a,targets[0]);assert.equal(targets.filter(t=>t.hp<550).length,3);assert.equal(b.events.filter(e=>e.type==='chain').length,2);assert.equal(ally.hp,550);assert.equal(air.hp,420);
});
test('scout marks amplify allied follow-up and expire; shield auras never stack',()=>{
 const scout=entity('scout'),tank=entity('tank',0,0,1,2),target=entity('tank',1,7,0,3),b=battle(scout,tank,target);b.attack(scout,target);b.tickProjectiles(1);const hp=target.hp;b.attack(tank,target);b.tickProjectiles(1);assert.ok(Math.abs(hp-target.hp-45*1.15)<.00001);
 b.time=4;tank.cooldown=0;const next=target.hp;b.attack(tank,target);b.tickProjectiles(1);assert.equal(next-target.hp,45);
 b.units.push(entity('bastion',1,8,0,4),entity('bastion',1,9,0,5));assert.equal(b.shieldFactor(target),.75);
});
test('engineers repair without overhealing; miners actually return and deposit cargo',()=>{
 const e=entity('engineer'),friend=entity('tank',0,2,0,2),enemy=entity('tank',1,18,10,3),miner=entity('miner',0,-7,-8,4);friend.hp-=5;miner.hold=false;const b=battle(e,friend,enemy,miner);
 for(let i=0;i<700;i++)b.tick(1/30);assert.equal(friend.hp,550);assert.ok(b.banked[0]>=90,`banked ${b.banked[0]}`);assert.ok(miner.cargo>=0&&miner.cargo<=90);
});
test('move/stop/resume orders control player units only',()=>{
 const own=entity('tank',0,-10,0),enemy=entity('tank',1,17,10,2),b=battle(own,enemy);b.order([1,2],{x:-3,z:0});assert.equal(enemy.goal,null);for(let i=0;i<30;i++)b.tick(1/30);assert.ok(own.x>-10);b.stop([1]);const x=own.x;b.tick(.1);assert.equal(own.x,x);b.resume([1]);assert.equal(own.hold,false);
});
test('all eight battle scenarios terminate deterministically',()=>{
 for(const p of Object.values(PRESETS)){const a=new TrainingBattle(p.player,p.enemy),b=new TrainingBattle(p.player,p.enemy);for(let i=0;i<5500&&!a.result;i++){a.tick(1/30);b.tick(1/30);}assert.ok(a.result,p.name);assert.equal(a.result,b.result);assert.deepEqual(a.units,b.units);}
});
