import {projectCrossings} from './strait-works.js';
import {marchView} from './march-view.js';
import {canControl} from './alliances.js';
import {BaseBattle} from './base-battle.js';
import {projectFrontlineSites} from './frontline-sites.js';
import {visibilityAt,packWorkerCoverage,installPackedCoverage} from './visibility.js';
import {explorationFrame,applyExplorationFrame} from './exploration-log.js';

const publicFields=['id','kind','team','x','z','hp','level','heading','moving','mining','charging','cargo','embarkedIn','shield','shieldPool','shieldDisabledUntil','empUntil','emergencyUntil','emergencyPool','emergencyRadius','buildRemaining','upgrade','modules','weaponState','weaponStates','unloadJob','strikeJob','burnUntil','smokeUntil','decoyUntil','lastHitAt'];
const globals=['ai','aiTeams','map','mapId','time','world','bounds','playerCount','teams','oil','nodes','bases','spawnLocations','wallet','spent','earned','banked','eliminated','winnerTeam','winnerAlliance','straitVictory','allianceIds','sharedControl','controlGroups','campaignId','campaign','aiDifficulty','result','fogEnabled','research','wrecks','scans','sonarBuoys','paused','frontlineSites','crossings','rockPasses'];
const staticGlobals=new Set(['map','mapId','world','bounds','playerCount','teams','oil','bases','spawnLocations']);
const numericFields=['id','x','z','hp','heading','cargo','embarkedIn','shield','shieldPool','shieldDisabledUntil','empUntil','emergencyUntil','emergencyPool','emergencyRadius','buildRemaining','burnUntil','smokeUntil','decoyUntil','lastHitAt'];
const booleanFields=['moving','mining','charging'],extraFields=['upgrade','weaponState','weaponStates','unloadJob','strikeJob'];
const commonNumeric=[0,1,2,3,4,5,7,9,14,15,18],optionalNumeric=[6,8,10,11,12,13,16,17];
const unitStride=numericFields.length+1,projectileStride=14,empty=Object.freeze([]);
const number=n=>typeof n==='number'?n:NaN;
const value=n=>Number.isNaN(n)?undefined:n;
const sourceView=source=>({id:source.id,kind:source.kind,team:source.team,level:source.level});
const moduleKey=modules=>modules?.length?modules.map(m=>typeof m==='string'?m:m.id).join('|'):'';
const controlledUnitView=(unit,sim)=>{
 if(sim.mapId==='four-continents')return marchView(unit);
 const {route,routeKey,...view}=unit;return view;
};

function publicUnit(metadata,data,offset,flags,extra){
 let common=(flags&56)===56&&!!(flags&256||extra?.upgrade!==undefined);
 for(const j of commonNumeric)if(Number.isNaN(data[offset+j])){common=false;break;}
 let u;
 if(common){
  // Construct the usual shape in one literal. Adding every field in a loop
  // normalizes these 22-field records into V8 dictionary properties. Exceptional
  // records still preserve missing properties rather than inventing undefineds.
  u={...metadata,queue:empty,buildJobs:empty,cargoIds:empty,x:data[offset+1],z:data[offset+2],hp:data[offset+3],heading:data[offset+4],cargo:data[offset+5],shield:data[offset+7],shieldDisabledUntil:data[offset+9],buildRemaining:data[offset+14],burnUntil:data[offset+15],lastHitAt:data[offset+18],moving:!!(flags&1),mining:!!(flags&2),charging:!!(flags&4),upgrade:null};
  for(const j of optionalNumeric)if(!Number.isNaN(data[offset+j]))u[numericFields[j]]=data[offset+j];
 }else{
  u={...metadata,queue:empty,buildJobs:empty,cargoIds:empty};for(let j=0;j<numericFields.length;j++){const n=data[offset+j];if(!Number.isNaN(n))u[numericFields[j]]=n;}
  for(let j=0;j<3;j++)if(flags&(1<<(j+3)))u[booleanFields[j]]=!!(flags&(1<<j));if(flags&256)u.upgrade=null;
 }
 if(flags&64)u.weaponState=empty;if(flags&128)u.weaponStates=empty;if(extra)Object.assign(u,extra);return u;
}

// Presentation records are deliberately not save files. In particular projectiles
// do not repeat their complete immutable weapon profiles, hit sets or guidance state.
// Native structured clone retains the Sets used by fog without JSON encode/decode.
export function projectWorkerView(sim,team=0){
 const state={networkView:true,workerView:true,playerTeam:team,ai:false,aiTeams:[],events:[],pendingShots:[]};
 for(const key of globals)if(sim[key]!==undefined)state[key]=sim[key];
 state.frontlineSites=projectFrontlineSites(sim,team,visibilityAt);
 if(sim.crossings)state.crossings=projectCrossings(sim,team);
 if(sim.mapId==='four-continents'&&team!==null&&sim.wrecks)state.wrecks=sim.wrecks.filter(w=>!w.salvage||visibilityAt(sim,team,w)===2);
 let fields=0;
 state.units=sim.units.map(u=>{
  if(canControl(sim,team,u.team)){const view=controlledUnitView(u,sim);fields+=Object.keys(view).length;return view;}
  const out={queue:[],buildJobs:[],cargoIds:[]};for(const key of publicFields)if(u[key]!==undefined)out[key]=u[key];fields+=publicFields.length;return out;
 });
 for(const key of ['visibility','visibilityCells','explored','radarContacts'])state[key]=team===null?{}:{[team]:sim[key]?.[team]??(key==='visibility'?new Set():{})};
 state.projectiles=sim.projectiles.filter(p=>!p.dead).map(p=>({id:p.id,fx:p.fx,x:p.x,y:p.y,z:p.z,vx:p.vx,vy:p.vy,vz:p.vz,age:p.age,speed:p.speed,to:p.to,source:p.source,profile:{pierce:p.profile?.pierce}}));
 state.firePatches=sim.firePatches.map(p=>({id:p.id,x:p.x,z:p.z,radius:p.radius,remaining:p.remaining,source:p.source}));
 // A cheap record-size estimate, not a JSON serialization on the hot path.
 const bytesEstimate=fields*24+state.projectiles.length*300+state.firePatches.length*120+(sim.wrecks?.length??0)*80+Object.keys(state.visibilityCells[team]??{}).length*20+Object.keys(state.explored[team]??{}).length*20;
 return{state,bytesEstimate};
}

export function restoreWorkerView(state){
 // The UI reuses only BaseBattle's read-only quotes/placement checks. Commands
 // and saves must go through the worker client; this projection cannot tick.
 const view=Object.assign(Object.create(BaseBattle.prototype),state);
 Object.defineProperty(view,'tick',{value(){throw new Error('Worker presentation state cannot run authoritative ticks');}});
 return view;
}

// Complete numeric frames, not movement/health deltas. All doubles retain their
// original precision and their own transferable storage. Only immutable identity
// records use a dictionary. Resyncs rebuild it, commands reuse the last ACK.
export class WorkerViewEncoder {
 constructor(){this.reset();}
 reset(){this.discovery=null;this.units=new Map();this.projectileTypes=new Map();this.initialized=false;}
 encode(sim,team=0,{keyframe=false}={}){
  keyframe||=!this.initialized||team!==this.team||sim.world!==this.world;if(keyframe)this.reset();
  this.team=team;this.world=sim.world;
  const state={wire:'worker-columns-v1',keyframe,playerTeam:team,unitMetadata:[],projectileMetadata:[],ownUnits:[],unitExtras:[]};
  for(const key of globals)if(sim[key]!==undefined&&(keyframe||!staticGlobals.has(key)))state[key]=sim[key];
  state.frontlineSites=projectFrontlineSites(sim,team,visibilityAt);
  if(sim.crossings)state.crossings=projectCrossings(sim,team);
 if(sim.mapId==='four-continents'&&team!==null&&sim.wrecks)state.wrecks=sim.wrecks.filter(w=>!w.salvage||visibilityAt(sim,team,w)===2);
  const coverage=sim.mapId==='four-continents'&&team!==null?packWorkerCoverage(sim.visibilityCells,team):null;
  if(coverage)state.coverage=coverage;
  state.visibilityCells=coverage||team===null?{}:{[team]:sim.visibilityCells?.[team]??{}};
  for(const key of ['visibility','explored','radarContacts'])state[key]=team===null?{}:{[team]:sim[key]?.[team]??(key==='visibility'?new Set():{})};
  if(sim.mapId==='four-continents'&&team!==null&&sim.explored?.[team]){
   const frame=explorationFrame(sim.explored[team],this.discovery);
   if(frame){
    this.discovery={log:frame.log,count:frame.count};
    state.discovery=frame.packet;
    state.explored={};
   }else this.discovery=null;
  }else this.discovery=null;
  const unitData=new Float64Array(sim.units.length*unitStride);let ownFields=0;
  for(let i=0;i<sim.units.length;i++){
   const u=sim.units[i],signature=moduleKey(u.modules),previous=this.units.get(u.id);
   if(!previous||previous.kind!==u.kind||previous.team!==u.team||previous.level!==u.level||previous.moduleKey!==signature||previous.hasModules!==(u.modules!==undefined)){
    const metadata={id:u.id,kind:u.kind,team:u.team,level:u.level};if(u.modules!==undefined)metadata.modules=u.modules;state.unitMetadata.push(metadata);this.units.set(u.id,{kind:u.kind,team:u.team,level:u.level,moduleKey:signature,hasModules:u.modules!==undefined});
   }
   const offset=i*unitStride;for(let j=0;j<numericFields.length;j++)unitData[offset+j]=number(u[numericFields[j]]);
   let flags=0;for(let j=0;j<3;j++){const value=u[booleanFields[j]];if(value!==undefined)flags|=1<<(j+3);if(value)flags|=1<<j;}
   if(u.weaponState!==undefined)flags|=64;if(u.weaponStates!==undefined)flags|=128;if(u.upgrade===null)flags|=256;unitData[offset+numericFields.length]=flags;
   if(canControl(sim,team,u.team)){const view=controlledUnitView(u,sim);state.ownUnits.push(view);ownFields+=Object.keys(view).length;continue;}
   let extra=null;for(const key of extraFields){const value=u[key];if(value===undefined||key==='upgrade'&&value===null||(key==='weaponState'||key==='weaponStates')&&value.length===0)continue;extra??={id:u.id};extra[key]=value;}if(extra)state.unitExtras.push(extra);
  }
  state.unitData=unitData;
  let projectileCount=0;for(const p of sim.projectiles)if(!p.dead)projectileCount++;
  const projectileData=new Float64Array(projectileCount*projectileStride);let row=0;
  for(const p of sim.projectiles){if(p.dead)continue;const source=p.source,pierce=p.profile?.pierce,key=`${source.id}/${source.kind}/${source.team}/${source.level}/${p.fx}/${pierce}`;let type=this.projectileTypes.get(key);
   if(type===undefined){type=this.projectileTypes.size;this.projectileTypes.set(key,type);state.projectileMetadata.push({id:type,fx:p.fx,source:sourceView(source),profile:{pierce}});}
   const o=row++*projectileStride;projectileData[o]=p.id;projectileData[o+1]=type;projectileData[o+2]=number(p.x);projectileData[o+3]=number(p.y);projectileData[o+4]=number(p.z);projectileData[o+5]=number(p.vx);projectileData[o+6]=number(p.vy);projectileData[o+7]=number(p.vz);projectileData[o+8]=number(p.age);projectileData[o+9]=number(p.speed);projectileData[o+10]=p.to?1:0;projectileData[o+11]=number(p.to?.x);projectileData[o+12]=number(p.to?.y);projectileData[o+13]=number(p.to?.z);
  }
  state.projectileData=projectileData;state.firePatches=sim.firePatches.map(p=>({id:p.id,x:p.x,z:p.z,radius:p.radius,remaining:p.remaining,source:sourceView(p.source)}));this.initialized=true;
  const transfer=[unitData.buffer,projectileData.buffer];if(coverage)transfer.push(coverage.buffer);
  const transferableBytes=unitData.byteLength+projectileData.byteLength+(coverage?.byteLength??0),bytesEstimate=transferableBytes+(state.discovery?.ids.length??0)*8+state.unitMetadata.length*90+state.projectileMetadata.length*100+ownFields*24+state.unitExtras.length*180+state.firePatches.length*100+(sim.wrecks?.length??0)*80+Object.keys(state.visibilityCells[team]??{}).length*20+Object.keys(state.explored[team]??{}).length*20;
  return{state,transfer,bytesEstimate,transferableBytes};
 }
}

export class WorkerViewDecoder {
 constructor(){this.units=new Map();this.projectileTypes=new Map();this.staticState={};}
 decode(packet){
  if(packet.wire!=='worker-columns-v1')return restoreWorkerView(packet);
  if(packet.keyframe){this.discovery=null;this.units.clear();this.projectileTypes.clear();this.staticState={};}
  for(const key of staticGlobals)if(packet[key]!==undefined)this.staticState[key]=packet[key];
  for(const metadata of packet.unitMetadata)this.units.set(metadata.id,metadata);for(const metadata of packet.projectileMetadata)this.projectileTypes.set(metadata.id,metadata);
  const state={...this.staticState,networkView:true,workerView:true,playerTeam:packet.playerTeam,ai:false,aiTeams:[],events:[],pendingShots:[]};for(const key of globals)if(packet[key]!==undefined)state[key]=packet[key];for(const key of ['visibility','visibilityCells','explored','radarContacts'])state[key]=packet[key];
  if(packet.coverage)installPackedCoverage(state.visibilityCells,packet.playerTeam,packet.coverage);
  if(packet.discovery){
   this.discovery=applyExplorationFrame(this.discovery,packet.discovery);
   state.explored={[packet.playerTeam]:this.discovery};
  }else this.discovery=null;
  const own=new Map(packet.ownUnits.map(u=>[u.id,u])),extras=new Map(packet.unitExtras.map(u=>[u.id,u])),data=packet.unitData;state.units=[];
  for(let offset=0;offset<data.length;offset+=unitStride){const id=data[offset];if(own.has(id)){state.units.push(own.get(id));continue;}const metadata=this.units.get(id);if(!metadata)throw new Error(`缺少单位显示资料 ${id}`);state.units.push(publicUnit(metadata,data,offset,data[offset+numericFields.length],extras.get(id)));}
  state.projectiles=[];const p=packet.projectileData;
  for(let o=0;o<p.length;o+=projectileStride){const type=this.projectileTypes.get(p[o+1]);if(!type)throw new Error('缺少弹丸显示资料');const to=p[o+10]?{x:value(p[o+11]),y:value(p[o+12]),z:value(p[o+13])}:undefined;state.projectiles.push({id:p[o],fx:type.fx,x:value(p[o+2]),y:value(p[o+3]),z:value(p[o+4]),vx:value(p[o+5]),vy:value(p[o+6]),vz:value(p[o+7]),age:value(p[o+8]),speed:value(p[o+9]),to,source:type.source,profile:type.profile});}
  state.firePatches=packet.firePatches;return restoreWorkerView(state);
 }
}
