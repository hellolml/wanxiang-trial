import {TERRAIN} from '../../src/rts/maps.js';
import {isValleyFord} from '../../src/rts/jade-valley.js';

export function referenceTerrainRegions(world,mobility){
 const total=world.cols*world.rows,labels=new Int32Array(total),queue=new Int32Array(total);let region=0;
 const passable=index=>{const tile=world.terrain[index];if(mobility==='naval')return tile===TERRAIN.WATER||tile===TERRAIN.BRIDGE&&!isValleyFord(world,world.minZ+(Math.floor(index/world.cols)+.5)*world.cellSize);return mobility==='hover'?tile===TERRAIN.LAND||tile===TERRAIN.WATER||tile===TERRAIN.BRIDGE:tile===TERRAIN.LAND||tile===TERRAIN.BRIDGE;};
 for(let index=0;index<total;index++){
  if(labels[index])continue;if(!passable(index)){labels[index]=-1;continue;}
  region++;labels[index]=region;queue[0]=index;let head=0,tail=1;
  while(head<tail){const current=queue[head++],column=current%world.cols,row=Math.floor(current/world.cols);
   for(const next of [column?current-1:-1,column+1<world.cols?current+1:-1,row?current-world.cols:-1,row+1<world.rows?current+world.cols:-1]){
    if(next<0||labels[next])continue;if(passable(next)){labels[next]=region;queue[tail++]=next;}else labels[next]=-1;
   }
  }
 }
 return labels;
}
