import {canSalvage,SALVAGE_RADIUS} from './reef-harbors.js';
import {issueWorks} from './strait-works.js';
import {areAllied} from './alliances.js';
import {buildableGround} from './maps.js';
import {sameArchipelagoRegion,usesArchipelagoRoutes} from './archipelago-navigation.js';
import {terrainElevation} from './terrain-elevation.js';
import * as definitions from './definitions.js';
import {nearby,entityDomain,jammerStrength,rebuildSpatial,updateVisibility,visibilityAt} from './visibility.js';
const {statsFor,ENTITIES}=definitions;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const active=u=>u&&u.hp>0&&!u.embarkedIn&&!(u.buildRemaining>0);
const ok=extra=>({ok:true,cost:0,...extra});
const bad=reason=>({ok:false,reason});
const owner=(sim,id,team)=>{const u=sim.spatial?.byId.get(id)??sim.units.find(v=>v.id===id);return u?.team===team&&active(u)?u:undefined;};
const hasFunds=(sim,team,cost)=>!sim.wallet||(sim.wallet[team]??0)>=cost;
const pay=(sim,team,cost)=>{if(sim.pay)sim.pay(team,cost);else if(sim.wallet)sim.wallet[team]-=cost;};
const event=(sim,e)=>sim.events.push(e);
const pos=(u,world)=>({x:u.x,y:(entityDomain(u)==='air'?(world?.terrain?6:3.05):.8)+terrainElevation(world,u,statsFor(u).mobility??'ground'),z:u.z});
export const TACTICAL_MODULES=definitions.MODULES??[];
export const TACTICAL_RESEARCH=Object.values(definitions.RESEARCH??{});

export function tacticalStatus(sim,type,payload={},team=0){
 return tacticalCommand(sim,type,payload,team,true);
}

export function initializeUnitResources(u,d=statsFor(u)){
 if(d.energy||d.repair){u.energy??=d.energy??100;u.energy=Math.min(u.energy,d.energy??100);}if(d.interceptRange){u.interceptEnergy??=d.interceptEnergy??100;u.interceptEnergy=Math.min(u.interceptEnergy,d.interceptEnergy??100);}
 if(d.shieldAura){u.shieldPool??=d.shieldPool??Math.max(160,d.hp*.3);u.shieldPool=Math.min(u.shieldPool,d.shieldPool??Math.max(160,d.hp*.3));}
 if(d.ammoCapacity||d.strategic||d.strategicOnly)u.ammo??=0;
 u.cargoIds??=[];u.modules??=[];
}
export function spendEnergy(u,amount,d=statsFor(u)){initializeUnitResources(u,d);if(!(amount>0))return true;if((u.energy??0)+1e-8<amount)return false;u.energy-=amount;return true;}
export function transportLoad(sim,carrierId,ids,team=0,preview=false){
 let carrier=owner(sim,carrierId,team);if(!carrier)return bad('请选择己方运输平台');if(carrier.recycleJob||carrier.refit||carrier.moduleJob||carrier.deployJob)return bad('运输平台正在整备');if(preview)carrier={...carrier,cargoIds:[...(carrier.cargoIds??[])]};const d=statsFor(carrier),slots=d.transportSlots??d.transportCapacity;if(!slots)return bad('此单位没有运输舱');initializeUnitResources(carrier);
 const passengers=(Array.isArray(ids)?ids:[]).map(id=>owner(sim,id,team));if(!passengers.length||passengers.some(u=>!u||u===carrier))return bad('请选择可装载的己方单位');
 if(new Set(ids).size!==ids.length)return bad('装载名单重复');if(carrier.cargoIds.length+passengers.length>slots)return bad('运输舱位不足');
 const domains=d.transportDomains??d.cargoDomains??['ground'],weight=sim.units.filter(u=>carrier.cargoIds.includes(u.id)).reduce((n,u)=>n+(statsFor(u).cargoWeight??1),0)+passengers.reduce((n,u)=>n+(statsFor(u).cargoWeight??1),0);
 if(weight>slots||passengers.some(u=>(statsFor(u).cargoWeight??1)>(d.transportMaxWeight??2)))return bad('超出运输载重');
 if(passengers.some(u=>{const p=statsFor(u);return p.structure||p.transportSlots||p.transportCapacity||p.mobileProduction||p.mobileFactory||u.recycleJob||u.refit||u.moduleJob||u.deployJob||!domains.includes(entityDomain(u));}))return bad('目标类型不能装入此运输舱');
 const boardingRange=entityDomain(carrier)==='sea'?7:3.5;if(passengers.some(u=>distance(u,carrier)>boardingRange))return bad('请先让运输平台靠近乘员');
 if(entityDomain(carrier)==='sea'&&sim.map==='frontier'&&!sim.world?.terrain&&carrier.z<-16.5)return bad('登陆艇必须靠岸装载');
 if(preview)return ok({cost:0,loaded:passengers.length});for(const u of passengers){u.embarkedIn=carrier.id;u.goal=null;u.hold=true;u.moving=false;u.buildJobs=[];u.task=null;carrier.cargoIds.push(u.id);u.x=carrier.x;u.z=carrier.z;event(sim,{type:'load',source:carrier.id,target:u.id});}rebuildSpatial(sim);return ok({loaded:passengers.length});
}
function unloadPoint(sim,carrier,u,point,reserved=[]){
 const base=point??carrier;for(let r=0;r<5;r++)for(let i=0;i<12;i++){const angle=i*Math.PI/6,p={x:base.x+Math.cos(angle)*(1.8+r*.9),z:base.z+Math.sin(angle)*(1.8+r*.9)};if(!sim.isAccessible(u.kind,p)||distance(p,carrier)>(entityDomain(carrier)==='sea'?8:6))continue;
  if(nearby(sim,p,(statsFor(u).radius??.65)+4).some(v=>v.hp>0&&!v.embarkedIn&&v.id!==carrier.id&&entityDomain(v)===entityDomain(u)&&distance(v,p)<(statsFor(v).radius+statsFor(u).radius)*1.05)||reserved.some(v=>distance(v,p)<1.6))continue;return p;}return null;
}
export function transportUnload(sim,carrierId,point,team=0,preview=false){
 const carrier=owner(sim,carrierId,team);if(!carrier)return bad('请选择己方运输平台');if(carrier.unloadJob)return bad('正在依次卸载');if(point&&(!Number.isFinite(point.x)||!Number.isFinite(point.z)))return bad('无效卸载位置');const cargo=sim.units.filter(u=>u.hp>0&&u.embarkedIn===carrier.id);if(!cargo.length)return bad('运输舱为空');
 if(entityDomain(carrier)==='sea'&&sim.map==='frontier'&&!sim.world?.terrain&&carrier.z<-16.5)return bad('登陆艇必须靠岸卸载');
 const spots=[];for(const u of cargo){const p=unloadPoint(sim,carrier,u,point,spots.map(v=>v.p));if(p)spots.push({u,p});}if(!spots.length)return bad('附近没有可通行的卸载位置');
 if(preview)return ok({cost:0,unloaded:spots.length});const d=statsFor(carrier),interval=d.unloadInterval??0;if(interval&&spots.length>1){carrier.unloadJob={entries:spots.slice(1).map(({u,p})=>({id:u.id,point:p})),remaining:interval,interval};releaseCargo(sim,carrier,spots[0].u,spots[0].p);}else for(const {u,p}of spots)releaseCargo(sim,carrier,u,p);rebuildSpatial(sim);return ok({unloaded:spots.length});
}
function releaseCargo(sim,carrier,u,p){const d=statsFor(carrier);Object.assign(u,p);delete u.embarkedIn;u.hold=true;if(d.unloadSmoke)u.smokeUntil=sim.time+d.unloadSmoke;if(d.decoyDuration)carrier.decoyUntil=sim.time+d.decoyDuration;carrier.cargoIds=(carrier.cargoIds??[]).filter(id=>id!==u.id);event(sim,{type:'unload',source:carrier.id,target:u.id,...p,smoke:d.unloadSmoke??0,decoy:d.decoyDuration??0});}
export function tacticalCommand(sim,type,payload={},team=0,preview=false){
 if(sim.result)return bad('战斗已经结束');let u=owner(sim,payload.id??payload.unitId??payload.carrierId,team);const d=u?statsFor(u):{};
 if(type==='transportLoad'||type==='load')return transportLoad(sim,u?.id,payload.ids??payload.unitIds,team,preview);
 if(type==='transportUnload'||type==='unload')return transportUnload(sim,u?.id,payload.point,team,preview);
 if(preview&&u)u={...u,modules:[...(u.modules??[])],cargoIds:[...(u.cargoIds??[])]};
 if(!u)return bad('请选择己方已完工单位');if(u.recycleJob&&type!=='recycle')return bad('单位正在回收，请先下达移动或驻守指令取消');initializeUnitResources(u);
 if(type==='bridgeCharge'||type==='bridgeService'||type==='clearPass')return issueWorks(sim,u,team,type,payload.siteId,preview);
 if(type==='deploy'){
  const kind=d.deploysTo??d.deployKind;if(!kind)return bad('此单位不能展开为基地');if(u.deployJob||u.refit||u.moduleJob)return bad('单位正在执行整备');
  if(!sim.isAccessible('tank',u))return bad('只能在陆地展开');if(sim.world?.terrain){const radius=ENTITIES[kind].radius;if(!buildableGround(sim.world,u,radius+.4))return bad('基地只能在完整陆地展开，不能占用桥面');const height=terrainElevation(sim.world,u,'ground');for(let i=0;i<8;i++){const angle=i*Math.PI/4;if(Math.abs(terrainElevation(sim.world,{x:u.x+Math.cos(angle)*radius,z:u.z+Math.sin(angle)*radius},'ground')-height)>.12)return bad('请驶离桥头坡道后展开基地');}}if(sim.units.some(b=>active(b)&&statsFor(b).structure&&distance(b,u)<statsFor(b).radius+ENTITIES[kind].radius+.7))return bad('展开区域被建筑占用');
  u.deployJob={kind,remaining:d.deployTime??8,total:d.deployTime??8};u.goal=null;u.hold=true;return ok();
 }
 if(type==='recycle'){
  if(d.structure)return bad('请选择需要回收的作战或后勤单位');
  if(u.recycleJob)return bad('单位已在回收中');
  if(u.refit||u.moduleJob||u.deployJob||u.upgrade||u.queue?.length||u.autoRefitTarget>u.level)return bad('请先完成或取消生产、改装与整备');
  if(u.cargoIds?.length||sim.units.some(v=>v.hp>0&&v.carrierId===u.id))return bad('请先卸下乘员并处理舰载单位');
  if(sim.time-(u.lastHitAt??-100)<3)return bad('单位刚受到攻击，请脱离交战后回收');
  const refund=Math.floor((d.cost??0)*.5*Math.max(0,Math.min(1,u.hp/d.hp)));
  if(preview)return ok({refund});u.recycleJob={total:5,remaining:5};u.goal=null;u.hold=true;u.buildJobs=[];u.reclaimJob=null;u.moving=false;return ok({refund});
 }
 if(type==='reclaim'){
  if(!d.builder&&!d.mineRate&&!d.repair)return bad('需要工程、维修或采集工具');if(u.refit||u.moduleJob||u.deployJob)return bad('单位正在执行整备');const target=sim.units.find(v=>v.id===(payload.targetId??payload.target));const wreck=(sim.wrecks??[]).find(v=>v.id===(payload.wreckId??payload.targetId));
  if(target?.hp>0){if(target.team!==team||target.id===u.id||target.kind==='hq')return bad('只能回收其他己方单位或非核心建筑');if(target.embarkedIn||target.recycleJob||target.refit||target.moduleJob||target.deployJob||target.queue?.length||target.cargoIds?.length||sim.units.some(v=>v.hp>0&&v.carrierId===target.id))return bad('目标需先完成整备、取消订单或卸下乘员');if(sim.time-(target.lastHitAt??-100)<3)return bad('目标受击中，不能回收');u.reclaimJob={targetId:target.id,total:Math.max(5,(statsFor(target).buildTime??10)*.65),remaining:Math.max(5,(statsFor(target).buildTime??10)*.65),value:Math.floor(statsFor(target).cost*.5)};}
  else if(wreck&&wreck.amount>0){
   if(wreck.salvage){
    if(visibilityAt(sim,team,wreck)!==2)return bad('没有可回收目标');
    if(!canSalvage(u))return bad('海上打捞需要渡工或归澜');
    if(u.buildJobs?.length)return bad('请先完成或取消施工');
    if(u.reclaimJob?.wreckId===wreck.id)return bad('正在打捞这处残骸');
    if(!sameArchipelagoRegion(sim.world,u,wreck,d.mobility))return bad('无法抵达这处残骸');
   }
   u.reclaimJob={wreckId:wreck.id,total:5,remaining:5,value:wreck.amount};
  }else return bad('没有可回收目标');
  u.goal=null;u.hold=true;return ok();
 }
 if(type==='reloadAmmo'){
  const cap=d.ammoCapacity??(d.strategic||d.strategicOnly?2:0);if(!cap)return bad('此单位不使用战略弹药');if(u.ammo>=cap||u.ammoJob)return bad('弹仓已满或正在装填');const cost=d.ammoCost??(d.strategicOnly?140:500);if(!hasFunds(sim,team,cost))return bad('资金不足');if(preview)return ok({cost});pay(sim,team,cost);u.ammoJob={remaining:d.reloadTime??12,total:d.reloadTime??12};return ok();
 }
 if(type==='strategicStrike'){
  if(!d.strategic&&!d.strategicRange)return bad('此单位不能发射战略导弹');const p=payload.point,bounds=sim.bounds??sim.world??sim;if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.z)||p.x<(bounds.minX??-40)||p.x>(bounds.maxX??40)||p.z<(bounds.minZ??-28)||p.z>(bounds.maxZ??28))return bad('无效打击坐标');if(distance(u,p)>(d.strategicRange??100))return bad('超出战略射程');if(u.ammo<1||u.strikeJob||u.cooldown>0)return bad('需要弹药并等待发射冷却');
  if(preview)return ok();u.ammo--;const delay=d.launchDelay??4;u.strikeJob={point:{...p},remaining:delay,total:delay};u.cooldown=d.period??25;event(sim,{type:'strategicWarning',source:u.id,team,x:p.x,z:p.z,radius:d.strategicBlast??7,until:sim.time+delay+distance(u,p)/12});return ok();
 }
 if(type==='scan'){
  if(!(u.kind==='hq'&&u.level>=2)&&!d.scanRadius)return bad('需要总部 T2 或扫描设备');if((u.scanReadyAt??0)>sim.time)return bad('扫描正在冷却');const p=payload.point??u,range=d.scanRange??45;if(!Number.isFinite(p.x)||!Number.isFinite(p.z)||distance(u,p)>range)return bad(`扫描目标超出 ${range} 米`);if(preview)return ok();
  const radius=d.scanRadius??13,duration=d.scanDuration??7;u.scanReadyAt=sim.time+(d.scanCooldown??35);sim.scans??=[];sim.scans.push({team,x:p.x,z:p.z,radius,until:sim.time+duration,sonar:!!d.sonarRange||u.kind==='hq'});event(sim,{type:'scan',source:u.id,x:p.x,z:p.z,radius,until:sim.time+duration});updateVisibility(sim);return ok();
 }
 if(type==='sonarBuoy'){
  if(!d.buoyDuration)return bad('需要三级声呐浮标组件');if((u.buoyReadyAt??0)>sim.time)return bad('声呐浮标正在冷却');if(preview)return ok();u.buoyReadyAt=sim.time+25;sim.sonarBuoys??=[];sim.sonarBuoys.push({team,x:u.x,z:u.z,radius:d.sonarRange*.75,until:sim.time+d.buoyDuration});event(sim,{type:'scan',source:u.id,x:u.x,z:u.z,radius:d.sonarRange*.75,until:sim.time+d.buoyDuration});return ok();
 }
 if(type==='emergencyShield'){
  if(u.kind!=='hq'||u.level<3)return bad('需要总部 T3');if((u.emergencyReadyAt??0)>sim.time)return bad('应急护盾正在冷却');if(preview)return ok();u.emergencyReadyAt=sim.time+(d.emergencyShieldCooldown??65);u.emergencyUntil=sim.time+(d.emergencyShieldDuration??8);u.emergencyPool=d.emergencyShield??d.emergencyShieldPool??700;u.emergencyRadius=d.emergencyShieldRadius??9;event(sim,{type:'shield',source:u.id,...pos(u,sim.world),radius:u.emergencyRadius,until:u.emergencyUntil});return ok();
 }
 if(type==='research'){
  const key=payload.researchId??payload.research,r=Object.hasOwn(definitions.RESEARCH??{},key)?definitions.RESEARCH[key]:null;if(u.kind!=='lab'||!r)return bad('请选择研究院与有效研究');if(u.level<(r.requiresLab??1))return bad('研究院等级不足');if(sim.research?.[team]?.includes(r.id)||sim.units.some(v=>v.team===team&&v.researchJob?.id===r.id))return bad('该研究已完成或正在研发');if(u.researchJob||u.upgrade)return bad('研究队列忙碌');if(!hasFunds(sim,team,r.cost))return bad('资金不足');if(preview)return ok({cost:r.cost});sim.research??={};sim.research[team]??=[];pay(sim,team,r.cost);u.researchJob={id:r.id,remaining:r.time,total:r.time};return ok();
 }
 if(type==='installModule'){
  const key=payload.moduleId??payload.module,m=Object.hasOwn(definitions.MODULE_BY_ID??{},key)?definitions.MODULE_BY_ID[key]:null;if(!m)return bad('未知模块');if(u.modules.includes(m.id)||u.moduleJob||u.refit||u.upgrade||u.deployJob)return bad('模块已装备或单位正在整备');if(u.modules.length>=2)return bad('每单位最多装备两个模块');if(u.level<(m.requiresLevel??1))return bad('单位改装等级不足');if((sim.tech?.(team,'lab')??3)<(m.requiresLab??1))return bad('研究院等级不足');if(m.requiresResearch&&!sim.research?.[team]?.includes(m.requiresResearch))return bad('请先完成对应研究');
  if(m.unitIds&&!m.unitIds.includes(u.kind)||m.categories&&!m.categories.includes(d.category)||m.structureIds&&!m.structureIds.includes(u.kind))return bad('此平台不兼容该模块');if(m.exclusiveGroup&&u.modules.some(id=>definitions.MODULE_BY_ID[id]?.exclusiveGroup===m.exclusiveGroup))return bad('与已装备的专精模块互斥');if(!hasFunds(sim,team,m.cost))return bad('资金不足');if(preview)return ok({cost:m.cost});pay(sim,team,m.cost);u.moduleJob={id:m.id,remaining:m.time??8,total:m.time??8,cost:m.cost,previousHold:u.hold,previousGoal:u.goal?{...u.goal}:null};u.goal=null;u.hold=true;return ok();
 }
 if(type==='removeModule'){const id=payload.moduleId??payload.module;if(!u.modules.includes(id))return bad('没有装备该模块');if(u.moduleJob||u.refit||u.upgrade||u.deployJob)return bad('单位正在整备');if(sim.time-(u.lastHitAt??-100)<3)return bad('脱战 3 秒后才能拆卸');u.moduleJob={id,remove:true,remaining:5,total:5,cost:0,previousHold:u.hold,previousGoal:u.goal?{...u.goal}:null};u.goal=null;u.hold=true;return ok();}
 if(type==='cancelModule'){if(!u.moduleJob)return bad('没有模块整备任务');const job=u.moduleJob,refund=Math.floor((job.cost??0)*job.remaining/job.total);if(preview)return ok({refund});if(sim.wallet)sim.wallet[team]+=refund;if(sim.spent)sim.spent[team]-=refund;u.goal=job.previousGoal;u.hold=job.previousHold;u.moduleJob=null;return ok({refund});}
 if(type==='interceptPriority'){if(!d.interceptRange)return bad('请选择激光拦截器');u.interceptPriority=payload.priority==='nearest'?'nearest':'value';return ok();}
 return bad('未知战术指令');
}

export function tickTactical(sim,dt){
 sim.wrecks??=[];sim.nextWreckId??=1;sim.research??={};sim.shieldProviders=[];sim.hasteProviders=[];sim.supportUnitCount=sim.units.length;
 // Embarked units are absent from spatial.byId. In a normal battle the
 // append-only roster already indexes them. A filtered or old roster can
 // be sparse or reordered, so verify the ID before using the slot.
 const passengerOrCarrier=id=>{
  const unit=sim.units[id-1];
  return unit?.id===id?unit:sim.units.find(v=>v.id===id);
 };
 for(let i=0;i<sim.nodes.length;i++){const n=sim.nodes[i];n.id??=`crystal-${i}`;n.amount??=1800;n.initialAmount??=n.amount;}
 for(const u of sim.units){
  if(u.hp<=0){if(!u.wreckRecorded){u.wreckRecorded=true;const d=statsFor(u);if(d.cost>0)sim.wrecks.push({id:`wreck-${sim.nextWreckId++}`,x:u.x,z:u.z,amount:Math.floor(d.cost*.25),kind:u.kind});for(const id of u.cargoIds??[]){const passenger=passengerOrCarrier(id);if(passenger?.hp>0&&passenger.embarkedIn===u.id){passenger.hp=0;event(sim,{type:'destroy',target:passenger.id,x:u.x,z:u.z,reason:'transportDestroyed'});}}}continue;}
  if(u.embarkedIn){const carrier=passengerOrCarrier(u.embarkedIn);if(carrier?.hp>0){u.x=carrier.x;u.z=carrier.z;}else{u.hp=0;event(sim,{type:'destroy',target:u.id,x:u.x,z:u.z,reason:'transportDestroyed'});}continue;}
  if(u.buildRemaining>0)continue;
  const d=statsFor(u),emp=u.empUntil>sim.time;
  initializeUnitResources(u,d);
  if(d.shieldAura||u.emergencyUntil>sim.time)sim.shieldProviders.push(u);if(d.hasteAura)sim.hasteProviders.push(u);
  if(u.unloadJob&&!emp){u.unloadJob.remaining-=dt;if(u.unloadJob.remaining<=0){const next=u.unloadJob.entries.shift(),cargo=sim.units.find(v=>v.id===next?.id&&v.hp>0&&v.embarkedIn===u.id);if(cargo){const point=unloadPoint(sim,u,cargo,next.point);if(point)releaseCargo(sim,u,cargo,point);}u.unloadJob.remaining=u.unloadJob.interval;if(!u.unloadJob.entries.length)u.unloadJob=null;}}
  if(d.energy||d.repair)u.energy=Math.min(d.energy??100,u.energy+(emp||sim.time-(u.lastRepairAt??-100)<2?0:(d.energyRegen??8))*dt);
  if(d.interceptRange)u.interceptEnergy=Math.min(d.interceptEnergy??100,u.interceptEnergy+(emp?0:(d.interceptRegen??10))*dt);
  if(d.shieldAura&&sim.time-(u.shieldPoolHitAt??-100)>=3&&!emp&&!(u.shieldDisabledUntil>sim.time))u.shieldPool=Math.min(d.shieldPool??Math.max(160,d.hp*.3),u.shieldPool+(d.shieldRegen??15)*dt);
  if(u.heatUntil<=sim.time)u.heatStacks=0;if(d.extinguish&&u.kind==='extractor')u.burnUntil=0;
  if(u.ammoJob&&!emp&&!u.upgrade){u.ammoJob.remaining-=dt;if(u.ammoJob.remaining<=0){u.ammo=Math.min(d.ammoCapacity??2,u.ammo+1);u.ammoJob=null;event(sim,{type:'ammoReady',source:u.id});}}
  if(u.researchJob&&!u.upgrade){u.researchJob.remaining-=dt;if(u.researchJob.remaining<=0){sim.research[u.team]??=[];sim.research[u.team].push(u.researchJob.id);event(sim,{type:'researchComplete',source:u.id,research:u.researchJob.id});u.researchJob=null;}}
  if(u.strikeJob&&!emp){u.strikeJob.remaining-=dt;if(u.strikeJob.remaining<=0){const p=u.strikeJob.point,profile=Object.freeze({...d,fx:'missile',strategic:true,range:d.strategicRange??100,damage:d.strategicDamage??650,blast:d.strategicBlast??7,projectileSpeed:12,targets:['ground','sea'],bonus:Object.freeze({}),burst:1});sim.launchShot({source:Object.freeze({id:u.id,kind:u.kind,team:u.team,level:u.level}),profile,targetId:null,to:{x:p.x,y:.8+terrainElevation(sim.world,p,'ground'),z:p.z},shot:0});u.strikeJob=null;}}
 }
 if(sim.wrecks.some(w=>!(w.amount>0)))sim.wrecks=sim.wrecks.filter(w=>w.amount>0);
 rebuildSpatial(sim);if(!sim.visibility||(sim.visibilityReadyAt??0)<=sim.time){updateVisibility(sim);sim.visibilityReadyAt=sim.time+.15;}
}

export function handleTacticalTask(sim,u,dt,d=statsFor(u)){
 if(u.embarkedIn||u.empUntil>sim.time||u.unloadJob)return true;
 if(u.recycleJob){
  if(sim.time-(u.lastHitAt??-100)<3){u.recycleJob=null;return true;}
  u.recycleJob.remaining=Math.max(0,u.recycleJob.remaining-dt);
  if(u.recycleJob.remaining===0){const value=Math.floor((d.cost??0)*.5*Math.max(0,Math.min(1,u.hp/d.hp)));sim.banked[u.team]=(sim.banked[u.team]??0)+value;u.recycleJob=null;u.hp=0;u.wreckRecorded=true;event(sim,{type:'recycled',source:u.id,team:u.team,value,...pos(u,sim.world)});}return true;
 }
 if(u.moduleJob){if(sim.time-(u.lastHitAt??-100)<3)return true;u.moduleJob.remaining-=dt;if(u.moduleJob.remaining<=0){const job=u.moduleJob,ratio=u.hp/d.hp;if(job.remove)u.modules=u.modules.filter(id=>id!==job.id);else u.modules.push(job.id);u.hp=statsFor(u).hp*ratio;u.goal=job.previousGoal;u.hold=job.previousHold;event(sim,{type:'moduleComplete',source:u.id,module:job.id,removed:!!job.remove});u.moduleJob=null;}return true;}
 if(u.deployJob){if(sim.time-(u.lastHitAt??-100)<3)return true;u.deployJob.remaining-=dt;if(u.deployJob.remaining<=0){const ratio=u.hp/d.hp;u.kind=u.deployJob.kind;u.hp=statsFor(u).hp*ratio;u.shield=0;u.queue??=[];u.buildJobs=[];u.deployJob=null;u.moving=false;u.goal=null;sim.invalidateNavigation?.();event(sim,{type:'deployed',source:u.id,kind:u.kind,...pos(u,sim.world)});}return true;}
 if(u.reclaimJob){
  const job=u.reclaimJob,target=job.wreckId?(sim.wrecks??[]).find(v=>v.id===job.wreckId&&v.amount>0):sim.units.find(v=>v.id===job.targetId&&v.hp>0);if(!target){u.reclaimJob=null;return true;}
  const range=target.salvage?SALVAGE_RADIUS:job.wreckId?2:(statsFor(target).radius??1)+2;if(distance(u,target)>range){sim.move(u,target,dt,range-.1);return true;}if(sim.time-(u.lastHitAt??-100)<3||!job.wreckId&&sim.time-(target.lastHitAt??-100)<3)return true;
  job.remaining-=dt;u.mining=true;event(sim,{type:'repair',fx:'reclaim',source:u.id,target:target.id,from:pos(u),to:pos(target)});
  if(job.remaining<=0){let value=job.value;if(job.wreckId){value=Math.min(value,target.amount);target.amount-=value;}else{if(target.team!==u.team||target.kind==='hq'||target.embarkedIn||target.recycleJob||target.refit||target.moduleJob||target.deployJob||target.queue?.length||target.cargoIds?.length||sim.units.some(v=>v.hp>0&&v.carrierId===target.id)){u.reclaimJob=null;return true;}if(!statsFor(target).structure)value=Math.floor(statsFor(target).cost*.5*Math.max(0,Math.min(1,target.hp/statsFor(target).hp)));target.hp=0;target.wreckRecorded=true;target.queue=[];sim.invalidateNavigation?.();event(sim,{type:'destroy',target:target.id,x:target.x,z:target.z,reason:'reclaimed'});}
   sim.banked[u.team]=(sim.banked[u.team]??0)+value;
   if(target.salvage)event(sim,{type:'salvaged',source:u.id,team:u.team,value,x:target.x,z:target.z});
   u.reclaimJob=null;}return true;
 }
 if(d.strategic||d.strategicRange||d.strategicOnly||d.strategicInterceptRange)return true;
 if(d.mineRate&&!u.goal&&!u.buildJobs?.length&&!u.refit){
  if(u.hold)return true;
  let target,best=Infinity;
  if(u.cargo<(d.capacity??90))for(const list of [sim.nodes,sim.wrecks??[]])for(const n of list){
   // Skip distant wrecks before exact distance and terrain checks. Equal
   // distances still use the same ID tie-break, including axial approaches.
   if(!(n.amount>0)||n.salvage||Math.abs(u.x-n.x)>best||Math.abs(u.z-n.z)>best)continue;
   const length=distance(u,n);
   if(length>best||length===best&&String(n.id).localeCompare(String(target.id))>=0)continue;
   if(!sim.isAccessible(u.kind,n)||usesArchipelagoRoutes(sim.world)&&!sameArchipelagoRegion(sim.world,u,n,d.mobility))continue;
   target=n;best=length;
  }
  if(u.cargo>=(d.capacity??90)||!target&&u.cargo>0){const base=sim.deliveryPoint?.(u.team)??sim.bases[u.team];if(distance(u,base)>1.001)sim.move(u,base,dt,1);else{sim.banked[u.team]=(sim.banked[u.team]??0)+u.cargo;u.cargo=0;event(sim,{type:'deposit',source:u.id});}return true;}
  if(!target)return true;if(distance(u,target)>1.001)sim.move(u,target,dt,1);else{const multiplier=(sim.wrecks??[]).includes(target)?d.salvageMultiplier??1:1,amount=Math.min(d.mineRate*dt,((d.capacity??90)-u.cargo)/multiplier,target.amount);u.cargo+=amount*multiplier;target.amount-=amount;u.mining=amount>0;}return true;
 }
 return false;
}

export function interceptProjectiles(sim,dt){
 const interceptors=sim.interceptors??sim.units.filter(u=>{const d=statsFor(u);return d.interceptRange||d.strategicInterceptRange;});
 for(const u of interceptors){if(!active(u)||u.empUntil>sim.time||u.upgrade||u.refit||u.moduleJob||u.deployJob)continue;const d=statsFor(u);initializeUnitResources(u,d);u.interceptCooldown=Math.max(0,(u.interceptCooldown??0)-dt);if(u.interceptCooldown>0)continue;
  const strategic=!!(d.strategicOnly||d.strategicInterceptRange),radius=d.strategicInterceptRange??d.interceptRange,targets=sim.projectiles.filter(p=>!p.dead&&!p.interceptionPending&&!p.profile.strategicCounter&&!areAllied(sim,p.source.team,u.team)&&!!p.profile.strategic===strategic&&distance(p,u)<=radius&&(strategic||(d.interceptTargets??['missile','arc','shell','plasma','dual']).includes(p.fx)));
  targets.sort((a,b)=>u.interceptPriority==='nearest'?distance(a,u)-distance(b,u)||a.id-b.id:(b.profile.damage*(1+(b.profile.blast??0)))-(a.profile.damage*(1+(a.profile.blast??0)))||a.id-b.id);const target=targets[0];if(!target)continue;
  if(strategic){if(u.ammo<1)continue;u.ammo--;const from=pos(u),id=sim.nextProjectileId++;target.interceptionPending=id;sim.projectiles.push({id,source:Object.freeze({id:u.id,kind:u.kind,team:u.team,level:u.level}),profile:Object.freeze({strategicCounter:true,targets:Object.freeze([]),damage:0}),targetProjectileId:target.id,fx:'missile',flight:'interceptor',from,...from,to:{x:target.x,y:target.y,z:target.z},speed:38,vx:0,vy:38,vz:0,age:0,ttl:6,lockDelay:d.launchDelay??.3,hitIds:new Set(),remainingHits:1,dead:false});event(sim,{type:'shot',source:u.id,projectile:id,fx:'missile',strategicCounter:true,from,to:{x:target.x,y:target.y,z:target.z}});}else{const cost=d.interceptCost??22;if(u.interceptEnergy<cost)continue;u.interceptEnergy-=cost;target.dead=true;event(sim,{type:'intercept',source:u.id,target:target.id,fx:'beam',from:pos(u),to:{x:target.x,y:target.y,z:target.z},strategic:false});}
  u.interceptCooldown=d.interceptPeriod??.35;
 }
}

export function absorbAreaShield(sim,target,incoming,source){
 const candidates=sim.supportUnitCount===sim.units.length&&sim.shieldProviders?sim.shieldProviders:nearby(sim,target,20),options=candidates.filter(u=>areAllied(sim,u.team,target.team)&&active(u)&&!(u.shieldDisabledUntil>sim.time)&&!(u.empUntil>sim.time)).map(u=>({u,d:statsFor(u)})).filter(({u,d})=>(d.shieldAura&&distance(u,target)<=d.shieldAura)||(u.emergencyUntil>sim.time&&distance(u,target)<=(u.emergencyRadius??9)));
 options.sort((a,b)=>(b.d.shieldReduction??.5)-(a.d.shieldReduction??.5)||a.u.id-b.u.id);const protector=options.find(({u})=>(u.emergencyUntil>sim.time?u.emergencyPool:u.shieldPool??Infinity)>0);if(!protector)return incoming;
 const {u,d}=protector;initializeUnitResources(u,d);const emergency=u.emergencyUntil>sim.time,key=emergency?'emergencyPool':'shieldPool',efficiency=source.shieldMultiplier??1,prevented=Math.min(incoming*(emergency?.8:d.shieldReduction??.5),(u[key]??0)/efficiency);u[key]-=prevented*efficiency;u.shieldPoolHitAt=sim.time;if(prevented>0)event(sim,{type:'shieldHit',source:u.id,target:target.id,amount:prevented,...pos(target)});return incoming-prevented;
}
