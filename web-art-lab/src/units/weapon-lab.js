import {LEGACY_MAP_ID} from '../rts/maps.js';
import {BaseBattle} from '../rts/base-battle.js';
import {TrainingBattle,domain as unitDomain} from './combat.js';
import {BY_ID} from './catalog.js';
import {statsFor} from '../rts/definitions.js';
import {tacticalCommand} from '../rts/tactical-systems.js';
import {rebuildSpatial,updateVisibility} from '../rts/visibility.js';

// The laboratory uses the battle's authoritative projectiles, resource pools,
// orders and service tasks. Targets are the only actors with scripted motion.
export class WeaponLabBattle extends BaseBattle {
 constructor(config={}){super({ai:false,opening:'standard',mapId:LEGACY_MAP_ID});this.reset(config);}
 reset({kind='tank',level=1,targetMode='fixed',domain='ground'}={}){
  if(!Object.hasOwn(BY_ID,kind))throw new Error('未知武器实验平台');if(!['fixed','moving','shield'].includes(targetMode))throw new Error('未知靶场模式');if(!['ground','air','sea','submerged'].includes(domain))throw new Error('未知目标层');
  this.config={kind,level:Math.max(1,Math.min(3,Math.floor(level)||1)),targetMode,domain};this.isWeaponLab=true;this.ai=false;this.fogEnabled=false;this.units=[];this.time=0;this.result=null;this.events=[];this.projectiles=[];this.pendingShots=[];this.firePatches=[];this.wrecks=[];this.scans=[];this.sonarBuoys=[];this.nextId=1;this.nextProjectileId=1;this.nextPatchId=1;this.nextAttackId=1;this.nextWreckId=1;this.wallet=[50000,50000];this.spent=[0,0];this.earned=[0,0];this.banked=[0,0];this.research={0:['field_engineering','specialist_modules','experimental_systems'],1:[]};this.visibility=null;this.visibilityReadyAt=0;
  const d=statsFor({kind,level:this.config.level}),ownDomain=unitDomain(kind);this.map=ownDomain==='sea'||ownDomain==='submerged'||domain==='sea'||domain==='submerged'?'harbor':'field';
  // The lab has its own bounded demonstration stage. Never inherit a selected
  // RTS terrain grid: its centre could be a lake or cliff under a moving target.
  const harbor=this.map==='harbor';this.mapId=`lab-${this.map}`;this.world={minX:-20,maxX:20,minZ:-12,maxZ:12,coastZ:harbor?3.2:-11.5,waterMaxZ:harbor?1.9:-11.7};this.bounds=this.world;this.navigationCache=null;this.oil=[];this.spawnLocations=[{x:-16,z:harbor?7:0},{x:16,z:harbor?7:0}];
  const range=Math.max((d.minRange??0)+2,Math.min(17,(d.range??0)*.72||8)),ownZ=this.map==='harbor'?(ownDomain==='sea'||ownDomain==='submerged'?1:5):0;
  this.subject=this.spawn(kind,0,{x:-range/2,z:ownZ});this.subject.level=this.config.level;this.subject.hp=d.hp;this.subject.shield=d.shield??0;this.subjectId=this.subject.id;this.subject.hold=true;this.subject.stillFor=10;
  this.nodes=[{id:'lab-crystal',x:this.subject.x-1,z:ownZ,amount:900}];this.bases=[{x:this.subject.x+2,z:ownZ},{x:15,z:ownZ}];
  this.metrics={elapsed:0,damage:0,shieldDamage:0,shots:0,hits:0,kills:0,interceptions:0,repaired:0,resources:0,construction:0,produced:0};this.targetSpec={domain,targetMode,x:range/2,z:this.map==='harbor'?(domain==='sea'||domain==='submerged'?-3:5):0};this.labTargetIds=[];this.nextLabAction=1;this.respawnAt=null;
  if(d.repair&&!d.builder){const target=this.spawn(domain==='air'?'gunship':domain==='sea'?'patrol':domain==='submerged'?'submarine':'tank',0,{x:this.subject.x+3,z:ownZ});target.hp=statsFor(target).hp*.25;target.labFriendly=true;target.hold=true;this.labTargetIds.push(target.id);}
  else if(d.builder){const site=this.spawn('turret',0,{x:this.subject.x+4,z:this.map==='harbor'?5:0},{construction:true});site.labFriendly=true;this.subject.buildJobs=[site.id];this.subject.hold=false;this.labTargetIds.push(site.id);}
  else if(d.mineRate)this.subject.hold=false;
  else if(d.transportSlots){const z=this.map==='harbor'?4.6:ownZ,passenger=this.spawn('scout',0,{x:this.subject.x+.7,z});passenger.labFriendly=true;passenger.hold=true;this.labTargetIds.push(passenger.id);}
  else if(d.interceptRange&&!d.damage){const friend=this.spawn('tank',0,{x:this.subject.x+1,z:ownZ});friend.labFriendly=true;this.labTargetIds.push(friend.id);const enemy=this.spawn('artillery',1,{x:this.subject.x+20,z:ownZ});enemy.labLauncher=true;enemy.hold=true;this.labTargetIds.push(enemy.id);}
  else this.spawnTarget();
  if(d.repair&&d.damage>0&&!this.targetId)this.spawnTarget();
  if(d.mobileProduction||d.mobileFactory){for(const [facility,x,z]of [['hq',-17,8],['lab',-17,-1],['experimental',-12,8]]){const u=this.spawn(facility,0,{x,z});u.level=3;u.hp=statsFor(u).hp;u.labFixture=true;}this.enqueue(this.subject.id,d.droneKind??'scout',0);}
  rebuildSpatial(this);updateVisibility(this);return this;
 }
 project(kind,p){return TrainingBattle.prototype.project.call(this,kind,p);}
 spawnTarget(){const spec=this.targetSpec,kind=spec.domain==='air'?(spec.targetMode==='shield'?'heavy_interceptor':'gunship'):spec.domain==='sea'?'patrol':spec.domain==='submerged'?'submarine':spec.targetMode==='shield'?'shield_tank':'tank';const target=this.spawn(kind,1,this.project(kind,spec));target.labTarget=true;target.labOrigin={x:target.x,z:target.z};target.hold=true;if(spec.targetMode==='shield')target.shield=Math.max(target.shield,350);this.labTargetIds.push(target.id);this.targetId=target.id;return target;}
 checkResult(){}
 handleTask(u,dt){
  if(u.labTarget){if(this.config.targetMode==='moving'){const origin=u.labOrigin;this.move(u,{x:origin.x,z:origin.z+Math.sin(this.time*.8)*3.5},dt,.02);}return true;}
  if(u.labFixture||u.labFriendly)return true;
  return super.handleTask(u,dt);
 }
 action(type,payload={}){return tacticalCommand(this,type,{id:this.subjectId,...payload},0);}
 damage(source,target,value,options){const shield=target.shield??0,amount=super.damage(source,target,value,options);if(this.metrics&&source.team===0&&target.team!==0){this.metrics.damage+=amount;this.metrics.shieldDamage+=Math.max(0,shield-(target.shield??0));if(target.hp===0&&amount>0)this.metrics.kills++;}return amount;}
 weaponHit(source,target,profile,scale=1){const amount=super.weaponHit(source,target,profile,scale);if(this.metrics&&source.id===this.subjectId)this.metrics.hits++;return amount;}
 tick(dt){
  if(!Number.isFinite(dt)||dt<=0)return;const before=new Map(this.units.filter(u=>u.labFriendly).map(u=>[u.id,{hp:u.hp,build:u.buildRemaining??0}])),count=this.units.length;super.tick(dt);this.result=null;this.metrics.elapsed=this.time;
  for(const e of this.events){if(e.type==='shot'&&e.source===this.subjectId)this.metrics.shots++;if(e.type==='intercept'&&e.source===this.subjectId)this.metrics.interceptions++;}
  for(const u of this.units){const previous=before.get(u.id);if(previous){this.metrics.repaired+=Math.max(0,u.hp-previous.hp);this.metrics.construction+=Math.max(0,previous.build-(u.buildRemaining??0));}}
  this.metrics.resources=this.banked[0];this.metrics.produced+=Math.max(0,this.units.length-count);const d=statsFor(this.subject);
  if(this.subject.hp>0&&this.time>=this.nextLabAction){
   this.nextLabAction=this.time+5;
   if(d.transportSlots){if(this.subject.cargoIds?.length)this.action('transportUnload');else{const passenger=this.units.find(u=>u.labFriendly&&u.hp>0&&!u.embarkedIn);if(passenger)this.action('transportLoad',{ids:[passenger.id]});}}
   if(d.deploysTo)this.action('deploy');if(d.scanRadius)this.action('scan',{point:this.targetSpec});if(d.buoyDuration)this.action('sonarBuoy');
  }
  const target=this.units.find(u=>u.id===this.targetId);if(target?.hp<=0&&this.respawnAt===null)this.respawnAt=this.time+.8;if(this.respawnAt!==null&&this.time>=this.respawnAt){this.spawnTarget();this.respawnAt=null;}
  if(this.units.length>60){this.units=this.units.filter(u=>u.hp>0||u.id===this.subjectId);this.labTargetIds=this.labTargetIds.filter(id=>this.units.some(u=>u.id===id));}
 }
 get report(){return {...this.metrics,dps:this.metrics.elapsed>0?this.metrics.damage/this.metrics.elapsed:0,subjectId:this.subjectId,targetId:this.targetId??null,kind:this.config.kind,level:this.config.level};}
}
export const WeaponLab=WeaponLabBattle;
