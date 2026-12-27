import {areAllied} from './alliances.js';
import {statsFor} from './definitions.js';
import {hasStraits} from './reef-harbors.js';
import {CROSSINGS,CROSSING_RULES,ROCK_PASSES,isFieldEngineer,issueWorks} from './strait-works.js';
import {sameArchipelagoRegion} from './archipelago-navigation.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const friendly=(sim,team,p)=>p.owner!==null&&areAllied(sim,team,p.owner);
const mobile=u=>u.hp>0&&!u.embarkedIn&&statsFor(u).mobility==='ground';
const isArmy=u=>mobile(u)&&statsFor(u).damage>0;
const free=(sim,u)=>isFieldEngineer(u)&&u.hp>0&&!u.embarkedIn&&!u.buildRemaining&&
 !u.buildJobs?.length&&!u.refit&&!u.deployJob&&!u.moduleJob&&!u.reclaimJob&&!u.recycleJob&&
 !u.orderQueue?.[0]?.boarding&&!(u.empUntil>sim.time);

function bridgeThreat(sim,team,span,bank,visible,own){
 const along=u=>(u.x-span.x)*span.dx+(u.z-span.z)*span.dz;
 const across=u=>Math.abs((u.x-span.x)*span.dz-(u.z-span.z)*span.dx);
 const side=Math.sign(along(bank)),reach=distance(bank,span);
 // Count only actually observed attackers still beyond the gap after the fuse.
 const attackers=visible.filter(v=>isArmy(v)&&across(v)<65&&along(v)*side<-(statsFor(v).speed*CROSSING_RULES.warning+22)&&
  along(v)*side>-(reach+85));
 if(attackers.length<2)return false;
 const guard=own.filter(v=>isArmy(v)&&distance(v,bank)<80);
 if(guard.length>=attackers.length)return false;
 // Positions are shared by allies. Only inspect our own future orders.
 for(const u of sim.units){
  if(!areAllied(sim,team,u.team)||!mobile(u))continue;
  if(across(u)<27&&Math.abs(along(u))<reach-25)return false;
  if(u.team!==team){if(u.moving&&distance(u,bank)<110)return false;continue;}
  const goal=u.orderQueue?.[0]?.point??u.goal;
  if(goal&&along(u)*along(goal)<0&&Math.min(distance(bank,u),distance(bank,goal))<160)return false;
 }
 return true;
}

// Plan against public warnings and our own suspended orders. Teams pay the
// ordinary engineering price; arriving after the deadline does nothing.
export function commandEngineers(sim,team,own,hq,visible){
 const reserved=new Set();
 if(!hasStraits(sim)||!sim.crossings)return reserved;
 const engineers=own.filter(u=>free(sim,u));
 if(!engineers.length)return reserved;
 const r=CROSSING_RULES;
 function assign(site,spots,action,maxSeconds,{specialist=false}={}){
  let best;
  for(const spot of spots)for(const u of engineers){
   if(reserved.has(u.id)||specialist&&u.kind!=='engineer')continue;
   const d=statsFor(u),range=distance(u,spot),arrival=Math.max(0,range-r.radius+1)/d.speed;
   if(arrival>maxSeconds||arrival>0&&u.orderQueue?.length&&u.orderQueue[0].type!=='guard'&&
     (!u.orderQueue[0].point||distance(u.orderQueue[0].point,spot)>r.radius))continue;
   const target=sim.project(u.kind,spot);
   if(range>r.radius&&!sameArchipelagoRegion(sim.world,u,target,d.mobility))continue;
   if(!best||arrival<best.arrival||arrival===best.arrival&&range<best.range)best={u,range,arrival,target};
  }
  if(!best)return false;
  const {u,range,target}=best;
  if(range<=r.radius&&action){
   if(u.goal||u.moving||u.orderQueue?.length)sim.stop([u.id],team);
   if(!issueWorks(sim,u,team,action,site.id,false).ok)return false;
  }else if(range>r.radius&&(!u.goal||distance(u.goal,target)>2)){
   if(!sim.order([u.id],target,team).ok)return false;
  }
  reserved.add(u.id);return true;
 }
 const banks=span=>span.stations.map(id=>sim.frontlineSites.find(s=>s.id===id));
 for(const [i,state]of sim.crossings.entries()){
  if(state.phase!=='warning'||areAllied(sim,team,state.chargedBy))continue;
  const span=CROSSINGS[i],ends=banks(span);
  if(ends.some(p=>friendly(sim,team,p))||own.some(u=>mobile(u)&&distance(u,span)<500))
   assign(span,ends,'bridgeService',state.until-sim.time-.1);
 }
 for(const [i,state]of sim.crossings.entries()){
  if(state.phase!=='closed'||state.until-sim.time<=r.repairTime||sim.wallet[team]<r.repair)continue;
  const span=CROSSINGS[i],ends=banks(span);
  const waiting=own.filter(u=>u.orderQueue?.[0]?.bridgeWait?.id===state.id&&!u.orderQueue[0].boarding);
  if(!waiting.length||waiting.length===1&&sim.wallet[team]<r.repair+250)continue;
  const safe=ends.filter(bank=>!bridgeThreat(sim,team,span,bank,visible,own));
  assign(span,safe,'bridgeService',state.until-sim.time-r.repairTime-.5);
 }
 if(sim.wallet[team]>=r.charge+250)for(const [i,state]of sim.crossings.entries()){
  if(state.phase!=='open'||state.until>sim.time)continue;
  const span=CROSSINGS[i];
  for(const bank of banks(span)){
   if(!friendly(sim,team,bank)||bank.contested||!bridgeThreat(sim,team,span,bank,visible,own))continue;
   if(assign(span,[bank],'bridgeCharge',10))break;
  }
 }
 if(sim.time<145||sim.wallet[team]<r.passCharge+400||visible.some(v=>distance(v,hq)<70))return reserved;
 // Open the nearest home shortcut with a spare field engineer. Never take a
 // builder away from a construction queue or an amphibian away from a rig.
 const home=ROCK_PASSES.filter((p,i)=>sim.rockPasses?.[i]?.phase==='blocked'&&
   Math.sign(p.x)===Math.sign(hq.x)&&Math.sign(p.z)===Math.sign(hq.z))
   .sort((a,b)=>distance(a,hq)-distance(b,hq))[0];
 if(home)assign(home,home.blocks,'clearPass',sim.time>230?160:25,{specialist:true});
 // A technician stationed behind the held gate can reach a 12 s warning.
 if(engineers.filter(u=>u.kind==='engineer').length>=2){
  const post=sim.frontlineSites.slice(0,6).filter(p=>friendly(sim,team,p)&&!p.contested)
   .sort((a,b)=>distance(a,hq)-distance(b,hq))[0];
  if(post&&!own.some(u=>free(sim,u)&&distance(u,post)<12))assign(post,[post],null,130,{specialist:true});
  else if(post){
   const sentry=engineers.find(u=>distance(u,post)<12&&u.kind==='engineer');
   if(sentry)reserved.add(sentry.id);
  }
 }
 return reserved;
}
