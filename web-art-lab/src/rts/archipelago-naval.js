import {ENTITIES,statsFor} from './definitions.js';
import {areAllied} from './alliances.js';
import {entityDomain,visibilityAt} from './visibility.js';
import {sameArchipelagoRegion} from './archipelago-navigation.js';
import {shores,islandBeaches,nearestShore} from './archipelago-shores.js';
import {REEF_HARBORS,SALVAGE_GROUNDS,harborAt,hasStraits} from './reef-harbors.js';
import {tacticalCommand} from './tactical-systems.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const point=p=>({x:p.x,z:p.z});
const nearest=(list,p)=>list.reduce((a,b)=>!a||distance(b,p)<distance(a,p)?b:a,null);
const ready=u=>u.hp>0&&!u.embarkedIn&&!u.refit&&!u.reclaimJob&&!u.moduleJob&&!u.deployJob&&!u.recycleJob&&!u.buildRemaining;
const current=u=>u.orderQueue?.[0];
const canHit=(ship,contact)=>statsFor(ship).targets?.includes(entityDomain(contact));
const headingTo=(u,p)=>current(u)?.point&&distance(current(u).point,p)<12;
const owned=(sim,team,s)=>s?.owner!=null&&areAllied(sim,team,s.owner);
const chart=[...islandBeaches.slice(0,2),...shores];
export const landingZone=index=>chart[index];

// Use charted shores, allied ownership and the strategic AI's expiring memory.
// Neither a hidden enemy's current position nor an unexplored garrison is read.
export function landingRisk(intel,beach){
 let risk=0;
 for(const p of intel){
  const d=ENTITIES[p.kind];
  if(!(d.damage>0))continue;
  if(d.category==='naval'&&distance(p,beach.sea)<105)risk+=d.targets?.includes('sea')?2:1;
  else if(d.category!=='air'&&distance(p,beach.land)<115)risk+=d.structure?3:1;
 }
 return risk;
}

export function chooseLanding(sim,team,state,origin,avoid=-1){
 const candidates=[];
 for(let i=0;i<2;i++){
  const beach=chart[i],site=sim.frontlineSites?.[i+6];
  if(i===avoid||!site)continue;
  const support=owned(sim,team,site),risk=landingRisk(state.intel,beach);
  if(support&&!site.contested&&risk===0)continue;
  const enemy=!support&&visibilityAt(sim,team,site)===2&&site.owner!==null;
  const repeat=state.lastBeach===i?260:0;
  const priority=sim.straitVictory&&!sim.frontlineSites.some(s=>harborAt(s)&&owned(sim,team,s)&&!s.contested);
  const score=distance(origin,beach.sea)+risk*225+repeat-(support?1100:enemy?120:0)-(priority?850:0);
  candidates.push({score,beach:i});
 }
 // Once a coast is identified, infantry can land beside a known facility.
 // The aim is a COPY of a contact, never a reference into the enemy army.
 if(sim.time>=300){
  const targets=state.intel.filter(p=>['hq','shipyard','extractor','factory','airfield'].includes(p.kind)&&distance(origin,p)>230)
   .sort((a,b)=>Number(b.kind==='hq')-Number(a.kind==='hq')||b.lastSeen-a.lastSeen).slice(0,8);
  for(const contact of targets){
   const target=sim.project('tank',contact),value=contact.kind==='hq'?650:contact.kind==='shipyard'?380:100;
   for(let i=2;i<chart.length;i++){
    const beach=chart[i],walk=distance(beach.land,target);
    if(i===avoid||walk>425||distance(beach.sea,origin)<115||!sameArchipelagoRegion(sim.world,beach.land,target,'ground'))continue;
    const risk=landingRisk(state.intel,beach);
    const score=distance(origin,beach.sea)+walk*1.3+risk*200-value+(i===state.lastBeach?350:0);
    candidates.push({score,beach:i,objective:point(target)});
   }
  }
 }
 const best=candidates.sort((a,b)=>a.score-b.score||a.beach-b.beach)[0];
 if(!best)return null;
 return best.objective?{beach:best.beach,objective:best.objective}:{beach:best.beach};
}

export function defendLanding(sim,team,own,visible,reserved,state){
 const ports=own.filter(u=>u.kind==='shipyard'||u.kind==='hq');
 for(const site of sim.frontlineSites??[])if(harborAt(site)&&owned(sim,team,site))ports.push(harborAt(site));
 for(const carrier of visible.filter(p=>p.kind==='landing_craft')){
  const port=nearest(ports,carrier);
  if(!port||distance(port,carrier)>165)continue;
  const beach=harborAt(sim.frontlineSites?.find(s=>s.id===port.station))??null;
  const coast=beach?chart[REEF_HARBORS.indexOf(beach)]:nearestShore(carrier);
  const defenders=own.filter(u=>ready(u)&&statsFor(u).mobility==='ground'&&statsFor(u).targets?.includes('ground')&&
   !reserved.has(u.id)&&!state.retreating.includes(u.id)&&!current(u)?.bridgeWait&&distance(u,coast.land)<225&&
   sameArchipelagoRegion(sim.world,u,coast.land,'ground')).sort((a,b)=>Number(canHit(b,carrier))-Number(canHit(a,carrier))||
    distance(a,coast.land)-distance(b,coast.land)).slice(0,3);
  for(const u of defenders){
   reserved.add(u.id);
   if(canHit(u,carrier)&&distance(u,carrier)<=statsFor(u).range){
    if(current(u)?.targetId!==carrier.id)sim.attackTarget([u.id],carrier.id,team);
   }else if(!headingTo(u,coast.land)&&distance(u,coast.land)>5)sim.attackMove([u.id],coast.land,team);
  }
 }
}

function intercept(sim,team,ship,visible,state,escort){
 const range=statsFor(ship).range??0;
 const contacts=visible.filter(p=>canHit(ship,p)&&distance(ship,p)<=(escort?Math.max(50,range):210)&&
  (entityDomain(p)!=='ground'||distance(ship,p)<=range||p.kind==='shipyard'));
 const priority=p=>p.kind==='landing_craft'?0:p.kind==='submarine'?1:p.kind==='repair_ship'?2:3;
 const target=contacts.sort((a,b)=>priority(a)-priority(b)||distance(ship,a)-distance(ship,b))[0];
 if(target){
  if(current(ship)?.type==='attack'&&current(ship).targetId===target.id)return true;
  if(sim.attackTarget([ship.id],target.id,team).ok)return true;
 }
 if(escort)return false;
 const memory=nearest(state.intel.filter(p=>canHit(ship,p)&&(ENTITIES[p.kind].category==='naval'||p.kind==='shipyard')),ship);
 if(!memory||distance(ship,memory)>320)return false;
 if(!headingTo(ship,memory))sim.attackMove([ship.id],memory,team);
 return true;
}

function guard(sim,team,ship,ally){
 if(current(ship)?.type!=='guard'||current(ship).targetId!==ally.id)sim.guard([ship.id],ally.id,team);
}

export function commandFleet(sim,team,own,state,well,recovery,visible){
 const navy=own.filter(u=>ready(u)&&statsFor(u).mobility==='naval'&&statsFor(u).damage>0&&!state.retreating.includes(u.id));
 const boat=own.find(u=>u.kind==='landing_craft'&&u.id===state.landing?.carrier);
 const escort=recovery&&nearest(navy.filter(u=>u.kind==='patrol'),recovery);
 const shield=boat&&(nearest(navy.filter(u=>u.kind==='frigate'),boat)??
   (state.landing.sailing?nearest(navy.filter(u=>u.kind==='patrol'&&u!==escort),boat):null));
 const scout=navy.find(u=>u.kind==='patrol'&&u!==escort&&u!==shield);
 const uncharted=hasStraits(sim)&&scout?SALVAGE_GROUNDS.filter(p=>visibilityAt(sim,team,p)===0):[];
 for(const support of own.filter(u=>ready(u)&&u.kind==='repair_ship')){
  const wounded=own.filter(u=>ready(u)&&u.id!==support.id&&statsFor(u).mobility==='naval'&&u.hp<statsFor(u).hp);
  const vessel=nearest(wounded.filter(u=>state.retreating.includes(u.id)),support)??nearest(wounded,support)??nearest(navy,support)??boat;
  if(vessel)guard(sim,team,support,vessel);
 }
 for(const sonar of own.filter(u=>ready(u)&&u.kind==='sonar_boat')){
  const sub=nearest(state.intel.filter(p=>p.kind==='submarine'),sonar);
  const partner=nearest(navy.filter(u=>u.kind==='frigate'),sonar)??shield??nearest(navy,sonar);
  if(sub&&distance(sonar,sub)<160){
   if(!headingTo(sonar,sub))sim.order([sonar.id],sub,team);
   if(statsFor(sonar).buoyDuration&&distance(sonar,sub)<22)tacticalCommand(sim,'sonarBuoy',{id:sonar.id},team);
  }else if(partner)guard(sim,team,sonar,partner);
 }
 const enemyYard=state.intel.filter(p=>p.kind==='shipyard');
 const frontline=state.landing&&landingZone(state.landing.beach);
 for(const u of navy){
  const partner=u===shield?boat:u===escort?recovery:null;
  if(intercept(sim,team,u,visible,state,partner))continue;
  if(partner){guard(sim,team,u,partner);continue;}
  if(u.kind==='missile_ship'&&frontline&&state.landing.sailing){
   // Approach the actual drop zone to cover disembarkation.
   if(!headingTo(u,frontline.sea)&&distance(u,frontline.sea)>15)sim.attackMove([u.id],frontline.sea,team);
   continue;
  }
  if(u.kind==='submarine'&&enemyYard.length){
   const yard=nearest(enemyYard,u),p=nearestShore(yard).sea;
   if(!headingTo(u,p)&&distance(p,u)>10)sim.attackMove([u.id],p,team);
   continue;
  }
  if(current(u)&&current(u).type!=='guard'||u.goal&&!current(u))continue;
  if(u===scout&&uncharted.length){sim.attackMove([u.id],nearest(uncharted,u),team);continue;}
  if(u.kind==='missile_ship'&&well){sim.attackMove([u.id],well,team);continue;}
  const lane=u.id%2;
  if(hasStraits(sim))sim.patrol([u.id],[SALVAGE_GROUNDS[lane],chart[lane].sea,REEF_HARBORS[lane]],team);
  else sim.attackMove([u.id],chart[lane].sea,team);
 }
}
