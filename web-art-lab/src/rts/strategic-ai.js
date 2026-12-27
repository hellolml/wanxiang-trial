import {ENTITIES,statsFor,isFactory} from './definitions.js';
import {areEnemies,areAllied} from './alliances.js';
import {canCaptureFrontline,FRONTLINE_RULES} from './frontline-sites.js';
import {isVisibleTo,visibilityAt} from './visibility.js';
import {shorePoint,buildableGround} from './maps.js';
import {terrainElevation} from './terrain-elevation.js';
import {harborAt} from './reef-harbors.js';
import {shipyardSites} from './archipelago-shores.js';
import {landingZone} from './archipelago-naval.js';
import {commandArchipelago,archipelagoProduction} from './archipelago-ai.js';

// Difficulty changes decisions and aggression, never prices, income or vision.
export const AI_DIFFICULTIES=Object.freeze({
 easy:{name:'休闲',decisionInterval:6,attackAt:150,armySize:9,retreat:.25,raidInterval:65},
 normal:{name:'标准',decisionInterval:3,attackAt:105,armySize:7,retreat:.35,raidInterval:45},
 hard:{name:'老练',decisionInterval:3,attackAt:75,armySize:5,retreat:.45,raidInterval:30}
});
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const point=u=>({x:u.x,z:u.z});
const finished=u=>u.hp>0&&!(u.buildRemaining>0);
const busy=u=>u.refit||u.embarkedIn||u.moduleJob;
const movable=u=>!statsFor(u).structure&&!busy(u);
const combat=u=>movable(u)&&statsFor(u).damage>0;

function stateFor(sim,team){
 sim.aiState??={};
 return sim.aiState[team]??={version:1,nextDecision:0,decisions:0,intel:[],scouts:{},retreating:[],watch:{},nextAttack:0,nextRaid:0,searchCursor:0,buildRetry:{},buildCursor:{},productionCursor:{}};
}

function observe(sim,team,state){
 // Enemy coordinates and composition are read only after the visibility gate.
 const visible=sim.units.filter(u=>areEnemies(sim,team,u.team)&&isVisibleTo(sim,team,u));
 const seen=new Map(visible.map(u=>[u.id,{id:u.id,kind:u.kind,team:u.team,x:u.x,z:u.z,lastSeen:sim.time,level:u.level??1}]));
 for(const old of state.intel){
  if(seen.has(old.id))continue;
  const lifetime=ENTITIES[old.kind]?.structure?180:45;
  if(sim.time-old.lastSeen>lifetime||visibilityAt(sim,team,old)===2)continue;
  seen.set(old.id,old);
 }
 state.intel=[...seen.values()].sort((a,b)=>b.lastSeen-a.lastSeen||a.id-b.id).slice(0,384);
 return visible;
}

function buildCandidates(sim,team,own,kind,home){
 const islands=sim.mapId==='four-continents';
 if(islands&&kind==='shipyard')return shipyardSites(sim,team,home);
 if(islands&&kind==='extractor')return sim.oil.filter(o=>
  (o.homeTeam===team||o.tier==='expansion'&&visibilityAt(sim,team,o)>0)&&
  !own.some(u=>u.kind==='extractor'&&distance(u,o)<3)).sort((a,b)=>distance(a,home)-distance(b,home));
 const anchors=own.filter(u=>finished(u)&&ENTITIES[u.kind].structure&&(!islands||distance(u,home)<50));
 if(kind==='extractor')return sim.oil.filter(p=>distance(p,home)<26||visibilityAt(sim,team,p)>0).sort((a,b)=>distance(a,home)-distance(b,home));
 const candidates=[],keys=new Set();
 for(const anchor of anchors)for(const radius of [7,11,15])for(let i=0;i<12;i++){
  const angle=i*Math.PI/6,p={x:Math.round((anchor.x+Math.cos(angle)*radius)*2)/2,z:Math.round((anchor.z+Math.sin(angle)*radius)*2)/2},key=`${p.x},${p.z}`;
  if(keys.has(key))continue;keys.add(key);
  const footprint=ENTITIES[kind].radius;
  // Dense natural terrain should not consume every path-search slot on
  // obviously blocked foundations. These are the same public terrain and own
  // building constraints used by placement; enemy intel is never consulted.
  if(sim.world.terrain){if(!buildableGround(sim.world,p,footprint+.4))continue;const height=terrainElevation(sim.world,p);if(Array.from({length:8},(_,j)=>{const a=j*Math.PI/4;return {x:p.x+Math.cos(a)*footprint,z:p.z+Math.sin(a)*footprint};}).some(q=>Math.abs(terrainElevation(sim.world,q)-height)>.12))continue;}
  if(own.some(u=>u.hp>0&&ENTITIES[u.kind].structure&&distance(u,p)<ENTITIES[u.kind].radius+footprint+(islands?2.25:.7)))continue;
  if(sim.oil.some(o=>distance(o,p)<footprint+2))continue;
  if(islands&&(distance(p,sim.bases[team])<footprint+2||sim.nodes.some(n=>distance(n,p)<footprint+2)))continue;
  if(kind==='shipyard'&&!shorePoint(sim.world,p,12))continue;
  candidates.push(p);
  if(islands&&candidates.length>=12)return candidates;
 }
 if(kind==='shipyard'){const harbor=sim.world.harbors?.find(point=>point.team===team);if(harbor&&!keys.has(`${harbor.x},${harbor.z}`))candidates.push({x:harbor.x,z:harbor.z});}
 return candidates.sort((a,b)=>distance(a,home)-distance(b,home));
}

function develop(sim,team,own,hq,state,threat){
 let placementBudget=12;const searchesBefore=sim.navigationCache?.searches??0;
 const withinBudget=()=>placementBudget>0&&(sim.navigationCache?.searches??0)-searchesBefore<4;
 state.buildCursor??={};
 const count=kind=>own.filter(u=>u.kind===kind).length;
 const frontline=own.filter(u=>combat(u)&&!['scout','recon_drone'].includes(u.kind)).length;
 // An economy that reserves every credit for consecutive technology upgrades
 // can never assemble its minimum attack group. Establish the army first.
 const islands=sim.mapId==='four-continents';
 const advanceTech=frontline>=7||islands&&(frontline>=3||sim.time>=135);
 const queued=kind=>own.reduce((sum,u)=>sum+(u.queue??[]).filter(j=>j.kind===kind).length,0);
 const ready=kind=>own.find(u=>u.kind===kind&&finished(u));
 const construct=kind=>{
  if((state.buildRetry[kind]??0)>sim.time)return false;
  if(sim.buildRequirement(kind,team))return false;
  if(!withinBudget())return false;
  const candidates=buildCandidates(sim,team,own,kind,hq),start=(state.buildCursor[kind]??0)%Math.max(1,candidates.length);
  let attempts=0;
  while(attempts<candidates.length&&withinBudget()){
   const index=(start+attempts)%candidates.length,p=candidates[index];attempts++;placementBudget--;
   if(sim.placement(kind,p,team).ok){state.buildCursor[kind]=0;return sim.build(kind,p,team).ok;}
  }
  state.buildCursor[kind]=(start+attempts)%Math.max(1,candidates.length);
  state.buildRetry[kind]=sim.time+(attempts<candidates.length?3:15);return false;
 };
 // Recover builders killed while travelling; existing unfinished work is reused.
 for(const site of own.filter(u=>u.buildRemaining>0))if(!sim.constructionStatus(site).assigned)sim.assignBuilder(site.id,team);
 if(count('builder')+queued('builder')<2&&hq.queue.length<2)sim.enqueue(hq.id,'builder',team);

 // Let the first boat and its transport leave before spending every
 // available credit on a run of base upgrades.
 const outfitting=islands&&ready('shipyard')&&sim.time<185&&
  (!count('patrol')&&!queued('patrol')||!count('landing_craft')&&!queued('landing_craft'));
 const plans=[];
 if(count('extractor')<2)plans.push(['build','extractor']);
 if(!count('factory'))plans.push(['build','factory']);
 if(islands&&sim.time>26&&count('extractor')===2)plans.push(['build','extractor']);
 if(islands&&sim.time>32&&!count('shipyard'))plans.push(['build','shipyard']);
 if(!count('aa_tower')&&(threat.air>0||sim.time>35))plans.push(['build','aa_tower']);
 if(!count('turret')&&sim.time>55)plans.push(['build','turret']);
 if(!count('airfield')&&sim.time>80)plans.push(['build','airfield']);
 if(outfitting&&!threat.air)return 0;
 if(hq.level<2&&sim.time>110&&advanceTech)plans.push(['upgrade',hq]);
 if(!count('repair_bay')&&sim.time>135)plans.push(['build','repair_bay']);
 if(hq.level>=2&&!count('lab')&&advanceTech)plans.push(['build','lab']);
 if(!count('mechworks')&&sim.time>165&&advanceTech)plans.push(['build','mechworks']);
 const lab=ready('lab');
 if(lab&&lab.level<2&&sim.time>280&&advanceTech)plans.push(['upgrade',lab]);
 if(hq.level===2&&lab?.level>=2&&sim.time>350&&advanceTech)plans.push(['upgrade',hq]);
 if(hq.level>=3&&lab?.level===2&&advanceTech)plans.push(['upgrade',lab]);
 if(hq.level>=3&&lab?.level>=3&&!count('experimental')&&advanceTech)plans.push(['build','experimental']);
 // Naval production is chosen only on actual sea/river theatres and a legal shore.
 if(!islands&&(sim.world.naval===true||['azure-islands','river-crossing'].includes(sim.mapId))&&sim.time>190&&!count('shipyard'))plans.push(['build','shipyard']);
 for(const u of own)if(finished(u)&&!u.upgrade){
  if(u.kind==='extractor'&&u.level<2&&sim.time>(islands?115:185)&&advanceTech)plans.push(['upgrade',u]);
  if(islands&&u.kind==='repair_bay'&&u.level<2&&sim.time>600&&lab?.level>=3&&sim.wallet[team]>=2500)plans.push(['upgrade',u]);
  if(['factory','airfield','mechworks','shipyard'].includes(u.kind)&&u.level<hq.level&&!(u.queue?.length)&&lab)plans.push(['upgrade',u]);
 }
 let reserve=0;
 for(const [action,value]of plans){
  if(action==='build'){
   if(sim.buildRequirement(value,team))continue;
   const cost=ENTITIES[value].cost;
   if(sim.wallet[team]<cost){reserve=Math.max(reserve,cost);break;}
   if(construct(value))break;
  }else if(!value.upgrade&&!(value.queue?.length)){
   const cost=ENTITIES[value.kind].upgradeCost[value.level-1];
   if(sim.wallet[team]<cost){reserve=Math.max(reserve,cost);break;}
   if(sim.upgradeBuilding(value.id,team).ok)break;
  }
 }
 // Beyond the home wells, extend construction coverage towards an explored oil
 // pad. Failed geography never stops ordinary production or technology.
 if(!islands&&sim.time>230&&hq.level>=2&&sim.wallet[team]>1000&&count('extractor')<4){
  if(!construct('extractor')&&(state.nextExpansion??0)<=sim.time){
   state.nextExpansion=sim.time+20;
   const known=sim.oil.filter(p=>visibilityAt(sim,team,p)>0&&!own.some(u=>u.kind==='extractor'&&distance(u,p)<3));
   const target=known.sort((a,b)=>distance(a,hq)-distance(b,hq))[0];
   if(target){
    const anchor=own.filter(u=>finished(u)&&ENTITIES[u.kind].structure).sort((a,b)=>distance(a,target)-distance(b,target))[0];
    const length=distance(anchor,target)||1;
    for(const offset of [0,.5,-.5,1,-1]){
     if(!withinBudget())break;placementBudget--;
     const angle=Math.atan2(target.z-anchor.z,target.x-anchor.x)+offset,p={x:anchor.x+Math.cos(angle)*12,z:anchor.z+Math.sin(angle)*12};
     if(sim.placement('forward_command',p,team).ok&&sim.build('forward_command',p,team).ok)break;
    }
   }
  }
 }
 return reserve;
}

function produce(sim,team,own,state,threat,reserve){
 state.productionCursor??={};
 const count=kind=>own.filter(u=>u.kind===kind).length+own.reduce((sum,u)=>sum+(u.queue??[]).filter(j=>j.kind===kind).length,0);
 const islands=sim.mapId==='four-continents';
 const available=own.filter(u=>finished(u)&&isFactory(statsFor(u))&&u.kind!=='hq'&&!u.upgrade&&u.queue.length<2);
 if(islands)available.sort((a,b)=>Number(b.kind==='shipyard')-Number(a.kind==='shipyard'));
 for(const factory of available){
  // Let the queue drain before a scheduled tier upgrade; continuously filling
  // both slots otherwise starves the legal upgrade command forever.
  if(sim.time>165&&factory.level<sim.tech(team,'hq')&&sim.tech(team,'lab')&&['factory','airfield','mechworks','shipyard'].includes(factory.kind))continue;
  let options=[];
  if(factory.kind==='factory'){
   if(threat.air>count('antiair')*1.5)options=['antiair'];
   else if(count('scout')<2)options=['scout'];
   else if(count('engineer')<Math.ceil(own.filter(combat).length/7))options=['engineer'];
   else if(threat.armor>2&&factory.level>1)options=['destroyer','artillery','tank'];
   else options=factory.level>1?['tank','heavy_tank','artillery','rocket','destroyer']:['tank','tank','antiair'];
  }else if(factory.kind==='airfield')options=factory.level>1?(threat.air>2?['interceptor','gunship']:['gunship','bomber','recon_drone']):['light_gunship'];
  else if(factory.kind==='mechworks')options=factory.level>1?(threat.air>2?['aa_mech','plasma_mech']:['tesla','plasma_mech','repair_mech']):['assault_mech'];
  else if(factory.kind==='shipyard')options=factory.level>1?['missile_ship','frigate','submarine','repair_ship']:['patrol'];
  else if(factory.kind==='experimental')options=['bastion','mobile_fortress'];
  if(islands)options=archipelagoProduction(sim,factory,count,threat,options);
  options=options.filter(kind=>kind!=='recon_drone'||count(kind)<2);
  if(!options.length)continue;
  // A cheap tank or helicopter each decision would indefinitely pre-empt
  // the first T2 builder and its escort. Keep their budget for one purchase.
  if(islands&&factory.kind==='shipyard'&&options.length===1&&
    ['amphibious_builder','frigate'].includes(options[0])&&!count(options[0])&&
    sim.wallet[team]<reserve+ENTITIES[options[0]].cost){
   reserve+=ENTITIES[options[0]].cost;
   continue;
  }
  const start=(state.productionCursor[factory.id]??0)%options.length;
  for(let i=0;i<options.length;i++){
   const kind=options[(start+i)%options.length];
   if(ENTITIES[kind].cost>sim.wallet[team]-reserve)continue;
   if(sim.enqueue(factory.id,kind,team).ok){state.productionCursor[factory.id]=start+i+1;break;}
  }
 }
 const factories=new Set(own.filter(u=>isFactory(statsFor(u))).map(u=>String(u.id)));
 for(const id of Object.keys(state.productionCursor))if(!factories.has(id))delete state.productionCursor[id];
}

function attackMove(sim,units,target,team){
 if(!units.length)return;
 const ids=units.map(u=>u.id);
 // Legacy saves can use this module before the enhanced orders are attached.
 if(typeof sim.attackMove==='function')sim.attackMove(ids,point(target),team);
 else sim.order(ids,point(target),team);
}

function scout(sim,team,own,state){
 const scouts=own.filter(u=>movable(u)&&['scout','recon_drone'].includes(u.kind)&&!state.retreating.includes(u.id)).sort((a,b)=>Number(b.kind==='recon_drone')-Number(a.kind==='recon_drone')||a.id-b.id).slice(0,2);
 const {minX,maxX,minZ,maxZ}=sim.world;
 for(const unit of scouts){
  const previous=state.scouts[unit.id];
  if(previous&&sim.time-previous.at<35&&distance(unit,previous.point)>5&&(unit.goal||unit.attackGoal))continue;
  const options=[];
  // Public terrain is knowledge, enemy starting locations are not. Search a
  // coarse grid and oil pads, revisiting old cells after every area was explored.
  for(let x=0;x<5;x++)for(let z=0;z<5;z++)options.push({x:minX+(x+.5)*(maxX-minX)/5,z:minZ+(z+.5)*(maxZ-minZ)/5});
  options.push(...sim.oil.map(point));
  const valid=options.map(p=>sim.project(unit.kind,p)).filter(p=>sim.isAccessible(unit.kind,p)&&distance(unit,p)>8);
  valid.sort((a,b)=>visibilityAt(sim,team,a)-visibilityAt(sim,team,b)||distance(a,unit)-distance(b,unit)||a.x-b.x||a.z-b.z);
  // A failed path is skipped on the next cycle, rather than reissued forever.
  const target=valid[(state.searchCursor++)%Math.min(5,valid.length)];
  if(target){state.scouts[unit.id]={point:point(target),at:sim.time};sim.order([unit.id],target,team);}
 }
 const ids=new Set(scouts.map(u=>String(u.id)));
 for(const id of Object.keys(state.scouts))if(!ids.has(id))delete state.scouts[id];
 return new Set(scouts.map(u=>u.id));
}

function contestFrontline(sim,team,available,hq){
 const sites=(sim.frontlineSites??[]).filter(site=>visibilityAt(sim,team,site)!==2||site.owner===null||!areAllied(sim,team,site.owner));
 if(!sites.length)return new Set();
 const target=[...sites].sort((left,right)=>distance(left,hq)-distance(right,hq)||left.id.localeCompare(right.id))[0];
 const ground=available.filter(unit=>canCaptureFrontline(sim,unit)&&unit.hp/statsFor(unit).hp>=.65);
 const assigned=ground.filter(unit=>unit.orderQueue?.[0]?.type==='attackMove'&&distance(unit.orderQueue[0].point,target)<FRONTLINE_RULES.radius||distance(unit,target)<FRONTLINE_RULES.radius);
 const idle=ground.filter(unit=>!assigned.includes(unit)&&!unit.goal&&!unit.attackGoal&&!unit.orderQueue?.length).sort((left,right)=>distance(left,target)-distance(right,target)||left.id-right.id);
 const squad=[...assigned,...idle].slice(0,Math.min(2,Math.max(1,Math.floor(available.length/3))));
 for(const unit of squad)if(distance(unit,target)>FRONTLINE_RULES.radius-2&&(!unit.orderQueue?.length||distance(unit.orderQueue[0].point??unit,target)>FRONTLINE_RULES.radius))attackMove(sim,[unit],target,team);
 return new Set(squad.map(unit=>unit.id));
}

function commandArmy(sim,team,own,hq,state,config,visible){
 const retreat=new Set(state.retreating),army=own.filter(combat);
 for(const u of army){
  const ratio=u.hp/statsFor(u).hp;
  if(ratio<config.retreat)retreat.add(u.id);
  if(ratio>.8)retreat.delete(u.id);
  if(!retreat.has(u.id))continue;
  const domain=statsFor(u).category,kind=domain==='air'?'airfield':domain==='naval'?'shipyard':'repair_bay';
  const repairDomain=domain==='naval'?(statsFor(u).domain??'sea'):domain==='air'?'air':'ground';
  const healers=own.filter(v=>v.id!==u.id&&finished(v)&&statsFor(v).repair&&(!statsFor(v).repairDomains||statsFor(v).repairDomains.includes(repairDomain)));
  let service=healers.sort((a,b)=>distance(a,u)-distance(b,u))[0]??own.find(v=>finished(v)&&v.kind===kind)??hq;
  if(sim.mapId==='four-continents'&&domain==='naval'){
   // A surface ship can share a reef berth, a submarine needs a tender.
   service=healers.find(v=>v.kind==='repair_ship'&&!v.reclaimJob)??own.find(v=>finished(v)&&v.kind==='shipyard')??hq;
  }
  if(sim.mapId==='four-continents'&&repairDomain==='sea'){
   for(const site of sim.frontlineSites??[]){
    const dock=harborAt(site);
    if(dock&&site.owner!==null&&!site.contested&&areAllied(sim,team,site.owner)&&distance(u,dock)<distance(u,service))service=dock;
   }
  }
  const destination=sim.project(u.kind,{x:service.x+4,z:service.z+3});
  if(distance(u,destination)>5&&(!u.goal||distance(u.goal,destination)>6))sim.order([u.id],destination,team);
  else if(sim.mapId==='four-continents'&&domain==='naval'&&distance(u,destination)<=5&&u.orderQueue?.length)sim.stop([u.id],team);
 }
 state.retreating=[...retreat].filter(id=>own.some(u=>u.id===id));
 if(sim.mapId==='four-continents')return commandArchipelago(sim,team,own,hq,state,config,visible);
 const scoutIds=scout(sim,team,own,state);
 let available=army.filter(u=>!retreat.has(u.id)&&!scoutIds.has(u.id));
 const attackers=visible.filter(u=>statsFor(u).damage>0&&own.some(v=>ENTITIES[v.kind].structure&&distance(v,u)<32));
 if(attackers.length){
  attackers.sort((a,b)=>distance(a,hq)-distance(b,hq));
  attackMove(sim,available,attackers[0],team);state.mode='defend';return;
 }
 const siteSquad=contestFrontline(sim,team,available,hq);available=available.filter(unit=>!siteSquad.has(unit.id));if(siteSquad.size)state.mode='frontline';
 const known=state.intel;
 if(sim.time>=config.attackAt&&sim.time>=state.nextAttack&&available.length>=config.armySize){
  const objective=[...known].sort((a,b)=>Number(b.kind==='hq')-Number(a.kind==='hq')||Number(!!ENTITIES[b.kind].structure)-Number(!!ENTITIES[a.kind].structure)||distance(a,hq)-distance(b,hq))[0];
  if(objective){attackMove(sim,available,objective,team);state.nextAttack=sim.time+30;state.mode='attack';sim.wave=(sim.wave??0)+1;}
 }
 if(sim.time>=state.nextRaid){
  const target=known.find(u=>['extractor','builder','miner'].includes(u.kind));
  const raiders=available.filter(u=>['light_gunship','gunship','hover'].includes(u.kind)).slice(0,3);
  if(target&&raiders.length>=2){attackMove(sim,raiders,target,team);state.nextRaid=sim.time+config.raidInterval;state.mode='raid';}
 }
 // Detect immobile orders through our own telemetry. Clear/reissue a nearby
 // rally, allowing scouts to pick a different waypoint on their next decision.
 const active=new Set();
 for(const u of own.filter(movable)){
  active.add(String(u.id));const previous=state.watch[u.id];
  if(previous&&distance(u,previous)<.6&&(u.goal||u.attackGoal)&&!(u.buildJobs?.length)&&sim.time-previous.at>24){
   const p=sim.project(u.kind,{x:u.x+(u.id%2?6:-6),z:u.z+((u.id%3)-1)*6});
   sim.order([u.id],p,team);delete state.scouts[u.id];state.watch[u.id]={...point(u),at:sim.time};
  }else if(!previous||distance(u,previous)>=.6||!u.goal&&!u.attackGoal)state.watch[u.id]={...point(u),at:sim.time};
 }
 for(const id of Object.keys(state.watch))if(!active.has(id))delete state.watch[id];
}

export function runStrategicAI(sim,team){
 if(sim.result||!sim.teams.includes(team)||(sim.eliminated??[]).includes(team))return;
 const state=stateFor(sim,team),config=AI_DIFFICULTIES[sim.aiDifficulty]??AI_DIFFICULTIES.normal;
 if(sim.time+1e-6<state.nextDecision)return;
 state.nextDecision=sim.time+config.decisionInterval;state.decisions++;
 const own=sim.units.filter(u=>u.team===team&&u.hp>0),hq=own.find(u=>u.kind==='hq');if(!hq)return;
 const visible=observe(sim,team,state);
 const threat={air:0,armor:0};for(const contact of state.intel){const d=ENTITIES[contact.kind];if(d.category==='air')threat.air++;else if(!d.structure&&d.armor==='heavy')threat.armor++;}
 if(sim.mapId==='four-continents'&&state.intel.some(v=>v.kind==='submarine'))threat.submarines=true;
 state.threat=threat;state.mode='develop';
 const reserve=develop(sim,team,own,hq,state,threat);
 produce(sim,team,own,state,threat,reserve);
 commandArmy(sim,team,own,hq,state,config,visible);
 return state;
}

export function validateStrategicAIState(sim){
 if(sim.aiDifficulty!==undefined&&!Object.hasOwn(AI_DIFFICULTIES,sim.aiDifficulty))throw new Error('存档电脑难度无效');
 if(sim.aiState===undefined)return;
 if(!sim.aiState||typeof sim.aiState!=='object'||Array.isArray(sim.aiState)||Object.keys(sim.aiState).length>32)throw new Error('存档电脑状态无效');
 const finite=n=>Number.isFinite(n)&&n>=0,p=value=>value&&Number.isFinite(value.x)&&Number.isFinite(value.z)&&Math.abs(value.x)<10000&&Math.abs(value.z)<10000;
 for(const [team,s]of Object.entries(sim.aiState)){
  if(!sim.teams.includes(Number(team))||!s||s.version!==1||![s.nextDecision,s.decisions,s.nextAttack,s.nextRaid,s.searchCursor].every(finite))throw new Error('存档电脑计时无效');
  if(!Array.isArray(s.intel)||s.intel.length>384||s.intel.some(u=>!u||!p(u)||!Number.isSafeInteger(u.id)||!Object.hasOwn(ENTITIES,u.kind)||!sim.teams.includes(u.team)||!finite(u.lastSeen)||u.lastSeen>sim.time+1e-6))throw new Error('存档电脑情报无效');
  if(!Array.isArray(s.retreating)||s.retreating.length>60||s.retreating.some(id=>!Number.isSafeInteger(id)))throw new Error('存档电脑撤退状态无效');
  if(s.nextLanding!==undefined&&!finite(s.nextLanding))throw new Error('存档登陆计时无效');
  const validBeach=job=>Number.isInteger(job.beach)&&!!landingZone(job.beach)&&(job.beach<2?job.objective===undefined:p(job.objective));
  if(s.lastBeach!==undefined&&(!Number.isInteger(s.lastBeach)||!landingZone(s.lastBeach)))throw new Error('存档登陆位置无效');
  if(s.beachhead!==undefined){
   const b=s.beachhead;
   if(sim.mapId!=='four-continents'||!b||!validBeach(b)||!finite(b.until)||b.until>sim.time+40.001||
      !Array.isArray(b.ids)||b.ids.length<1||b.ids.length>2||new Set(b.ids).size!==b.ids.length||
      !b.ids.every(id=>Number.isSafeInteger(id)&&id>0))throw new Error('存档登陆驻守无效');
  }
  if(s.landing!==undefined){
   const j=s.landing,id=n=>Number.isSafeInteger(n)&&n>0;
   if(!j||sim.mapId!=='four-continents'||!id(j.carrier)||!Array.isArray(j.ids)||j.ids.length<1||j.ids.length>2||
      !j.ids.every(id)||new Set(j.ids).size!==j.ids.length||!p(j.pier)||!validBeach(j)||
      ['sailedAt','blockedAt'].some(k=>j[k]!==undefined&&(!finite(j[k])||j[k]>sim.time+1e-6))||
      ['returning','rerouted'].some(k=>j[k]!==undefined&&typeof j[k]!=='boolean')||
      !finite(j.started)||j.started>sim.time+1e-6||typeof j.sailing!=='boolean')throw new Error('存档登陆编队无效');
  }
  for(const field of ['scouts','watch','buildRetry'])if(!s[field]||typeof s[field]!=='object'||Array.isArray(s[field])||Object.keys(s[field]).length>120)throw new Error('存档电脑任务无效');
  for(const field of ['buildCursor','productionCursor'])if(s[field]!==undefined&&(!s[field]||typeof s[field]!=='object'||Array.isArray(s[field])||Object.keys(s[field]).length>120||Object.values(s[field]).some(n=>!finite(n))))throw new Error('存档电脑生产计划无效');
  if(Object.values(s.watch).some(v=>!p(v)||!finite(v.at))||Object.values(s.scouts).some(v=>!p(v.point)||!finite(v.at))||Object.values(s.buildRetry).some(v=>!finite(v)))throw new Error('存档电脑任务坐标无效');
 }
}
