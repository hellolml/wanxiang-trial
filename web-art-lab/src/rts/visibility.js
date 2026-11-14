import {areAllied,allianceOf} from './alliances.js';
import {statsFor} from './definitions.js';
import {FRONTLINE_RULES,frontlineSiteActive} from './frontline-sites.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const spatialActive=u=>u.hp>0&&!u.embarkedIn;
const active=u=>u.hp>0&&!u.embarkedIn&&!(u.buildRemaining>0);
// Per-authority derived geometry never enters saves or worker/network views.
// Inputs are checked every tick; this caches exact cell coverage, not time.
const fogGeometry=new WeakMap();
export const entityDomain=u=>{const d=statsFor(u);return d.domain??(d.category==='air'?'air':d.category==='naval'?'sea':'ground');};

// The same deterministic grid is used by combat, sensors and collision queries.
// It is deliberately ephemeral: snapshots only contain authoritative entities.
export class SpatialIndex {
 constructor(units=[],size=8){this.size=size;this.cells=new Map();this.byId=new Map();this.teamMasks=new Map();this.orderedCells=[];this.rebuild(units);}
 rebuild(units){this.byId.clear();this.teamMasks.clear();this.orderedCells.length=0;for(const bucket of this.cells.values())bucket.length=0;for(const u of units)if(spatialActive(u)){this.byId.set(u.id,u);const key=this.key(u.x,u.z),team=u.team,mask=Number.isInteger(team)&&team>=0&&team<32?1<<team:null,previous=this.teamMasks.get(key);this.teamMasks.set(key,previous===null||mask===null?null:(previous??0)|mask);let bucket=this.cells.get(key);if(!bucket){bucket=[];this.cells.set(key,bucket);}if(!bucket.length)this.orderedCells.push(key);bucket.push(u);}this.orderedCells.sort((left,right)=>left-right);return this;}
 key(x,z){return (Math.floor(x/this.size)+32768)*65536+Math.floor(z/this.size)+32768;}
 query(p,r,excludeTeam,minimumId){
  const found=[],rr=r*r,exclude=excludeTeam!==undefined,mask=Number.isInteger(excludeTeam)&&excludeTeam>=0&&excludeTeam<32?1<<excludeTeam:null,minX=Math.floor((p.x-r)/this.size),maxX=Math.floor((p.x+r)/this.size),minZ=Math.floor((p.z-r)/this.size),maxZ=Math.floor((p.z+r)/this.size);
  const collect=key=>{const bucket=this.cells.get(key);if(!bucket?.length||mask!==null&&this.teamMasks.get(key)===mask)return;for(const u of bucket){if(exclude&&u.team===excludeTeam||minimumId!==undefined&&u.id<=minimumId)continue;const dx=p.x-u.x,dz=p.z-u.z;if(dx*dx+dz*dz<=rr)found.push(u);}};
  if((maxX-minX+1)*(maxZ-minZ+1)>this.orderedCells.length){
   const start=(minX+32768)*65536+minZ+32768,end=(maxX+32768)*65536+maxZ+32768;let lower=0,upper=this.orderedCells.length;
   while(lower<upper){const middle=(lower+upper)>>1;if(this.orderedCells[middle]<start)lower=middle+1;else upper=middle;}
   for(let index=lower;index<this.orderedCells.length;index++){const key=this.orderedCells[index];if(key>end)break;const row=key%65536-32768;if(row>=minZ&&row<=maxZ)collect(key);}
  }else for(let x=minX;x<=maxX;x++)for(let z=minZ;z<=maxZ;z++)collect((x+32768)*65536+z+32768);
  return found;
 }
}
export function rebuildSpatial(sim){sim.spatial=sim.spatial instanceof SpatialIndex?sim.spatial.rebuild(sim.units):new SpatialIndex(sim.units);sim.spatialUnitCount=sim.units.length;return sim.spatial;}
export function nearby(sim,p,r,excludeTeam,minimumId){if(sim.spatial&&sim.spatialUnitCount!==sim.units.length)rebuildSpatial(sim);return sim.spatial?sim.spatial.query(p,r,excludeTeam,minimumId):sim.units.filter(u=>(excludeTeam===undefined||u.team!==excludeTeam)&&(minimumId===undefined||u.id>minimumId)&&spatialActive(u)&&distance(p,u)<=r);}
export function fogEnabled(sim){return sim.fullInformation===true?false:sim.fogEnabled??sim.map==='frontier';}
export function jammerStrength(sim,team,p){let strength=0;for(const u of sim.sensorUnits??sim.units){const d=statsFor(u),r=d.jammerRange??d.jammer??0;if(active(u)&&!areAllied(sim,u.team,team)&&!(u.empUntil>sim.time)&&r&&distance(u,p)<=r)strength=Math.max(strength,d.jamStrength??.45);}return strength;}
export function updateVisibility(sim){
 const teams=[...new Set(sim.units.map(u=>u.team))],rows={teams:new Map(),cache:fogGeometry.get(sim)};if(!rows.cache){rows.cache={observers:new WeakMap(),teams:new Map()};fogGeometry.set(sim,rows.cache);}sim.sensorUnits=sim.units.filter(u=>active(u)&&(statsFor(u).jammerRange||statsFor(u).jammer));
 const fullInformation=!fogEnabled(sim),allVisible=fullInformation?sim.units.filter(spatialActive).map(u=>u.id):[];
 sim.visibility=Object.fromEntries(teams.map(t=>[t,new Set(allVisible)]));sim.visibilityCells=Object.fromEntries(teams.map(t=>[t,{}]));sim.explored??={};sim.radarContacts??={};sim.scans=(sim.scans??[]).filter(s=>s.until>sim.time);
 for(const observer of sim.units){if(!active(observer))continue;const d=statsFor(observer),team=observer.team,own=sim.visibility[team];own.add(observer.id);const jam=1-jammerStrength(sim,team,observer),disabled=observer.empUntil>sim.time;
  const sensorOnly=!(d.damage>0)&&(d.radarRange??d.detection??0)>0,vision=(d.vision??Math.max(12,(d.range??0)+2))*(disabled?.55:sensorOnly?jam:1),radar=disabled?0:(d.radarRange??d.detection??0)*jam,sonar=disabled?0:(d.sonarRange??d.sonar??(d.targets?.includes('submerged')?d.range:0))*jam;
  if(!fullInformation)revealCells(rows,team,observer,Math.max(vision,radar));
  if(fullInformation&&!radar)continue;
  // Vision is a team union: once revealed, another non-radar observer cannot
  // add information. Radar still refreshes its independent contact/lead data.
  for(const target of nearby(sim,observer,Math.max(vision,radar,sonar),team)){if(!radar&&own.has(target.id))continue;const td=statsFor(target),dist=distance(observer,target),sub=entityDomain(target)==='submerged',hidden=td.stealth||target.smokeUntil>sim.time&&dist>4,detected=sub?dist<=sonar:hidden?dist<=radar&&(d.detectsStealth??true):dist<=Math.max(vision,radar);
   if(!detected)continue;own.add(target.id);if(radar&&dist<=radar){sim.radarContacts[team]??={};sim.radarContacts[team][target.id]={x:target.x,z:target.z,until:sim.time+3};target.radarMarkedUntil=sim.time+.4;target.radarMarkedBy=team;}
  }
 }
 for(const site of sim.frontlineSites??[])if(frontlineSiteActive(sim,site)){
  const radius=FRONTLINE_RULES.vision*(1-jammerStrength(sim,site.owner,site)),own=sim.visibility[site.owner];if(!own)continue;
  if(!fullInformation)revealCells(rows,site.owner,site,radius);
  for(const target of nearby(sim,site,radius))if(entityDomain(target)!=='submerged'&&!statsFor(target).stealth&&(!(target.smokeUntil>sim.time)||distance(site,target)<=4))own.add(target.id);
 }
 for(const scan of sim.scans){if(!fullInformation)revealCells(rows,scan.team,scan,scan.radius);for(const target of nearby(sim,scan,scan.radius))if(entityDomain(target)!=='submerged'||scan.sonar)sim.visibility[scan.team]?.add(target.id);}
 if(!fullInformation)flushCells(sim,rows);
 sim.sonarBuoys=(sim.sonarBuoys??[]).filter(b=>b.until>sim.time);for(const buoy of sim.sonarBuoys)for(const target of nearby(sim,buoy,buoy.radius))if(entityDomain(target)==='submerged')sim.visibility[buoy.team]?.add(target.id);
 for(const contacts of Object.values(sim.radarContacts))for(const [id,p]of Object.entries(contacts))if(p.until<=sim.time)delete contacts[id];
 shareAllianceVision(sim,teams);
}
export function isVisibleTo(sim,team,u){if(!u||u.hp<=0||u.embarkedIn)return false;if(areAllied(sim,u.team,team)||!fogEnabled(sim))return true;if(!sim.visibility){rebuildSpatial(sim);updateVisibility(sim);}return !!sim.visibility[team]?.has(u.id);}
export function visibleUnits(sim,team=0){return sim.units.filter(u=>isVisibleTo(sim,team,u));}
export function targetDetected(sim,source,target){return isVisibleTo(sim,source.team,target);}
const cellKey=p=>`${Math.floor(p.x/4)},${Math.floor(p.z/4)}`;
// Keep unchanged row records even when a moving observer remains inside the
// same discrete cell boundaries. Stationary observers skip circle rasterization.
function revealCells(rows,team,p,r){
 let record=rows.cache.observers.get(p);
 if(!record||record.x!==p.x||record.z!==p.z||record.r!==r){
  const previous=record?.spans??[];let spans=previous,count=0;
  for(let z=Math.floor((p.z-r)/4);z<=Math.floor((p.z+r)/4);z++){
   const dz=z*4+2-p.z,rr=r*r-dz*dz;if(rr<0)continue;const dx=Math.sqrt(rr),lo=Math.ceil((p.x-dx-2)/4),hi=Math.floor((p.x+dx-2)/4);if(lo>hi)continue;
   const old=previous[count];if(old&&old.z===z&&old.lo===lo&&old.hi===hi){if(spans!==previous)spans.push(old);}else{if(spans===previous)spans=previous.slice(0,count);spans.push({z,lo,hi});}count++;
  }
  if(spans===previous&&count!==previous.length)spans=previous.slice(0,count);
  record={x:p.x,z:p.z,r,spans};rows.cache.observers.set(p,record);
 }
 let contributors=rows.teams.get(team);if(!contributors){contributors=[];rows.teams.set(team,contributors);}contributors.push(record.spans);
}
function flushCells(sim,rows){
 for(const [team,contributors]of rows.teams){
  let cache=rows.cache.teams.get(team);
  const explored=sim.explored[team]??={};
  if(!cache||contributors.length!==cache.contributors.length||contributors.some((spans,i)=>spans!==cache.contributors[i])){
   const teamRows={},cells={};for(const spans of contributors)for(const {z,lo,hi}of spans){const row=teamRows[z];if(row)mergeSpan(row,lo,hi);else teamRows[z]=[lo,hi];}
   for(const [z,spans]of Object.entries(teamRows))for(let i=0;i<spans.length;i+=2)for(let x=spans[i];x<=spans[i+1];x++){const key=`${x},${z}`;cells[key]=true;explored[key]=true;}
   cache={contributors,cells,explored};rows.cache.teams.set(team,cache);
  }
  sim.visibilityCells[team]=cache.cells;
  // Exploration is monotonic. A newly loaded/replaced map object must still be
  // seeded even if all of this team's sensor coverage is unchanged.
  if(cache.explored!==explored){Object.assign(explored,cache.cells);cache.explored=explored;}
 }
}
// Union integer row intervals as they arrive. Formation sensors mostly overlap,
// so one interval replaces dozens of duplicate spans and a per-tick full sort.
function mergeSpan(row,lo,hi){
 if(lo>row[row.length-1]+1){row.push(lo,hi);return;}
 let lower=0,upper=row.length/2;while(lower<upper){const mid=(lower+upper)>>1;if(row[mid*2+1]+1<lo)lower=mid+1;else upper=mid;}
 const start=lower*2;if(start<row.length&&lo>=row[start]&&hi<=row[start+1])return;
 let end=start;while(end<row.length&&row[end]<=hi+1){lo=Math.min(lo,row[end]);hi=Math.max(hi,row[end+1]);end+=2;}
 if(end===start)row.splice(start,0,lo,hi);else{row[start]=lo;row[start+1]=hi;if(end>start+2)row.splice(start+2,end-start-2);}
}
export function visibilityAt(sim,team,p){if(!fogEnabled(sim))return 2;if(!sim.visibility){rebuildSpatial(sim);updateVisibility(sim);}const key=cellKey(p);return sim.visibilityCells?.[team]?.[key]?2:sim.explored?.[team]?.[key]?1:0;}
export function pointVisible(sim,team,p){return visibilityAt(sim,team,p)===2;}

const allianceFogCache=new WeakMap();
function shareAllianceVision(sim,teams){
 if(!sim.allianceIds)return;const groups=new Map();for(const team of teams){const id=allianceOf(sim,team);if(!groups.has(id))groups.set(id,[]);groups.get(id).push(team);}
 let cache=allianceFogCache.get(sim);if(!cache){cache=new Map();allianceFogCache.set(sim,cache);}
 for(const [alliance,members]of groups){if(members.length<2)continue;const visible=new Set(),contacts={},explored=sim.explored[members[0]]??{};
  for(const team of members){for(const id of sim.visibility[team]??[])visible.add(id);if(sim.explored[team]!==explored)Object.assign(explored,sim.explored[team]??{});for(const [id,contact]of Object.entries(sim.radarContacts[team]??{}))if(!contacts[id]||contact.until>contacts[id].until)contacts[id]=contact;}
  for(const unit of sim.units)if(unit.hp>0&&!unit.embarkedIn&&allianceOf(sim,unit.team)===alliance)visible.add(unit.id);
  const inputs=members.map(team=>sim.visibilityCells[team]),previous=cache.get(alliance);let cells=previous?.cells;
  if(!previous||previous.inputs.length!==inputs.length||inputs.some((value,i)=>value!==previous.inputs[i])){cells=Object.assign({},...inputs);cache.set(alliance,{inputs,cells});}
  for(const team of members){sim.visibility[team]=visible;sim.visibilityCells[team]=cells;sim.explored[team]=explored;sim.radarContacts[team]=contacts;}
 }
}
