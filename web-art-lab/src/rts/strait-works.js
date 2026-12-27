import {BRIDGES,BRIDGE_GAP_HALF_LENGTH,FOUR_CONTINENTS} from './four-continents.js';
import {TERRAIN,terrainPassable} from './maps.js';
import {areAllied} from './alliances.js';
import {hasStraits} from './reef-harbors.js';
import {statsFor} from './definitions.js';

export const CROSSING_RULES=Object.freeze({
 radius:16,charge:120,warning:12,closure:75,repair:75,repairTime:10,grace:60,
 passCharge:40,passTime:5,gap:BRIDGE_GAP_HALF_LENGTH
});
// Match the precision used for phase transitions. A 10 second repair
// started at 10.20 can otherwise show 11 for one frame.
export const crossingSeconds=(state,time)=>Math.max(0,Math.ceil(state.until-time-1e-7));
export const isFieldEngineer=u=>u&&['builder','amphibious_builder','engineer'].includes(u.kind);
export const closedSpan=state=>state?.phase==='closed'||state?.phase==='repairing';
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const position=(x,z)=>({x,z});
const grid=FOUR_CONTINENTS;
const index=p=>Math.floor((p.z+grid.depth/2)/grid.cellSize)*(grid.width/grid.cellSize)+Math.floor((p.x+grid.width/2)/grid.cellSize);

// Keep one secondary ramp per continent behind a removable fall of stone.
// Endpoints are cell centres. Other approaches to each mesa stay open.
function rockPass(id,name,x,z,dx,dz,count){
 const blocks=Array.from({length:count},(_,i)=>position(x+i*dx,z+i*dz));
 return {id,name,blocks,x:x+dx*(count-1)/2,z:z+dz*(count-1)/2};
}
export const ROCK_PASSES=[
 rockPass('west-ridge','西北南坡',-716,-512,8,0,5),
 rockPass('snow-ridge','东北西坡',540,-352,0,8,5),
 rockPass('bay-ridge','西南东坡',-1268,776,0,8,10),
 rockPass('east-ridge','东南西坡',876,800,0,8,5)
];

export const CROSSINGS=BRIDGES.filter(b=>b.full).map((b,i)=>{
 const length=Math.hypot(b.x2-b.x1,b.z2-b.z1);
 return {id:b.id,name:b.label,x:(b.x1+b.x2)/2,z:(b.z1+b.z2)/2,
  dx:(b.x2-b.x1)/length,dz:(b.z2-b.z1)/length,
  stations:['strait-'+(2*i),'strait-'+(2*i+1)]};
});

export function projectCrossings(sim,team){
 return sim.crossings?.map(state=>{
  if(state.chargedBy===undefined||areAllied(sim,team,state.chargedBy))return state;
  const {chargedBy,...publicState}=state;return publicState;
 });
}

function spanCells(world,span){
 const cells=[],s=world.cellSize;
 const cx=Math.floor((span.x-world.minX)/s),cz=Math.floor((span.z-world.minZ)/s);
 for(let row=cz-4;row<=cz+4;row++)for(let col=cx-4;col<=cx+4;col++){
  const x=world.minX+(col+.5)*s-span.x,z=world.minZ+(row+.5)*s-span.z;
  if(Math.abs(x*span.dx+z*span.dz)<CROSSING_RULES.gap&&Math.abs(z*span.dx-x*span.dz)<=11)
   cells.push(row*world.cols+col);
 }
 return cells;
}

export function prepareCrossings(sim){
 if(!hasStraits(sim))return;
 sim.crossings=CROSSINGS.map(({id})=>({id,phase:'open',until:0}));
 sim.rockPasses=ROCK_PASSES.map(({id})=>({id,phase:'blocked',until:0}));
 for(const pass of ROCK_PASSES)for(const p of pass.blocks)sim.world.terrain[index(p)]=TERRAIN.ROCK;
}

function installTerrain(sim,cells,value){
 // Swap identity only on an actual change. This invalidates the region graph,
 // local search caches, minimap and worker static frame without changing the
 // baked map version. Old rendered frames keep their own grid.
 const terrain=sim.world.terrain.slice();
 for(const i of cells)terrain[i]=value;
 sim.world={...sim.world,terrain};
 sim.bounds=sim.world;
 sim.invalidateNavigation();
 for(const u of sim.units){
  u.route=null;u.routeKey=null;u.approachKey=null;u.approachPoint=null;
 }
}

function clearDeck(sim,b){
 // Vehicles still inside the missing middle section withdraw to the closest
 // intact end. No kills, free ferry across the channel or stranded tanks.
 const used=[];
 for(const u of sim.units){
  if(u.hp<=0||u.embarkedIn||distance(u,b)>34||statsFor(u).mobility!=='ground')continue;
  if(terrainPassable(sim.world,u,'ground',sim.navigationClearance(u.kind)))continue;
  const side=(u.x-b.x)*b.dx+(u.z-b.z)*b.dz<0?-1:1;
  let destination;
  for(let attempt=0;attempt<64;attempt++){
   const forward=side*(CROSSING_RULES.gap+8+Math.floor(attempt/5)*3);
   const cross=[0,3,-3,6,-6][attempt%5];
   const p=position(b.x+b.dx*forward-b.dz*cross,b.z+b.dz*forward+b.dx*cross);
   if(!terrainPassable(sim.world,p,'ground',sim.navigationClearance(u.kind)))continue;
   destination=p;
   if(!used.some(other=>distance(other,p)<2.5))break;
  }
  if(destination){Object.assign(u,destination);used.push(destination);u.moving=false;}
 }
}

function setPhase(sim,state,phase,seconds){
 state.phase=phase;state.until=seconds?sim.time+seconds:0;
 if(phase!=='warning')delete state.chargedBy;
 const crossing=CROSSINGS.find(p=>p.id===state.id);
 const p=crossing??ROCK_PASSES.find(p=>p.id===state.id);
 sim.events.push({type:crossing?'bridgeState':'rockPass',id:p.id,x:p.x,z:p.z,phase,until:state.until});
}

export function nearbyWorks(sim,u){
 if(!isFieldEngineer(u)||!sim.crossings||!hasStraits(sim))return null;
 for(const b of CROSSINGS){
  const station=sim.frontlineSites?.find(site=>b.stations.includes(site.id)&&distance(u,site)<=CROSSING_RULES.radius);
  if(station)return {site:b,state:sim.crossings.find(c=>c.id===b.id),station};
 }
 for(const pass of ROCK_PASSES){
  const state=sim.rockPasses?.find(c=>c.id===pass.id);
  if(state&&state.phase!=='open'&&pass.blocks.some(p=>distance(p,u)<=CROSSING_RULES.radius))return {site:pass,state};
 }
 return null;
}

export const worksAction=near=>!near?null:!near.station?'clearPass':near.state.phase==='open'?'bridgeCharge':'bridgeService';
export function issueWorks(sim,u,team,type,id,preview){
 const fail=reason=>({ok:false,reason});
 const near=nearbyWorks(sim,u);
 if(!near||u.team!==team||near.site.id!==id||u.hp<=0||u.embarkedIn||u.buildRemaining>0)
  return fail('工程单位须在对应桥头站或岩堆 16 米内');
 if(u.moving||u.goal||u.buildJobs?.length||u.refit||u.deployJob||u.moduleJob||u.reclaimJob||u.recycleJob||u.empUntil>sim.time)
  return fail('工程单位须停稳并结束其他作业');
 const {state,station}=near,r=CROSSING_RULES;
 let phase,seconds,cost;
 if(type==='bridgeCharge'&&station&&state.phase==='open'){
  if(station.owner===null||station.contested||!areAllied(sim,station.owner,team))
   return fail('需控制附近桥头站，争夺期间无法布设');
  if(crossingSeconds(state,sim.time))return fail('桥面加固中，剩余 '+crossingSeconds(state,sim.time)+' 秒');
  phase='warning';seconds=r.warning;cost=r.charge;
 }else if(type==='bridgeService'&&station&&state.phase==='warning'){
  phase='open';seconds=r.grace;cost=0;
 }else if(type==='bridgeService'&&station&&state.phase==='closed'){
  if(state.until-sim.time<=r.repairTime+1e-7)return fail('桥面即将自动恢复');
  phase='repairing';seconds=r.repairTime;cost=r.repair;
 }else if(type==='clearPass'&&!station&&state.phase==='blocked'){
  phase='clearing';seconds=r.passTime;cost=r.passCharge;
 }else return fail('当前无法执行此操作');
 if(!(sim.wallet[team]>=cost))return fail('资金不足');
 if(!preview){
  if(cost)sim.pay(team,cost);
  if(phase==='warning')state.chargedBy=team;
  setPhase(sim,state,phase,seconds);
 }
 return {ok:true,cost,phase};
}

export function tickCrossings(sim){
 if(!sim.crossings||sim.result||!hasStraits(sim))return;
 const r=CROSSING_RULES;
 for(const state of sim.crossings){
  if(state.phase==='open'||sim.time+1e-7<state.until)continue;
  const span=CROSSINGS.find(b=>b.id===state.id);
  const closing=state.phase==='warning';
  installTerrain(sim,spanCells(sim.world,span),closing?TERRAIN.WATER:TERRAIN.BRIDGE);
  if(closing)clearDeck(sim,span);
  setPhase(sim,state,closing?'closed':'open',closing?r.closure:r.grace);
 }
 for(const state of sim.rockPasses){
  if(state.phase!=='clearing'||sim.time+1e-7<state.until)continue;
  const pass=ROCK_PASSES.find(p=>p.id===state.id);
  installTerrain(sim,pass.blocks.map(index),TERRAIN.LAND);
  setPhase(sim,state,'open',0);
 }
}

export function validateCrossings(sim){
 if(sim.crossings===undefined&&sim.rockPasses===undefined)return; // legacy game
 const bad=()=>{throw new Error('桥梁或坡道状态无效');};
 if(sim.mapId!=='four-continents'||sim.campaignId)return bad();
 if(sim.world.layoutRevision===5){delete sim.crossings;delete sim.rockPasses;return;}
 const rules=CROSSING_RULES;
 function validate(states,chart,times,cells,tile){
  if(!Array.isArray(states)||states.length!==chart.length)return bad();
  for(const [i,s] of states.entries()){
   const p=chart[i];
   if(!s||s.id!==p.id||s.chargedBy!==undefined&&(s.phase!=='warning'||!sim.teams.includes(s.chargedBy))||!Object.hasOwn(times,s.phase)||!Number.isFinite(s.until)||s.until<0||
      s.until>sim.time+times[s.phase]+1e-4||!times[s.phase]&&s.until!==0)return bad();
   if(cells(p).some(k=>sim.world.terrain[k]!==tile(s)))return bad();
  }
 }
 validate(sim.crossings,CROSSINGS,{open:rules.grace,warning:rules.warning,closed:rules.closure,repairing:rules.repairTime},
  b=>spanCells(sim.world,b),s=>closedSpan(s)?TERRAIN.WATER:TERRAIN.BRIDGE);
 validate(sim.rockPasses,ROCK_PASSES,{blocked:0,clearing:rules.passTime,open:0},
  p=>p.blocks.map(index),s=>s.phase==='open'?TERRAIN.LAND:TERRAIN.ROCK);
}
