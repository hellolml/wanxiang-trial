import {shores,islandBeaches} from './archipelago-shores.js';
import {archipelagoRegion,sameArchipelagoRegion} from './archipelago-navigation.js';
import {statsFor} from './definitions.js';
import {transportLoad,transportUnload} from './tactical-systems.js';
import {CROSSINGS} from './strait-works.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const copy=p=>({x:p.x,z:p.z});
const point=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.z);
const idle=u=>u.hp>0&&!u.embarkedIn&&!u.buildRemaining&&!u.buildJobs?.length&&!u.deployJob&&!u.moduleJob&&
 !u.recycleJob&&!u.refit&&!u.reclaimJob&&!u.unloadJob;
const byId=(sim,id)=>sim.spatial?.byId.get(id)??sim.units.find(u=>u.id===id);
const first=u=>u?.orderQueue?.[0];
const code=p=>p.land.x+','+p.land.z;
const stations=new Map([...shores,...islandBeaches].map(p=>[code(p),p]));

function terminals(sim,origin,kind,sea){
 const region=archipelagoRegion(sim.world,origin,'ground');
 if(region<0)return [];
 return [...stations.values()].filter(p=>archipelagoRegion(sim.world,p.land,'ground')===region&&
  archipelagoRegion(sim.world,p.sea,'naval')===sea&&sim.isAccessible(kind,p.land)&&sim.isAccessible('landing_craft',p.sea));
}

// Use public coastline geometry only. The actual loading, unloading, obstacles,
// weight limits and carrier losses remain under the normal tactical rules.
function passage(sim,carrier,passenger,goal){
 const sea=archipelagoRegion(sim.world,carrier,'naval');
 if(sea<0)return;
 const from=terminals(sim,passenger,passenger.kind,sea),to=terminals(sim,goal,passenger.kind,sea);
 let best;
 const landSpeed=statsFor(passenger).speed,seaSpeed=statsFor(carrier).speed;
 for(const pier of from){
  const meeting=Math.max(distance(carrier,pier.sea)/seaSpeed,distance(passenger,pier.land)/landSpeed);
  for(const beach of to){
   if(pier===beach)continue;
   const seconds=meeting+distance(pier.sea,beach.sea)/seaSpeed+distance(goal,beach.land)/landSpeed;
   if(!best||seconds<best.seconds)best={pier,beach,seconds,meeting};
  }
 }
 return best;
}

export function canRideLandingCraft(sim,team,u){
 if(u.team!==team||!idle(u)||u.empUntil>sim.time||first(u)?.boarding)return false;
 const d=statsFor(u);
 return !d.structure&&d.mobility==='ground'&&d.speed>0&&!d.transportSlots&&!d.transportCapacity&&
  !d.mobileProduction&&!d.mobileFactory;
}

export function freeLandingCraft(sim,team,u){
 return u.team===team&&u.kind==='landing_craft'&&idle(u)&&!(u.empUntil>sim.time)&&
  !u.cargoIds?.length&&!u.goal&&!u.orderQueue?.length;
}

export function planSeaLift(sim,team,units,point,carrierId){
 const fail=reason=>({ok:false,reason});
 if(sim.mapId!=='four-continents')return fail('当前地图不支持自动海运');
 const remaining=units.filter(u=>canRideLandingCraft(sim,team,u)&&(point||first(u)?.bridgeWait&&first(u)?.point));
 if(!remaining.length)return fail('请选择未在作业的己方陆军，或等待通桥的部队');
 const carriers=sim.units.filter(u=>freeLandingCraft(sim,team,u)&&(!carrierId||carrierId===u.id));
 if(!carriers.length)return fail('需要一艘空闲且空舱的己方登陆艇');
 const groups=[];
 while(remaining.length&&carriers.length){
  const lead=remaining[0],goal=sim.project(lead.kind,point??first(lead).point);
  const best=carriers.map(ship=>({ship,trip:passage(sim,ship,lead,goal)})).filter(v=>v.trip)
   .sort((a,b)=>a.trip.seconds-b.trip.seconds||a.ship.id-b.ship.id)[0];
  if(!best){remaining.shift();continue;}
  const {ship,trip}=best,d=statsFor(ship),seats=[];
  let capacity=d.transportSlots??d.transportCapacity;
  for(const u of remaining){
   const weight=statsFor(u).cargoWeight??1;
   if(weight>capacity||weight>(d.transportMaxWeight??2))continue;
   if(!sameArchipelagoRegion(sim.world,u,trip.pier.land,'ground')||
      !sameArchipelagoRegion(sim.world,trip.beach.land,sim.project(u.kind,point??first(u).point),'ground'))continue;
   seats.push(u);capacity-=weight;
   if(!capacity)break;
  }
  if(!seats.length){remaining.shift();continue;}
  carriers.splice(carriers.indexOf(ship),1);
  for(const u of seats)remaining.splice(remaining.indexOf(u),1);
  groups.push({ship,trip,seats});
 }
 if(!groups.length)return fail('两岸之间没有合适的登船点，或所选单位超出载重');
 return {ok:true,groups};
}

function setCourse(u,target){
 u.goal=target?copy(target):null;u.route=null;u.routeKey=null;u.moving=false;u.hold=true;u.targetId=null;
}

export function embarkOrder(sim,group){
 const {ship,trip,seats}=group;
 const travel=Math.max(trip.meeting,...seats.map(u=>distance(u,trip.pier.land)/statsFor(u).speed));
 const ferry={pier:code(trip.pier),beach:code(trip.beach),ids:seats.map(u=>u.id),
  stage:'pickup',deadline:sim.time+Math.min(2400,travel*2+90)};
 ship.orderQueue=[{type:'move',point:copy(trip.pier.sea),ferry}];setCourse(ship,trip.pier.sea);
 for(const u of seats){
  first(u).boarding=ship.id;
  setCourse(u,trip.pier.land);
 }
}

function signal(sim,ship,status){
 sim.events.push({type:'seaLift',team:ship.team,source:ship.id,status,x:ship.x,z:ship.z});
}

function cancelBoarding(u,order){
 delete order.boarding;
 setCourse(u,null);
 // A cancelled bridge detour returns to its original wait. A standalone
 // ferry command is discarded, leaving later explicit orders untouched.
 if(!order.bridgeWait)u.orderQueue.shift();
}

export function tickBoarding(sim,u,order,dt){
 const ship=byId(sim,order.boarding),job=first(ship)?.ferry;
 if(!(ship?.hp>0)||ship.team!==u.team||job?.stage!=='pickup'||!job.ids.includes(u.id)){
  cancelBoarding(u,order);return;
 }
 const pier=stations.get(job.pier);
 if(distance(ship,pier.sea)<=1.5&&distance(ship,u)<=7){
  if(transportLoad(sim,ship.id,[u.id],u.team).ok){
   delete order.boarding;delete order.bridgeWait;setCourse(u,null);return;
  }
 }
 if(distance(u,pier.land)>1)sim.move(u,pier.land,dt,.5);
}

export function tickFerry(sim,ship,order,dt){
 const job=order.ferry,pier=stations.get(job.pier),beach=stations.get(job.beach);
 const pending=job.stage==='pickup'&&job.ids.some(id=>{
  if(ship.cargoIds?.includes(id))return false;
  const u=byId(sim,id);
  return u?.hp>0&&!u.embarkedIn&&first(u)?.boarding===ship.id;
 });
 const loaded=ship.cargoIds?.length>0;
 if(job.stage==='pickup'){
  if(pending&&sim.time<job.deadline){
   if(distance(ship,pier.sea)>1)sim.move(ship,pier.sea,dt,.35);
   return false;
  }
  if(!loaded){signal(sim,ship,'cancelled');return true;}
  job.stage='sailing';job.deadline=sim.time+Math.min(3000,150+3*distance(pier.sea,beach.sea)/statsFor(ship).speed);
  order.point=copy(beach.sea);setCourse(ship,beach.sea);signal(sim,ship,pending?'partial':'sailing');
 }
 if(!loaded){signal(sim,ship,'landed');return true;}
 if(sim.time>job.deadline){signal(sim,ship,'blocked');return true;}
 if(distance(ship,beach.sea)>1){
  sim.move(ship,beach.sea,dt,.35);return false;
 }
 if(job.stage!=='unloading'){
  job.stage='unloading';job.deadline=sim.time+30;setCourse(ship,null);
 }
 if(!ship.unloadJob&&!(job.retryAt>sim.time)){
  transportUnload(sim,ship.id,beach.land,ship.team);
  job.retryAt=sim.time+.75;
 }
 return false;
}

export function validateMarchOrder(state,u,order){
 const bad=()=>{throw new Error('存档行军或海运指令无效');};
 const {ferry,boarding,bridgeWait,pace}=order;
 if([ferry,boarding,bridgeWait,pace].every(v=>v===undefined))return;
 if(state.mapId!=='four-continents'||!['move','attackMove','patrol'].includes(order.type))bad();
 if(pace!==undefined&&(!Number.isFinite(pace)||pace<=0||pace>100))bad();
 if(bridgeWait!==undefined&&(!bridgeWait||!CROSSINGS.some(b=>b.id===bridgeWait.id)||!Number.isFinite(bridgeWait.since)||
    bridgeWait.since<0||bridgeWait.since>state.time||bridgeWait.stage!==undefined&&!point(bridgeWait.stage)))bad();
 if(boarding!==undefined&&(!Number.isSafeInteger(boarding)||boarding<=0||order.type==='patrol'||boarding===u.id))bad();
 if(ferry!==undefined){
  if(!ferry||boarding!==undefined||bridgeWait!==undefined||u.kind!=='landing_craft'||order.type!=='move'||
     !stations.has(ferry.pier)||!stations.has(ferry.beach)||ferry.pier===ferry.beach||
     !['pickup','sailing','unloading'].includes(ferry.stage)||!Array.isArray(ferry.ids)||!ferry.ids.length||
     ferry.ids.length>8||new Set(ferry.ids).size!==ferry.ids.length||ferry.ids.some(id=>!Number.isSafeInteger(id)||id<=0||id===u.id)||
     !Number.isFinite(ferry.deadline)||ferry.deadline<0||ferry.deadline>state.time+3001||
     ferry.retryAt!==undefined&&!Number.isFinite(ferry.retryAt))bad();
 }
}
