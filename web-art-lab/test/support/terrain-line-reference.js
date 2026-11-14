import {terrainPassable,TERRAIN} from '../../src/rts/maps.js';
import {isValleyFord} from '../../src/rts/jade-valley.js';

const clamp=(value,minimum,maximum)=>Math.max(minimum,Math.min(maximum,value));
const pointDistance=(point,left,bottom,size)=>Math.max(left-point.x,0,point.x-left-size)**2+Math.max(bottom-point.z,0,point.z-bottom-size)**2;
function touches(start,end,left,bottom,size,radius){
 const dx=end.x-start.x,dz=end.z-start.z;let minimum=0,maximum=1;
 for(const [origin,delta,lower,upper]of [[start.x,dx,left,left+size],[start.z,dz,bottom,bottom+size]]){
  if(Math.abs(delta)<1e-12){if(origin<lower||origin>upper){minimum=2;break;}continue;}
  let near=(lower-origin)/delta,far=(upper-origin)/delta;if(near>far)[near,far]=[far,near];minimum=Math.max(minimum,near);maximum=Math.min(maximum,far);if(minimum>maximum)break;
 }
 if(minimum<=maximum&&maximum>=0&&minimum<=1)return true;
 const squared=radius*radius;if(pointDistance(start,left,bottom,size)<=squared||pointDistance(end,left,bottom,size)<=squared)return true;
 const length=dx*dx+dz*dz;if(!length)return false;
 for(const [cornerX,cornerZ]of [[left,bottom],[left+size,bottom],[left,bottom+size],[left+size,bottom+size]]){
  const blend=clamp(((cornerX-start.x)*dx+(cornerZ-start.z)*dz)/length,0,1);if((start.x+blend*dx-cornerX)**2+(start.z+blend*dz-cornerZ)**2<=squared)return true;
 }
 return false;
}

export function referenceTerrainLineClear(world,start,end,mobility='ground',radius=.35){
 if(!terrainPassable(world,start,mobility,radius)||!terrainPassable(world,end,mobility,radius))return false;if(mobility==='air'||mobility==='flying')return true;
 if(!world.terrain){const steps=Math.ceil(Math.hypot(end.x-start.x,end.z-start.z));for(let index=1;index<steps;index++)if(!terrainPassable(world,{x:start.x+(end.x-start.x)*index/steps,z:start.z+(end.z-start.z)*index/steps},mobility,radius))return false;return true;}
 const size=world.cellSize,minX=Math.floor((Math.min(start.x,end.x)-radius-world.minX)/size),maxX=Math.floor((Math.max(start.x,end.x)+radius-world.minX)/size),minZ=Math.floor((Math.min(start.z,end.z)-radius-world.minZ)/size),maxZ=Math.floor((Math.max(start.z,end.z)+radius-world.minZ)/size);
 for(let row=minZ;row<=maxZ;row++)for(let column=minX;column<=maxX;column++){
  const tile=world.terrain[row*world.cols+column],passable=mobility==='naval'?(tile===TERRAIN.WATER||tile===TERRAIN.BRIDGE&&!isValleyFord(world,world.minZ+(row+.5)*size)):mobility==='hover'?tile===TERRAIN.LAND||tile===TERRAIN.WATER||tile===TERRAIN.BRIDGE:tile===TERRAIN.LAND||tile===TERRAIN.BRIDGE;
  if(!passable&&touches(start,end,world.minX+column*size,world.minZ+row*size,size,radius))return false;
 }
 return true;
}
