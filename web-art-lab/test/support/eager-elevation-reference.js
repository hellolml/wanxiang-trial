import {startingCompound} from '../../src/rts/valley-base-layout.js';
import {valleyRelief} from '../../src/rts/valley-relief.js';
import {isValleyFord} from '../../src/rts/jade-valley.js';
import {TERRAIN} from '../../src/rts/maps.js';

export function createEagerElevation(world){
 const {cols:columns,rows,cellSize:cell,terrain,minX,minZ}=world,values=new Float32Array((columns+1)*(rows+1)),reach=Math.ceil(12/cell)+1;
 for(let row=0;row<=rows;row++)for(let column=0;column<=columns;column++){
  let nearest=12;
  for(let bridgeRow=Math.max(0,row-reach);bridgeRow<Math.min(rows,row+reach);bridgeRow++)for(let bridgeColumn=Math.max(0,column-reach);bridgeColumn<Math.min(columns,column+reach);bridgeColumn++){
   if(terrain[bridgeRow*columns+bridgeColumn]!==TERRAIN.BRIDGE||isValleyFord(world,minZ+(bridgeRow+.5)*cell))continue;
   const deltaX=Math.max(bridgeColumn-column,0,column-bridgeColumn-1)*cell,deltaZ=Math.max(bridgeRow-row,0,row-bridgeRow-1)*cell;nearest=Math.min(nearest,Math.hypot(deltaX,deltaZ));
  }
  values[row*(columns+1)+column]=(nearest>=12?0:3.2*(.5+.5*Math.cos(nearest/12*Math.PI)))+valleyRelief(world,minX+column*cell,minZ+row*cell);
 }
 const platforms=[...(world.oil??[]).map(point=>({...point,radius:4,falloff:5})),...(world.nodes??[]).map(point=>({...point,radius:2.2,falloff:2.2}))];
 for(const harbor of world.harbors??[])platforms.push({...harbor,radius:4.5,falloff:5});
 for(const location of world.spawnLocations??[])platforms.push({...location,radius:6,falloff:6},{...startingCompound(world,location).factory,radius:4.5,falloff:5});
 const platformCells=new Map();for(const platform of platforms){const distance=platform.radius+platform.falloff;for(let row=Math.max(0,Math.floor((platform.z-distance-minZ)/cell));row<=Math.min(rows-1,Math.floor((platform.z+distance-minZ)/cell));row++)for(let column=Math.max(0,Math.floor((platform.x-distance-minX)/cell));column<=Math.min(columns-1,Math.floor((platform.x+distance-minX)/cell));column++){const index=row*columns+column;if(!platformCells.has(index))platformCells.set(index,[]);platformCells.get(index).push(platform);}}
 return point=>{
  const horizontal=(point.x-minX)/cell,vertical=(point.z-minZ)/cell,column=Math.max(0,Math.min(columns-1,Math.floor(horizontal))),row=Math.max(0,Math.min(rows-1,Math.floor(vertical))),deltaX=Math.max(0,Math.min(1,horizontal-column)),deltaZ=Math.max(0,Math.min(1,vertical-row)),index=row*(columns+1)+column,top=values[index]*(1-deltaX)+values[index+1]*deltaX,bottom=values[index+columns+1]*(1-deltaX)+values[index+columns+2]*deltaX;
  let height=top*(1-deltaZ)+bottom*deltaZ;if(height<=0)return 0;
  for(const platform of platformCells.get(row*columns+column)??[]){const distance=Math.hypot(point.x-platform.x,point.z-platform.z);if(distance<=platform.radius)return 0;if(distance<platform.radius+platform.falloff){const blend=(distance-platform.radius)/platform.falloff;height*=blend*blend*(3-2*blend);}}
  return height;
 };
}
