import {areAllied,allianceOf} from './alliances.js';
import {statsFor} from './definitions.js';
import {explorationHistory,revealCell,mergeExploration,visibleRuns,explorationId,sortedCellRuns} from './exploration-log.js';
import {HARBOR_RULES,harborAt} from './reef-harbors.js';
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
 constructor(units=[],size=8){this.size=size;this.cells=new Map();this.byId=new Map();this.teamMasks=new Map();this.sectors=new Map();this.orderedCells=[];this.pool=[];this.slots=[];this.rebuild(units);}
 // Combat, separation and sensors share references to the same units. Motion
 // within a cell does not change membership. Preserve order and team masks
 // only when every active unit still occupies exactly the same slot.
 unchanged(units){
  let i=0;
  for(const u of units)if(spatialActive(u)){
   const slot=this.slots[i++];
   if(!slot||slot.unit!==u||slot.id!==u.id||slot.team!==u.team||slot.key!==this.key(u.x,u.z))return false;
  }
  return i===this.slots.length;
 }
 rebuild(units){
  if(this.unchanged(units))return this;
  let count=0;
  // Reuse storage, not coordinates. A fleet can visit tens of thousands of
  // cells in a long match, but only the currently occupied ones need clearing.
  this.byId.clear();this.teamMasks.clear();this.orderedCells.length=0;
  for(const bucket of this.cells.values()){bucket.length=0;this.pool.push(bucket);}
  this.cells.clear();
  for(const u of units)if(spatialActive(u)){
   this.byId.set(u.id,u);
   const key=this.key(u.x,u.z),team=u.team,mask=Number.isInteger(team)&&team>=0&&team<32?1<<team:null;
   const slot=this.slots[count]??={};
   slot.unit=u;slot.id=u.id;slot.team=team;slot.key=key;count++;
   const previous=this.teamMasks.get(key);
   this.teamMasks.set(key,previous===null||mask===null?null:(previous??0)|mask);
   let bucket=this.cells.get(key);
   if(!bucket){
    bucket=this.pool.pop()??[];this.cells.set(key,bucket);this.orderedCells.push(key);
   }
   bucket.push(u);
  }
  this.slots.length=count;
  this.orderedCells.sort((left,right)=>left-right);
  // For widely separated armies, a sensor query can reject whole 8x8
  // blocks with no enemies. Never use this summary to order candidates.
  this.sectors.clear();
  if(count>=96)for(const key of this.orderedCells){
   const sector=Math.floor(key/524288)*8192+Math.floor(key%65536/8);
   const mask=this.teamMasks.get(key),old=this.sectors.get(sector);
   this.sectors.set(sector,mask===null||old===null?null:(old??0)|mask);
  }
  return this;
 }
 key(x,z){return (Math.floor(x/this.size)+32768)*65536+Math.floor(z/this.size)+32768;}
 couldContainOpponent(minX,minZ,maxX,maxZ,mask){
  const left=Math.floor((minX+32768)/8),right=Math.floor((maxX+32768)/8);
  const bottom=Math.floor((minZ+32768)/8),top=Math.floor((maxZ+32768)/8);
  // Large/global queries already have an efficient ordered-cell sweep.
  if(right-left>3||top-bottom>3||bottom<0||top>=8192||left<0||right>=8192)return true;
  for(let x=left;x<=right;x++)for(let z=bottom;z<=top;z++){
   const teams=this.sectors.get(x*8192+z);
   if(teams!==undefined&&teams!==mask)return true;
  }
  return false;
 }
 query(p,r,excludeTeam,minimumId){
  const found=[],rr=r*r,exclude=excludeTeam!==undefined,mask=Number.isInteger(excludeTeam)&&excludeTeam>=0&&excludeTeam<32?1<<excludeTeam:null,minX=Math.floor((p.x-r)/this.size),maxX=Math.floor((p.x+r)/this.size),minZ=Math.floor((p.z-r)/this.size),maxZ=Math.floor((p.z+r)/this.size);
  if(mask!==null&&r>=this.size*1.5&&this.sectors.size&&!this.couldContainOpponent(minX,minZ,maxX,maxZ,mask))return found;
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
  const dock=harborAt(site);
  if(dock){
   const reach=HARBOR_RULES.vision*(1-jammerStrength(sim,site.owner,dock));
   if(!fullInformation)revealCells(rows,site.owner,dock,reach);
   for(const target of nearby(sim,dock,reach)){
    if(entityDomain(target)==='submerged'||statsFor(target).stealth||target.smokeUntil>sim.time&&distance(target,dock)>4)continue;
    own.add(target.id);
   }
  }
 }
 for(const scan of sim.scans){if(!fullInformation)revealCells(rows,scan.team,scan,scan.radius);for(const target of nearby(sim,scan,scan.radius))if(entityDomain(target)!=='submerged'||scan.sonar)sim.visibility[scan.team]?.add(target.id);}
 if(!fullInformation)flushCells(sim,rows);
 sim.sonarBuoys=(sim.sonarBuoys??[]).filter(b=>b.until>sim.time);for(const buoy of sim.sonarBuoys)for(const target of nearby(sim,buoy,buoy.radius))if(entityDomain(target)==='submerged')sim.visibility[buoy.team]?.add(target.id);
 for(const contacts of Object.values(sim.radarContacts))for(const [id,p]of Object.entries(contacts))if(p.until<=sim.time)delete contacts[id];
 shareAllianceVision(sim,teams,rows);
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
function rasterSpans(rows,cells,previous){
 const history=explorationHistory(cells);
 for(const z in rows){
  const spans=rows[z],old=previous?.[z];
  if(old&&old.length===spans.length&&spans.every((edge,i)=>edge===old[i]))continue;
  // Discovery is append-only. A single moving sensor can change a long
  // merged row by just one cell. Walk the ordered difference, retaining the
  // same insertion order as a full raster even when intervals split or join.
  let j=0;
  for(let i=0;i<spans.length;i+=2){
   const hi=spans[i+1];
   let x=spans[i];
   while(old&&j<old.length&&old[j+1]<x)j+=2;
   while(old&&j<old.length&&old[j]<=hi){
    for(;x<old[j];x++)revealCell(cells,x,+z,history);
    x=old[j+1]+1;
    if(x>hi)break;
    j+=2;
   }
   for(;x<=hi;x++)revealCell(cells,x,+z,history);
  }
 }
 return cells;
}

// Distant armies often have no viewer. Keep their exact row spans and expand
// to the regular ordered cell table only for a reader (AI, ally, view or save).
// A replaced table and any previous snapshot stay independent.
const lazyCoverage=new WeakMap();
function exposeCoverage(tables,team,cache){
 let layers=lazyCoverage.get(tables);
 if(cache.cells){
  if(layers)delete layers[team];
  tables[team]=cache.cells;return;
 }
 if(!layers){layers=Object.create(null);lazyCoverage.set(tables,layers);}
 layers[team]=cache;
 const assign=value=>{
  delete layers[team];
  Object.defineProperty(tables,team,{value,writable:true,enumerable:true,configurable:true});
 };
 Object.defineProperty(tables,team,{
  enumerable:true,configurable:true,set:assign,
  get(){
   if(!cache.cells){
    cache.cells={};
    // One union in seat order, retaining deterministic key order without
    // expanding every participating team's table first.
    if(cache.packed){
     const data=cache.packed;
     for(let i=0;i<data.length;i+=3)for(let x=data[i+1];x<=data[i+2];x++)revealCell(cache.cells,x,data[i]);
    }else if(cache.layers){for(const spans of cache.layers)if(spans)rasterSpans(spans,cache.cells);}
    else rasterSpans(cache.spans,cache.cells);
   }
   assign(cache.cells);return cache.cells;
  }
 });
}

function flushCells(sim,rows){
 for(const [team,contributors]of rows.teams){
  let cache=rows.cache.teams.get(team);
  const explored=sim.explored[team]??={};
  if(!cache||contributors.length!==cache.contributors.length||contributors.some((spans,i)=>spans!==cache.contributors[i])){
   const teamRows={};for(const spans of contributors)for(const {z,lo,hi}of spans){const row=teamRows[z];if(row)mergeSpan(row,lo,hi);else teamRows[z]=[lo,hi];}
   // Keep discovery order identical to a full raster for deterministic saves.
   rasterSpans(teamRows,explored,cache?.explored===explored?cache.spans:null);
   cache={contributors,spans:teamRows,explored};rows.cache.teams.set(team,cache);
  }
  if(cache.explored!==explored){rasterSpans(cache.spans,explored);cache.explored=explored;}
  if(sim.mapId==='four-continents')exposeCoverage(sim.visibilityCells,team,cache);
  else sim.visibilityCells[team]=cache.cells??=rasterSpans(cache.spans,{});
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
// A frame is independent of earlier visibility frames. Send signed grid
// coordinates in the original traversal order. Never transfer a live buffer.
export function packWorkerCoverage(tables,team){
 const cache=lazyCoverage.get(tables)?.[team];
 if(!cache||cache.cells||!Object.hasOwn(tables,team))return visibleRuns(tables?.[team]);
 const layers=cache.layers??[cache.spans];
 let count=0;
 for(const rows of layers)if(rows)for(const z in rows)count+=rows[z].length/2;
 const packed=new Int16Array(count*3);
 let cursor=0;
 for(const rows of layers)if(rows)for(const z in rows){
  const spans=rows[z];
  if(+z< -1024||+z>=1024||spans[0]< -1024||spans.at(-1)>=1024)return null;
  for(let i=0;i<spans.length;i+=2){
   packed[cursor++]=+z;packed[cursor++]=spans[i];packed[cursor++]=spans[i+1];
  }
 }
 return packed;
}

// A room may have several clients sharing one alliance view. Convert the
// current row union once without expanding it into thousands of string keys.
export function networkCoverage(tables,team){
 const cache=lazyCoverage.get(tables)?.[team];
 if(!cache||cache.cells||!Object.hasOwn(tables,team))return sortedCellRuns(tables?.[team]??{});
 if(cache.networkRuns)return cache.networkRuns;
 const rows=cache.spans??{};
 if(cache.layers)for(const layer of cache.layers)if(layer)for(const z in layer){
  const row=rows[z],spans=layer[z];
  if(!row)rows[z]=spans.slice();
  else for(let i=0;i<spans.length;i+=2)mergeSpan(row,spans[i],spans[i+1]);
 }
 const runs=[];
 for(const z of Object.keys(rows).map(Number).sort((a,b)=>a-b)){
  const spans=rows[z];
  for(let i=0;i<spans.length;i+=2){
   const start=explorationId(spans[i],z);
   if(start===null||explorationId(spans[i+1],z)===null)return null;
   runs.push(start,spans[i+1]-spans[i]+1);
  }
 }
 cache.networkRuns=runs;
 return runs;
}

export function installPackedCoverage(tables,team,packed){
 if(!(packed instanceof Int16Array)||packed.length%3||packed.length>3_300_000)throw new Error('战场视野帧格式无效');
 const spans={};
 for(let i=0;i<packed.length;i+=3){
  const z=packed[i],lo=packed[i+1],hi=packed[i+2];
  if(z< -1024||z>=1024||lo< -1024||hi>=1024||lo>hi)throw new Error('战场视野帧坐标无效');
  const row=spans[z];
  if(row)mergeSpan(row,lo,hi);else spans[z]=[lo,hi];
 }
 exposeCoverage(tables,team,{spans,packed});
}

// Renderers can use the typed coverage. Readers of the historical public
// cell table still get a regular object in the same key order on demand.
export function packedCoverage(sim,team){
 const data=lazyCoverage.get(sim.visibilityCells)?.[team];
 return data?.packed&&Object.hasOwn(sim.visibilityCells,team)?data:null;
}

export function containsCell(row,x){
 if(row)for(let i=0;i<row.length&&row[i]<=x;i+=2)if(x<=row[i+1])return true;
 return false;
}
export function visibilityAt(sim,team,p){
 if(!fogEnabled(sim))return 2;
 if(!sim.visibility){rebuildSpatial(sim);updateVisibility(sim);}
 const cache=lazyCoverage.get(sim.visibilityCells)?.[team];
 // Strategic AI asks about individual points. Answer directly from spans
 // without building the entire current visibility table for every AI seat.
 if(cache&&!cache.cells&&Object.hasOwn(sim.visibilityCells,team)){
  const x=Math.floor(p.x/4),z=Math.floor(p.z/4);
  if(cache.layers?cache.layers.some(layer=>containsCell(layer?.[z],x)):containsCell(cache.spans[z],x))return 2;
  return sim.explored?.[team]?.[x+','+z]?1:0;
 }
 const key=cellKey(p);
 return sim.visibilityCells?.[team]?.[key]?2:sim.explored?.[team]?.[key]?1:0;
}
export function pointVisible(sim,team,p){return visibilityAt(sim,team,p)===2;}

const allianceFogCache=new WeakMap();
function shareAllianceVision(sim,teams,rows){
 if(!sim.allianceIds)return;const groups=new Map();for(const team of teams){const id=allianceOf(sim,team);if(!groups.has(id))groups.set(id,[]);groups.get(id).push(team);}
 let cache=allianceFogCache.get(sim);if(!cache){cache=new Map();allianceFogCache.set(sim,cache);}
 for(const [alliance,members]of groups){if(members.length<2)continue;const visible=new Set(),contacts={},explored=sim.explored[members[0]]??{};
  for(const team of members){for(const id of sim.visibility[team]??[])visible.add(id);if(sim.explored[team]!==explored)mergeExploration(explored,sim.explored[team]??{});for(const [id,contact]of Object.entries(sim.radarContacts[team]??{}))if(!contacts[id]||contact.until>contacts[id].until)contacts[id]=contact;}
  for(const unit of sim.units)if(unit.hp>0&&!unit.embarkedIn&&allianceOf(sim,unit.team)===alliance)visible.add(unit.id);
  const lazy=sim.mapId==='four-continents';
  // Ignore a dead or disabled observer's stale geometry from a previous tick.
  const inputs=members.map(team=>lazy?(rows.teams.has(team)?rows.cache.teams.get(team).spans:null):sim.visibilityCells[team]);
  let union=cache.get(alliance);
  if(!union||union.inputs.length!==inputs.length||inputs.some((value,i)=>value!==union.inputs[i])){
   union=lazy?{inputs,layers:inputs}:{inputs,cells:Object.assign({},...inputs)};
   cache.set(alliance,union);
  }
  for(const team of members){
   sim.visibility[team]=visible;sim.explored[team]=explored;sim.radarContacts[team]=contacts;
   // The old table may still have a getter installed for the individual seat.
   if(lazy)delete sim.visibilityCells[team];
   exposeCoverage(sim.visibilityCells,team,union);
  }
 }
}
