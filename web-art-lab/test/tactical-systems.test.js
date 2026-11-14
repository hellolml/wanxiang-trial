import test from 'node:test';
import assert from 'node:assert/strict';
import {TrainingBattle,canTarget} from '../src/units/combat.js';
import {statsFor} from '../src/rts/definitions.js';
import {tacticalCommand as command,tacticalStatus,tickTactical,handleTacticalTask,interceptProjectiles} from '../src/rts/tactical-systems.js';
import {isVisibleTo,rebuildSpatial,updateVisibility} from '../src/rts/visibility.js';
let id=1;
const unit=(kind,team=0,x=0,z=0,level=1)=>{const d=statsFor({kind,level});return{id:id++,kind,team,x,z,level,hp:d.hp,shield:d.shield??0,hold:true,cooldown:0,stillFor:10,lastHitAt:-100,cargo:0,buildRemaining:0,queue:[],buildJobs:[],modules:[]};};
function battle(...units){const sim=new TrainingBattle([],[]);sim.units=units;sim.wallet=[10000,10000];sim.spent=[0,0];sim.checkResult=()=>{};sim.tech=()=>3;return sim;}
const step=(sim,time)=>{for(let i=0;i<Math.ceil(time/.1);i++)sim.tick(.1);};
function terrain(sim){sim.map='frontier';sim.fogEnabled=false;sim.project=(kind,p)=>{const d=statsFor({kind});return{x:Math.max(-38,Math.min(38,p.x)),z:d.mobility==='ground'?Math.max(-10,Math.min(24,p.z)):d.mobility==='naval'?Math.max(-24,Math.min(-13.8,p.z)):Math.max(-25,Math.min(25,p.z))};};return sim;}

test('transports hide cargo, prevent weapons and orders, enforce weight, and lose cargo on destruction',()=>{
 const carrier=unit('transport'),passenger=unit('scout',0,1),heavy=unit('bastion',0,2),enemy=unit('tank',1,5),sim=battle(carrier,passenger,heavy,enemy);
 assert.equal(command(sim,'transportLoad',{id:carrier.id,ids:[heavy.id]}).ok,false);assert.equal(command(sim,'transportLoad',{id:carrier.id,ids:[passenger.id]}).ok,true);
 assert.equal(passenger.embarkedIn,carrier.id);assert.equal(isVisibleTo(sim,0,passenger),false);assert.equal(canTarget(passenger,enemy),false);sim.order([passenger.id],{x:10,z:1});assert.equal(passenger.goal,null);
 sim.damage(enemy,carrier,10000);assert.equal(passenger.hp,0);assert.ok(sim.events.some(e=>e.reason==='transportDestroyed'));
});

test('air transports unload only onto legal land and landing craft require coastal access',()=>{
 const air=unit('air_transport',0,0,-22),cargo=unit('builder',0,0,-22),sim=terrain(battle(air,cargo));cargo.embarkedIn=air.id;air.cargoIds=[cargo.id];
 assert.equal(command(sim,'transportUnload',{id:air.id,point:{x:0,z:-22}}).ok,false);air.z=0;cargo.z=0;assert.equal(command(sim,'transportUnload',{id:air.id}).ok,true);assert.ok(sim.isAccessible(cargo.kind,cargo));
 const boat=unit('landing_craft',0,10,-14),soldier=unit('tank',0,10,-10);sim.units.push(boat,soldier);assert.equal(command(sim,'transportLoad',{id:boat.id,ids:[soldier.id]}).ok,true);boat.z=-22;assert.equal(command(sim,'transportUnload',{id:boat.id}).ok,false);boat.z=-14;assert.equal(command(sim,'transportUnload',{id:boat.id,point:{x:10,z:-9}}).ok,true);assert.ok(soldier.z>=-10);
});

test('base vehicle deployment takes time and preserves identity and wounds without becoming a core HQ',()=>{
 const base=unit('base_vehicle'),sim=battle(base),identity=base.id;base.hp*=.5;assert.equal(command(sim,'deploy',{id:base.id}).ok,true);step(sim,1);assert.equal(base.kind,'base_vehicle');step(sim,5);assert.equal(base.kind,'forward_command');assert.equal(base.id,identity);assert.equal(base.hp,statsFor(base).hp*.5);assert.notEqual(base.kind,'hq');
});

test('finite crystal deposits are exhausted and wrecks are collected without minting extra funds',()=>{
 const miner=unit('miner'),sim=battle(miner);miner.hold=false;sim.nodes=[{x:0,z:0,amount:9}];sim.bases=[{x:0,z:0},{x:20,z:0}];step(sim,2);assert.equal(sim.nodes[0].amount,0);assert.equal(sim.banked[0],9);step(sim,3);assert.equal(sim.banked[0],9);
 sim.wrecks.push({id:'wreck-test',x:0,z:0,amount:6});step(sim,2);assert.equal(sim.banked[0],15);assert.equal(sim.wrecks.length,0);
});

test('reclamation requires a sustained tool action and pauses while the structure takes damage',()=>{
 const worker=unit('builder'),site=unit('turret',0,3),sim=battle(worker,site);assert.equal(command(sim,'reclaim',{id:worker.id,targetId:site.id}).ok,true);step(sim,1);assert.ok(site.hp>0);const remaining=worker.reclaimJob.remaining;site.lastHitAt=sim.time;step(sim,1);assert.equal(worker.reclaimJob.remaining,remaining);step(sim,8);assert.equal(site.hp,0);assert.equal(sim.banked[0],Math.floor(statsFor(site).cost*.5));assert.equal(sim.wrecks.length,0);
});

test('laser interception spends finite energy and prioritizes high value physical projectiles',()=>{
 const defender=unit('laser_interceptor'),sim=battle(defender);defender.interceptEnergy=15;
 const projectile=(id,damage,x,fx='missile')=>({id,source:{team:1},profile:{damage,blast:0},x,y:1,z:0,fx,dead:false});sim.projectiles=[projectile(1,10,2),projectile(2,100,5),projectile(3,900,1,'beam')];interceptProjectiles(sim,.1);assert.equal(sim.projectiles[1].dead,true);assert.equal(sim.projectiles[0].dead,false);assert.equal(sim.projectiles[2].dead,false);assert.equal(defender.interceptEnergy,0);interceptProjectiles(sim,1);assert.equal(sim.projectiles[0].dead,false);
});

test('area shields consume finite pools and EMP disables them',()=>{
 const shield=unit('shield_generator'),target=unit('tank',0,3),enemy=unit('tank',1,7),sim=battle(shield,target,enemy);shield.shieldPool=10;const hp=target.hp;sim.damage(enemy,target,100);assert.equal(shield.shieldPool,0);assert.equal(hp-target.hp,90);const previous=target.hp;sim.damage(enemy,target,100);assert.equal(previous-target.hp,100);shield.shieldPool=100;target.shieldDisabledUntil=5;const prior=target.hp;sim.damage(enemy,target,40);assert.equal(prior-target.hp,40);assert.equal(shield.shieldPool,100);
});

test('strategic missiles require paid finite ammo, telegraph, fly, and can be intercepted with paid counter ammo',()=>{
 const silo=unit('strategic_missile',0,-20),target=unit('turret',1,20),counter=unit('strategic_interceptor',1,17),sim=battle(silo,target,counter);const funds=sim.wallet[0];assert.equal(command(sim,'strategicStrike',{id:silo.id,point:target}).ok,false);assert.equal(command(sim,'reloadAmmo',{id:silo.id}).ok,true);assert.equal(sim.wallet[0],funds-statsFor(silo).ammoCost);tickTactical(sim,statsFor(silo).reloadTime+.1);assert.equal(silo.ammo,1);
 assert.equal(command(sim,'strategicStrike',{id:silo.id,point:target}).ok,true);assert.equal(silo.ammo,0);assert.equal(sim.projectiles.length,0);assert.ok(sim.events.some(e=>e.type==='strategicWarning'));tickTactical(sim,statsFor(silo).launchDelay+.1);assert.equal(sim.projectiles.length,1);assert.equal(target.hp,statsFor(target).hp);counter.ammo=1;sim.tickProjectiles(.01);assert.equal(counter.ammo,0);assert.ok(sim.projectiles.some(p=>p.flight==='interceptor'));assert.ok(sim.projectiles.some(p=>p.profile.strategic&&!p.dead));assert.ok(!sim.events.some(e=>e.type==='intercept'&&e.strategic));sim.tickProjectiles(5);assert.equal(target.hp,statsFor(target).hp);assert.ok(sim.events.some(e=>e.type==='intercept'&&e.strategic));
});

test('unintercepted strategic missile causes damage only after its real flight',()=>{
 const silo=unit('strategic_missile',0,-20),target=unit('hq',1,20),sim=battle(silo,target);silo.ammo=1;assert.equal(command(sim,'strategicStrike',{id:silo.id,point:target}).ok,true);tickTactical(sim,7);const hp=target.hp;sim.tickProjectiles(.1);assert.equal(target.hp,hp);sim.tickProjectiles(5);assert.ok(target.hp<hp);
});

test('HQ scans and emergency shields have real durations and cooldowns',()=>{
 const hq=unit('hq',0,0,0,3),target=unit('tank',0,5),sim=battle(hq,target);assert.equal(command(sim,'scan',{id:hq.id,point:{x:35,z:0}}).ok,true);assert.equal(command(sim,'scan',{id:hq.id}).ok,false);assert.equal(command(sim,'emergencyShield',{id:hq.id}).ok,true);assert.equal(command(sim,'emergencyShield',{id:hq.id}).ok,false);const hp=target.hp;sim.damage({team:1},target,100);assert.ok(hp-target.hp<100);sim.time=10;const hp2=target.hp;sim.damage({team:1},target,100);assert.equal(hp2-target.hp,100);
});

test('research and module installation consume time and preserve health ratio with a two-module cap',()=>{
 const lab=unit('lab',0,0,0,3),tank=unit('tank',0,5),sim=battle(lab,tank);assert.equal(command(sim,'installModule',{id:tank.id,moduleId:'heat_armor'}).ok,false);
 assert.equal(command(sim,'research',{id:lab.id,researchId:'field_engineering'}).ok,true);assert.equal(command(sim,'research',{id:lab.id,researchId:'field_engineering'}).ok,false);tickTactical(sim,21);assert.ok(sim.research[0].includes('field_engineering'));const before=JSON.stringify({wallet:sim.wallet,units:sim.units});assert.equal(tacticalStatus(sim,'installModule',{id:tank.id,moduleId:'heat_armor'}).ok,true);assert.equal(JSON.stringify({wallet:sim.wallet,units:sim.units}),before);
 tank.hp=200;assert.equal(command(sim,'installModule',{id:tank.id,moduleId:'heat_armor'}).ok,true);assert.equal(tank.modules.length,0);handleTacticalTask(sim,tank,11);assert.deepEqual(tank.modules,['heat_armor']);assert.equal(tank.hp,200);tank.modules.push('overcharge');assert.equal(command(sim,'installModule',{id:tank.id,moduleId:'radar'}).ok,false);
});

test('extractor specializations require level III and remain mutually exclusive',()=>{
 const oil=unit('extractor'),sim=battle(oil);sim.research={0:['experimental_systems']};assert.equal(command(sim,'installModule',{id:oil.id,moduleId:'high_yield'}).ok,false);oil.level=3;oil.hp=statsFor(oil).hp;assert.equal(command(sim,'installModule',{id:oil.id,moduleId:'high_yield'}).ok,true);handleTacticalTask(sim,oil,21);assert.equal(statsFor(oil).income[2],28*1.35);assert.equal(command(sim,'installModule',{id:oil.id,moduleId:'fortified'}).ok,false);
});

test('cryo and EMP repeated control decays and opens a guaranteed recovery window',()=>{
 const cryo=unit('cryo'),target=unit('heavy_tank',1,5),sim=battle(cryo,target);let first;for(let i=0;i<5;i++){cryo.cooldown=0;sim.attack(cryo,target);if(i===0)first=target.slowUntil;sim.time+=.1;}assert.ok(target.controlRestUntil>sim.time);assert.ok(target.slowFactor>.25);assert.ok(target.slowUntil<=first+.5);sim.time=target.controlRestUntil+.1;assert.ok(!(target.slowUntil>sim.time));
});

test('heat armor reduces burn, armor piercing uses capped heat, and maintenance extinguishes heat',()=>{
 const flamer=unit('flamer'),normal=unit('tank',1,4),insulated=unit('tank',1,4,1),sim=battle(flamer,normal,insulated);insulated.modules=['heat_armor'];sim.attack(flamer,normal);assert.equal(insulated.burnUntil,normal.burnUntil*.5);for(let i=0;i<8;i++)sim.applyStatus(flamer,normal,statsFor(flamer));assert.equal(normal.heatStacks,3);
 const ap=unit('destroyer'),cold=unit('tank',1,4);sim.units.push(ap,cold);const hotHp=normal.hp,coldHp=cold.hp;sim.weaponHit(ap,normal,statsFor(ap));sim.weaponHit(ap,cold,statsFor(ap));assert.ok(hotHp-normal.hp>coldHp-cold.hp);
 const engineer=unit('engineer',1,3,0,2);sim.units.push(engineer);normal.hp=100;for(const u of sim.units)u.cooldown=100;step(sim,.1);assert.equal(normal.burnUntil,0);assert.equal(normal.heatStacks,0);
});

test('conductive targets add at most one extra nonrecursive chain for each root attack',()=>{
 const tesla=unit('tesla'),targets=[4,6,8,10,12,14].map(x=>unit('tank',1,x)),sim=battle(tesla,...targets);for(const t of targets){t.conductiveUntil=10;t.conductiveBy=0;}sim.attack(tesla,targets[0]);assert.equal(sim.events.filter(e=>e.type==='chain').length,statsFor(tesla).chain+1);assert.equal(new Set(sim.events.filter(e=>e.type==='chain').map(e=>e.rootAttackId)).size,1);
});

test('repair tools exhaust energy and cannot create free continuous hull restoration',()=>{
 const repair=unit('engineer'),tank=unit('heavy_tank',0,2),sim=battle(repair,tank);tank.hp=100;repair.energy=.1;repair.lastRepairAt=0;step(sim,.1);assert.equal(tank.hp,100);repair.energy=1;step(sim,.1);assert.ok(tank.hp>100);assert.ok(repair.energy<1);
});

test('frigate weapon slots independently target aircraft and submarines with separate cooldowns',()=>{
 const ship=unit('frigate'),air=unit('gunship',1,8),sub=unit('submarine',1,7),sim=battle(ship,air,sub);assert.equal(sim.attack(ship,air),true);assert.equal(sim.projectiles.length,2);assert.equal(new Set(sim.projectiles.map(p=>p.targetId)).size,2);assert.ok(ship.weaponState.every(s=>s.cooldown>0));ship.weaponState[0].cooldown=0;assert.equal(sim.attack(ship,air),true);assert.equal(sim.projectiles.length,3);
});

test('minigun warms up and must recover from a finite heat budget',()=>{
 const gun=unit('minigun_mech'),target=unit('heavy_tank',1,8),sim=battle(gun,target);assert.equal(sim.attack(gun,target),false);sim.time=statsFor(gun).spinUp+.1;assert.equal(sim.attack(gun,target),true);gun.weaponHeat=statsFor(gun).heatCapacity;gun.cooldown=0;assert.equal(sim.attack(gun,target),false);assert.equal(gun.overheated,true);gun.hold=true;target.x=100;step(sim,4);assert.equal(gun.overheated,false);
});

test('module finish and cancel restore orders; dismantling requires a safe timed service operation',()=>{
 const tank=unit('tank'),sim=battle(tank);sim.research={0:['field_engineering']};tank.hold=false;tank.goal={x:12,z:4};command(sim,'installModule',{id:tank.id,moduleId:'heat_armor'});handleTacticalTask(sim,tank,3);const funds=sim.wallet[0];assert.equal(command(sim,'cancelModule',{id:tank.id}).refund,126);assert.equal(sim.wallet[0],funds+126);assert.equal(tank.hold,false);assert.deepEqual(tank.goal,{x:12,z:4});command(sim,'installModule',{id:tank.id,moduleId:'heat_armor'});handleTacticalTask(sim,tank,11);assert.equal(tank.hold,false);assert.deepEqual(tank.goal,{x:12,z:4});tank.lastHitAt=sim.time;assert.equal(command(sim,'removeModule',{id:tank.id,moduleId:'heat_armor'}).ok,false);sim.time+=4;assert.equal(command(sim,'removeModule',{id:tank.id,moduleId:'heat_armor'}).ok,true);assert.ok(tank.modules.includes('heat_armor'));handleTacticalTask(sim,tank,6);assert.equal(tank.modules.length,0);
});

test('quotes are read-only for every resource mutation and inherited metadata keys are rejected',()=>{
 const lab=unit('lab',0,0,0,3),silo=unit('strategic_missile'),hq=unit('hq',0,4,0,3),sim=battle(lab,silo,hq);const before=JSON.stringify({units:sim.units,wallet:sim.wallet,research:sim.research,scans:sim.scans,events:sim.events});for(const [type,payload]of [['research',{id:lab.id,researchId:'field_engineering'}],['reloadAmmo',{id:silo.id}],['scan',{id:hq.id}],['emergencyShield',{id:hq.id}]])assert.equal(tacticalStatus(sim,type,payload).ok,true);assert.equal(JSON.stringify({units:sim.units,wallet:sim.wallet,research:sim.research,scans:sim.scans,events:sim.events}),before);for(const key of ['__proto__','constructor','toString']){assert.equal(command(sim,'research',{id:lab.id,researchId:key}).ok,false);assert.equal(command(sim,'installModule',{id:hq.id,moduleId:key}).ok,false);}assert.ok(sim.wallet.every(Number.isFinite));
});

test('tier III unloading uses staggered doors and releases real temporary smoke and decoys',()=>{
 for(const kind of ['transport','air_transport','landing_craft']){const carrier=unit(kind,0,0,0,3),passengers=[unit('builder',0,1),unit('scout',0,1,1)],sim=battle(carrier,...passengers);assert.equal(command(sim,'transportLoad',{id:carrier.id,ids:passengers.map(u=>u.id)}).ok,true);assert.equal(command(sim,'transportUnload',{id:carrier.id}).ok,true);assert.equal(passengers.filter(u=>u.embarkedIn).length,1);step(sim,.3);assert.equal(passengers.filter(u=>u.embarkedIn).length,0);if(kind==='transport')assert.ok(passengers.every(u=>u.smokeUntil>sim.time));if(kind==='air_transport')assert.ok(carrier.decoyUntil>sim.time);}
});

test('tier III artillery airbursts without gaining aerial targeting; heavy armor respects facing',()=>{
 const arty=unit('artillery',0,0,0,3),target=unit('tank',1,15),sim=battle(arty,target);sim.attack(arty,target);const p=sim.projectiles[0];sim.tickProjectiles(p.duration*.93);assert.ok(sim.events.some(e=>e.type==='impact'&&e.y===1.8));assert.equal(canTarget(arty,unit('gunship',1,15)),false);
 const heavy=unit('heavy_tank',1,0,0,3);heavy.heading=Math.PI/2;heavy.stillFor=5;sim.units.push(heavy);const before=heavy.hp;sim.damage({team:0,x:4,z:0},heavy,100);const frontal=before-heavy.hp;const side=heavy.hp;sim.damage({team:0,x:0,z:4},heavy,100);assert.ok(frontal<side-heavy.hp);assert.ok(side-heavy.hp<100);
});

test('sonar buoys maintain temporary detection after the boat leaves and expire',()=>{
 const boat=unit('sonar_boat',0,0,0,3),sub=unit('submarine',1,5),sim=battle(boat,sub);sim.fogEnabled=true;command(sim,'sonarBuoy',{id:boat.id});boat.x=80;rebuildSpatial(sim);updateVisibility(sim);assert.equal(isVisibleTo(sim,0,sub),true);sim.time=20;updateVisibility(sim);assert.equal(isVisibleTo(sim,0,sub),false);
});
test('multi-cannon platforms retain independent mount cooldowns and identify their real muzzle sockets',()=>{
 for(const kind of ['heavy_tank','bastion','battleship']){const source=unit(kind,0,0,0,3),target=unit('heavy_tank',1,statsFor(source).range*.75),sim=battle(source,target),slots=statsFor(source).weaponSlots;assert.equal(sim.attack(source,target),true);assert.equal(sim.events.filter(e=>e.type==='shot').length,slots.length);assert.deepEqual(sim.events.filter(e=>e.type==='shot').map(e=>e.muzzleSlot),slots.map(s=>s.muzzleSlot));source.weaponState.forEach((state,i)=>state.cooldown=i===1?0:10);const count=sim.projectiles.length;assert.equal(sim.attack(source,target),true);assert.equal(sim.projectiles.length,count+1);assert.equal(source.weaponState[0].cooldown,10);assert.ok(source.weaponState[1].cooldown>0);}
 const hq=unit('hq',0,0,0,2),ground=unit('tank',1,10),air=unit('gunship',1,0,10),sim=battle(hq,ground,air);assert.equal(sim.attack(hq,ground),true);assert.equal(new Set(hq.weaponState.map(s=>s.targetId)).size,2);assert.notEqual(hq.weaponState[0].heading,hq.weaponState[1].heading);
});
test('mixed repair and combat platforms retain their cannon while operating finite repair tools',()=>{
 const fortress=unit('mobile_fortress'),friend=unit('tank',0,2),enemy=unit('tank',1,8),sim=battle(fortress,friend,enemy);friend.hp=100;friend.cooldown=enemy.cooldown=100;const hp=enemy.hp;step(sim,1);assert.ok(friend.hp>100);assert.ok(fortress.energy<statsFor(fortress).energy);assert.ok(enemy.hp<hp);
});
