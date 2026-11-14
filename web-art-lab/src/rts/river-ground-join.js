import * as T from 'three';
import {jadeWaterDistance} from './jade-valley.js';
import {hasValleySea} from './valley-maritime.js';
import {terrainSurfaceElevation} from './terrain-elevation.js';

export const SHORE_JOIN_DISTANCE=5;
const distance=jadeWaterDistance;
const interpolate=(a,b,t)=>Object.fromEntries(Object.keys(a).map(k=>[k,a[k]+(b[k]-a[k])*t]));
// Both surfaces clip the same two-metre triangles. Interpolate their heights
// rather than re-sampling a curved height field at newly clipped vertices.
export function clipShorePolygon(world,polygon,boundary,keepOutside,sample=point=>distance(world,point)){
 const result=[];
 for(let i=0;i<polygon.length;i++){
  const a=polygon[i],b=polygon[(i+1)%polygon.length],da=sample(a)-boundary,db=sample(b)-boundary;
  const insideA=keepOutside?da>=-1e-9:da<=1e-9,insideB=keepOutside?db>=-1e-9:db<=1e-9;
  if(insideA)result.push(a);
  if(insideA!==insideB){
   if(Math.abs(da)<=1e-9){if(!insideA)result.push(a);continue;}
   if(Math.abs(db)<=1e-9){result.push(b);continue;}
   // The river profile curves between lattice vertices. Solve the actual
   // boundary, so both clipped surfaces meet on the curve itself.
   let lo=0,hi=1;
   for(let step=0;step<32;step++){
    const mid=(lo+hi)/2,d=distance(world,{x:a.x+(b.x-a.x)*mid,z:a.z+(b.z-a.z)*mid})-boundary;
    if((d>=0)===(da>=0))lo=mid;else hi=mid;
   }
   result.push(interpolate(a,b,(lo+hi)/2));
  }
 }
 return result;
}
function triangleArea(a,b,c){return (b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);}
function shoreSamples(world){
 const values=new WeakMap();
 return point=>{let value=values.get(point);if(value===undefined){value=distance(world,point);values.set(point,value);}return value;};
}
export function trimMeadowAtShore(world,geometry){
 const p=geometry.attributes.position,n=geometry.attributes.normal,uv=geometry.attributes.uv,col=geometry.attributes.color,index=geometry.index;
 let closest=Infinity;
 for(let i=0;i<p.count;i++)closest=Math.min(closest,distance(world,{x:p.getX(i),z:p.getZ(i)}));
 if(closest>=SHORE_JOIN_DISTANCE+.02)return geometry;
 const pos=[],norm=[],tex=[],colors=[],indices=[],vertices=new Map(),points=[],sample=shoreSamples(world);
 const point=i=>points[i]??(points[i]={x:p.getX(i),y:p.getY(i),z:p.getZ(i),nx:n.getX(i),ny:n.getY(i),nz:n.getZ(i),u:uv.getX(i),v:uv.getY(i),r:col.getX(i),g:col.getY(i),b:col.getZ(i)});
 for(let i=0;i<index.count;i+=3){
  const polygon=clipShorePolygon(world,[point(index.getX(i)),point(index.getX(i+1)),point(index.getX(i+2))],SHORE_JOIN_DISTANCE,true,sample);
  for(let j=1;j<polygon.length-1;j++){
   const tri=[polygon[0],polygon[j],polygon[j+1]];if(Math.abs(triangleArea(...tri))<1e-9)continue;
   for(const v of tri){
    const key=[v.x,v.y,v.z].map(x=>x.toFixed(7)).join(',');let id=vertices.get(key);
    if(id===undefined){id=pos.length/3;vertices.set(key,id);pos.push(v.x,v.y,v.z);norm.push(v.nx,v.ny,v.nz);tex.push(v.u,v.v);colors.push(v.r,v.g,v.b);}
    indices.push(id);
   }
  }
 }
 const g=new T.BufferGeometry();
 for(const [name,array,size] of [['position',pos,3],['normal',norm,3],['uv',tex,2],['color',colors,3]])g.setAttribute(name,new T.Float32BufferAttribute(array,size));
 g.setIndex(indices);g.normalizeNormals();geometry.dispose();return g;
}

export function makeJoinedRiverShore(world){
 const size=2,width=hasValleySea(world)?world.maxX-world.minX:80,depth=world.maxZ-world.minZ,source=new T.PlaneGeometry(width,depth,width/size,Math.ceil(depth/size));
 source.rotateX(-Math.PI/2);source.translate(hasValleySea(world)?(world.minX+world.maxX)/2:0,0,(world.minZ+world.maxZ)/2);
 const p=source.attributes.position;
 for(let i=0;i<p.count;i++)p.setY(i,terrainSurfaceElevation(world,{x:p.getX(i),z:p.getZ(i)})-.08);
 source.computeVertexNormals();
 const n=source.attributes.normal,index=source.index,positions=[],uv=[],colors=[],indices=[],dryNormals=[],cache=new Map(),points=[],sample=shoreSamples(world);
 const bands=[-4,-2,-.05,0,1.2,3.8,SHORE_JOIN_DISTANCE];
 const wetColor=new T.Color('#597b78'),dryColor=new T.Color('#71904b');
 const point=i=>points[i]??(points[i]={x:p.getX(i),y:p.getY(i),z:p.getZ(i),nx:n.getX(i),ny:n.getY(i),nz:n.getZ(i)});
 function add(v,wet){
  const d=sample(v);
  // Preserve the water surface and its open channel. Only the very short
  // contact face rises from wet gravel to the authoritative dry-ground height.
  let y=v.y;
  if(wet){const bed=-.20-Math.max(0,Math.min(1,(-d-2)/2))*.07,t=Math.max(0,Math.min(1,(d+.05)/.05));y=bed*(1-t)+v.y*t;}
  const key=[v.x,y,v.z,wet?1:0].map(x=>x.toFixed(7)).join(',');
  if(cache.has(key))return cache.get(key);
  const id=positions.length/3;cache.set(key,id);positions.push(v.x,y,v.z);uv.push(v.x*.2,v.z*.2);
  const color=wetColor.clone().lerp(dryColor,Math.max(0,Math.min(1,(d+2)/5)));
  colors.push(color.r,color.g,color.b);dryNormals.push(wet?null:[v.nx,v.ny,v.nz]);return id;
 }
 for(let i=0;i<index.count;i+=3){
  const tri=[point(index.getX(i)),point(index.getX(i+1)),point(index.getX(i+2))];
  const distances=tri.map(sample),minimum=Math.min(...distances),maximum=Math.max(...distances);if(maximum<bands[0]||minimum>bands.at(-1))continue;
  for(let band=0;band<bands.length-1;band++){
   if(maximum<bands[band]-1e-9||minimum>bands[band+1]+1e-9)continue;
   let polygon=clipShorePolygon(world,tri,bands[band],true,sample);if(polygon.length<3)continue;
   polygon=clipShorePolygon(world,polygon,bands[band+1],false,sample);
   for(let j=1;j<polygon.length-1;j++){
    const face=[polygon[0],polygon[j],polygon[j+1]];if(Math.abs(triangleArea(...face))<1e-9)continue;
    indices.push(...face.map(v=>add(v,bands[band+1]<=0)));
   }
  }
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(indices);g.computeVertexNormals();
 // Dry surface lighting agrees with the meadow. Do not average the short wet
 // contact face into its normals, which would create a dark rim on every bank.
 const normals=g.attributes.normal;
 for(let i=0;i<dryNormals.length;i++)if(dryNormals[i])normals.setXYZ(i,...dryNormals[i]);
 g.normalizeNormals();g.computeBoundingBox();source.dispose();g.userData.sharedMeadowLattice=true;return g;
}
