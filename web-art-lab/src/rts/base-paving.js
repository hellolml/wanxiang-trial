import {hasValleyCompound,hasCompactValleyCompound} from './valley-base-layout.js';
// The connected footprint reserves working lanes as well as hard standing.
// Only the three building pads use stone; connecting vehicle yards use gravel.
export function baseFoundationRects(world,base){
 const pads=basePavingRects(world,base);
 return world.layoutRevision>=14&&hasValleyCompound(world)?[pads[0],pads[2],pads[5]]:pads;
}
export function foundationDistance(world,point){
 return Math.min(...world.spawnLocations.flatMap(b=>baseFoundationRects(world,b)).map(r=>{
  const x=Math.abs(point.x-(r.minX+r.maxX)/2)-(r.maxX-r.minX)/2;
  const z=Math.abs(point.z-(r.minZ+r.maxZ)/2)-(r.maxZ-r.minZ)/2;
  return Math.hypot(Math.max(x,0),Math.max(z,0))+Math.min(Math.max(x,z),0);
 }));
}
export function baseDrivewayLanes(world){
 if(hasCompactValleyCompound(world))return world.spawnLocations.flatMap(b=>[
  [b.x,b.z+3.5,b.x,b.z+14,1.65],
  [b.x-8,b.z+15,b.x,b.z+14,1.65],
  [b.x,b.z+14,b.x+8,b.z+14,1.85],
  [b.x+8,b.z+11.5,b.x+8,b.z+18.5,2.6],
  [b.x+8,b.z+17,b.x+13.5,b.z+18.5,1.5],
 ]);
 return world.spawnLocations.flatMap(b=>[
  [b.x,b.z+3,b.x,b.z+16.5,1.7],
  [b.x-11,b.z+18,b.x,b.z+16.5,1.7],
  [b.x,b.z+16.5,b.x+10,b.z+16.5,1.7],
  [b.x+10,b.z+13,b.x+10,b.z+18.5,2.6],
 ]);
}
// Match the visible stone and gravel surfaces, rather than the larger invisible
// working reservation. Low groundcover may occupy the meadow between lanes.
// Cache the layout once for each placement pass, not once for every grass blade.
export function baseSurfaceClearance(world){
 const pads=world.spawnLocations.flatMap(b=>baseFoundationRects(world,b));
 const lanes=world.layoutRevision>=14&&hasValleyCompound(world)?baseDrivewayLanes(world):[];
 return p=>{
  let d=Infinity;
  for(const r of pads){
   const x=Math.abs(p.x-(r.minX+r.maxX)/2)-(r.maxX-r.minX)/2,z=Math.abs(p.z-(r.minZ+r.maxZ)/2)-(r.maxZ-r.minZ)/2;
   d=Math.min(d,Math.hypot(Math.max(x,0),Math.max(z,0))+Math.min(Math.max(x,z),0));
  }
  for(const [x,z,xx,zz,r]of lanes){
   const dx=xx-x,dz=zz-z,t=Math.max(0,Math.min(1,((p.x-x)*dx+(p.z-z)*dz)/(dx*dx+dz*dz)));
   d=Math.min(d,Math.hypot(p.x-x-t*dx,p.z-z-t*dz)-r);
  }
  return d;
 };
}
// A working base is connected buildings with grass between its utility areas,
// not a single giant tiled display plinth. These footprints are visual paving;
// the existing construction, collision and movement rules stay authoritative.
export function basePavingRects(world,b){
 if(world.mapId!=='jade-valley')return [{minX:b.x-13,maxX:b.x+9,minZ:b.z-6,maxZ:b.z+15,cut:2.4}];
 if(hasCompactValleyCompound(world))return [
  {minX:b.x-4,maxX:b.x+4,minZ:b.z-3.8,maxZ:b.z+4.2,cut:.7},
  {minX:b.x-2.8,maxX:b.x+3.8,minZ:b.z+3.5,maxZ:b.z+15.8,cut:.6},
  {minX:b.x+4.5,maxX:b.x+11.5,minZ:b.z+5.5,maxZ:b.z+12.5,cut:.65},
  {minX:b.x+3.8,maxX:b.x+15.5,minZ:b.z+12,maxZ:b.z+20,cut:.6},
  {minX:b.x-9.7,maxX:b.x+10.5,minZ:b.z+12.3,maxZ:b.z+16.8,cut:.5},
  {minX:b.x-11.5,maxX:b.x-4.5,minZ:b.z+11.8,maxZ:b.z+18.4,cut:.7},
 ];
 if(hasValleyCompound(world))return [
  {minX:b.x-3.5,maxX:b.x+3.5,minZ:b.z-3.5,maxZ:b.z+3.5,cut:.7},
  {minX:b.x-3.5,maxX:b.x+3.5,minZ:b.z+2.8,maxZ:b.z+17.8,cut:.65},
  {minX:b.x+6.5,maxX:b.x+13.5,minZ:b.z+7.5,maxZ:b.z+14.5,cut:.65},
  {minX:b.x+3,maxX:b.x+14,minZ:b.z+14,maxZ:b.z+21,cut:.65},
  {minX:b.x-12,maxX:b.x+10,minZ:b.z+14.5,maxZ:b.z+18.5,cut:.5},
  {minX:b.x-15,maxX:b.x-7,minZ:b.z+15.4,maxZ:b.z+21.5,cut:.75},
 ];
 return [
  {minX:b.x-3.5,maxX:b.x+3.5,minZ:b.z-3.5,maxZ:b.z+3.5,cut:.7},
  {minX:b.x-10.5,maxX:b.x-3.5,minZ:b.z-3.2,maxZ:b.z+3.4,cut:.65},
  {minX:b.x-11,maxX:b.x+5,minZ:b.z+2.8,maxZ:b.z+6.9,cut:.65},
  {minX:b.x-2.5,maxX:b.x+2.5,minZ:b.z+5,maxZ:b.z+14.8,cut:.5},
  {minX:b.x-4,maxX:b.x+4,minZ:b.z+9.4,maxZ:b.z+15.5,cut:.75},
 ];
}

export function pavingPolygon(rect){const {minX:a,maxX:b,minZ:c,maxZ:d,cut:k}=rect;return [{x:a+k,z:c},{x:b-k,z:c},{x:b,z:c+k},{x:b,z:d-k},{x:b-k,z:d},{x:a+k,z:d},{x:a,z:d-k},{x:a,z:c+k}];}
function inside(p,polygon){let yes=false;for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
 const a=polygon[j],b=polygon[i],dx=b.x-a.x,dz=b.z-a.z,length2=dx*dx+dz*dz,t=((p.x-a.x)*dx+(p.z-a.z)*dz)/length2;
 if(t>=-1e-8&&t<=1+1e-8&&Math.abs((p.x-a.x)*dz-(p.z-a.z)*dx)<1e-7)return true;
 if((a.z>p.z)!==(b.z>p.z)&&p.x<(b.x-a.x)*(p.z-a.z)/(b.z-a.z)+a.x)yes=!yes;
 }return yes;
}
// Only the exterior of the connected compound receives a curb. Drawing every
// pad's full outline leaves false raised stripes through the loading lanes.
export function basePavingOutline(world,base){
 const polygons=basePavingRects(world,base).map(pavingPolygon),result=[];
 for(let index=0;index<polygons.length;index++)for(let edge=0;edge<polygons[index].length;edge++){
  const a=polygons[index][edge],b=polygons[index][(edge+1)%polygons[index].length],dx=b.x-a.x,dz=b.z-a.z,breaks=[0,1];
  for(let other=0;other<polygons.length;other++)if(other!==index)for(let j=0;j<polygons[other].length;j++){
   const c=polygons[other][j],d=polygons[other][(j+1)%polygons[other].length],ex=d.x-c.x,ez=d.z-c.z,den=dx*ez-dz*ex;
   if(Math.abs(den)<1e-8)continue;const t=((c.x-a.x)*ez-(c.z-a.z)*ex)/den,u=((c.x-a.x)*dz-(c.z-a.z)*dx)/den;if(t>0&&t<1&&u>=0&&u<=1)breaks.push(t);
  }
  breaks.sort((a,b)=>a-b);
  for(let i=1;i<breaks.length;i++){const lo=breaks[i-1],hi=breaks[i];if(hi-lo<1e-7)continue;const t=(lo+hi)/2,p={x:a.x+dx*t,z:a.z+dz*t};if(polygons.some((q,j)=>j!==index&&inside(p,q)))continue;result.push({a:{x:a.x+dx*lo,z:a.z+dz*lo},b:{x:a.x+dx*hi,z:a.z+dz*hi}});}
 }
 return result;
}
