import {ENTITIES,statsFor,isFactory} from './definitions.js';
import {areAllied,canControl} from './alliances.js';
import {nearby,isVisibleTo,entityDomain} from './visibility.js';
import {spendEnergy} from './tactical-systems.js';
import {terrainElevation} from './terrain-elevation.js';
import {terrainLineClear,terrainPassable} from './maps.js';
import {clearRoute} from './navigation.js';

export const ORDER_QUEUE_CAP=32;
export const PATROL_POINT_CAP=16;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const copyPoint=p=>({x:p.x,z:p.z});
export const validOrderPoint=p=>!!p&&Number.isFinite(p.x)&&Number.isFinite(p.z)&&Math.abs(p.x)<100000&&Math.abs(p.z)<100000;
const alive=u=>u&&u.hp>0&&!u.embarkedIn;
const armed=d=>(d.damage??0)>0||(d.weaponSlots??[]).some(s=>s.damage>0);
const weapons=d=>d.weaponSlots?.length?d.weaponSlots.map(s=>({...d,...s})): [d];
const canAttack=(sim,u,target)=>alive(target)&&!areAllied(sim,u.team,target.team)&&weapons(statsFor(u)).some(d=>d.damage>0&&d.targets?.includes(entityDomain(target)));
const targetById=(sim,id)=>sim.spatial?.byId.get(id)??sim.units.find(v=>v.id===id);
const bad=reason=>({ok:false,reason});

function formationOffsets(units){
 const groups=new Map(),offsets=new Map();
 for(const u of units){const domain=entityDomain(u);if(!groups.has(domain))groups.set(domain,[]);groups.get(domain).push(u);}
 for(const group of groups.values()){
  const columns=Math.ceil(Math.sqrt(group.length)),rows=Math.ceil(group.length/columns),spacing=Math.max(1.8,...group.map(u=>(statsFor(u).radius??.65)*2+.4));
  group.forEach((u,i)=>{const row=Math.floor(i/columns),rowSize=Math.min(columns,group.length-row*columns);offsets.set(u.id,{x:(i%columns-(rowSize-1)/2)*spacing,z:(row-(rows-1)/2)*spacing});});
 }return offsets;
}
function formationPoint(sim,u,point,offset,occupied){
 const domain=entityDomain(u),radius=statsFor(u).radius??.65,desired={x:point.x+offset.x,z:point.z+offset.z},peers=occupied.filter(p=>p.domain===domain);
 let projected=sim.project(u.kind,desired);const center=projected;
 const free=p=>peers.every(v=>distance(p,v)>radius+v.radius+.15);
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
 const eligible=selected.filter(u=>!u.refit&&!u.moduleJob&&!u.deployJob&&!u.buildRemaining&&(!ENTITIES[u.kind].structure||(type==='move'&&isFactory(statsFor(u))))&&(type!=='attack'||canAttack(sim,u,target))&&(!linked||u.id!==target.id));
 if(!eligible.length)return bad(type==='attack'?'所选部队没有能攻击该目标的武器':'没有可执行此指令的单位');
 const mobile=eligible.filter(u=>!ENTITIES[u.kind].structure);
 if(payload.append&&mobile.some(u=>(u.orderQueue?.length??0)+(!u.orderQueue?.length&&u.goal?1:0)>=ORDER_QUEUE_CAP))return bad(`指令队列已满（${ORDER_QUEUE_CAP} 项）`);
 const offsets=formationOffsets(mobile),destinations=[];
 // Finish all validation before changing any selected unit.
 for(const u of eligible){
  if(ENTITIES[u.kind].structure){u.rally=sim.project(u.kind==='shipyard'?'patrol':u.kind==='airfield'?'interceptor':'tank',payload.point);continue;}
  const priorGoal=u.goal,priorAttack=u.attackGoal;
  if(!payload.append)clearUnitOrders(u);else{u.orderQueue??=[];if(!u.orderQueue.length&&priorGoal)u.orderQueue.push({type:'move',point:copyPoint(priorGoal)});else if(!u.orderQueue.length&&priorAttack)u.orderQueue.push({type:'attackMove',point:copyPoint(priorAttack)});}
  let order={type};
  if(type==='move'||type==='attackMove')order.point=formationPoint(sim,u,payload.point,offsets.get(u.id),destinations[0]??(destinations[0]=[]));
  if(type==='attack')Object.assign(order,{targetId:target.id,lastKnownPoint:copyPoint(target)});
  if(linked)order.targetId=target.id;
  if(type==='patrol'){
   order.points=points.map((p,i)=>formationPoint(sim,u,p,offsets.get(u.id),destinations[i]??(destinations[i]=[])));
   order.waypoint=0;order.direction=1;
  }
  u.orderQueue.push(order);u.attackGoal=null;u.hold=true;
  if(u.orderQueue.length===1&&!u.buildJobs?.length)u.goal=order.point?copyPoint(order.point):null;
 }
 return{ok:true,count:eligible.length,skipped:selected.length-eligible.length,append:!!payload.append};
}

export function stopUnitOrders(sim,ids,controller=0){
 if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||ids.some(id=>!Number.isSafeInteger(id)))return bad('无效单位名单');
 const selected=ids.map(id=>sim.units.find(u=>u.id===id));if(selected.some(u=>!u||u.hp<=0||!canControl(sim,controller,u.team)))return bad('不能指挥此单位');
 for(const u of selected){clearUnitOrders(u);for(const job of [u.refit,u.moduleJob])if(job){job.previousGoal=null;job.previousHold=true;}}
 return{ok:true,count:selected.length};
}

function finish(u){u.orderQueue.shift();u.goal=null;u.route=null;u.routeKey=null;u.targetId=null;u.retargetAt=0;u.charging=false;u.chargeTarget=null;u.hold=true;}
function enemyNear(sim,u,center,range){return nearby(sim,center,range).filter(v=>canAttack(sim,u,v)&&isVisibleTo(sim,u.team,v)).sort((a,b)=>distance(u,a)-distance(u,b)||a.id-b.id)[0];}
function engage(sim,u,target,dt){
 const available=weapons(statsFor(u)).filter(w=>w.damage>0&&w.targets?.includes(entityDomain(target))),range=Math.max(0,...available.map(w=>w.range??0)),minimum=Math.min(...available.map(w=>w.minRange??0)),d=distance(u,target);
 u.targetId=target.id;u.goal=null;
 if(d<minimum){const dx=u.x-target.x,dz=u.z-target.z,length=Math.hypot(dx,dz)||1;sim.move(u,{x:u.x+dx/length*3,z:u.z+dz/length*3},dt);}
 else if(d>range*.94)sim.move(u,target,dt,Math.max(.5,range*.88));
 sim.attack(u,target);
}
function engageNear(sim,u,order,dt,center=u,leash=null){
 const d=statsFor(u);if(!armed(d))return false;
 const radius=Math.max(d.vision??16,...weapons(d).map(w=>w.range??0)),limit=leash??radius*1.5;
 let enemy=targetById(sim,order.combatTargetId);
 if(!canAttack(sim,u,enemy)||!isVisibleTo(sim,u.team,enemy)||distance(center,enemy)>limit)enemy=enemyNear(sim,u,center,radius);
 if(!enemy){delete order.combatTargetId;return false;}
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

/** Called from BaseBattle.handleTask after paid tasks and queued construction. */
export function tickUnitOrders(sim,u,dt,d=statsFor(u)){
 if(!u.orderQueue?.length)return false;
 if(u.empUntil>sim.time)return true;
 for(let advance=0;advance<ORDER_QUEUE_CAP&&u.orderQueue.length;advance++){
  const order=u.orderQueue[0];u.hold=true;
  if(order.type==='move'){
   u.goal=copyPoint(order.point);if(sim.move(u,order.point,dt,.45)){finish(u);continue;}return true;
  }
  if(order.type==='attackMove'||order.type==='patrol'){
   // Appended patrols anchor at the location where their turn actually starts.
   if(order.type==='patrol'&&order.points.length===1){order.points.unshift(copyPoint(u));order.waypoint=1;}
   order.leashOrigin??=copyPoint(u);
   if(engageNear(sim,u,order,dt,order.leashOrigin))return true;
   order.leashOrigin=copyPoint(u);
   const destination=order.type==='patrol'?order.points[order.waypoint]:order.point;u.goal=copyPoint(destination);
   if(!sim.move(u,destination,dt,.6))return true;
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
    if(armed(d)){const enemy=enemyNear(sim,u,u,Math.max(0,...weapons(d).map(w=>w.range??0)));if(enemy){u.targetId=enemy.id;sim.attack(u,enemy);}}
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
 if(!alive(builder)||!statsFor(builder).builder||builder.refit||builder.moduleJob||builder.deployJob)return false;
 const nav=sim.navigationObstacles(),key=`${builder.id}:${builder.kind}:${builder.level}:${builder.x},${builder.z}:${kind}:${point.x},${point.z}`;
 let cache=constructionReach.get(sim);if(!cache||cache.signature!==nav.signature){cache={signature:nav.signature,results:new Map()};constructionReach.set(sim,cache);}if(cache.results.has(key))return cache.results.get(key);
 const d=statsFor(builder),reach=d.buildRange??ENTITIES[kind].radius+1.7,radius=Math.max(ENTITIES[kind].radius+.85,reach-.4),angle=Math.atan2(builder.z-point.z,builder.x-point.x),candidates=[],region=terrainRegion(sim,builder.kind),originRegion=region(builder);
 for(let i=0;i<12;i++){const a=angle+i*Math.PI/6,p={x:point.x+Math.cos(a)*radius,z:point.z+Math.sin(a)*radius};if(originRegion>=0&&region(p)===originRegion&&sim.isAccessible(builder.kind,p)&&nav.obstacles.every(o=>distance(p,o)>o.radius+.65))candidates.push(p);}
 let result=distance(builder,point)<=reach;
 for(const p of candidates){if(result)break;if(clearRoute(builder,p,nav.obstacles)&&(!sim.world.terrain||terrainLineClear(sim.world,builder,p,d.mobility,sim.navigationClearance(builder.kind)))){result=true;break;}const path=sim.navigationRoute(builder,p,nav);if(path.length&&distance(path.at(-1),point)<=reach){result=true;break;}}
 if(cache.results.size>=256)cache.results.clear();cache.results.set(key,result);return result;
}
