import {terrainPassable} from '../../src/rts/maps.js';

export function referenceNearestTerrainPoint(world,point,mobility='ground',maxRadius=Infinity,clearance=0){
 const clamp=(value,minimum,maximum)=>Math.max(minimum,Math.min(maximum,value)),result={x:clamp(point.x,world.minX+1,world.maxX-1),z:clamp(point.z,world.minZ+1,world.maxZ-1)};
 if(terrainPassable(world,result,mobility,clearance))return result;
 const step=world.cellSize??4,column=Math.floor((result.x-world.minX)/step),row=Math.floor((result.z-world.minZ)/step),limit=Math.min(Math.max(world.cols??0,world.rows??0),Math.ceil(maxRadius/step));
 for(let ring=1;ring<=limit;ring++){
  let best=null,bestDistance=Infinity;
  for(let deltaColumn=-ring;deltaColumn<=ring;deltaColumn++)for(let deltaRow=-ring;deltaRow<=ring;deltaRow++){
   if(Math.max(Math.abs(deltaColumn),Math.abs(deltaRow))!==ring)continue;
   const candidate={x:world.minX+(column+deltaColumn+.5)*step,z:world.minZ+(row+deltaRow+.5)*step},distance=Math.hypot(candidate.x-point.x,candidate.z-point.z);
   if(distance<bestDistance&&distance<=maxRadius&&terrainPassable(world,candidate,mobility,clearance)){best=candidate;bestDistance=distance;}
  }
  if(best)return best;
 }
 return result;
}
