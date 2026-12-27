import {areAllied,canControl,validateAllianceOptions} from './alliances.js';
import {CHECKPOINT_VERSION,MAX_IMPORT_BYTES,packCheckpoint,unpackCheckpoint,restoreLegacyFog} from './checkpoint.js';
import {validateCampaignState} from './campaign.js';
import {marchView} from './march-view.js';
import {validateMarchOrder} from './sea-lift.js';
import {projectCrossings,validateCrossings} from './strait-works.js';
import {validateSalvage} from './reef-harbors.js';
import {validateStrategicAIState} from './strategic-ai.js';
import {validateStraitVictory} from './strait-victory.js';
import {projectFrontlineSites,validateFrontlineSites} from './frontline-sites.js';
import {getMapDefinition,LEGACY_MAP_ID} from './maps.js';
import {FOUR_CONTINENTS,packFourContinentsGrid,unpackFourContinentsGrid} from './four-continents.js';
import {watchExploration,unpackExploredRows,encodeVisionRows,decodeVisionRows} from './exploration-log.js';
import {BaseBattle} from './base-battle.js';
import {ENTITIES} from './definitions.js';
import {isVisibleTo,visibilityAt,rebuildSpatial,updateVisibility,networkCoverage,installPackedCoverage} from './visibility.js';

export const SAVE_VERSION=1;
const ephemeral=new Set(['bounds','spatial','spatialUnitCount','sensorUnits','interceptors','shieldProviders','hasteProviders','supportUnitCount','navigationCache']);
const typedTypes={Uint8Array,Uint16Array,Uint32Array,Int8Array,Int16Array,Int32Array,Float32Array,Float64Array};
function encode(value){
 if(value instanceof Set)return {$type:'Set',values:[...value].map(encode)};
 if(value instanceof Map)return {$type:'Map',values:[...value].map(([k,v])=>[encode(k),encode(v)])};
 if(ArrayBuffer.isView(value))return {$type:value.constructor.name,values:Array.from(value)};
 if(typeof value==='number'&&!Number.isFinite(value))return {$type:'Number',value:String(value)};
 // A secondary weapon can fire before slot zero. JSON writes holes as
 // null, so normalize them in in-memory snapshots too, without mutating units.
 if(Array.isArray(value)){
  const result=new Array(value.length);
  for(let i=0;i<value.length;i++)result[i]=value[i]===undefined?null:encode(value[i]);
  return result;
 }
 if(value&&typeof value==='object'){
  // Project each field once. Deep snapshots contain thousands of short
  // objects, so avoid building several arrays of entries per object.
  const result={};
  for(const key of Object.keys(value)){
   const field=value[key];
   if(field===undefined||typeof field==='function')continue;
   if(key==='__proto__')throw new Error('存档字段无效');
   result[key]=encode(field);
  }
  return result;
 }
 return value;
}
function decode(value,depth=0){
 if(depth>70)throw new Error('存档嵌套过深');if(!value||typeof value!=='object')return value;
 if(Array.isArray(value))return value.map(v=>decode(v,depth+1));
 if(value.$type==='Set')return new Set(value.values.map(v=>decode(v,depth+1)));
 if(value.$type==='Map')return new Map(value.values.map(([k,v])=>[decode(k,depth+1),decode(v,depth+1)]));
 if(Object.hasOwn(typedTypes,value.$type)){
  if(!Array.isArray(value.values)||value.values.length>1_100_000||!value.values.every(Number.isFinite))throw new Error('存档数组无效');
  return new typedTypes[value.$type](value.values);
 }
 if(value.$type==='Number'){if(!['Infinity','-Infinity','NaN'].includes(value.value))throw new Error('无效数值');return Number(value.value);}
 const result={};
 for(const key of Object.keys(value)){
  if(key==='__proto__'||key==='constructor'||key==='prototype')throw new Error('存档字段无效');
  result[key]=decode(value[key],depth+1);
 }
 return result;
}
function freeze(value){if(!value||typeof value!=='object'||Object.isFrozen(value))return value;for(const v of Object.values(value))freeze(v);return Object.freeze(value);}
// Network snapshots repeat the same immutable terrain. Intern only validated
// network worlds so render-height/terrain caches survive subsequent snapshots.
const networkWorlds=new Map();
// Only the live renderer opts into an append-only discovery table. Offline
// decoding, replays, imports and other clients get independent snapshots.
const pollHistories=new WeakMap();
function compressedGrid(world){
 const {terrain,elevation,...metadata}=world;
 return {...metadata,archipelagoRuns:packFourContinentsGrid(terrain,elevation)};
}
function networkWorld(world,key){
 key??=world.mapId===FOUR_CONTINENTS.id?'islands:'+JSON.stringify(compressedGrid(world)):JSON.stringify(world);
 const value=networkWorlds.get(key)??freeze(world);
 networkWorlds.delete(key);networkWorlds.set(key,value);
 if(networkWorlds.size>8)networkWorlds.delete(networkWorlds.keys().next().value);
 return value;
}
const point=p=>p&&typeof p==='object'&&Number.isFinite(p.x)&&Number.isFinite(p.z);
const nonnegative=n=>Number.isFinite(n)&&n>=0;
// Compact polling is opt-in. Normal saves, old clients and other maps keep
// their previous formats. Never infer a remote grid from a local map name.
function compactProjection(view,frame){
 view.world=compressedGrid(view.world);
 const team=view.playerTeam,cells=view.explored?.[team];
 if(team!==null&&cells){
  if(frame){view.explored={};view.visibilityCells={};view.visionRows=frame;return;}
  const history=watchExploration(cells);
  if(!history.invalid){
   view.explored={};
   view.exploredRuns=history.runs;
  }
 }
}

function expandProjection(state){
 const w=state.world;
 if(w?.archipelagoRuns===undefined&&state.exploredRuns===undefined&&state.visionRows===undefined)return {};
 if(state.networkView!==true||state.mapId!==FOUR_CONTINENTS.id||w?.mapId!==state.mapId||
    w.terrain!==undefined||w.elevation!==undefined||!Array.isArray(w.archipelagoRuns))throw new Error('联机地图编码无效');
 const {exploredRuns,visionRows}=state;
 if(visionRows!==undefined){
  if(exploredRuns!==undefined||Object.keys(state.explored??{}).length||Object.keys(state.visibilityCells??{}).length)throw new Error('联机视野编码冲突');
  delete state.visionRows;
 }
 if(exploredRuns!==undefined||visionRows!==undefined){
  const team=state.playerTeam;
  if(!Number.isInteger(team)||team<0||team>=state.playerCount||state.observer)throw new Error('联机探索阵营无效');
  delete state.exploredRuns;
 }
 const key='islands:'+JSON.stringify(w);
 const cached=networkWorlds.get(key);
 if(cached)state.world=cached;
 else{
  Object.assign(w,unpackFourContinentsGrid(w.archipelagoRuns));
  delete w.archipelagoRuns;
 }
 return {key,cached:!!cached,exploredRuns,visionRows};
}

function validateShape(state,cached=false){
 const n=state.playerCount,w=state.world;
 if(state.map!=='frontier'||state.time<0)throw new Error('存档地图无效');
 if(w.terrain){
  const cells=w.cols*w.rows;
  const large=state.mapId===FOUR_CONTINENTS.id;
  const {width,depth,cellSize,topologyVersion,layoutRevision}=FOUR_CONTINENTS;
  const layoutOK=large
   ? w.topologyVersion===topologyVersion && (w.layoutRevision===layoutRevision||w.layoutRevision===5) && n<=FOUR_CONTINENTS.maxPlayers && w.cellSize===cellSize &&
     (w.deployment===undefined||w.deployment==='classic'||w.deployment==='encounter'&&n<=4) && Array.isArray(w.spawnLocations)&&w.spawnLocations.length===n &&
     w.cols===width/cellSize && w.rows===depth/cellSize && w.minX===-width/2 && w.minZ===-depth/2 &&
     (w.terrain instanceof Uint8Array||Array.isArray(w.terrain)) && (w.elevation instanceof Int8Array||Array.isArray(w.elevation)) &&
     w.elevation.length===cells && (cached||w.elevation.every(h=>Number.isInteger(h)&&h>=-1&&h<=2))
   : w.topologyVersion===1 && w.cellSize===4 && cells<=65536 && Array.isArray(w.terrain);
  if(!layoutOK||!getMapDefinition(state.mapId)||state.mapId!==w.mapId||!Number.isInteger(w.cols)||!Number.isInteger(w.rows)||
     w.cols*w.cellSize!==w.maxX-w.minX||w.rows*w.cellSize!==w.maxZ-w.minZ||w.terrain.length!==cells||
     !cached&&w.terrain.some(t=>!Number.isInteger(t)||t<0||t>4))throw new Error('存档地图拓扑无效');
  // Network worlds are recursively frozen. Only local games keep typed buffers.
  if(large&&state.networkView&&!cached){w.terrain=Array.from(w.terrain);w.elevation=Array.from(w.elevation);}
 }
 else if(!(w.minZ<w.waterMaxZ&&w.waterMaxZ<w.coastZ&&w.coastZ<w.maxZ))throw new Error('存档地图无效');
 if(state.fogEnabled!==undefined&&typeof state.fogEnabled!=='boolean')throw new Error('存档迷雾规则无效');
 validateAllianceOptions(n,state.allianceIds,state.sharedControl===undefined?false:state.sharedControl);if(state.winnerAlliance!==undefined&&state.winnerAlliance!==null&&(!Number.isInteger(state.winnerAlliance)||state.winnerAlliance<0||state.winnerAlliance>=32))throw new Error('存档胜利联盟无效');
 if(state.controlGroups!==undefined){if(!state.controlGroups||typeof state.controlGroups!=='object'||Array.isArray(state.controlGroups))throw new Error('存档编队无效');for(const [team,groups]of Object.entries(state.controlGroups)){if(!/^\d+$/.test(team)||Number(team)>=n||!groups||!Array.isArray(groups)||groups.length!==10)throw new Error('存档编队玩家无效');for(const [slot,ids]of Object.entries(groups))if(!/^[0-9]$/.test(slot)||!Array.isArray(ids)||ids.length>120||new Set(ids).size!==ids.length||ids.some(id=>!Number.isSafeInteger(id)||id<=0))throw new Error('存档编队成员无效');}}
 if(state.aiSchedule!==undefined&&state.aiSchedule!==null){const a=state.aiSchedule;if(!Array.isArray(a.teams)||a.teams.length>32||new Set(a.teams).size!==a.teams.length||a.teams.some(t=>!Number.isInteger(t)||t<0||t>=n||!state.aiTeams.includes(t))||!Number.isInteger(a.cursor)||a.cursor<0||a.cursor>a.teams.length||!Number.isFinite(a.startedAt)||a.startedAt<0||a.startedAt>state.time)throw new Error('存档 AI 调度无效');}
 for(const field of ['oil','nodes','bases','spawnLocations'])if(!Array.isArray(state[field])||state[field].length<n||!state[field].every(point))throw new Error(`存档缺少有效地图资源：${field}`);
 for(const node of state.nodes)if((node.amount!==undefined&&!nonnegative(node.amount))||(node.initialAmount!==undefined&&!nonnegative(node.initialAmount)))throw new Error('存档矿藏数量无效');
 for(const field of ['aiTeams','eliminated'])if(!Array.isArray(state[field])||state[field].some(t=>!Number.isInteger(t)||t<0||t>=n)||new Set(state[field]).size!==state[field].length)throw new Error(`存档阵营数据无效：${field}`);
 for(const field of ['events','projectiles','pendingShots','firePatches'])if(!Array.isArray(state[field]))throw new Error(`存档缺少战斗列表：${field}`);
 for(const field of ['wrecks','scans','sonarBuoys'])if(state[field]!==undefined&&(!Array.isArray(state[field])||!state[field].every(point)))throw new Error(`存档战术列表无效：${field}`);
 if(state.research!==undefined&&(!state.research||typeof state.research!=='object'||Array.isArray(state.research)||Object.values(state.research).some(a=>!Array.isArray(a)||a.some(id=>typeof id!=='string'))))throw new Error('存档研究数据无效');
 if(state.visibility!==undefined&&state.visibility!==null&&(!state.visibility||typeof state.visibility!=='object'||Object.values(state.visibility).some(v=>!(v instanceof Set))))throw new Error('存档视野数据无效');
 for(const u of state.units){
  if(!nonnegative(u.buildRemaining)||!Array.isArray(u.buildJobs)||u.buildJobs.some(id=>!Number.isSafeInteger(id)||id<=0))throw new Error('存档施工进度无效');
  for(const field of ['goal','rally','attackGoal'])if(u[field]!==undefined&&u[field]!==null&&!point(u[field]))throw new Error('存档单位指令无效');
  if(u.orderQueue!==undefined){if(!Array.isArray(u.orderQueue)||u.orderQueue.length>32)throw new Error('存档指令队列无效');for(const order of u.orderQueue){if(!order||!['move','attackMove','attack','guard','follow','repair','patrol'].includes(order.type))throw new Error('存档指令种类无效');validateMarchOrder(state,u,order);if(['move','attackMove'].includes(order.type)&&!point(order.point))throw new Error('存档指令位置无效');if(['attack','guard','follow','repair'].includes(order.type)&&(!Number.isSafeInteger(order.targetId)||order.targetId<=0))throw new Error('存档目标标识无效');if(order.combatTargetId!==undefined&&order.combatTargetId!==null&&(!Number.isSafeInteger(order.combatTargetId)||order.combatTargetId<=0))throw new Error('存档交战标识无效');if(order.leashOrigin!==undefined&&order.leashOrigin!==null&&!point(order.leashOrigin))throw new Error('存档交战起点无效');if(order.lastKnownPoint!==undefined&&!point(order.lastKnownPoint))throw new Error('存档目标记忆位置无效');if(order.type==='patrol'&&(!Array.isArray(order.points)||order.points.length<1||order.points.length>16||!order.points.every(point)||!Number.isInteger(order.waypoint)||order.waypoint<0||order.waypoint>=order.points.length||![1,-1].includes(order.direction)))throw new Error('存档巡逻路线无效');}}
  if(u.route!==undefined&&u.route!==null&&(!Array.isArray(u.route)||!u.route.every(point)))throw new Error('存档导航路径无效');
  if(u.modules!==undefined&&(!Array.isArray(u.modules)||u.modules.some(id=>typeof id!=='string')))throw new Error('存档模块无效');
  for(const field of ['upgrade','refit','moduleJob','deployJob','ammoJob','strikeJob','researchJob','reclaimJob','recycleJob']){const job=u[field];if(job===undefined||job===null)continue;if(!nonnegative(job.remaining)||!Number.isFinite(job.total)||job.total<=0||job.remaining>job.total+.00001||(job.cost!==undefined&&!nonnegative(job.cost)))throw new Error(`存档任务进度无效：${field}`);}
  if(u.refit&&!nonnegative(u.refit.cost)||u.moduleJob&&!nonnegative(u.moduleJob.cost))throw new Error('存档整备费用无效');
  if(u.deployJob&&!Object.hasOwn(ENTITIES,u.deployJob.kind)||u.strikeJob&&!point(u.strikeJob.point))throw new Error('存档战术任务无效');
  if(u.unloadJob&&(!nonnegative(u.unloadJob.remaining)||!Number.isFinite(u.unloadJob.interval)||u.unloadJob.interval<=0||!Array.isArray(u.unloadJob.entries)||u.unloadJob.entries.some(e=>!Number.isSafeInteger(e.id)||!point(e.point))))throw new Error('存档卸载任务无效');
 }
 for(const p of [...state.projectiles,...state.pendingShots,...state.firePatches])if(!p.source||!Object.hasOwn(ENTITIES,p.source.kind)||!Number.isInteger(p.source.team)||p.source.team<0||p.source.team>=n||!p.profile||!nonnegative(p.profile.damage)||!Array.isArray(p.profile.targets))throw new Error('存档弹丸配置无效');
}
export function serializeBattle(sim,{storage=false}={}){
 const state=Object.fromEntries(Object.entries(sim).filter(([k])=>!ephemeral.has(k)));
 if(storage&&sim.mapId===FOUR_CONTINENTS.id&&!sim.networkView){
  const checkpoint=packCheckpoint(state);
  return {format:'wanxiang-rts',version:CHECKPOINT_VERSION,state:encode(state),checkpoint};
 }
 return {format:'wanxiang-rts',version:SAVE_VERSION,state:encode(state)};
}
export function deserializeBattle(input,{poll}={}){
 if(typeof input==='string'&&input.length>MAX_IMPORT_BYTES)throw new Error('存档文件超过 160 MB');
 const snapshot=typeof input==='string'?JSON.parse(input):input;
 const compact=snapshot?.version===CHECKPOINT_VERSION;
 if(snapshot?.format!=='wanxiang-rts'||(!compact&&(snapshot.version!==SAVE_VERSION||snapshot.checkpoint!==undefined)))throw new Error('存档格式或版本不受支持');
 const raw=snapshot.state,legacy=!compact&&raw?.mapId===FOUR_CONTINENTS.id&&!raw.networkView;
 const state=decode(legacy?{...raw,explored:undefined,visibilityCells:undefined}:raw);if(!state||!Array.isArray(state.units)||state.units.length>12000||!Array.isArray(state.wallet)||!Number.isInteger(state.playerCount)||state.playerCount<2||state.playerCount>32||!Number.isFinite(state.time))throw new Error('存档缺少有效战斗状态');
 // Older filtered room snapshots represented an unresearched team as {}.
 if(state.networkView&&state.research&&typeof state.research==='object')for(const [team,research]of Object.entries(state.research))if(research&&typeof research==='object'&&!Array.isArray(research)&&Object.keys(research).length===0)state.research[team]=[];
 const w=state.world;if(!w||!['minX','maxX','minZ','maxZ'].every(k=>Number.isFinite(w[k]))||w.minX>=w.maxX||w.minZ>=w.maxZ)throw new Error('存档地图无效');
 for(const field of ['wallet','spent','earned','banked'])if(!Array.isArray(state[field])||state[field].length!==state.playerCount||state[field].some(n=>!Number.isFinite(n)||n<-.00001))throw new Error('存档经济数据无效');
 if(!Array.isArray(state.teams)||state.teams.length!==state.playerCount||state.teams.some((n,i)=>n!==i))throw new Error('存档阵营无效');
 if(compact)unpackCheckpoint(state,snapshot.checkpoint);
 else if(legacy)restoreLegacyFog(state,raw);
 const projection=expandProjection(state);
 validateShape(state,projection.cached);validateCampaignState(state);validateStrategicAIState(state);validateFrontlineSites(state);validateStraitVictory(state);validateSalvage(state);validateCrossings(state);
 if(state.networkView&&state.world.terrain)state.world=networkWorld(state.world,projection.key);
 const ids=new Set();for(const u of state.units){if(!Object.hasOwn(ENTITIES,u.kind)||!Number.isInteger(u.id)||ids.has(u.id)||!Number.isInteger(u.team)||u.team<0||u.team>=state.playerCount||![u.x,u.z,u.hp].every(Number.isFinite))throw new Error('存档包含无效单位');if(!Number.isInteger(u.level)||u.level<1||u.level>3||!Array.isArray(u.queue)||!Array.isArray(u.buildJobs))throw new Error('存档单位进度无效');for(const job of u.queue)if(!Object.hasOwn(ENTITIES,job.kind)||![job.cost,job.total,job.remaining].every(Number.isFinite)||job.cost<0||job.total<=0||job.remaining<0)throw new Error('存档生产队列无效');ids.add(u.id);}
 if(!Number.isSafeInteger(state.nextId)||state.nextId<=Math.max(0,...ids)||!['projectiles','pendingShots','firePatches'].every(k=>Array.isArray(state[k])))throw new Error('存档标识或弹丸状态无效');
 for(const key of ephemeral)delete state[key];
 const sim=Object.assign(Object.create(BaseBattle.prototype),state);sim.bounds=sim.world;sim.mapId??=LEGACY_MAP_ID;sim.fogEnabled??=true;sim.allianceIds??=Array.from({length:sim.playerCount},(_,i)=>i);sim.sharedControl??=false;sim.controlGroups??={};sim.events??=[];sim.eliminated??=[];sim.teams??=Array.from({length:sim.playerCount},(_,i)=>i);
 for(const list of [sim.projectiles,sim.pendingShots,sim.firePatches])for(const p of list??[]){p.profile=freeze(p.profile);p.source=freeze(p.source);if(p.hitIds!==undefined&&!(p.hitIds instanceof Set))p.hitIds=new Set(p.hitIds);}
 rebuildSpatial(sim);
 if(projection.visionRows!==undefined){
  const last=poll&&pollHistories.get(poll),team=sim.playerTeam;
  const previous=last&&last.roomId===poll.roomId&&last.team===team&&last.time<=sim.time?last:null;
  const {cells,coverage}=decodeVisionRows(projection.visionRows,previous);
  sim.explored={[team]:cells};sim.visibilityCells={};
  installPackedCoverage(sim.visibilityCells,team,coverage);
  if(poll)pollHistories.set(poll,{roomId:poll.roomId,team,time:sim.time,cells,revision:projection.visionRows.revision});
 }else if(projection.exploredRuns!==undefined){
  const last=poll&&pollHistories.get(poll),team=sim.playerTeam;
  const previous=last&&last.roomId===poll.roomId&&last.team===team&&last.time<=sim.time?last.cells:null;
  const cells=unpackExploredRows(projection.exploredRuns,previous);
  sim.explored={[team]:cells};
  if(poll)pollHistories.set(poll,{roomId:poll.roomId,team,time:sim.time,cells});
 }else if(poll)pollHistories.delete(poll);
 return sim;
}
export const saveBattle=sim=>JSON.stringify(serializeBattle(sim,{storage:true}));
export const loadBattle=deserializeBattle;

// A network projection contains only this player's private economy and sensors.
// Visible enemy models have public combat state, never their orders or queues.
export function snapshotForTeam(sim,team,{compact=false,vision=null}={}){
 if(!sim.visibility){rebuildSpatial(sim);updateVisibility(sim);}
 const visible=new Set(sim.units.filter(u=>areAllied(sim,u.team,team)||isVisibleTo(sim,team,u)).map(u=>u.id));
 const publicUnit=u=>canControl(sim,team,u.team)?(vision?marchView(u):u):publicCombatUnit(u);
 const view={...sim,units:sim.units.filter(u=>visible.has(u.id)).map(publicUnit),ai:false,aiTeams:[],networkView:true,playerTeam:team};
 view.frontlineSites=projectFrontlineSites(sim,team,visibilityAt);
 if(sim.crossings)view.crossings=projectCrossings(sim,team);
 delete view.aiState;delete view.aiSchedule;view.controlGroups={[team]:sim.controlGroups?.[team]??Array.from({length:10},()=>[])};
 for(const field of ['wallet','spent','earned','banked'])view[field]=sim[field].map((n,t)=>t===team?n:0);
 const frame=compact&&vision&&sim.mapId===FOUR_CONTINENTS.id&&sim.explored?.[team]
  ?encodeVisionRows(sim.explored[team],networkCoverage(sim.visibilityCells,team),vision):null;
 if(sim.visibilityCells)view.visibilityCells=frame?{}:{[team]:sim.visibilityCells[team]??{}};
 for(const field of ['visibility','radarContacts','explored','fog','research','researchJobs'])if(sim[field])view[field]={[team]:sim[field][team]??(field==='research'?[]:field==='visibility'?new Set():{})};
 view.scans=(sim.scans??[]).filter(s=>areAllied(sim,s.team,team));view.sonarBuoys=(sim.sonarBuoys??[]).filter(s=>areAllied(sim,s.team,team));
 // Wrecks greatly outnumber active units late in a match. Filter once per
 // perspective and retain the strict 16 m public event visibility boundary.
 const sources=sim.fogEnabled===false?null:sim.units.filter(u=>u.hp>0&&areAllied(sim,u.team,team));
 const pointSeen=p=>!sources||sources.some(u=>Math.abs(u.x-p.x)<16&&Math.abs(u.z-p.z)<16&&Math.hypot(u.x-p.x,u.z-p.z)<16);
 view.projectiles=(sim.projectiles??[]).filter(p=>areAllied(sim,p.source.team,team)||pointSeen(p));
 view.pendingShots=(sim.pendingShots??[]).filter(p=>areAllied(sim,p.source.team,team));view.firePatches=(sim.firePatches??[]).filter(p=>areAllied(sim,p.source.team,team)||pointSeen(p));
 view.wrecks=(sim.wrecks??[]).filter(w=>w.salvage?visibilityAt(sim,team,w)===2:pointSeen(w));
 view.events=(sim.events??[]).filter(e=>['bridgeWait','bridgeResume','seaLift','routeBlocked'].includes(e.type)?canControl(sim,team,e.team):e.type==='eliminated'||e.type==='bridgeState'||e.type==='strategicWarning'||e.type==='transfer'&&(e.fromTeam===team||e.toTeam===team)||visible.has(e.source)||visible.has(e.target)||(Number.isFinite(e.x)&&pointSeen(e)));
 if(compact&&view.mapId===FOUR_CONTINENTS.id)compactProjection(view,frame);
 return serializeBattle(view);
}

function publicCombatUnit(u){const out={...u};for(const key of ['goal','route','routeKey','approachPoint','approachKey','refit','upgrade','moduleJob','researchJob','reclaimJob','recycleJob','deployJob','autoRefit','autoRefitTarget','attackGoal','autoRefitReason','prepaidRefits','orderQueue','rally','unloadJob','strikeJob','ammoJob','scanReadyAt','buoyReadyAt'])delete out[key];out.queue=[];out.buildJobs=[];out.cargoIds=[];return out;}

// Observers receive the whole battlefield, but no private plans, queues or finances.
export function snapshotForObserver(sim,{compact=false}={}){
 const view={...sim,units:sim.units.map(publicCombatUnit),ai:false,aiTeams:[],networkView:true,observer:true,playerTeam:null,fullInformation:true,fogEnabled:false,controlGroups:{}};
 delete view.aiState;delete view.aiSchedule;
 if(sim.crossings)view.crossings=projectCrossings(sim,null);
 for(const field of ['wallet','spent','earned','banked'])view[field]=sim[field].map(()=>0);
 for(const field of ['visibility','visibilityCells','radarContacts','explored','fog','research','researchJobs'])view[field]={};
 view.events=(sim.events??[]).filter(e=>!['transfer','bridgeWait','bridgeResume','seaLift','routeBlocked'].includes(e.type));
 if(compact&&view.mapId===FOUR_CONTINENTS.id)compactProjection(view);
 return serializeBattle(view);
}
