import {shipyardSites} from './archipelago-shores.js';
import {REEF_HARBORS} from './reef-harbors.js';
import {isVisibleTo} from './visibility.js';
import {areAllied} from './alliances.js';
import {constructionPosition} from './orders.js';
import {ENTITIES,productionTime,statsFor} from './definitions.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const seconds=n=>Math.ceil(n)+' 秒';
function travel(sim,unit,goal){
 const path=sim.navigationRoute(unit,goal,sim.navigationObstacles());
 if(!path.length||distance(path.at(-1),goal)>1)return Infinity;
 let previous=unit,metres=0;
 for(const p of path){metres+=distance(previous,p);previous=p;}
 return metres/statsFor(unit).speed;
}

// Worker frames can include unseen structures for effects. Use the same
// information for the cursor, the list and the quote. A received worker view
// is replaced as a unit, so pointer motion can reuse its filtered roster.
const previews=new WeakMap();
function planningView(sim,team){
 if(sim.fogEnabled===false||sim.networkView&&!sim.workerView)return sim;
 const previous=previews.get(sim);
 if(previous?.team===team)return previous.view;
 const units=sim.units.filter(u=>areAllied(sim,team,u.team)||isVisibleTo(sim,team,u));
 const view=Object.assign(Object.create(sim),{units,navigationCache:null});
 if(sim.workerView)previews.set(sim,{team,view});
 return view;
}

export function portPlacement(sim,team,point){
 return planningView(sim,team).placement('shipyard',point,team);
}

// Price, placement and builder are checked again on the authoritative sim.
// No estimate advances the simulation or reserves a site.
export function portPlans(sim,team,home){
 if(!home||sim.mapId!=='four-continents')return [];
 sim=planningView(sim,team);
 const workers=sim.units.filter(u=>u.team===team&&u.hp>0&&!u.embarkedIn&&statsFor(u).builder);
 if(!workers.length)return [];
 const plans=[];
 for(const yard of shipyardSites(sim,team,home,{range:880,limit:Infinity})){
  if(!sim.placement('shipyard',yard,team).ok)continue;
  // Same priority as assignBuilder. The preview cannot predict future orders.
  workers.sort((a,b)=>a.buildJobs.length-b.buildJobs.length||distance(a,yard)-distance(b,yard)||a.id-b.id);
  let dest;
  const builder=workers.find(u=>(dest=constructionPosition(sim,u,'shipyard',yard)));
  if(!builder)continue;
  const walk=travel(sim,builder,dest);
  const start=sim.spawnPoint({...yard,team,kind:'shipyard'},'patrol');
  if(!start||!Number.isFinite(walk))continue;
  const launch=walk+ENTITIES.shipyard.buildTime/(statsFor(builder).buildRate??1)+productionTime(ENTITIES.patrol);
  const ship={...start,team,kind:'patrol',level:1};
  const [north,south]=REEF_HARBORS.map(p=>launch+travel(sim,ship,p));
  if(Number.isFinite(north)&&Number.isFinite(south))
   plans.push({yard,launch,north,south,best:Math.min(north,south),queued:builder.buildJobs.length>0});
 }
 return plans;
}

export function selectPort(plans,preference,rank=0){
 const key=['best','north','south'].includes(preference)?preference:'launch';
 if(!plans.length)return null;
 return [...plans].sort((a,b)=>a[key]-b[key]||a.launch-b.launch)[rank%plans.length];
}

export function portEstimate(plan,preference){
 if(!plan)return '暂无可用港址，可手动选址';
 const north=preference==='north'||preference!=='south'&&plan.north<=plan.south;
 return '约 '+seconds(plan.launch)+' 出艇 · '+seconds(north?plan.north:plan.south)+' 抵'+(north?'北礁':'南礁')+
  (plan.queued?'（另需等候施工）':'');
}
