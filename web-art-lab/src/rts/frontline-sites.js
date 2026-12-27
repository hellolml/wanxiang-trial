import {statsFor} from './definitions.js';
import {areAllied,allianceOf} from './alliances.js';
import {harborAt,serviceVessel} from './reef-harbors.js';
import {buildableGround} from './maps.js';

export const FRONTLINE_RULES=Object.freeze({radius:8,captureSeconds:12,vision:36,repairRadius:10,repairRate:6,repairTargets:4,combatDelay:6});
const distance=(left,right)=>Math.hypot(left.x-right.x,left.z-right.z);
// Stations sit to the side of each bridge approach. The two central islands
// provide repair and vision to a landing party, never passive income.
const archipelagoSites=[
 ['北桥西站',-376,-1080],['北桥东站',403,-1080],
 ['西桥北站',-1697,-279],['西桥南站',-1424,446],
 ['东桥北站',632,-191],['东桥南站',801,320],
 ['中北礁站',-245,-368],['中南礁站',-288,336],
];
export function createFrontlineSites(sim){
 if(sim.mapId==='four-continents'&&sim.world.layoutRevision>=6&&!sim.campaignId){
  return archipelagoSites.map(([name,x,z],i)=>({id:'strait-'+i,name,x,z,owner:null,claimant:null,progress:0,contested:false}));
 }
 if(sim.mapId!=='jade-valley'||sim.playerCount!==2||sim.campaignId)return[];
 let location=null;
 for(let offset=0;offset<=48&&!location;offset+=4)for(const z of [32+offset,32-offset]){
  for(const x of [48,52,56,60]){
   const pair=[{x:-x,z},{x,z}];
   if(pair.every(point=>buildableGround(sim.world,point,3)&&sim.oil.every(o=>distance(point,o)>14)&&sim.spawnLocations.every(home=>distance(point,home)>60))){location=pair;break;}
  }
  if(location)break;
 }
 return(location??[]).map((point,index)=>({id:`relay-${index}`,name:index?'东岸中继站':'西岸中继站',...point,owner:null,claimant:null,progress:0,contested:false}));
}
export function canCaptureFrontline(sim,unit){
 const definition=statsFor(unit);
 return unit.hp>0&&!unit.embarkedIn&&!definition.structure&&definition.category!=='air'&&definition.category!=='naval'&&!(unit.empUntil>sim.time)&&!(unit.buildRemaining>0)&&!unit.refit&&!unit.deployJob&&!unit.moduleJob&&!sim.eliminated?.includes(unit.team);
}
export const frontlineSiteActive=(sim,site)=>site.owner!==null&&!site.contested&&!sim.eliminated?.includes(site.owner);
export function tickFrontlineSites(sim,dt){
 if(!sim.frontlineSites?.length||sim.result||!Number.isFinite(dt)||dt<=0)return;
 const reach=Math.max(FRONTLINE_RULES.radius,FRONTLINE_RULES.repairRadius);
 for(const site of sim.frontlineSites??[]){
  if(sim.eliminated?.includes(site.owner)){site.owner=null;site.claimant=null;site.progress=0;}
  const candidates=[];
  for(const unit of sim.units)if(Math.abs(unit.x-site.x)<=reach&&Math.abs(unit.z-site.z)<=reach&&canCaptureFrontline(sim,unit))candidates.push(unit);
  const present=candidates.filter(unit=>distance(unit,site)<=FRONTLINE_RULES.radius),groups=new Map();
  for(const unit of present){const alliance=allianceOf(sim,unit.team);if(!groups.has(alliance))groups.set(alliance,[]);groups.get(alliance).push(unit);}
  site.contested=groups.size>1||site.owner!==null&&present.some(unit=>!areAllied(sim,site.owner,unit.team));
  if(groups.size<=1){
   const occupiers=present.filter(unit=>!unit.moving),team=occupiers.length?Math.min(...occupiers.map(unit=>unit.team)):null;
   if(team===null||site.owner!==null&&areAllied(sim,site.owner,team)){
    site.progress=Math.max(0,site.progress-dt);if(!site.progress)site.claimant=null;
   }else{
    if(site.claimant===null||!areAllied(sim,site.claimant,team)){site.claimant=team;site.progress=0;}
    site.progress=Math.min(FRONTLINE_RULES.captureSeconds,site.progress+dt);
    if(site.progress>=FRONTLINE_RULES.captureSeconds-1e-6){
     site.owner=site.owner===null?site.claimant:null;site.claimant=null;site.progress=0;
     sim.events.push({type:'frontlineCapture',x:site.x,z:site.z,siteId:site.id,team:site.owner});
    }
   }
  }
  if(!frontlineSiteActive(sim,site)){delete site.berthId;continue;}
  const dock=harborAt(site);
  if(dock)serviceVessel(sim,site,dock,dt);
  const wounded=candidates.filter(unit=>areAllied(sim,site.owner,unit.team)&&!unit.moving&&sim.time-(unit.lastHitAt??-100)>=FRONTLINE_RULES.combatDelay&&unit.hp<statsFor(unit).hp&&distance(unit,site)<=FRONTLINE_RULES.repairRadius)
   .sort((left,right)=>left.hp/statsFor(left).hp-right.hp/statsFor(right).hp||left.id-right.id).slice(0,FRONTLINE_RULES.repairTargets);
  for(const unit of wounded)unit.hp=Math.min(statsFor(unit).hp,unit.hp+FRONTLINE_RULES.repairRate*dt);
 }
}
export function projectFrontlineSites(sim,team,visibleAt){
 return(sim.frontlineSites??[]).map(site=>{
  const known=team===null||sim.fogEnabled===false||site.owner!==null&&areAllied(sim,team,site.owner)||visibleAt(sim,team,site)===2;
  const view=known?{...site,known:true}:{...site,owner:null,claimant:null,progress:0,contested:false,known:false};
  if(team!==null&&(site.owner===null||!areAllied(sim,team,site.owner)))delete view.berthId;
  return view;
 });
}
export function validateFrontlineSites(sim){
 const islands=sim.mapId==='four-continents'&&sim.world?.layoutRevision>=6&&!sim.campaignId;
 if(!islands&&sim.frontlineSites===undefined)return;
 // The paired crossings and landing beaches have fixed indices in AI orders.
 if(!Array.isArray(sim.frontlineSites)||(islands?sim.frontlineSites.length!==archipelagoSites.length:sim.frontlineSites.length>2))throw new Error('存档前线据点无效');
 if(sim.frontlineSites.length&&!islands&&(sim.mapId!=='jade-valley'||sim.playerCount!==2||sim.campaignId))throw new Error('当前模式不支持前线据点');
 const ids=new Set(),team=value=>value===null||sim.teams.includes(value);
 for(const [index,site] of sim.frontlineSites.entries()){
  const spec=archipelagoSites[index];
  const valid=site&&(islands
   ? site.id==='strait-'+index&&site.name===spec[0]&&site.x===spec[1]&&site.z===spec[2]
   : /^relay-[01]$/.test(site.id)&&['西岸中继站','东岸中继站'].includes(site.name));
  if(!valid||ids.has(site.id)||![site.x,site.z,site.progress].every(Number.isFinite)||site.x<sim.world.minX||site.x>sim.world.maxX||site.z<sim.world.minZ||site.z>sim.world.maxZ||site.progress<0||site.progress>FRONTLINE_RULES.captureSeconds||!team(site.owner)||!team(site.claimant)||site.progress>0&&site.claimant===null||typeof site.contested!=='boolean'||site.known!==undefined&&typeof site.known!=='boolean')throw new Error('存档前线据点状态无效');
  if(site.berthId!==undefined&&(!harborAt(site)||!Number.isSafeInteger(site.berthId)||site.berthId<=0))throw new Error('船台维修状态无效');
  ids.add(site.id);
 }
}
