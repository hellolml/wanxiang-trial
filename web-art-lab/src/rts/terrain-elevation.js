import {startingCompound} from './valley-base-layout.js';
import {valleyRelief} from './valley-relief.js';
import {isValleyFord} from './jade-valley.js';
import {bridgeSurface,FOUR_CONTINENTS,sampleFourContinents} from './four-continents.js';
import {TERRAIN,terrainAt} from './maps.js';
export const BRIDGE_HEIGHT=3.2;
export const BRIDGE_RAMP_LENGTH=12;
const fields=new WeakMap();
const smoothstep=t=>t*t*(3-2*t);

// Rendering-only height field. Movement and combat remain on the authoritative
// X/Z topology; the bridge deck and its ground approach use this same surface.
function heightField(world){
 let field=fields.get(world);if(field)return field;
 const {cols,rows,cellSize:cell,terrain,minX,minZ}=world,values=new Float32Array((cols+1)*(rows+1)),computed=new Uint8Array(values.length),reach=Math.ceil(BRIDGE_RAMP_LENGTH/cell)+1,bridgeRows=[];
 for(let row=0;row<rows;row++)for(let col=0;col<cols;col++)if(terrain[row*cols+col]===TERRAIN.BRIDGE&&!isValleyFord(world,minZ+(row+.5)*cell))(bridgeRows[row]??=[]).push(col);
 const reliefWorld={mapId:world.mapId,layoutRevision:world.layoutRevision,minX,maxX:world.maxX,minZ,maxZ:world.maxZ,roads:world.roads?.map(road=>({...road})),spawnLocations:world.spawnLocations?.map(location=>({...location}))};
 // Engineered foundations remain truly level. The map generator keeps resource
 // sites away from bridge decks; a smooth apron joins each pad to the approach.
 const platforms=[...(world.oil??[]).map(p=>({...p,radius:4,falloff:5})),...(world.nodes??[]).map(p=>({...p,radius:2.2,falloff:2.2}))];
 for(const harbor of world.harbors??[])platforms.push({...harbor,radius:4.5,falloff:5});
 for(const p of world.spawnLocations??[]){platforms.push({...p,radius:6,falloff:6},{...startingCompound(world,p).factory,radius:4.5,falloff:5});}
 const platformCells=new Map();for(const platform of platforms){const reach=platform.radius+platform.falloff;for(let row=Math.max(0,Math.floor((platform.z-reach-minZ)/cell));row<=Math.min(rows-1,Math.floor((platform.z+reach-minZ)/cell));row++)for(let col=Math.max(0,Math.floor((platform.x-reach-minX)/cell));col<=Math.min(cols-1,Math.floor((platform.x+reach-minX)/cell));col++){const index=row*cols+col;if(!platformCells.has(index))platformCells.set(index,[]);platformCells.get(index).push(platform);}}
 field={values,computed,bridgeRows,reach,reliefWorld,cols,rows,cell,minX,minZ,platformCells};fields.set(world,field);return field;
}

function vertexHeight(field,column,row){
 const index=row*(field.cols+1)+column;if(field.computed[index])return field.values[index];let nearest=BRIDGE_RAMP_LENGTH;const firstColumn=Math.max(0,column-field.reach),lastColumn=Math.min(field.cols,column+field.reach);
 for(let bridgeRow=Math.max(0,row-field.reach);bridgeRow<Math.min(field.rows,row+field.reach);bridgeRow++){
  const columns=field.bridgeRows[bridgeRow];if(!columns)continue;
  for(const bridgeColumn of columns){
   if(bridgeColumn<firstColumn)continue;if(bridgeColumn>=lastColumn)break;
   const deltaX=Math.max(bridgeColumn-column,0,column-bridgeColumn-1)*field.cell,deltaZ=Math.max(bridgeRow-row,0,row-bridgeRow-1)*field.cell;nearest=Math.min(nearest,Math.hypot(deltaX,deltaZ));
  }
 }
 field.values[index]=(nearest>=BRIDGE_RAMP_LENGTH?0:BRIDGE_HEIGHT*(.5+.5*Math.cos(nearest/BRIDGE_RAMP_LENGTH*Math.PI)))+valleyRelief(field.reliefWorld,field.minX+column*field.cell,field.minZ+row*field.cell);field.computed[index]=1;return field.values[index];
}

export function terrainSurfaceElevation(world,point){
 if(!world?.terrain)return 0;
 if(world.mapId==='four-continents'){
  const tile=terrainAt(world,point);
  if(tile==='water')return 0;
  const deck=bridgeSurface(point.x,point.z,tile==='bridge'?6.5:0);
  if(deck!==null)return deck;
  const s=sampleFourContinents(point.x,point.z);
  if(s.platformMask>0.4)return FOUR_CONTINENTS.plainsHeight;
  // Flat buildable T0 plains & T1 plateau tops stay strictly level for BaseBattle placement (<=0.12m tolerance)
  if(s.plateauMask>0.998&&s.ridgeMask<0.12)return FOUR_CONTINENTS.highGroundHeight;
  if(s.plateauMask<0.004&&s.ridgeMask<0.12&&s.height>0.65)return FOUR_CONTINENTS.plainsHeight;
  return Math.max(0,s.height);
 }
 const f=heightField(world),x=(point.x-f.minX)/f.cell,z=(point.z-f.minZ)/f.cell;
 const col=Math.max(0,Math.min(f.cols-1,Math.floor(x))),row=Math.max(0,Math.min(f.rows-1,Math.floor(z))),dx=Math.max(0,Math.min(1,x-col)),dz=Math.max(0,Math.min(1,z-row)),a=vertexHeight(f,col,row)*(1-dx)+vertexHeight(f,col+1,row)*dx,b=vertexHeight(f,col,row+1)*(1-dx)+vertexHeight(f,col+1,row+1)*dx;let height=a*(1-dz)+b*dz;if(height<=0)return 0;for(const platform of f.platformCells.get(row*f.cols+col)??[]){const distance=Math.hypot(point.x-platform.x,point.z-platform.z);if(distance<=platform.radius)return 0;if(distance<platform.radius+platform.falloff)height*=smoothstep((distance-platform.radius)/platform.falloff);}return height;
}

export function terrainElevation(world,point,mobility='ground'){
 if(!world?.terrain||['air','flying','naval'].includes(mobility))return 0;
 const terrain=terrainAt(world,point);if(!['land','bridge'].includes(terrain))return 0;
 return terrainSurfaceElevation(world,point);
}
