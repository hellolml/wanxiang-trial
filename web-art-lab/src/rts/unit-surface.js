import {terrainAt} from './maps.js';
import {terrainSurfaceElevation} from './terrain-elevation.js';
import {basePavingRects,pavingPolygon} from './base-paving.js';
import {isValleyFord} from './jade-valley.js';
import {bridgeSurface} from './four-continents.js';
import {visibleGround,platformSurface} from './four-continents-surface.js';

const surfaces=new WeakMap();
function surfaceData(world){
 let data=surfaces.get(world);if(data)return data;
 const step=2,cols=Math.ceil((world.maxX-world.minX)/step),rows=Math.ceil((world.maxZ-world.minZ)/step),heights=new Float32Array((cols+1)*(rows+1)).fill(NaN);
 const pavingCells=new Map(),roadCells=new Map(),cell=world.cellSize;
 const register=(bins,item,minX,maxX,minZ,maxZ)=>{for(let row=Math.max(0,Math.floor((minZ-world.minZ)/cell));row<Math.min(world.rows,Math.ceil((maxZ-world.minZ)/cell));row++)for(let col=Math.max(0,Math.floor((minX-world.minX)/cell));col<Math.min(world.cols,Math.ceil((maxX-world.minX)/cell));col++){const key=row*world.cols+col;if(!bins.has(key))bins.set(key,[]);bins.get(key).push(item);}};
 for(const base of world.spawnLocations??[])for(const rect of basePavingRects(world,base))register(pavingCells,pavingPolygon(rect),rect.minX,rect.maxX,rect.minZ,rect.maxZ);
 for(const road of world.roads??[]){const margin=Math.max(8,road.width/2);register(roadCells,road,Math.min(road.x1,road.x2)-margin,Math.max(road.x1,road.x2)+margin,Math.min(road.z1,road.z2)-margin,Math.max(road.z1,road.z2)+margin);}
 data={cols,rows,heights,pavingCells,roadCells};surfaces.set(world,data);return data;
}
function insidePolygon(point,polygon){
 let inside=false;for(let index=0,previous=polygon.length-1;index<polygon.length;previous=index++){
  const start=polygon[index],end=polygon[previous];if((start.z>point.z)!==(end.z>point.z)&&point.x<(end.x-start.x)*(point.z-start.z)/(end.z-start.z)+start.x)inside=!inside;
 }return inside;
}
export function terrainMeshElevation(world,point){
 if(world.mapId==='four-continents'){
  const ground=visibleGround(world);
  if(!ground)return terrainSurfaceElevation(world,point);
  const tile=terrainAt(world,point);
  if(tile==='water')return 0;
  const deck=bridgeSurface(point.x,point.z,tile==='bridge'?6.5:0);
  return deck??Math.max(platformSurface(point.x,point.z),ground(point.x,point.z));
 }
 const data=surfaceData(world),x=Math.max(0,Math.min(data.cols-1e-6,(point.x-world.minX)/2)),z=Math.max(0,Math.min(data.rows-1e-6,(point.z-world.minZ)/2));
 const col=Math.floor(x),row=Math.floor(z),along=x-col,across=z-row,index=row*(data.cols+1)+col,heights=data.heights;
 for(let corner=0;corner<4;corner++){const next=index+(corner%2)+(corner>1?data.cols+1:0);if(Number.isNaN(heights[next]))heights[next]=terrainSurfaceElevation(world,{x:world.minX+(col+corner%2)*2,z:world.minZ+(row+(corner>1?1:0))*2});}
 const first=heights[index],right=heights[index+1],back=heights[index+data.cols+1],diagonal=heights[index+data.cols+2];
 return along+across<=1?first*(1-along-across)+right*along+back*across:right*(1-across)+back*(1-along)+diagonal*(along+across-1);
}
export function unitSurfaceHeight(world,point,map='frontier'){
 if(map==='field')return Math.abs(point.z)<=4?.025:-.04;
 if(map==='harbor')return point.z>=6.5&&point.z<=8.3?.14:.10;
 if(!world?.terrain)return Math.abs(point.z-5)<=3.2?-.005:-.08;
 // This map's land mesh has no legacy -8 cm rendering offset.
 if(world.mapId==='four-continents')return terrainMeshElevation(world,point);
 const terrain=terrainAt(world,point),height=terrainMeshElevation(world,point),smooth=world.mapId==='jade-valley'&&world.layoutRevision>=7,data=surfaceData(world),key=Math.floor((point.z-world.minZ)/world.cellSize)*world.cols+Math.floor((point.x-world.minX)/world.cellSize);
 let offset=terrain==='bridge'?-.06:!smooth&&height>0?-.071:-.08;
 for(const road of data.roadCells.get(key)??[]){
  const dx=road.x2-road.x1,dz=road.z2-road.z1,length=dx*dx+dz*dz,along=length?Math.max(0,Math.min(1,((point.x-road.x1)*dx+(point.z-road.z1)*dz)/length)):0;
  const distance=Math.hypot(point.x-road.x1-along*dx,point.z-road.z1-along*dz),width=terrain==='bridge'&&!isValleyFord(world,point.z)?world.mapId==='jade-valley'&&world.layoutRevision>=11?(Math.abs(point.z)<56?15.4:7.4):road.width-2.3:road.width-(world.mapId==='jade-valley'&&world.layoutRevision>=12?1.2:3);
  if(distance<width/2)offset=Math.max(offset,terrain==='bridge'&&!isValleyFord(world,point.z)?-.035:-.055);
 }
 if(data.pavingCells.get(key)?.some(polygon=>insidePolygon(point,polygon)))offset=Math.max(offset,-.025);
 return height+offset;
}
