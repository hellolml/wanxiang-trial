import test from 'node:test';
import * as T from 'three';
import {WeaponEffects} from '../src/units/weapon-effects.js';
import {BattleView} from '../src/units/battle-view.js';
import assert from 'node:assert/strict';
import {TrainingBattle} from '../src/units/combat.js';
import {statsFor} from '../src/rts/definitions.js';
let nextId=1;
const entity=(kind,team=0,x=0,z=0,level=1)=>{const d=statsFor({kind,level});return{id:nextId++,kind,level,team,x,z,hp:d.hp,shield:d.shield??0,cooldown:0,heading:0,hold:true,goal:null,stillFor:10,moving:false,markedUntil:0,burnUntil:0,slowUntil:0,shieldDisabledUntil:0,lastHitAt:-100,cargo:0};};
const battle=(...units)=>{const b=new TrainingBattle([],[]);b.units=units;return b;};
const chargedShot=(b,a,t)=>{const charge=statsFor(a).charge;if(charge){assert.equal(b.attack(a,t),false);b.time+=charge+.01;}assert.equal(b.attack(a,t),true);};

test('physical rounds are authoritative entities and deal damage only at impact',()=>{
 for(const [kind,targetKind,distance]of [['tank','tank',10],['scout','tank',7],['heavy_tank','tank',10],['artillery','tank',15],['bomber','tank',8],['plasma_mech','tank',10],['submarine','patrol',12],['antiair','gunship',12]]){
  const a=entity(kind),target=entity(targetKind,1,distance),b=battle(a,target),hp=target.hp;chargedShot(b,a,target);
  assert.equal(target.hp,hp,`${kind}: damage happened on launch`);assert.ok(b.projectiles.length,kind);assert.ok(b.events.some(e=>e.type==='shot'&&e.projectile));assert.ok(!b.events.some(e=>e.type==='impact'));
  b.tickProjectiles(.01);assert.equal(target.hp,hp,kind);b.tickProjectiles(3);assert.ok(target.hp<hp,`${kind}: no impact damage`);assert.ok(b.events.some(e=>e.type==='impact'),kind);assert.equal(b.projectiles.length,0,kind);
 }
});

test('artillery and bombs retain the fired aim point so movement can evade the explosion',()=>{
 for(const [kind,x]of [['artillery',16],['bomber',8]]){
  const a=entity(kind),t=entity('tank',1,x),b=battle(a,t),hp=t.hp;chargedShot(b,a,t);const aim={...b.projectiles[0].to};t.z=7;b.tickProjectiles(3);
  assert.equal(t.hp,hp,kind);const impact=b.events.find(e=>e.type==='impact');assert.equal(impact.x,aim.x);assert.equal(impact.z,aim.z);assert.equal(impact.amount,0);
 }
});

test('missile steering has a finite turn rate and expires when a target cannot be caught',()=>{
 const a=entity('antiair'),t=entity('gunship',1,12),b=battle(a,t);b.attack(a,t);const p=b.projectiles[0],heading=p.heading;t.x=-12;t.z=8;b.tickProjectiles(.1);
 assert.ok(Math.abs(p.heading-heading)<=p.turnRate*.1+1e-8);assert.ok(Math.abs(p.heading-heading)>0);assert.ok(Math.hypot(p.x-t.x,p.z-t.z)>8);
 t.hp=0;b.tickProjectiles(10);assert.equal(b.projectiles.length,0);assert.ok(b.events.some(e=>e.type==='expire'));
});

test('a guided missile follows a moderate turn and still hits the moving target',()=>{
 const a=entity('antiair'),t=entity('gunship',1,12),b=battle(a,t),hp=t.hp;b.attack(a,t);t.z=2;b.tickProjectiles(3);assert.ok(t.hp<hp);assert.equal(b.projectiles.length,0);
});

test('penetrating rounds hit a finite count in distance order and never strike allies',()=>{
 const a=entity('destroyer',0,0,0,3),targets=[6,9,12,15].map(x=>entity('tank',1,x)),friend=entity('tank',0,4),b=battle(a,friend,...targets);chargedShot(b,a,targets[0]);const limit=statsFor(a).pierce;
 assert.equal(limit,3);b.tickProjectiles(3);assert.equal(targets.filter(u=>u.hp<statsFor(u).hp).length,limit);assert.equal(targets[3].hp,statsFor(targets[3]).hp);assert.equal(friend.hp,statsFor(friend).hp);
 assert.equal(b.events.filter(e=>e.type==='impact').length,limit);
});

test('rocket salvos launch over time and every advertised round gets its own impact',()=>{
 for(const level of [1,2,3]){
  const a=entity('rocket',0,0,0,level),t=entity('tank',1,16),b=battle(a,t),count=statsFor(a).burst,interval=statsFor(a).salvoDelay??.15;b.attack(a,t);
  assert.equal(b.projectiles.length,1);assert.equal(b.pendingShots.length,count-1);assert.equal(b.events.filter(e=>e.type==='shot').length,1);
  b.tickProjectiles(interval-.01);assert.equal(b.events.filter(e=>e.type==='shot').length,1);b.tickProjectiles(.02);assert.equal(b.events.filter(e=>e.type==='shot').length,2);
  b.tickProjectiles(4);assert.equal(b.events.filter(e=>e.type==='shot').length,count);assert.equal(b.events.filter(e=>e.type==='impact').length,count);assert.equal(b.pendingShots.length,0);assert.equal(b.projectiles.length,0);
 }
});

test('flame is a forward cone and burn persists after the direct flame burst',()=>{
 const a=entity('flamer'),front=entity('tank',1,4),inside=entity('tank',1,4,.6),side=entity('tank',1,1,4),behind=entity('tank',1,-3),friend=entity('tank',0,3),b=battle(a,front,inside,side,behind,friend);b.attack(a,front);
 assert.ok(front.hp<statsFor(front).hp);assert.ok(inside.hp<statsFor(inside).hp);assert.equal(side.hp,statsFor(side).hp);assert.equal(behind.hp,statsFor(behind).hp);assert.equal(friend.hp,statsFor(friend).hp);assert.equal(b.projectiles.length,0);
 const hp=front.hp;for(const u of b.units)u.cooldown=100;b.tick(.1);assert.ok(front.hp<hp);assert.ok(front.burnUntil>b.time);
});

test('upgrading a launcher cannot change a projectile or a queued salvo already fired',()=>{
 const a=entity('rocket'),t=entity('tank',1,16),b=battle(a,t);b.attack(a,t);const p=b.projectiles[0],damage=p.profile.damage,burst=statsFor(a).burst;
 a.level=3;assert.ok(Object.isFrozen(p.profile));assert.ok(Object.isFrozen(p.profile.bonus));assert.ok(Object.isFrozen(p.source));b.tickProjectiles(1);
 assert.equal(b.events.filter(e=>e.type==='shot').length,burst);assert.ok(b.projectiles.every(p=>p.profile.damage===damage&&p.source.level===1));
});

test('simultaneous lethal shots finish in flight before training resolves the result',()=>{
 const a=entity('tank'),t=entity('tank',1,10),b=battle(a,t);a.hp=t.hp=20;b.attack(a,t);b.attack(t,a);b.checkResult();assert.equal(b.result,null);
 a.hp=0;b.checkResult();assert.equal(b.result,null);b.tickProjectiles(1);b.checkResult();assert.equal(t.hp,0);assert.equal(b.result,'draw');
});

test('task handling runs before unit goals and normal mining/repair/attack behavior',()=>{
 const a=entity('engineer'),enemy=entity('tank',1,15),b=battle(a,enemy);a.goal={x:6,z:0};let handled=0;b.handleTask=(u,dt)=>{if(u===a){handled+=dt;return true;}return false;};b.tick(.1);assert.equal(handled,.1);assert.equal(a.x,0);assert.deepEqual(a.goal,{x:6,z:0});
});

test('Mk III fire patches damage enemies in place and expire without retaining simulation effects',()=>{
 const a=entity('flamer',0,0,0,3),t=entity('tank',1,4),b=battle(a,t);b.attack(a,t);assert.equal(b.firePatches.length,1);const hp=t.hp;b.tickProjectiles(.3);assert.ok(t.hp<hp);t.z=8;const safe=t.hp;b.tickProjectiles(4);assert.equal(t.hp,safe);assert.equal(b.firePatches.length,0);
});

test('Mk III lightning charges then hits only the configured number of distinct chain recipients',()=>{
 const a=entity('tesla',0,0,0,3),targets=[4,6,8,10,12,14].map(x=>entity('tank',1,x)),b=battle(a,...targets);assert.equal(b.attack(a,targets[0]),false);assert.ok(targets.every(t=>t.hp===statsFor(t).hp));b.time+=statsFor(a).charge+.01;assert.equal(b.attack(a,targets[0]),true);
 assert.equal(targets.filter(t=>t.hp<statsFor(t).hp).length,1+statsFor(a).chain);assert.equal(b.events.filter(e=>e.type==='chain').length,statsFor(a).chain);assert.equal(b.projectiles.length,0);
});

test('upgraded engineers use effective max HP, extinguish burning allies and respect recipient limit',()=>{
 const a=entity('engineer',0,0,0,3),friends=[2,3,4].map(x=>entity('tank',0,x,0,3)),enemy=entity('tank',1,18),b=battle(a,...friends,enemy);for(const t of friends){t.hp=700;t.burnUntil=5;t.burnBy=1;t.cooldown=100;}b.tick(.1);
 assert.equal(friends.filter(t=>t.hp>700).length,2);assert.equal(friends.filter(t=>t.burnUntil===0).length,2);assert.ok(friends.every(t=>t.hp<=statsFor(t).hp));
});

test('projectile visuals track simulation positions and release geometry on impact and reset',()=>{
 const fx=new WeaponEffects(new T.Group()),p={id:1,fx:'missile',x:1,y:2,z:3,vx:0,vy:0,vz:12};fx.update({projectiles:[p]},.01);const rendered=fx.projectiles.get(1);assert.deepEqual(rendered.root.position.toArray(),[1,2,3]);let released=0;rendered.root.children[0].geometry.addEventListener('dispose',()=>released++);rendered.trail.geometry.addEventListener('dispose',()=>released++);
 p.x=4;p.z=6;fx.update({projectiles:[p]},.01);assert.deepEqual(rendered.root.position.toArray(),[4,2,6]);fx.update({projectiles:[]},.01);assert.equal(fx.projectiles.size,0);assert.equal(released,2);
 for(let i=0;i<300;i++)fx.event({type:'impact',fx:'bullet',x:i,y:1,z:0});assert.ok(fx.effects.length<=150,'temporary impact effects must have a fixed cap');fx.clear();assert.equal(fx.effects.length,0);assert.equal(fx.root.children.length,0);
});

test('model upgrades keep actor selection and health objects while refreshing effective health ratio',()=>{
 const scene=new T.Scene(),view=new BattleView(scene),a=entity('tank'),b=battle(a),camera=new T.PerspectiveCamera();view.reset(b);view.update(b,.01,new Set([a.id]),camera);const actor=view.actors.get(a.id),ring=actor.ring,health=actor.health,oldModel=actor.model;
 a.level=3;a.hp=statsFor(a).hp*.5;view.update(b,.01,new Set([a.id]),camera);assert.notEqual(actor.model,oldModel);assert.equal(actor.ring,ring);assert.equal(actor.health,health);assert.equal(ring.visible,true);assert.equal(health.userData.fill.scale.x,.5);assert.equal(oldModel.root.parent,null);
 a.hp=0;view.update(b,.01,new Set(),camera);assert.equal(view.actors.size,0);assert.equal(health.parent,null);view.reset(battle());assert.equal(view.actors.size,0);assert.equal(view.fx.projectiles.size,0);assert.equal(view.fx.effects.length,0);
});

test('launch flashes use the current firing pose even before the next frame updates unit or tower models',()=>{
 for(const kind of ['tank','turret']){
  const a=entity(kind),target=entity('tank',1,8),b=battle(a,target),view=new BattleView(new T.Scene()),camera=new T.PerspectiveCamera();a.heading=0;view.reset(b);view.update(b,0,new Set(),camera);a.x=2;b.attack(a,target);const shot=b.events.find(e=>e.type==='shot');view.event(shot);
  const actor=view.actors.get(a.id),flash=view.fx.effects[0].root;assert.equal(actor.model.root.position.x,2);assert.ok(flash.position.x>3,`${kind}: flash remained at the old muzzle pose`);assert.ok(Math.abs(flash.position.z)<.1,`${kind}: barrel did not turn toward the target`);
  const muzzle=new T.Vector3();actor.model.root.updateMatrixWorld(true);actor.model.muzzles[0].getWorldPosition(muzzle);assert.ok(muzzle.distanceTo(flash.position)<1e-6);
  view.fx.update(b,0);const p=b.projectiles[0],visual=view.fx.projectiles.get(p.id);assert.ok(visual.root.position.distanceTo(muzzle)<1e-6,'initial presentation should connect the shell to the muzzle');b.tickProjectiles(.1);view.fx.update(b,.1);assert.deepEqual(visual.root.position.toArray(),[p.x,p.y,p.z],'visual must converge to the authoritative projectile after launch');view.reset(battle());
 }
});
