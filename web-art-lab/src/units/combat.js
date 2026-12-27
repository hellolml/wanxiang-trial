import {areAllied} from '../rts/alliances.js';
import {terrainElevation} from '../rts/terrain-elevation.js';
import {PRESETS} from './catalog.js';
import {ENTITIES as BY_ID,statsFor} from '../rts/definitions.js';
import {nearby,rebuildSpatial,updateVisibility,targetDetected,jammerStrength} from '../rts/visibility.js';
import {tickTactical,handleTacticalTask,interceptProjectiles,absorbAreaShield,spendEnergy} from '../rts/tactical-systems.js';
export const BUDGET=1800,MAX_UNITS=12;
export const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export const domain=id=>BY_ID[id].domain??(BY_ID[id].category==='air'?'air':BY_ID[id].category==='naval'?'sea':'ground');
export function canTarget(a,b,sim){if(!a||!b||areAllied(sim,a.team,b.team)||!(a.hp>0)||!(b.hp>0)||a.embarkedIn||b.embarkedIn||a.buildRemaining>0||a.moduleJob||a.deployJob||a.refit||a.upgrade)return false;const d=statsFor(a);return(d.targets??[]).includes(domain(b.kind))||(d.weaponSlots??[]).some(s=>s.targets?.includes(domain(b.kind)));}
export function armyCost(ids){return ids.reduce((sum,id)=>sum+(BY_ID[id]?.cost??Infinity),0);}
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const point=(u,world)=>({x:u.x,y:(domain(u.kind)==='air'?(world?.terrain?6:3.05):domain(u.kind)==='submerged'?-.22:BY_ID[u.kind].structure?1.5:.8)+terrainElevation(world,u,BY_ID[u.kind].mobility??'ground'),z:u.z});
const wrapAngle=n=>Math.atan2(Math.sin(n),Math.cos(n));
const nearest=(from,units)=>{let best=null,bestD=Infinity;for(const u of units){const d=(u.x-from.x)**2+(u.z-from.z)**2;if(d<bestD||d===bestD&&u.id<best.id){best=u;bestD=d;}}return best;};
const canHit=(source,target,d,sim)=>!areAllied(sim,source.team,target.team)&&target.hp>0&&!target.embarkedIn&&d.targets.includes(domain(target.kind));
// A shell carries the weapon at launch, including bonuses and shield efficiency.
// The mutable unit's future upgrades, death or orders cannot rewrite that shot.
const freezeWeapon=d=>Object.freeze({...d,bonus:Object.freeze({...d.bonus}),targets:Object.freeze([...d.targets]),firePatch:d.firePatch&&typeof d.firePatch==='object'?Object.freeze({...d.firePatch}):d.firePatch});
const freezeSource=(a,d)=>Object.freeze({id:a.id,kind:a.kind,team:a.team,level:a.level??1,shieldMultiplier:d.shieldMultiplier??1,conductive:!!d.conductive,x:a.x,z:a.z});
const segmentHit=(from,to,center,radius)=>{const dx=to.x-from.x,dy=to.y-from.y,dz=to.z-from.z,l=dx*dx+dy*dy+dz*dz,t=l?clamp(((center.x-from.x)*dx+(center.y-from.y)*dy+(center.z-from.z)*dz)/l,0,1):0;return Math.hypot(from.x+t*dx-center.x,from.y+t*dy-center.y,from.z+t*dz-center.z)<=radius?t:null;};
export class TrainingBattle {
 constructor(player=PRESETS.combined.player,enemy=PRESETS.combined.enemy,{map='auto'}={}){
  const hasShips=[...player,...enemy].some(id=>BY_ID[id]?.category==='naval');
  this.map=map==='harbor'||hasShips?'harbor':'field';this.time=0;this.units=[];this.events=[];this.nextId=1;this.banked=[0,0];this.result=null;
  this.projectiles=[];this.pendingShots=[];this.firePatches=[];this.nextProjectileId=1;this.nextPatchId=1;this.nextAttackId=1;
  this.nodes=this.map==='harbor'?[{x:-7,z:9},{x:7,z:9}]:[{x:-7,z:-8},{x:7,z:8}];this.bases=[{x:-16,z:this.map==='harbor'?7:0},{x:16,z:this.map==='harbor'?7:0}];this.spawnArmy(player,0);this.spawnArmy(enemy,1);
 }
 spawnArmy(army,team){
  if(army.length>MAX_UNITS||armyCost(army)>BUDGET)throw new Error('编队超出训练预算或数量限制');
  army.forEach((kind,i)=>{if(!BY_ID[kind])throw new Error('未知兵种');const d=statsFor({kind,level:1}),p=this.project(kind,{x:(team?1:-1)*(12+Math.floor(i/4)*2.2),z:this.map==='harbor'?(d.category==='naval'?-8+(i%4)*2.7:5+(i%3)*2):((i%5)-2)*2.2});
   this.units.push({id:this.nextId++,kind,level:1,team,...p,hp:d.hp,shield:d.shield??0,lastHitAt:-100,cooldown:0,heading:team?-Math.PI/2:Math.PI/2,goal:null,hold:false,markedUntil:0,markedBy:-1,burnUntil:0,burnBy:-1,slowUntil:0,slowFactor:1,shieldDisabledUntil:0,stillFor:0,chargeTarget:null,chargeReadyAt:0,charging:false,cargo:0,mining:false,moving:false});
  });
 }
 project(kind,p){const mobility=BY_ID[kind].mobility;let z=clamp(p.z,-10.8,10.8);if(this.map==='harbor'){if(mobility==='naval')z=clamp(z,-10.1,1.9);else if(mobility==='ground')z=clamp(z,4.5,10.8);}return{x:clamp(p.x,-19,19),z};}
 isAccessible(kind,p){return dist(this.project(kind,p),p)<.001;}
 order(ids,p){if(!Number.isFinite(p.x)||!Number.isFinite(p.z))return;const own=this.units.filter(u=>ids.includes(u.id)&&u.team===0&&u.hp>0&&!u.embarkedIn&&!u.moduleJob&&!u.deployJob&&!BY_ID[u.kind].structure);own.forEach((u,i)=>{u.goal=this.project(u.kind,{x:p.x+((i%3)-1)*1.6,z:p.z+Math.floor(i/3)*1.6});u.hold=false;u.chargeTarget=null;u.charging=false;u.reclaimJob=null;});}
 stop(ids){for(const u of this.units)if(u.team===0&&ids.includes(u.id)){u.goal=null;u.hold=true;u.moving=false;u.chargeTarget=null;u.charging=false;}}
 resume(ids){for(const u of this.units)if(u.team===0&&ids.includes(u.id)){u.goal=null;u.hold=false;}}
 move(u,goal,dt,stop=.2,effectiveProfile,projected=false){const d=effectiveProfile??statsFor(u);if(d.structure||u.embarkedIn||u.empUntil>this.time)return true;const target=projected?goal:this.project(u.kind,goal),distance=dist(u,target);if(distance<=stop)return true;const amount=Math.min(distance-stop,d.speed*(u.slowUntil>this.time?u.slowFactor:1)*dt),dx=target.x-u.x,dz=target.z-u.z;u.x+=dx/distance*amount;u.z+=dz/distance*amount;u.velocityX=dx/distance*amount/dt;u.velocityZ=dz/distance*amount/dt;u.heading=Math.atan2(dx,dz);u.moving=amount>.001;if(u.moving){u.stillFor=0;u.chargeTarget=null;u.charging=false;for(const slot of u.weaponState??[])if(slot){slot.chargeTarget=null;slot.spinTarget=null;}}return distance<=stop+.1;}
 shieldFactor(target){if(target.shieldDisabledUntil>this.time)return 1;let reduction=0;for(const u of nearby(this,target,16)){const d=statsFor(u);if(areAllied(this,u.team,target.team)&&u.hp>0&&!(u.shieldDisabledUntil>this.time)&&d.shieldAura&&(u.shieldPool??1)>0&&dist(u,target)<=d.shieldAura)reduction=Math.max(reduction,d.shieldReduction??.5);}return 1-reduction;}
 hasteFactor(target){let haste=0;for(const u of this.supportUnitCount===this.units.length&&this.hasteProviders?this.hasteProviders:nearby(this,target,16)){const d=statsFor(u);if(areAllied(this,u.team,target.team)&&u.hp>0&&d.hasteAura&&dist(u,target)<=d.hasteAura)haste=Math.max(haste,d.haste);}return 1+haste;}
 damage(source,target,value,{mark=true}={}){
  if(areAllied(this,source.team,target.team)||target.hp<=0||target.embarkedIn||value<=0)return 0;const bonus=mark&&target.markedUntil>this.time&&areAllied(this,target.markedBy,source.team)?1.15:1;let incoming=value*bonus;const defense=statsFor(target);if(defense.frontalReduction&&Number.isFinite(source.x)&&Math.abs(wrapAngle(Math.atan2(source.x-target.x,source.z-target.z)-(target.heading??0)))<Math.PI/3)incoming*=1-defense.frontalReduction;if(defense.stationaryArmor&&(target.stillFor??0)>=1.5)incoming*=1-defense.stationaryArmor;if(!(target.shieldDisabledUntil>this.time))incoming=absorbAreaShield(this,target,incoming,source);target.lastHitAt=this.time;
  if(target.shield>0&&!(target.shieldDisabledUntil>this.time)){const efficiency=source.shieldMultiplier??(source.kind?statsFor(source).shieldMultiplier:1)??1,used=Math.min(target.shield,incoming*efficiency);target.shield-=used;incoming-=used/efficiency;}
  const dealt=Math.min(target.hp,Math.max(0,incoming));target.hp=Math.max(0,target.hp-dealt);if(target.hp===0){this.events.push({type:'destroy',target:target.id,x:target.x,z:target.z});for(const id of target.cargoIds??[]){const cargo=this.units.find(u=>u.id===id&&u.hp>0&&u.embarkedIn===target.id);if(cargo){cargo.hp=0;this.events.push({type:'destroy',target:cargo.id,x:target.x,z:target.z,reason:'transportDestroyed'});}}}return dealt;
 }
 applyStatus(a,b,d){
  if(areAllied(this,a.team,b.team))return;
  const defense=statsFor(b);if(d.mark){b.markedUntil=this.time+d.mark;b.markedBy=a.team;}if(d.conductive||a.conductive){b.conductiveUntil=this.time+5;b.conductiveBy=a.team;}
  if(d.burn){b.burnUntil=this.time+d.burn*(defense.burnDurationMultiplier??1);b.burnBy=a.team;b.burnDamage=(d.burnDamage??6)*(defense.burnDamageMultiplier??1);b.heatStacks=Math.min(3,(b.heatUntil>this.time?b.heatStacks??0:0)+1);b.heatUntil=this.time+5;}
  if((d.slow||d.disableShield||d.emp)&&!(b.controlRestUntil>this.time)){
   if(!(b.controlWindowUntil>this.time)){b.controlHits=0;b.controlWindowUntil=this.time+8;}const decay=Math.max(.25,1/(1+(b.controlHits??0)*.65));b.controlHits=(b.controlHits??0)+1;
   if(d.slow){b.slowUntil=Math.max(b.slowUntil??0,this.time+(d.slowDuration??2)*decay);b.slowFactor=Math.max(.25,1-d.slow*decay);}
   if(d.disableShield)b.shieldDisabledUntil=this.time+d.disableShield*decay;if(d.fx==='emp'||d.emp)b.empUntil=this.time+Math.min(1.5,d.emp??d.disableShield??1)*decay;
   if(b.controlHits>=4){b.controlRestUntil=this.time+3;b.controlWindowUntil=this.time+3;b.controlHits=0;}
  }
 }
 weaponHit(source,target,d,scale=1){if(areAllied(this,source.team,target.team))return 0;this.applyStatus(source,target,d);const heat=(d.pierce||source.kind==='destroyer')&&target.heatUntil>this.time?1+Math.min(3,target.heatStacks??0)*.06:1;return this.damage(source,target,d.damage*scale*heat*(d.bonus?.[statsFor(target).armor]??1));}
 impact(p,target,location={x:p.x,y:p.y,z:p.z}){
  const d=p.profile;let amount=0;if(target)amount=this.weaponHit(p.source,target,d,Math.pow(.78,p.hitIds.size));
  if(d.blast)for(const u of nearby(this,location,d.blast))if(u.id!==target?.id&&canHit(p.source,u,d,this))amount+=this.weaponHit(p.source,u,d,.55);
  this.events.push({type:'impact',source:p.source.id,sourceKind:p.source.kind,sourceLevel:p.source.level,target:target?.id,targetArmor:target?statsFor(target).armor:undefined,fx:p.fx,...location,blast:d.blast??0,amount});
 }
 launchShot(job){
  let actor=this.spatial?.byId.get(job.source.id);if(!actor||actor.team!==job.source.team||actor.kind!==job.source.kind)actor=this.units.find(u=>u.id===job.source.id&&u.team===job.source.team&&u.kind===job.source.kind);if(!actor||actor.hp<=0||actor.embarkedIn)return;
  const d=job.profile,from=point(actor,this.world),to={...job.to},distance=Math.hypot(to.x-from.x,to.y-from.y,to.z-from.z),fx=d.fx;
  const flight=d.strategic||fx==='arc'||fx==='bomb'||job.source.kind==='rocket'?'arc':fx==='missile'||fx==='torpedo'?'guided':'direct';
  const speed=d.projectileSpeed??({bullet:34,shell:22,dual:22,pulse:24,plasma:13,missile:12,torpedo:8,arc:13,bomb:10}[fx]??22);
  const heading=Math.atan2(to.x-from.x,to.z-from.z),pitch=Math.atan2(to.y-from.y,Math.hypot(to.x-from.x,to.z-from.z));
  const duration=Math.max(fx==='bomb'?.65:.2,distance/speed),maxDistance=(d.pierce??1)>1?d.range*1.12:distance+.8;
  const p={id:this.nextProjectileId++,source:job.source,profile:d,targetId:job.targetId,fx,flight,shot:job.shot,from,to,...from,heading,pitch,speed,vx:Math.sin(heading)*Math.cos(pitch)*speed,vy:Math.sin(pitch)*speed,vz:Math.cos(heading)*Math.cos(pitch)*speed,age:0,duration,ttl:flight==='guided'?Math.min(8,d.range/speed*1.8+1):flight==='arc'?duration+.1:maxDistance/speed,turnRate:d.turnRate??(fx==='torpedo'?.7:2.1),arcHeight:d.strategic?12:fx==='arc'?Math.min(7,2+distance*.16):fx==='bomb'?0:1.6,hitIds:new Set(),remainingHits:Math.max(1,d.pierce??1),dead:false};
  this.projectiles.push(p);this.events.push({type:'shot',source:job.source.id,sourceKind:job.source.kind,sourceLevel:job.source.level,target:job.targetId,fx,shot:job.shot,slot:job.slot??0,muzzleSlot:job.muzzleSlot??job.shot??0,rootAttackId:job.rootAttackId??d.rootAttackId,from:{...from},to:{...to},projectile:p.id});
 }
 attack(a,b,slotIndex=null){
  const base=statsFor(a);
  if(base.weaponSlots?.length&&slotIndex===null){let fired=false;for(let i=0;i<base.weaponSlots.length;i++){const slot=base.weaponSlots[i],targets=slot.targets??base.targets;let target=b;if(!target||!targets.includes(domain(target.kind)))target=nearby(this,a,slot.range??base.range,a.team).filter(v=>canTarget(a,v,this)&&targets.includes(domain(v.kind))&&targetDetected(this,a,v)).sort((x,y)=>dist(a,x)-dist(a,y)||x.id-y.id)[0];if(target)fired=this.attack(a,target,i)||fired;}a.cooldown=Math.max(0,...(a.weaponState??[]).filter(Boolean).map(s=>s.cooldown??0));return fired;}
  const d=slotIndex===null?base:{...base,...base.weaponSlots[slotIndex],burst:base.weaponSlots[slotIndex].burst??1};
  a.weaponState??=[];const state=slotIndex===null?a:(a.weaponState[slotIndex]??={cooldown:0});
  if(state.cooldown>0||a.empUntil>this.time||d.strategic||d.strategicOnly||!canTarget(a,b,this)||!d.targets.includes(domain(b.kind))||!targetDetected(this,a,b))return false;const distance=dist(a,b);if(distance>d.range||distance<(d.minRange??0))return false;
  if(d.deploy&&(a.stillFor??0)<d.deploy)return false;
  if(d.spinUp){if(state.spinTarget!==b.id){state.spinTarget=b.id;state.spinReadyAt=this.time+d.spinUp;return false;}if(state.spinReadyAt>this.time||a.overheated)return false;if((a.weaponHeat??0)+(d.heatPerShot??0)>(d.heatCapacity??100)){a.overheated=true;return false;}}
  if(d.charge){if(a.moving)return false;if(state.chargeTarget!==b.id){state.chargeTarget=b.id;state.chargeReadyAt=this.time+d.charge/(a.slowUntil>this.time?a.slowFactor:1);a.charging=true;return false;}if(state.chargeReadyAt>this.time)return false;}
  if(d.energyCost&&!spendEnergy(a,d.energyCost,base))return false;if(d.ammoCapacity&&!d.strategic&&!(a.ammo>0))return false;if(d.ammoCapacity&&!d.strategic)a.ammo--;
  if(this.mapId==='four-continents'&&base.category==='naval')a.lastGunfire=this.time;
  a.charging=false;state.chargeTarget=null;state.cooldown=d.period/this.hasteFactor(a);state.heading=Math.atan2(b.x-a.x,b.z-a.z);state.targetId=b.id;a.heading=state.heading;if(d.heatPerShot){a.weaponHeat=(a.weaponHeat??0)+d.heatPerShot;a.lastFiredAt=this.time;}
  const rootAttackId=this.nextAttackId++,profile=freezeWeapon({...d,fx:a.kind==='frigate'&&domain(b.kind)==='submerged'?'torpedo':d.fx,rootAttackId}),source=freezeSource(a,d),from=point(a,this.world),to=point(b,this.world);
  if(profile.fx==='arc'&&((areAllied(this,b.radarMarkedBy,a.team)&&b.radarMarkedUntil>this.time)||(this.radarContacts?.[a.team]?.[b.id]?.until>this.time))){const lead=Math.min(1.1,distance/(d.projectileSpeed??13));to.x+=(b.velocityX??0)*lead;to.z+=(b.velocityZ??0)*lead;}
  if(['beam','lightning','flame','emp','cryo'].includes(profile.fx)){
   this.events.push({type:'shot',source:a.id,sourceKind:a.kind,sourceLevel:a.level??1,target:b.id,fx:profile.fx,shot:slotIndex??0,slot:slotIndex??0,muzzleSlot:d.muzzleSlot??slotIndex??0,rootAttackId,from,to,cone:d.cone??Math.PI/3,range:d.range});
   if(profile.fx==='flame'){
    for(const target of nearby(this,a,d.range)){if(!canHit(source,target,d,this))continue;const angle=wrapAngle(Math.atan2(target.x-a.x,target.z-a.z)-a.heading);if(Math.abs(angle)<=(d.cone??Math.PI/3)/2)this.weaponHit(source,target,profile);}
    if(d.firePatch){const patch=typeof d.firePatch==='object'?d.firePatch:{duration:d.firePatch};const total=patch.duration??3;this.firePatches.push({id:this.nextPatchId++,source,profile,x:b.x,z:b.z,radius:patch.radius??1.5,damage:patch.damage??8,remaining:total,total});}
   }else{
    const conductive=b.conductiveUntil>this.time&&areAllied(this,b.conductiveBy,a.team);this.weaponHit(source,b,profile);
    if(d.blast)for(const n of nearby(this,b,d.blast))if(n.id!==b.id&&canHit(source,n,d,this))this.weaponHit(source,n,profile,.55);
    if(d.chain){const hitIds=new Set([b.id]);let previous=b;const limit=d.chain+(conductive?1:0);for(let i=0;i<limit;i++){const next=nearby(this,previous,d.chainRadius??4).filter(n=>!hitIds.has(n.id)&&canHit(source,n,d,this)).sort((x,y)=>dist(previous,x)-dist(previous,y)||x.id-y.id)[0];if(!next)break;this.weaponHit(source,next,profile,Math.pow(.65,i+1));hitIds.add(next.id);this.events.push({type:'chain',source:previous.id,target:next.id,rootAttackId,fx:'lightning',from:point(previous,this.world),to:point(next,this.world)});previous=next;}}
   }
  }else{
   const interval=d.salvoDelay??d.salvoInterval??(profile.fx==='missile'?.15:0);
   for(let shot=0;shot<(d.burst??1);shot++){const job={source,profile,targetId:b.id,to:{...to},shot:slotIndex??shot,slot:slotIndex??0,muzzleSlot:d.muzzleSlot??slotIndex??shot,rootAttackId,remaining:shot*interval};if(job.remaining===0)this.launchShot(job);else this.pendingShots.push(job);}
  }
  return true;
 }
 tickProjectiles(dt){
  if(!Number.isFinite(dt)||dt<=0)return;
  rebuildSpatial(this);this.maxCollisionRadius=.65;this.interceptors=[];
  for(const u of this.units)if(u.hp>0){
   const d=statsFor(u);
   this.maxCollisionRadius=Math.max(this.maxCollisionRadius,d.radius??.65);
   if(d.interceptRange||d.strategicInterceptRange)this.interceptors.push(u);
  }
  // Substeps and swept collision keep fast rounds from tunnelling at low frame rates.
  for(let remaining=dt;remaining>1e-8;){const step=Math.min(remaining,1/30);remaining-=step;
   interceptProjectiles(this,step);for(const p of this.projectiles){
    if(p.dead)continue;const previous={x:p.x,y:p.y,z:p.z};p.age+=step;p.ttl-=step;
    if(p.flight==='interceptor'){
     const target=this.projectiles.find(other=>other.id===p.targetProjectileId&&!other.dead);if(!target||p.ttl<=0){p.dead=true;if(target)target.interceptionPending=null;continue;}
     if(p.age<p.lockDelay){p.y+=p.speed*step*.15;continue;}const dx=target.x-p.x,dy=target.y-p.y,dz=target.z-p.z,l=Math.hypot(dx,dy,dz),travel=p.speed*step;
     if(l<=travel+.3){target.dead=true;p.dead=true;this.events.push({type:'intercept',source:p.source.id,target:target.id,fx:'strategicIntercept',strategic:true,from:p.from,to:{x:target.x,y:target.y,z:target.z},counterProjectile:p.id});}
     else{p.vx=dx/l*p.speed;p.vy=dy/l*p.speed;p.vz=dz/l*p.speed;p.x+=p.vx*step;p.y+=p.vy*step;p.z+=p.vz*step;}continue;
    }
    if(p.flight==='arc'){
     const t=Math.min(1,p.age/p.duration);p.x=p.from.x+(p.to.x-p.from.x)*t;p.z=p.from.z+(p.to.z-p.from.z)*t;p.y=p.from.y+(p.to.y-p.from.y)*t+(p.fx==='bomb'?(p.from.y-p.to.y)*t*(1-t):Math.sin(t*Math.PI)*p.arcHeight);p.vx=(p.x-previous.x)/step;p.vy=(p.y-previous.y)/step;p.vz=(p.z-previous.z)/step;
     if(t>=(p.profile.airburst?.9:1)){const target=nearby(this,p.to,(this.maxCollisionRadius??3)+.15,p.source.team).filter(u=>canHit(p.source,u,p.profile,this)&&dist(u,p.to)<=statsFor(u).radius+.15).sort((a,b)=>dist(a,p.to)-dist(b,p.to)||a.id-b.id)[0];this.impact(p,target,p.profile.airburst?{...p.to,y:1.8}:p.to);p.dead=true;}continue;
    }
    if(p.flight==='guided'){
     const target=this.spatial.byId.get(p.targetId),jam=jammerStrength(this,p.source.team,p),turn=p.turnRate*(1-jam);
     if(target&&!(target.decoyUntil>this.time)&&canHit(p.source,target,p.profile,this)&&targetDetected(this,p.source,target)){const aim=point(target,this.world),desired=Math.atan2(aim.x-p.x,aim.z-p.z),pitch=Math.atan2(aim.y-p.y,Math.hypot(aim.x-p.x,aim.z-p.z));p.heading+=clamp(wrapAngle(desired-p.heading),-turn*step,turn*step);p.pitch+=clamp(pitch-p.pitch,-turn*step,turn*step);}
     p.vx=Math.sin(p.heading)*Math.cos(p.pitch)*p.speed;p.vy=Math.sin(p.pitch)*p.speed;p.vz=Math.cos(p.heading)*Math.cos(p.pitch)*p.speed;
    }
    p.x+=p.vx*step;p.y+=p.vy*step;p.z+=p.vz*step;
    const hits=[],middle={x:(previous.x+p.x)/2,z:(previous.z+p.z)/2},searchRadius=Math.hypot(p.x-previous.x,p.z-previous.z)/2+(this.maxCollisionRadius??3)+.1;for(const u of nearby(this,middle,searchRadius,p.source.team)){if(!canHit(p.source,u,p.profile,this)||p.hitIds.has(u.id))continue;const t=segmentHit(previous,p,point(u,this.world),statsFor(u).radius+.09);if(t!==null)hits.push({u,t});}hits.sort((a,b)=>a.t-b.t||a.u.id-b.u.id);
    for(const {u,t}of hits){const at={x:previous.x+(p.x-previous.x)*t,y:previous.y+(p.y-previous.y)*t,z:previous.z+(p.z-previous.z)*t};this.impact(p,u,at);p.hitIds.add(u.id);p.remainingHits--;if(p.remainingHits<=0){p.dead=true;break;}}
    if(!p.dead&&p.ttl<=0){p.dead=true;this.events.push({type:'expire',source:p.source.id,fx:p.fx,x:p.x,y:p.y,z:p.z});}
   }
   this.projectiles=this.projectiles.filter(p=>!p.dead);
   for(const job of this.pendingShots)job.remaining-=step;
   const ready=this.pendingShots.filter(job=>job.remaining<=1e-8);this.pendingShots=this.pendingShots.filter(job=>job.remaining>1e-8&&(()=>{const u=this.spatial.byId.get(job.source.id);return u&&u.team===job.source.team&&u.kind===job.source.kind&&u.hp>0;})());for(const job of ready)this.launchShot(job);
   for(const patch of this.firePatches){const active=Math.min(step,patch.remaining);for(const u of nearby(this,patch,patch.radius))if(canHit(patch.source,u,patch.profile,this))this.damage(patch.source,u,patch.damage*active*(statsFor(u).burnDamageMultiplier??1),{mark:false});patch.remaining-=step;}
   this.firePatches=this.firePatches.filter(p=>p.remaining>0);
  }
 }
 tick(dt){
  if(this.result||!Number.isFinite(dt)||dt<=0)return;dt=Math.min(dt,.1);this.time+=dt;this.events=[];tickTactical(this,dt);
  for(const u of this.units){
   if(u.hp<=0||u.embarkedIn||u.buildRemaining>0)continue;const d=statsFor(u);u.stillFor=u.moving?0:(u.stillFor??0)+dt;u.moving=false;u.mining=false;u.cooldown=Math.max(0,u.cooldown-dt);u.repairCooldown=Math.max(0,(u.repairCooldown??0)-dt);for(const slot of u.weaponState??[])if(slot)slot.cooldown=Math.max(0,slot.cooldown-dt);
   if(d.heatCooling){u.weaponHeat=Math.max(0,(u.weaponHeat??0)-d.heatCooling*dt);if(u.overheated&&u.weaponHeat<d.heatCapacity*.35)u.overheated=false;}
   if(d.shield&&this.time-(u.lastHitAt??-100)>=(d.shieldDelay??3)&&!(u.shieldDisabledUntil>this.time))u.shield=Math.min(d.shield,(u.shield??0)+d.shieldRegen*dt);
   if(d.selfRepair)u.hp=Math.min(d.hp,u.hp+d.selfRepair*dt);
   if(u.burnUntil>this.time){this.damage({team:u.burnBy},u,(u.burnDamage??6)*dt,{mark:false});if(u.hp<=0)continue;}
   if(handleTacticalTask(this,u,dt,d)||this.handleTask?.(u,dt,d))continue;if(u.upgrade)continue;
   if(u.goal){if(this.move(u,u.goal,dt))u.goal=null;continue;}
   if(d.mineRate){if(u.hold)continue;const target=u.cargo>=d.capacity?this.bases[u.team]:this.nodes[u.team];if(dist(u,target)>1.001)this.move(u,target,dt,1);else if(u.cargo>=d.capacity){this.banked[u.team]+=u.cargo;u.cargo=0;this.events.push({type:'deposit',source:u.id});}else{u.cargo=Math.min(d.capacity,u.cargo+d.mineRate*dt);u.mining=true;}continue;}
   if(d.repair){
    const valid=v=>areAllied(this,v.team,u.team)&&v.id!==u.id&&v.hp>0&&(!d.repairDomains||d.repairDomains.includes(domain(v.kind)));
    const allies=nearby(this,u,d.range).filter(v=>valid(v)&&(v.hp<statsFor(v).hp||(d.extinguish&&v.burnUntil>this.time))).sort((a,b)=>a.hp/statsFor(a).hp-b.hp/statsFor(b).hp||a.id-b.id).slice(0,d.repairTargets??1);
    if(allies.length){for(const v of allies){if(!spendEnergy(u,(d.repairEnergy??4)*dt,d))break;u.lastRepairAt=this.time;v.hp=Math.min(statsFor(v).hp,v.hp+d.repair*dt);if(d.extinguish){v.burnUntil=0;v.heatUntil=0;v.heatStacks=0;}if(u.repairCooldown===0)this.events.push({type:'repair',source:u.id,target:v.id,from:point(u,this.world),to:point(v,this.world)});}u.heading=Math.atan2(allies[0].x-u.x,allies[0].z-u.z);if(u.repairCooldown===0)u.repairCooldown=.3;}
    else if(!u.hold){const follow=nearby(this,u,32).filter(v=>valid(v)&&statsFor(v).damage>0).sort((a,b)=>dist(u,a)-dist(u,b)||a.id-b.id)[0];if(follow&&dist(u,follow)>4)this.move(u,follow,dt,4);}if(!(d.damage>0)&&!d.weaponSlots?.some(s=>s.damage>0))continue;
   }
   if(!(d.damage>0)&&!d.weaponSlots?.some(s=>s.damage>0))continue;
   let target=this.spatial.byId.get(u.targetId);if(!target&&(u.retargetAt??0)>this.time)continue;if(!target||!canTarget(u,target,this)||!targetDetected(this,u,target)||(u.retargetAt??0)<=this.time){let enemies=[];const radius=Math.max(d.range??0,d.vision??16);for(let search=radius;search<=100;search*=2){enemies=nearby(this,u,search,u.team).filter(v=>canTarget(u,v,this)&&targetDetected(this,u,v));if(enemies.length||u.hold)break;}target=nearest(u,enemies);u.targetId=target?.id;u.retargetAt=this.time+.3;}
   if(!target){u.charging=false;u.chargeTarget=null;continue;}const distance=dist(u,target);
   if(distance<(d.minRange??0)&&!u.hold){const dx=u.x-target.x,dz=u.z-target.z,l=Math.hypot(dx,dz)||1;this.move(u,{x:u.x+dx/l*3,z:u.z+dz/l*3},dt);}
   else if(distance>d.range*.94&&!u.hold)this.move(u,target,dt,d.range*.88);
   if(distance>d.range){u.charging=false;u.chargeTarget=null;}this.attack(u,target);
  }
  rebuildSpatial(this);for(const a of this.units)for(const b of a.hp>0&&!a.embarkedIn?nearby(this,a,statsFor(a).radius+(this.maxCollisionRadius??3),undefined,a.id):[]){
   if(a.id>=b.id||a.hp<=0||b.hp<=0||domain(a.kind)!==domain(b.kind)||(BY_ID[a.kind].structure&&BY_ID[b.kind].structure))continue;const r=(statsFor(a).radius+statsFor(b).radius)*.7,l=dist(a,b);if(l>=r)continue;const dx=l>.001?(a.x-b.x)/l:1,dz=l>.001?(a.z-b.z)/l:0,amount=(r-l)*.35;
   for(const [u,s]of [[a,1],[b,-1]])if(!BY_ID[u.kind].structure){const next={x:u.x+s*dx*amount,z:u.z+s*dz*amount};if(this.world?.terrain){if(this.canSeparate?.(u,next)??this.isAccessible(u.kind,next))Object.assign(u,next);}else Object.assign(u,this.project(u.kind,next));}
  }
  this.tickProjectiles(dt);this.checkResult();
 }
 checkResult(){
  const pending=this.projectiles.length||this.pendingShots.length||this.firePatches.length;if(pending&&this.time<180)return;
  const fighters=[0,1].map(team=>this.units.filter(u=>u.team===team&&u.hp>0&&statsFor(u).damage>0).length);
  if(!fighters[0]||!fighters[1])this.result=fighters[0]===fighters[1]?'draw':fighters[0]===0?'enemy':'player';
  if(!this.result&&this.time>2&&!this.units.some(a=>this.units.some(b=>canTarget(a,b,this))))this.result='stalemate';
  if(this.time>=180&&!this.result)this.result='timeout';
 }
}
