import test from 'node:test';
import assert from 'node:assert/strict';
import {TrainingBattle} from '../src/units/combat.js';
import {statsFor} from '../src/rts/definitions.js';
import {SpatialIndex,rebuildSpatial,updateVisibility,isVisibleTo,visibilityAt,pointVisible,jammerStrength} from '../src/rts/visibility.js';
let next=1;const unit=(kind,team,x,z=0)=>({id:next++,kind,team,x,z,level:1,hp:statsFor({kind}).hp,hold:true,cooldown:0,lastHitAt:-100});
const sim=(...units)=>{const b=new TrainingBattle([],[]);b.units=units;b.fogEnabled=true;rebuildSpatial(b);updateVisibility(b);return b;};
test('fog gates acquisition and retains explored terrain without following hidden targets',()=>{
 const scout=unit('scout',0,0),enemy=unit('tank',1,22),b=sim(scout,enemy);assert.equal(isVisibleTo(b,0,enemy),true);assert.equal(pointVisible(b,0,{x:20,z:0}),true);scout.x=-25;rebuildSpatial(b);updateVisibility(b);assert.equal(isVisibleTo(b,0,enemy),false);assert.equal(visibilityAt(b,0,{x:20,z:0}),1);assert.equal(b.attack(scout,enemy),false);
});
test('submarines require sonar and sonar shares detection with allied weapons',()=>{
 const patrol=unit('patrol',0,0),sub=unit('submarine',1,10),b=sim(patrol,sub);assert.equal(isVisibleTo(b,0,sub),false);const sonar=unit('sonar_boat',0,0);b.units.push(sonar);rebuildSpatial(b);updateVisibility(b);assert.equal(isVisibleTo(b,0,sub),true);sonar.empUntil=5;updateVisibility(b);assert.equal(isVisibleTo(b,0,sub),false);
});
test('jammer reduces radar acquisition, disabled jammer restores sensors, and stale contacts keep old positions',()=>{
 const radar=unit('radar',0,0),enemy=unit('tank',1,29),jammer=unit('jammer',1,8),b=sim(radar,enemy,jammer);assert.ok(jammerStrength(b,0,radar)>0);assert.equal(isVisibleTo(b,0,enemy),false);jammer.empUntil=10;updateVisibility(b);assert.equal(isVisibleTo(b,0,enemy),true);const contact={...b.radarContacts[0][enemy.id]};enemy.x=80;rebuildSpatial(b);updateVisibility(b);assert.equal(isVisibleTo(b,0,enemy),false);assert.deepEqual(b.radarContacts[0][enemy.id],contact);b.time=5;updateVisibility(b);assert.equal(b.radarContacts[0][enemy.id],undefined);
});
test('radar marking makes artillery lead movement only while the contact is current',()=>{
 const arty=unit('artillery',0,0),radar=unit('radar',0,0),enemy=unit('tank',1,18),b=sim(arty,radar,enemy);enemy.velocityZ=3;assert.equal(b.attack(arty,enemy),true);assert.ok(b.projectiles[0].to.z>0);arty.cooldown=0;enemy.radarMarkedUntil=0;b.radarContacts[0][enemy.id].until=0;assert.equal(b.attack(arty,enemy),true);assert.equal(b.projectiles[1].to.z,0);
});
test('spatial queries return only bounded live candidates and exclude carried/dead units',()=>{
 const units=Array.from({length:1920},(_,i)=>unit('tank',i%32,Math.floor(i/12)*8,(i%12)*8));units[0].embarkedIn=3000;units[1].hp=0;const index=new SpatialIndex(units);const nearby=index.query({x:400,z:40},12);assert.ok(nearby.length>0&&nearby.length<20);assert.equal(index.byId.has(units[0].id),false);assert.equal(index.byId.has(units[1].id),false);
});
test('unfinished construction is visible and vulnerable without granting its unfinished sensors or weapon',()=>{
 const attacker=unit('tank',0,0),site=unit('turret',1,8);site.buildRemaining=5;const b=sim(attacker,site);assert.equal(isVisibleTo(b,0,site),true);assert.equal(b.attack(site,attacker),false);assert.equal(b.attack(attacker,site),true);const hp=site.hp;b.tickProjectiles(1);assert.ok(site.hp<hp);
});
