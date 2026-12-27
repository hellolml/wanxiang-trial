import {ENTITIES,statsFor,isFactory} from './definitions.js';
import {areAllied,canControl} from './alliances.js';
import {nearby,isVisibleTo,entityDomain} from './visibility.js';
import {spendEnergy} from './tactical-systems.js';
import {terrainElevation} from './terrain-elevation.js';
import {terrainLineClear,terrainPassable} from './maps.js';
import {planSeaLift,embarkOrder,tickFerry,tickBoarding} from './sea-lift.js';
import {beginBridgeWait,bridgeOnRoute,holdAtBridge} from './bridge-orders.js';
import {clearRoute} from './navigation.js';
import {archipelagoRegion,sameArchipelagoRegion,usesArchipelagoRoutes} from './archipelago-navigation.js';

export const ORDER_QUEUE_CAP=32;
export const PATROL_POINT_CAP=16;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const copyPoint=p=>({x:p.x,z:p.z});
export const validOrderPoint=p=>!!p&&Number.isFinite(p.x)&&Number.isFinite(p.z)&&Math.abs(p.x)<100000&&Math.abs(p.z)<100000;
const alive=u=>u&&u.hp>0&&!u.embarkedIn;
const armed=d=>(d.damage??0)>0||(d.weaponSlots??[]).some(s=>s.damage>0);
// Level and equipment changes produce a new immutable statsFor profile.
// Avoid copying all slot properties for every nearby unit every 50 ms.
const combatProfiles=new WeakMap();
function combatProfile(d){
 let profile=combatProfiles.get(d);
 if(profile)return profile;
 const ranges=Object.create(null);
 let maximum=0;
 for(const slot of d.weaponSlots?.length?d.weaponSlots:[null]){
  const w=slot?{...d,...slot}:d;
  maximum=Math.max(maximum,w.range??0);
  if(!(w.damage>0))continue;
  for(const type of w.targets??[]){
   const entry=ranges[type]??={range:0,minimum:Infinity};
   entry.range=Math.max(entry.range,w.range??0);
   entry.minimum=Math.min(entry.minimum,w.minRange??0);
  }
 }
 profile={ranges,maximum};combatProfiles.set(d,profile);return profile;
}
const canAttack=(sim,u,target)=>alive(target)&&!areAllied(sim,u.team,target.team)&&!!combatProfile(statsFor(u)).ranges[entityDomain(target)];
// An unengaged patrol has no target ID. Never scan the whole live and dead
// roster looking for an undefined ID. A real ID may belong to a new spawn.
const targetById=(sim,id)=>id==null?undefined:sim.spatial?.byId.get(id)??sim.units.find(v=>v.id===id);
const bad=reason=>({ok:false,reason});

function formationOffsets(units,shape,goal){
 const groups=new Map(),offsets=new Map();
 for(const u of units){const domain=entityDomain(u);if(!groups.has(domain))groups.set(domain,[]);groups.get(domain).push(u);}
 for(const group of groups.values()){
  const columns=Math.ceil(Math.sqrt(group.length)),rows=Math.ceil(group.length/columns),spacing=Math.max(1.8,...group.map(u=>(statsFor(u).radius??.65)*2+.4));
  if(shape&&shape!=='block'&&goal&&group.length>1){
   const center=group.reduce((p,u)=>({x:p.x+u.x/group.length,z:p.z+u.z/group.length}),{x:0,z:0});
   const heading=Math.atan2(goal.x-center.x,goal.z-center.z),dx=Math.sin(heading),dz=Math.cos(heading);
   const slots=group.map((u,i)=>{
    const n=i-(group.length-1)/2,wing=Math.ceil(i/2);
    if(shape==='line')return {cross:n,forward:0};
    if(shape==='column')return {cross:0,forward:-n};
    return {cross:i%2?-wing:wing,forward:-wing};
   });
   const avg=slots.reduce((p,s)=>({cross:p.cross+s.cross/group.length,forward:p.forward+s.forward/group.length}),{cross:0,forward:0});
   // Keep left/right ordering stable so adjacent vehicles need not swap lanes.
   const lateral=u=>(u.x-center.x)*dz-(u.z-center.z)*dx;
   const along=u=>(u.x-center.x)*dx+(u.z-center.z)*dz;
   group.sort((a,b)=>lateral(a)-lateral(b)||along(b)-along(a)||a.id-b.id);
   slots.sort((a,b)=>a.cross-b.cross||b.forward-a.forward);
   group.forEach((u,i)=>{
    const cross=(slots[i].cross-avg.cross)*spacing,forward=(slots[i].forward-avg.forward)*spacing;
    offsets.set(u.id,{x:cross*dz+forward*dx,z:-cross*dx+forward*dz});
   });
   continue;
  }
  group.forEach((u,i)=>{const row=Math.floor(i/columns),rowSize=Math.min(columns,group.length-row*columns);offsets.set(u.id,{x:(i%columns-(rowSize-1)/2)*spacing,z:(row-(rows-1)/2)*spacing});});
 }return offsets;
}
export function formationPoint(sim,u,point,offset,occupied,origin=u){
 const domain=entityDomain(u),radius=statsFor(u).radius??.65,desired={x:point.x+offset.x,z:point.z+offset.z},peers=occupied.filter(p=>p.domain===domain);
 let projected=sim.project(u.kind,desired);const center=projected;
 const free=p=>(!usesArchipelagoRoutes(sim.world)||sameArchipelagoRegion(sim.world,origin,p,statsFor(u).mobility))&&peers.every(v=>distance(p,v)>radius+v.radius+.15);
 if(usesArchipelagoRoutes(sim.world)&&!sameArchipelagoRegion(sim.world,origin,projected,statsFor(u).mobility))projected=sim.project(u.kind,point);
 if(!free(projected))search:for(let ring=1;ring<=24;ring++)for(let step=0;step<12;step++){const a=step*Math.PI/6,candidate=sim.project(u.kind,{x:center.x+Math.cos(a)*ring*1.8,z:center.z+Math.sin(a)*ring*1.8});if(free(candidate)){projected=candidate;break search;}}
 occupied.push({...projected,domain,radius});return projected;
}

/** The first queue entry is active; no separate unsaved command state exists. */
export function clearUnitOrders(u,{tasks=true}={}){
 u.orderQueue=[];u.goal=null;u.attackGoal=null;u.route=null;u.routeKey=null;u.targetId=null;u.retargetAt=0;u.hold=true;u.moving=false;u.charging=false;u.chargeTarget=null;
 if(tasks){u.buildJobs=[];u.reclaimJob=null;u.recycleJob=null;}
}

export function issueUnitOrder(sim,type,payload={},controller=0){
 if(sim.result||sim.eliminated?.includes(controller))return bad('玩家已被淘汰或对局结束');
 const ids=payload.ids??(payload.id===undefined?[]:[payload.id]);
 if(!Array.isArray(ids)||!ids.length||ids.length>120||new Set(ids).size!==ids.length||ids.some(id=>!Number.isSafeInteger(id)||id<=0))return bad('无效或重复单位名单');
 if(payload.append!==undefined&&typeof payload.append!=='boolean')return bad('追加指令须为布尔值');
 if(payload.formation!==undefined&&!['block','line','column','wedge'].includes(payload.formation))return bad('无效编队队形');
 if(['keepPace','waitForBridge'].some(k=>payload[k]!==undefined&&typeof payload[k]!=='boolean'))return bad('行军选项须为布尔值');
 const selected=ids.map(id=>sim.units.find(u=>u.id===id));
 if(selected.some(u=>!alive(u)||!canControl(sim,controller,u.team)))return bad('不能指挥此单位');
 if(type==='repair'&&selected.some(u=>!statsFor(u).repair))return bad('请选择有维修能力的单位');
 type=type==='order'?'move':type;const linked=type==='guard'||type==='follow'||type==='repair';
 if(!['move','attackMove','attack','patrol','guard','follow','repair'].includes(type))return bad('未知单位指令');
 let target,points;
 if(type==='move'||type==='attackMove'){if(!validOrderPoint(payload.point))return bad('指令缺少有效目标位置');}
 if(type==='patrol'){
  points=payload.points??(payload.point?[payload.point]:null);
  if(!Array.isArray(points)||!points.length||points.length>PATROL_POINT_CAP||points.some(p=>!validOrderPoint(p)))return bad(`巡逻需要 1—${PATROL_POINT_CAP} 个有效位置`);
 }
 if(type==='attack'||linked){
  if(!Number.isSafeInteger(payload.targetId)||payload.targetId<=0)return bad('无效目标单位');
  target=sim.units.find(u=>u.id===payload.targetId);
  if(!alive(target))return bad('目标已消失或进入运输舱');
  if(type==='attack'&&(areAllied(sim,controller,target.team)||!isVisibleTo(sim,controller,target)))return bad('请选择视野内的敌军目标');
  if(type==='repair'&&selected.some(u=>{const d=statsFor(u);return d.repairDomains&&!d.repairDomains.includes(entityDomain(target));}))return bad('此维修单位不能维修该类型目标');
  if(linked&&!areAllied(sim,controller,target.team))return bad('请选择己方或盟友跟随 / 护卫目标');
 }
 let eligible=selected.filter(u=>!u.refit&&!u.moduleJob&&!u.deployJob&&!u.buildRemaining&&(!ENTITIES[u.kind].structure||(type==='move'&&isFactory(statsFor(u))))&&(type!=='attack'||canAttack(sim,u,target))&&(!linked||u.id!==target.id));
 if(!eligible.length)return bad(type==='attack'?'所选部队没有能攻击该目标的武器':'没有可执行此指令的单位');
 const distant=new Map();
 if(usesArchipelagoRoutes(sim.world)&&(type==='move'||type==='attackMove'||type==='patrol')){
  const goals=points??[payload.point];
  eligible=eligible.filter(u=>ENTITIES[u.kind].structure||goals.every(p=>{
   const end=sim.project(u.kind,p);
   if(sameArchipelagoRegion(sim.world,u,end,statsFor(u).mobility))return true;
   if(payload.append&&u.orderQueue?.[0]?.boarding&&sameArchipelagoRegion(sim.world,u.orderQueue[0].point,end,'ground')){
    distant.set(u.id,end);return true;
   }
   if(type!=='patrol'&&payload.waitForBridge&&bridgeOnRoute(sim,u,end)){distant.set(u.id,end);return true;}
   return false;
  }));
  if(!eligible.length)return bad('目标与当前区域不连通，请改选路线、运输艇或两栖部队');
 }
 const mobile=eligible.filter(u=>!ENTITIES[u.kind].structure);
 if(payload.append&&mobile.some(u=>(u.orderQueue?.length??0)+(!u.orderQueue?.length&&u.goal?1:0)>=ORDER_QUEUE_CAP))return bad(`指令队列已满（${ORDER_QUEUE_CAP} 项）`);
 const march=usesArchipelagoRoutes(sim.world)&&(type==='move'||type==='attackMove');
 const offsets=formationOffsets(mobile,march&&payload.formation,payload.point),destinations=[],pace=new Map();
 if(march&&payload.keepPace)for(const u of mobile){
  const domain=entityDomain(u),speed=statsFor(u).speed;
  if(speed>0)pace.set(domain,Math.min(speed,pace.get(domain)??Infinity));
 }
 // Finish all validation before changing any selected unit.
 for(const u of eligible){
  if(ENTITIES[u.kind].structure){u.rally=sim.project(u.kind==='shipyard'?'patrol':u.kind==='airfield'?'interceptor':'tank',payload.point);continue;}
  const priorGoal=u.goal,priorAttack=u.attackGoal;
  if(!payload.append)clearUnitOrders(u);else{u.orderQueue??=[];if(!u.orderQueue.length&&priorGoal)u.orderQueue.push({type:'move',point:copyPoint(priorGoal)});else if(!u.orderQueue.length&&priorAttack)u.orderQueue.push({type:'attackMove',point:copyPoint(priorAttack)});}
  let order={type};
  if(type==='move'||type==='attackMove'){
   order.point=formationPoint(sim,u,payload.point,offsets.get(u.id),destinations[0]??(destinations[0]=[]),distant.get(u.id)??u);
   if(pace.has(entityDomain(u)))order.pace=pace.get(entityDomain(u));
  }
  if(type==='attack')Object.assign(order,{targetId:target.id,lastKnownPoint:copyPoint(target)});
  if(linked)order.targetId=target.id;
  if(type==='patrol'){
   order.points=points.map((p,i)=>formationPoint(sim,u,p,offsets.get(u.id),destinations[i]??(destinations[i]=[])));
   order.waypoint=0;order.direction=1;
  }
  u.orderQueue.push(order);u.attackGoal=null;u.hold=true;
  if(u.orderQueue.length===1&&!u.buildJobs?.length){
   u.goal=order.point?copyPoint(order.point):null;
   if(distant.has(u.id))beginBridgeWait(sim,u,order.point);
  }
 }
 return{ok:true,count:eligible.length,skipped:selected.length-eligible.length,append:!!payload.append};
}

export function issueSeaLift(sim,{ids,point,carrierId,attackMove=false},team){
 if(!ids.length||carrierId!==undefined&&(!Number.isSafeInteger(carrierId)||carrierId<=0)||
    point!==undefined&&!validOrderPoint(point)||typeof attackMove!=='boolean')return bad('海运参数无效');
 const selected=sim.units.filter(u=>ids.includes(u.id));
 const plan=planSeaLift(sim,team,selected,point,carrierId);
 if(!plan.ok)return plan;
 const passengers=plan.groups.flatMap(group=>group.seats),offsets=formationOffsets(passengers),occupied=[];
 for(const group of plan.groups){
  clearUnitOrders(group.ship);
  if(point)for(const u of group.seats){
   clearUnitOrders(u);
   const destination=formationPoint(sim,u,point,offsets.get(u.id),occupied,group.trip.beach.land);
   u.orderQueue=[{type:attackMove?'attackMove':'move',point:destination}];
  }
  embarkOrder(sim,group);
 }
 return {ok:true,count:passengers.length,skipped:ids.length-passengers.length,ships:plan.groups.length};
}

export function stopUnitOrders(sim,ids,controller=0){
 if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||ids.some(id=>!Number.isSafeInteger(id)))return bad('无效单位名单');
 const selected=ids.map(id=>sim.units.find(u=>u.id===id));if(selected.some(u=>!u||u.hp<=0||!canControl(sim,controller,u.team)))return bad('不能指挥此单位');
 for(const u of selected){clearUnitOrders(u);for(const job of [u.refit,u.moduleJob])if(job){job.previousGoal=null;job.previousHold=true;}}
 return{ok:true,count:selected.length};
}

export function skipBridgeWait(sim,ids,team){
 const waiting=sim.units.filter(u=>ids.includes(u.id)&&alive(u)&&canControl(sim,team,u.team)&&u.orderQueue?.[0]?.bridgeWait&&!u.orderQueue[0].boarding);
 if(!waiting.length)return bad('所选部队没有正在等待通桥的指令');
 for(const u of waiting)finish(u);
 return {ok:true,count:waiting.length};
}

function finish(u){u.orderQueue.shift();u.goal=null;u.route=null;u.routeKey=null;u.targetId=null;u.retargetAt=0;u.charging=false;u.chargeTarget=null;u.hold=true;}
function enemyNear(sim,u,center,range){
 const {ranges}=combatProfile(statsFor(u));
 let best,closest=Infinity;
 for(const v of nearby(sim,center,range,u.team)){
  if(!alive(v)||areAllied(sim,u.team,v.team)||!ranges[entityDomain(v)]||!isVisibleTo(sim,u.team,v))continue;
  const dist=distance(u,v);
  if(dist<closest||dist===closest&&v.id<best.id){best=v;closest=dist;}
 }
 return best;
}
function engage(sim,u,target,dt){
 const {range,minimum}=combatProfile(statsFor(u)).ranges[entityDomain(target)],d=distance(u,target);
 u.targetId=target.id;u.goal=null;
 if(d<minimum){const dx=u.x-target.x,dz=u.z-target.z,length=Math.hypot(dx,dz)||1;sim.move(u,{x:u.x+dx/length*3,z:u.z+dz/length*3},dt);}
 else if(d>range*.94)sim.move(u,target,dt,Math.max(.5,range*.88));
 sim.attack(u,target);
}
function engageNear(sim,u,order,dt,center=u,leash=null){
 const d=statsFor(u);if(!armed(d))return false;
 const radius=Math.max(d.vision??16,combatProfile(d).maximum),limit=leash??radius*1.5;
 let enemy=targetById(sim,order.combatTargetId);
 if(!canAttack(sim,u,enemy)||!isVisibleTo(sim,u.team,enemy)||distance(center,enemy)>limit)enemy=enemyNear(sim,u,center,radius);
 if(!enemy){if(order.combatTargetId!==undefined)delete order.combatTargetId;return false;}
 order.combatTargetId=enemy.id;engage(sim,u,enemy,dt);return true;
}
function supportGuard(sim,u,target,dt,d){
 if(!(d.builder||d.repair)||d.repairDomains&&!d.repairDomains.includes(entityDomain(target)))return false;
 const range=d.builder?(d.buildRange??ENTITIES[target.kind].radius+1.7):d.range??7;
 if(distance(u,target)>range)return false;
 if(target.buildRemaining>0&&d.builder){const workers=sim.constructionStatus(target).active||1;target.buildRemaining=Math.max(0,target.buildRemaining-dt*(d.buildRate??1)/Math.sqrt(workers));u.mining=true;}
 else if(target.hp<statsFor(target).hp||(d.extinguish&&target.burnUntil>sim.time)){
  if(d.repair&&!spendEnergy(u,(d.repairEnergy??4)*dt,d))return true;
  target.hp=Math.min(statsFor(target).hp,target.hp+dt*(d.repair??12*(d.buildRate??1)));
  if(d.extinguish){target.burnUntil=0;target.heatUntil=0;target.heatStacks=0;}u.lastRepairAt=sim.time;
 }else return false;
 u.heading=Math.atan2(target.x-u.x,target.z-u.z);
 if(u.repairCooldown===0){const position=v=>({x:v.x,y:terrainElevation(sim.world,v,statsFor(v).mobility??'ground'),z:v.z});sim.events.push({type:'repair',source:u.id,target:target.id,fx:target.buildRemaining>0?'build':'repair',from:position(u),to:position(target)});u.repairCooldown=.3;}
 return true;
}

// A pending request has no route yet. Only a completed, empty search
// indicates that newly placed structures have actually closed this order.
function reachedOrBlocked(sim,u,point,dt,stop){
 if(sim.move(u,point,dt,stop))return true;
 if(!usesArchipelagoRoutes(sim.world)||u.route?.length!==0||
    u.routeKey!=='isles:'+statsFor(u).mobility+':'+point.x+','+point.z)return false;
 if(beginBridgeWait(sim,u,point))return false;
 sim.events.push({type:'routeBlocked',source:u.id,team:u.team});
 finish(u);
 return null;
}

/** Called from BaseBattle.handleTask after paid tasks and queued construction. */
export function tickUnitOrders(sim,u,dt,d=statsFor(u)){
 if(!u.orderQueue?.length)return false;
 if(u.empUntil>sim.time)return true;
 for(let advance=0;advance<ORDER_QUEUE_CAP&&u.orderQueue.length;advance++){
  const order=u.orderQueue[0];u.hold=true;
  if(order.boarding){tickBoarding(sim,u,order,dt);return true;}
  if(order.ferry){if(tickFerry(sim,u,order,dt))finish(u);return true;}
  if(order.bridgeWait&&holdAtBridge(sim,u,order,dt)){
   if(!u.goal&&armed(d)){
    const enemy=enemyNear(sim,u,u,d.range??0);
    if(enemy){u.targetId=enemy.id;sim.attack(u,enemy);}
   }
   return true;
  }
  const marchDt=order.pace&&d.speed>0?dt*Math.min(1,order.pace/d.speed):dt;
  if(order.type==='move'){
   u.goal=copyPoint(order.point);
   const arrived=reachedOrBlocked(sim,u,order.point,marchDt,.45);
   if(arrived===false)return true;
   if(arrived)finish(u);
   continue;
  }
  if(order.type==='attackMove'||order.type==='patrol'){
   // Appended patrols anchor at the location where their turn actually starts.
   if(order.type==='patrol'&&order.points.length===1){order.points.unshift(copyPoint(u));order.waypoint=1;}
   order.leashOrigin??=copyPoint(u);
   if(engageNear(sim,u,order,dt,order.leashOrigin))return true;
   order.leashOrigin=copyPoint(u);
   const destination=order.type==='patrol'?order.points[order.waypoint]:order.point;u.goal=copyPoint(destination);
   const arrived=reachedOrBlocked(sim,u,destination,marchDt,.6);
   if(arrived===null)continue;
   if(!arrived)return true;
   if(order.type==='attackMove'){finish(u);continue;}
   if(order.waypoint===0&&order.direction===-1){if(u.orderQueue.length>1){finish(u);continue;}order.direction=1;}
   else if(order.waypoint===order.points.length-1)order.direction=-1;
   order.waypoint+=order.direction;u.route=null;return true;
  }
  if(order.type==='attack'){
   const target=targetById(sim,order.targetId);
   if(!canAttack(sim,u,target)){finish(u);continue;}
   if(isVisibleTo(sim,u.team,target)){order.lastKnownPoint=copyPoint(target);engage(sim,u,target,dt);return true;}
   // Losing sight stops omniscient pursuit; search only the last seen position.
   u.targetId=null;u.goal=order.lastKnownPoint?copyPoint(order.lastKnownPoint):null;
   if(!order.lastKnownPoint||sim.move(u,order.lastKnownPoint,dt,.6)){finish(u);continue;}return true;
  }
  if(order.type==='guard'||order.type==='follow'||order.type==='repair'){
   const target=targetById(sim,order.targetId);
   if(!alive(target)||!areAllied(sim,u.team,target.team)||target.id===u.id){finish(u);continue;}
   u.goal=null;const followRange=Math.max(3,(d.radius??.65)+(statsFor(target).radius??.65)+1.2);
   if(order.type==='follow'){
    // Following prioritizes staying with the ally. It never detours toward an
    // enemy or turns an engineer into an assigned repair/construction helper.
    u.targetId=null;if(distance(u,target)>followRange){sim.move(u,target,dt,followRange);return true;}
    if(armed(d)){const enemy=enemyNear(sim,u,u,combatProfile(d).maximum);if(enemy){u.targetId=enemy.id;sim.attack(u,enemy);}}
    return true;
   }
   if(order.type==='repair'){u.targetId=null;if(d.repairDomains&&!d.repairDomains.includes(entityDomain(target))){finish(u);continue;}const repairRange=d.builder?(d.buildRange??ENTITIES[target.kind].radius+1.7):d.range??7;if(distance(u,target)>repairRange)sim.move(u,target,dt,Math.max(1,repairRange-.2));else supportGuard(sim,u,target,dt,d);return true;}
   if(supportGuard(sim,u,target,dt,d))return true;
   if(distance(u,target)<Math.max(12,d.vision??16)&&engageNear(sim,u,order,dt,target,Math.max(12,d.vision??16)))return true;
   if(distance(u,target)>followRange)sim.move(u,target,dt,followRange);
   return true;
  }
  // Unknown historical/custom-save commands cannot wedge an entire army.
  finish(u);
 }
 return !!u.orderQueue.length;
}

const constructionReach=new WeakMap();
const terrainComponents=new WeakMap();
function terrainRegion(sim,kind){
 const world=sim.world;if(!world.terrain)return()=>0;
 if(usesArchipelagoRoutes(world))return p=>archipelagoRegion(world,p,ENTITIES[kind].mobility);
 let record=terrainComponents.get(world);if(!record||record.version!==world.topologyVersion){record={version:world.topologyVersion,modes:new Map()};terrainComponents.set(world,record);}
 const d=statsFor({kind,level:1}),clearance=sim.navigationClearance(kind),key=`${d.mobility}:${clearance}`;
 let regions=record.modes.get(key);
 if(!regions){
  regions=new Int32Array(world.cols*world.rows);regions.fill(-1);const valid=new Uint8Array(regions.length),queue=new Int32Array(regions.length);let component=0;
  for(let i=0;i<regions.length;i++)valid[i]=terrainPassable(world,{x:world.minX+(i%world.cols+.5)*world.cellSize,z:world.minZ+(Math.floor(i/world.cols)+.5)*world.cellSize},d.mobility,clearance)?1:0;
  for(let i=0;i<regions.length;i++){if(!valid[i]||regions[i]>=0)continue;let head=0,tail=1;queue[0]=i;regions[i]=component;
   while(head<tail){const at=queue[head++],col=at%world.cols;for(const next of [col?at-1:-1,col<world.cols-1?at+1:-1,at-world.cols,at+world.cols])if(next>=0&&next<regions.length&&valid[next]&&regions[next]<0){regions[next]=component;queue[tail++]=next;}}
   component++;
  }record.modes.set(key,regions);
 }
 return p=>{const x=Math.floor((p.x-world.minX)/world.cellSize),z=Math.floor((p.z-world.minZ)/world.cellSize);return x>=0&&x<world.cols&&z>=0&&z<world.rows?regions[z*world.cols+x]:-1;};
}
export function canReachConstruction(sim,builder,kind,point){
 return !!constructionPosition(sim,builder,kind,point);
}

// Preview, dispatch and arrival use the same reachable standing position.
export function constructionPosition(sim,builder,kind,point){
 if(!alive(builder)||!statsFor(builder).builder||builder.refit||builder.moduleJob||builder.deployJob)return null;
 const nav=sim.navigationObstacles(),key=`${builder.id}:${builder.kind}:${builder.level}:${builder.x},${builder.z}:${kind}:${point.x},${point.z}`;
 let cache=constructionReach.get(sim);if(!cache||cache.nav!==nav){cache={nav,results:new Map()};constructionReach.set(sim,cache);}if(cache.results.has(key))return cache.results.get(key);
 const d=statsFor(builder),reach=d.buildRange??ENTITIES[kind].radius+1.7,radius=Math.max(ENTITIES[kind].radius+.85,reach-.4),angle=Math.atan2(builder.z-point.z,builder.x-point.x),candidates=[],region=terrainRegion(sim,builder.kind),originRegion=region(builder);
 for(let i=0;i<12;i++){const a=angle+i*Math.PI/6,p={x:point.x+Math.cos(a)*radius,z:point.z+Math.sin(a)*radius};if(originRegion>=0&&region(p)===originRegion&&sim.isAccessible(builder.kind,p)&&nav.obstacles.every(o=>distance(p,o)>o.radius+.65))candidates.push(p);}
 let result=distance(builder,point)<=reach?copyPoint(builder):null;
 for(const p of candidates){if(result)break;if(clearRoute(builder,p,nav.obstacles)&&(!sim.world.terrain||terrainLineClear(sim.world,builder,p,d.mobility,sim.navigationClearance(builder.kind)))){result=p;break;}const path=sim.navigationRoute(builder,p,nav);if(path.length&&distance(path.at(-1),point)<=reach){result=p;break;}}
 if(cache.results.size>=256)cache.results.clear();cache.results.set(key,result);return result;
}
