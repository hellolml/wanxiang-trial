import {terrainAt} from './maps.js';

export function roadDistance(p,r){
 const dx=r.x2-r.x1,dz=r.z2-r.z1,length2=dx*dx+dz*dz;
 const t=length2?Math.max(0,Math.min(1,((p.x-r.x1)*dx+(p.z-r.z1)*dz)/length2)):0;
 return Math.hypot(p.x-r.x1-t*dx,p.z-r.z1-t*dz);
}
// Sample actual road shoulders, including bent segments and intersections.
// These decorative plants never alter the navigation grid.
export function valleyShoulderPlants(world){
 const result=[],roads=world.roads??[];
 for(let ri=0;ri<roads.length;ri++){
  const r=roads[ri],dx=r.x2-r.x1,dz=r.z2-r.z1,length=Math.hypot(dx,dz);
  if(length<1)continue;
  for(const side of [-1,1])for(let distance=2;distance<length;distance+=4.4){
   const seed=ri*71+distance*13.4+side*8.3;
   // Broken clusters keep the shoulder from looking like a planted fence.
   if(Math.sin(seed*.37)<-.45)continue;
   const t=Math.max(0,Math.min(1,(distance+Math.sin(seed)*.9)/length));
   const offset=r.width/2+1.9+(Math.sin(seed*1.27)+1)*1.6;
   const p={x:r.x1+dx*t-dz/length*offset*side,z:r.z1+dz*t+dx/length*offset*side,seed};
   if(terrainAt(world,p)!=='land'||Math.abs(p.x)<44)continue;
   if(roads.some(other=>roadDistance(p,other)<other.width/2+1))continue;
   if(world.spawnLocations.some(q=>Math.hypot(p.x-q.x,p.z-q.z)<26)||world.oil.some(q=>Math.hypot(p.x-q.x,p.z-q.z)<5))continue;
   if(result.some(q=>Math.hypot(p.x-q.x,p.z-q.z)<1.8))continue;
   result.push(p);
  }
 }
 return result;
}
