import {FOUR_CONTINENTS,packFourContinentsGrid,unpackFourContinentsGrid} from './four-continents.js';
import {validateAllianceOptions,allianceOf} from './alliances.js';
import {watchExploration,validateExploredRows,unpackExploredRows} from './exploration-log.js';

// V1 remains the canonical simulation and network representation. Local V2
// checkpoints remove large repeated tables BEFORE the generic recursive walk.
export const CHECKPOINT_VERSION=2;
export const MAX_IMPORT_BYTES=160_000_000;
const MAX_CELLS=6_000_000;
const fogFields=['explored','visibilityCells'];
const bad=()=>{throw new Error('存档视野记录无效或过大');};
const validSeat=(state,seat)=>Number.isInteger(seat)&&seat>=0&&seat<state.playerCount;

function groupTables(state,field){
 if(state[field]===undefined)return;
 const indices=new Map(),tables=[];
 for(const [key,cells] of Object.entries(state[field])){
  const seat=Number(key);
  if(!validSeat(state,seat)||String(seat)!==key||!cells||typeof cells!=='object')bad();
  let table=indices.get(cells);
  if(!table){
   const log=watchExploration(cells);
   if(log.invalid)bad();
   table={seats:[],runs:log.runs.slice()};
   indices.set(cells,table);tables.push(table);
  }
  table.seats.push(seat);
 }
 return tables;
}

function validateTables(state,data){
 validateAllianceOptions(state.playerCount,state.allianceIds,state.sharedControl);
 let total=0;
 for(const field of fogFields){
  const tables=data[field];
  if(tables===undefined){if(state[field]!==undefined)bad();continue;}
  if(state[field]!==null||!Array.isArray(tables)||tables.length>state.playerCount)bad();
  const seen=new Set();
  for(const table of tables){
   const seats=table?.seats;
   if(!Array.isArray(seats)||!seats.length||seats.length>state.playerCount)bad();
   for(const seat of seats){
    if(!validSeat(state,seat)||seen.has(seat)||allianceOf(state,seat)!==allianceOf(state,seats[0]))bad();
    seen.add(seat);
   }
   total+=validateExploredRows(table.runs);
   if(total>MAX_CELLS)bad();
  }
 }
}

export function packCheckpoint(state){
 const world=state.world;
 const data={grid:packFourContinentsGrid(world.terrain,world.elevation)};
 // Placeholders keep the field order of the canonical snapshot.
 state.world={...world,terrain:null,elevation:null};
 for(const field of fogFields)if(state[field]!==undefined){
  data[field]=groupTables(state,field);state[field]=null;
 }
 validateTables(state,data);
 return data;
}

export function unpackCheckpoint(state,data){
 if(!data||state.mapId!==FOUR_CONTINENTS.id||state.playerCount>FOUR_CONTINENTS.maxPlayers||
    state.networkView||state.workerView||state.world.terrain!==null||state.world.elevation!==null||
    !Array.isArray(data.grid))throw new Error('存档地图压缩记录无效');
 validateTables(state,data);
 Object.assign(state.world,unpackFourContinentsGrid(data.grid));
 for(const field of fogFields)if(data[field]!==undefined){
  const result={};
  for(const {seats,runs}of data[field]){
   const cells=unpackExploredRows(runs);
   if(watchExploration(cells).ids.length!==validateExploredRows(runs))bad();
   for(const seat of seats)result[seat]=cells;
  }
  state[field]=result;
 }
}

// V1 repeated the entire alliance fog once per seat. Compare the exact keys
// and values in discovery order before interning. No caller-owned object is
// reused by the restored game, including when loading an in-memory snapshot.
export function restoreLegacyFog(state,raw){
 validateAllianceOptions(state.playerCount,state.allianceIds,state.sharedControl);
 let total=0;
 for(const field of fogFields)if(raw[field]!==undefined){
  const groups=new Map(),result={};
  if(!raw[field]||typeof raw[field]!=='object'||Array.isArray(raw[field]))bad();
  for(const [key,input]of Object.entries(raw[field])){
   const seat=Number(key),alliance=allianceOf(state,seat),previous=groups.get(alliance);
   if(!validSeat(state,seat)||String(seat)!==key||!input||typeof input!=='object'||Array.isArray(input))bad();
   const keys=Object.keys(input);
   if(keys.length>1_100_000)bad();
   if(previous&&keys.length===previous.keys.length&&keys.every((k,i)=>k===previous.keys[i]&&input[k]===true)){
    result[key]=previous.cells;continue;
   }
   total+=keys.length;if(total>MAX_CELLS)bad();
   const cells={...input},log=watchExploration(cells);
   if(log.invalid||log.ids.length!==keys.length)bad();
   groups.set(alliance,{keys,cells});result[key]=cells;
  }
  state[field]=result;
 }
}
