// Map-specific objectives use only the team's own forces, charted terrain,
// explored deposits and contacts supplied by strategic-ai's visibility gate.
import {ENTITIES,REFITS,UNIT_CAP,statsFor} from './definitions.js';
import {areAllied} from './alliances.js';
import {visibilityAt} from './visibility.js';
import {sameArchipelagoRegion} from './archipelago-navigation.js';
import {commandEngineers} from './archipelago-engineering.js';
import {chooseLanding,commandFleet,defendLanding,landingRisk,landingZone} from './archipelago-naval.js';
import {nearestShore} from './archipelago-shores.js';
import {FRONTLINE_RULES} from './frontline-sites.js';
import {harborAt,hasStraits} from './reef-harbors.js';
import {transportLoad,transportUnload,tacticalCommand} from './tactical-systems.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const nearest=(list,p)=>list.reduce((a,b)=>!a||distance(b,p)<distance(a,p)?b:a,null);
const idle=u=>!u.goal&&!u.orderQueue?.length&&!u.buildJobs?.length;
const ready=u=>!u.reclaimJob&&!u.recycleJob&&!u.refit&&!u.embarkedIn&&!u.deployJob&&!u.moduleJob&&!u.buildRemaining;
const movingTo=(u,p)=>u.orderQueue?.[0]?.point&&distance(u.orderQueue[0].point,p)<6;
const point=p=>({x:p.x,z:p.z});
const center={x:0,z:0};

// Reserve enough of the opening income for a working economy and a dock.
// Return the normal roster when the navy and reconnaissance needs are met.
export function archipelagoProduction(sim,factory,count,threat,options){
 if(factory.kind==='factory'){
  if(!count('miner')&&sim.time<400)return ['miner'];
  if(count('scout')<2)return ['scout'];
  if(factory.level===1&&count('tank')+count('antiair')>=(sim.time<120?3:5)&&threat.armor<3)return [];
 }
 if(factory.kind==='airfield'){
  if(factory.level>1&&!count('recon_drone'))return ['recon_drone'];
  if(factory.level>1&&sim.time>420){
   if(threat.air>1&&count('interceptor')<2)return ['interceptor'];
   if(count('bomber')<4)return ['bomber'];
  }
  if(factory.level===1&&count('light_gunship')>=2)return [];
 }
 if(factory.kind==='shipyard'){
  if(!count('patrol'))return ['patrol'];
  if(!count('landing_craft'))return ['landing_craft'];
  if(factory.level===1)return count('patrol')<2?['patrol']:[];
  if(!count('amphibious_builder'))return ['amphibious_builder'];
  if(!count('frigate'))return ['frigate'];
  if(threat.submarines&&!count('sonar_boat'))return ['sonar_boat'];
  if(hasStraits(sim)&&!count('repair_ship'))return ['repair_ship'];
  if(options.reduce((n,k)=>n+count(k),0)>=9)return [];
  // A low treasury must not fill every production slot with the cheapest
  // ship. One recovery vessel is sufficient for these two finite wrecks.
  if(hasStraits(sim))return options.filter(k=>k!=='repair_ship');
 }
 return options;
}

// A pair of closely spaced oil pads is worth an overflight. Use only the
// coordinates printed on the resource map. Never consult spawn slots, pad
// ownership or the positions of units hidden by the fog.
function oilSurvey(sim,team,hq,drone,assigned){
 const options=[];
 for(const [i,a] of sim.oil.entries()){
  if(a.contested||distance(a,hq)<80)continue;
  for(let j=i+1;j<sim.oil.length;j++){
   const b=sim.oil[j];
   if(b.contested||distance(a,b)>60)continue;
   const p={x:(a.x+b.x)/2,z:(a.z+b.z)/2};
   if(assigned.some(q=>distance(q,p)<30)||distance(drone,p)<45)continue;
   const fog=visibilityAt(sim,team,p);
   if(fog<2)options.push({...p,fog});
  }
 }
 return nearest(options.filter(p=>!p.fog),drone)??nearest(options,drone);
}

// Two scouts take different jobs. The first reveals the closest expansion,
// then both continue across their assigned crossings instead of turning back
// after a fixed number of seconds on the road.
function survey(sim,team,own,hq,state,gates){
 const scouts=own.filter(u=>ready(u)&&(u.kind==='scout'||u.kind==='recon_drone')&&!state.retreating.includes(u.id));
 const fields=sim.oil.filter(o=>o.tier==='expansion');
 const first=nearest(fields,hq),assigned=[];
 const homeGates=gates.filter(s=>Math.sign(s.x)===Math.sign(hq.x)&&Math.sign(s.z)===Math.sign(hq.z))
  .sort((a,b)=>distance(a,hq)-distance(b,hq));
 for(const [i,u] of scouts.entries()){
  if(!idle(u)){
   if(u.kind==='recon_drone'&&u.orderQueue?.[0]?.point)assigned.push(u.orderQueue[0].point);
   continue;
  }
  const gate=homeGates[i%homeGates.length];
  const across=gate&&gates[gates.indexOf(gate)^1];
  const choices=fields.filter(o=>visibilityAt(sim,team,o)===0&&
    (u.kind==='recon_drone'||sameArchipelagoRegion(sim.world,u,o,'ground')));
  let p;
  if(i===0&&first&&!visibilityAt(sim,team,first))p=first;
  else if(u.kind==='recon_drone')p=oilSurvey(sim,team,hq,u,assigned)??nearest(choices,center);
  else if(across&&!visibilityAt(sim,team,across))p=across;
  else p=nearest(choices,u);
  if(!p)p=gates.length?gates[state.searchCursor++%gates.length]:nearest(fields,u);
  if(!p)continue;
  if(u.kind==='recon_drone')assigned.push(p);
  state.scouts[u.id]={point:point(p),at:sim.time};
  sim.attackMove([u.id],p,team);
 }
 for(const id of Object.keys(state.scouts))if(!scouts.some(u=>u.id===Number(id)))delete state.scouts[id];
}

function marineConstruction(sim,team,own,state,reserved){
 const builder=own.find(u=>u.kind==='amphibious_builder'&&ready(u)&&!reserved.has(u.id));
 if(!builder||builder.buildJobs.length)return null;
 const allies=sim.units.filter(v=>v.hp>0&&v.kind==='extractor'&&areAllied(sim,team,v.team));
 const wells=sim.oil.filter(o=>o.contested&&(state.buildRetry['well:'+o.id]??0)<=sim.time&&
  !allies.some(v=>distance(v,o)<3)&&!state.intel.some(v=>v.kind==='extractor'&&distance(v,o)<3));
 const well=nearest(wells.filter(p=>p.offshore),builder)??nearest(wells,builder);
 if(!well)return null;
 if(visibilityAt(sim,team,well)===2&&sim.wallet[team]>=ENTITIES.extractor.cost){
  if(sim.build('extractor',well,team).ok)return well;
  // A visible obstruction should not hold the builder here indefinitely.
  state.buildRetry['well:'+well.id]=sim.time+45;
  return null;
 }
 if(idle(builder)&&distance(builder,well)>8){
  const a=Math.atan2(builder.z-well.z,builder.x-well.x);
  sim.order([builder.id],{x:well.x+Math.cos(a)*4,z:well.z+Math.sin(a)*4},team);
 }
 return well;
}

// Disembarkation ends the crossing, not the occupation. Protect only the
// soldiers who actually landed. Retreat orders always take priority.
function holdBeach(sim,team,own,state,reserved){
 const hold=state.beachhead;
 if(!hold)return;
 const site=hold.objective??sim.frontlineSites?.find(s=>s.id==='strait-'+(6+hold.beach));
 if(!site||sim.time>=hold.until||site.owner!=null&&areAllied(sim,team,site.owner)&&!site.contested){
  delete state.beachhead;return;
 }
 const squad=own.filter(u=>hold.ids.includes(u.id)&&ready(u)&&!state.retreating.includes(u.id));
 if(!squad.length){delete state.beachhead;return;}
 hold.ids=squad.map(u=>u.id);
 for(const u of squad){
  reserved.add(u.id);
  if(idle(u)&&distance(u,site)>FRONTLINE_RULES.radius)sim.attackMove([u.id],site,team);
 }
}

function finishLanding(sim,team,own,state,reserved){
 const job=state.landing,beach=landingZone(job.beach);
 const relay=job.objective??sim.frontlineSites?.find(s=>s.id==='strait-'+(6+job.beach));
 const ids=own.filter(u=>job.ids.includes(u.id)&&ready(u)&&!state.retreating.includes(u.id)&&
  distance(u,beach.land)<60).map(u=>u.id);
 if(relay&&ids.length&&sim.attackMove(ids,relay,team).ok){
  state.beachhead={beach:job.beach,ids,until:sim.time+40,...(job.objective?{objective:point(job.objective)}:{})};
  for(const id of ids)reserved.add(id);
 }
 state.lastBeach=job.beach;delete state.landing;state.nextLanding=sim.time+90;
}

function landing(sim,team,own,state){
 const craft=own.find(u=>u.kind==='landing_craft'&&ready(u));
 const reserved=new Set();
 holdBeach(sim,team,own,state,reserved);
 const yard=own.find(u=>u.kind==='shipyard');
 // The carrier can sink between unloading and the next AI decision.
 // Orders for soldiers already ashore survive even that short window.
 if(state.landing?.sailing&&state.landing.carrier!==craft?.id){
  finishLanding(sim,team,own,state,reserved);
  return reserved;
 }
 if(!craft)delete state.landing;
 if(!state.landing&&yard&&sim.time>=(state.nextLanding??0)){
  const pier=nearestShore(yard),plan=chooseLanding(sim,team,state,pier.sea);
  if(!plan){state.nextLanding=sim.time+24;return reserved;}
  const squad=own.filter(u=>['tank','antiair'].includes(u.kind)&&ready(u)&&!state.retreating.includes(u.id)&&!u.orderQueue?.[0]?.bridgeWait&&!reserved.has(u.id)&&
   sameArchipelagoRegion(sim.world,u,pier.land,'ground'))
   .sort((a,b)=>distance(a,pier.land)-distance(b,pier.land)).slice(0,2);
  if(!squad.length)return reserved;
  // March while the yard is under construction. Waiting until the launch
  // would send the nearest tanks back from a distant bridge.
  if(!craft){
   for(const u of squad){
    reserved.add(u.id);
    if(!movingTo(u,pier.land)&&distance(u,pier.land)>2)sim.order([u.id],pier.land,team);
   }
   return reserved;
  }
  state.landing={carrier:craft.id,ids:squad.map(u=>u.id),pier:point(yard),...plan,started:sim.time,sailing:false};
 }
 const job=state.landing;
 if(!job||job.carrier!==craft.id){delete state.landing;return reserved;}
 const pier=nearestShore(job.pier);
 let beach=landingZone(job.beach);
 if(job.sailing&&!job.rerouted&&!job.returning&&distance(craft,beach.sea)>115&&landingRisk(state.intel,beach)>=4){
  const alternate=chooseLanding(sim,team,state,craft,job.beach);
  if(alternate&&landingRisk(state.intel,landingZone(alternate.beach))<landingRisk(state.intel,beach)-1){
   delete job.objective;Object.assign(job,alternate,{rerouted:true});beach=landingZone(job.beach);
  }
 }
 const passengers=own.filter(u=>job.ids.includes(u.id)&&(u.embarkedIn===craft.id||!state.retreating.includes(u.id)));
 for(const u of passengers)reserved.add(u.id);
 const cargo=()=>passengers.filter(u=>u.embarkedIn===craft.id);
 if(!job.sailing){
  if(!movingTo(craft,pier.sea)&&distance(craft,pier.sea)>1)sim.order([craft.id],pier.sea,team);
  for(const u of passengers){
   if(!ready(u))continue;
   if(distance(u,craft)<=7&&distance(craft,pier.sea)<2){
    sim.stop([u.id],team);
    transportLoad(sim,craft.id,[u.id],team);
   }else if(!movingTo(u,pier.land)&&distance(u,pier.land)>1)sim.order([u.id],pier.land,team);
  }
  if(cargo().length&&(cargo().length===passengers.length||sim.time-job.started>140)){
   job.sailing=true;job.sailedAt=sim.time;
  }
  else if(!passengers.length||sim.time-job.started>215){delete state.landing;state.nextLanding=sim.time+30;}
 }
 if(job.sailing){
  if(!cargo().length){
   finishLanding(sim,team,own,state,reserved);
  }else{
   if(!job.returning&&(sim.time-(job.sailedAt??job.started)>1250||sim.time-job.blockedAt>30))job.returning=true;
   const target=job.returning?pier:beach;
   if(distance(craft,target.sea)>1){
    if(!movingTo(craft,target.sea))sim.order([craft.id],target.sea,team);
   }else if(!craft.unloadJob&&!transportUnload(sim,craft.id,target.land,team).ok)job.blockedAt??=sim.time;
  }
 }
 return reserved;
}

// Chart positions are public. The presence and value of a wreck are only
// consulted in current vision. Send a patrol ahead of the recovery vessel.
function salvage(sim,team,own,state){
 if(!hasStraits(sim))return null;
 const tender=own.find(u=>u.kind==='repair_ship'&&!state.retreating.includes(u.id));
 if(tender?.reclaimJob)return tender;
 const visible=(sim.wrecks??[]).filter(w=>w.salvage&&w.amount>0&&visibilityAt(sim,team,w)===2);
 if(tender&&ready(tender)&&visible.length){
  const wreck=nearest(visible,tender);
  if(tacticalCommand(sim,'reclaim',{id:tender.id,wreckId:wreck.id},team).ok){
   tender.orderQueue=[];tender.attackGoal=null;tender.route=null;tender.targetId=null;
   return tender;
  }
 }
 return null;
}

// Field repair crews move with different columns. A ferry, a retreat or
// a terrain break makes an old escort assignment ineligible.
function supportColumns(sim,team,own,ground,reserved){
 const columns=ground.filter(u=>u.orderQueue?.length);
 for(const u of own){
  if(reserved.has(u.id)||!ready(u)||u.buildJobs?.length||!['engineer','repair_mech'].includes(u.kind))continue;
  const current=u.orderQueue?.[0];
  if(current&&current.type!=='guard')continue;
  const available=columns.filter(v=>sameArchipelagoRegion(sim.world,u,v,'ground'));
  const lead=available.find(v=>v.id===current?.targetId)??nearest(available,u);
  if(!lead)continue;
  if(lead.id!==current?.targetId)sim.guard([u.id],lead.id,team);
  columns.splice(columns.indexOf(lead),1);
 }
}

// Surplus funds are useful at the population cap. Only refit idle units at
// home, through the paid service queue. Keep funds for replacing production.
function equipReserves(sim,team,own,hq){
 if(sim.time<=600||sim.wallet[team]<1800||sim.tech(team,'lab')<1)return;
 const limit=sim.aiDifficulty==='easy'?2:3;
 const priorities=['bomber','gunship','rocket','artillery','heavy_tank'];
 const available=own.filter(u=>priorities.includes(u.kind)&&u.level<limit&&ready(u)&&idle(u)&&distance(u,hq)<65);
 available.sort((a,b)=>priorities.indexOf(a.kind)-priorities.indexOf(b.kind)||b.level-a.level);
 const used=new Map();
 for(const u of own)if(u.refit)used.set(u.refit.facilityId,(used.get(u.refit.facilityId)??0)+1);
 for(const u of available){
  if(sim.wallet[team]<1500+REFITS[u.kind].cost[u.level-1])continue;
  const facility=nearest(sim.serviceFacilities(u),u);
  if(!facility||facility.upgrade||(used.get(facility.id)??0)>=facility.level)continue;
  if(sim.refitUnit(u.id,team).ok)used.set(facility.id,(used.get(facility.id)??0)+1);
 }
}

// Form one flight at the airfield. Equal-speed bombers travel together and
// keep their escort via standard guard orders, including across a save.
function airRaid(sim,team,hq,planes,objective,state,config){
 const staged=new Set();
 if(sim.time<=420)return staged;
 const wing=planes.filter(u=>u.kind==='bomber'&&idle(u)&&distance(u,hq)<60);
 if(!wing.length)return staged;
 const target=objective&&ENTITIES[objective.kind].structure?objective:null;
 if(!target||wing.length<3||sim.time<state.nextRaid){
  // Let a depleted wing rejoin routine patrols if no replacements can be
  // built. It may otherwise wait forever when the player cap is reached.
  if(sim.time<state.nextRaid+config.raidInterval||sim.time<600||sim.population(team)<UNIT_CAP)
   for(const u of wing)staged.add(u.id);
  return staged;
 }
 // Fly to the last known location, without a live lock through the fog.
 // The strike below can switch to a direct attack only on reacquisition.
 const group=wing.slice(0,4);
 if(!sim.order(group.map(u=>u.id),target,team).ok)return staged;
 for(const kind of ['interceptor','gunship']){
  const escorts=planes.filter(u=>u.kind===kind&&u.orderQueue?.[0]?.type!=='attack'&&distance(u,hq)<140)
   .sort((a,b)=>distance(a,hq)-distance(b,hq)).slice(0,2);
  for(const [i,u] of escorts.entries())sim.guard([u.id],group[i].id,team);
 }
 state.nextRaid=sim.time+config.raidInterval;
 state.mode='attack';sim.wave++;
 return staged;
}

// Keep paid construction and logistics independent of combat retargeting.
// The existing attack timer, difficulty, repair and fog rules still apply.
// Contest several reachable gates without dispatching a new column to the
// same point every decision. Only allied control and visible threats count.
function contestGates(sim,team,gates,ground,available,reserved){
 const targets=gates.filter(s=>s.owner===null||!areAllied(sim,team,s.owner)||s.contested);
 for(const gate of targets){
  const enRoute=ground.filter(u=>movingTo(u,gate));
  for(const u of enRoute)reserved.add(u);
 }
 // Two orders per decision keep path planning bounded in large alliances.
 for(let i=0;i<2&&available.length;i++){
  const unit=available.shift();
  const choices=targets.filter(g=>sameArchipelagoRegion(sim.world,unit,g,'ground'));
  const score=g=>{
   const friendly=g.owner!==null&&areAllied(sim,team,g.owner);
   const assigned=ground.filter(u=>movingTo(u,g)||distance(u,g)<=FRONTLINE_RULES.radius).length;
   return distance(unit,g)+assigned*700-(friendly?750:0);
  };
  const target=choices.sort((a,b)=>score(a)-score(b))[0];
  if(target&&sim.attackMove([unit.id],target,team).ok)reserved.add(unit);
 }
}

export function commandArchipelago(sim,team,own,hq,state,config,visible){
 const gates=(sim.frontlineSites??[]).filter(s=>!harborAt(s));
 survey(sim,team,own,hq,state,gates);
 const engineers=commandEngineers(sim,team,own,hq,visible);
 const well=marineConstruction(sim,team,own,state,engineers);
 const reserved=landing(sim,team,own,state);
 defendLanding(sim,team,own,visible,reserved,state);
 commandFleet(sim,team,own,state,well,salvage(sim,team,own,state),visible);
 if(!visible.some(v=>distance(v,hq)<65))equipReserves(sim,team,own,hq);
 const fighters=own.filter(u=>ready(u)&&statsFor(u).damage>0&&!ENTITIES[u.kind].structure&&
  u.kind!=='scout'&&ENTITIES[u.kind].category!=='naval'&&!state.retreating.includes(u.id)&&!reserved.has(u.id)&&!u.orderQueue?.[0]?.bridgeWait);
 const planes=fighters.filter(u=>ENTITIES[u.kind].category==='air');
 const ground=fighters.filter(u=>ENTITIES[u.kind].category!=='air');
 const danger=nearest(visible.filter(u=>statsFor(u).damage>0&&distance(u,hq)<55),hq);
 if(danger){
  const defenders=fighters.filter(u=>distance(u,hq)<240&&!movingTo(u,danger));
  if(defenders.length)sim.attackMove(defenders.map(u=>u.id),danger,team);
  state.mode='defend';return;
 }
 const owned=s=>visibilityAt(sim,team,s)===2&&s.owner!==null&&areAllied(sim,team,s.owner);
 const target=nearest(gates.filter(s=>!owned(s)),hq);
 const sentries=new Set();
 for(const gate of gates){
  const guard=ground.find(u=>idle(u)&&(sim.straitVictory?distance(u,gate)<=FRONTLINE_RULES.radius:distance(u,gate)<9));
  if(guard)sentries.add(guard);
 }
 const idleArmy=ground.filter(u=>idle(u)&&!sentries.has(u));
 if(sim.straitVictory){
  contestGates(sim,team,gates,ground,idleArmy,sentries);
  if(sentries.size)state.mode='frontline';
 }else if(target&&idleArmy.length){
  const force=idleArmy.splice(0,Math.min(2,idleArmy.length));
  sim.attackMove(force.map(u=>u.id),target,team);
  state.mode='frontline';
 }
 const known=state.intel.filter(u=>!['naval','air'].includes(ENTITIES[u.kind].category));
 const priority=contacts=>nearest(contacts.filter(p=>p.kind==='hq'),hq)??
  nearest(contacts.filter(p=>ENTITIES[p.kind].structure),hq)??nearest(contacts,hq);
 const objective=priority(known.filter(p=>sameArchipelagoRegion(sim.world,hq,p,'ground')));
 const airTarget=priority(known);
 // Close to a confirmed headquarters, concentrate fire instead of chasing
 // every passing scout. Direct attacks still require current vision.
 const exposed=visible.filter(u=>u.kind==='hq');
 for(const enemy of exposed){
  const strike=fighters.filter(u=>distance(u,enemy)<55&&statsFor(u).targets?.includes('ground')&&
   u.orderQueue?.[0]?.targetId!==enemy.id);
  if(strike.length)sim.attackTarget(strike.map(u=>u.id),enemy.id,team);
 }
 if(sim.time>=config.attackAt&&sim.time>=state.nextAttack&&objective&&fighters.length>=config.armySize){
  const force=ground.filter(u=>{
   const order=u.orderQueue?.[0];
   if(sentries.has(u)||order?.type==='attack'||!sameArchipelagoRegion(sim.world,u,objective,'ground'))return false;
   if(order?.type==='attackMove'&&distance(order.point,objective)<14)return false;
   // A transient mobile contact must not turn a long-range column around.
   return !order||ENTITIES[objective.kind].structure;
  });
  if(force.length&&sim.attackMove(force.map(u=>u.id),objective,team).ok){state.nextAttack=sim.time+30;state.mode='attack';sim.wave++;}
 }
 supportColumns(sim,team,own,ground,engineers);
 const staged=airRaid(sim,team,hq,planes,airTarget,state,config);
 for(const plane of planes){
  if(!idle(plane)||staged.has(plane.id))continue;
  const threat=plane.kind==='interceptor'?nearest(state.intel.filter(c=>ENTITIES[c.kind].category==='air'),plane):airTarget;
  const dest=threat??(distance(plane,center)>40?center:nearest(sim.oil.filter(o=>o.offshore&&!visibilityAt(sim,team,o)),plane));
  if(dest)sim.attackMove([plane.id],dest,team);
 }
}
