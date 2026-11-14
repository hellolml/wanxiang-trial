import * as T from 'three';
import {terrainAt} from './maps.js';
import {terrainSurfaceElevation} from './terrain-elevation.js';
import {baseSurfaceClearance} from './base-paving.js';
import {roadDistance} from './valley-vegetation.js';
import {jadeRiverProfile} from './jade-valley.js';

const hash=n=>{const v=Math.sin(n*127.1+39.7)*43758.5453;return v-Math.floor(v);};
const radius=.62;

// Fine meadow blades are surface detail, not tall shrubs or navigation obstacles.
// Bias sampling toward the visible working compounds; retain quiet bare patches.
export function valleyMeadowTufts(world){
 if(world.mapId!=='jade-valley'||world.layoutRevision<14)return [];
 const seats=world.spawnLocations.length,limit=seats<=8?2200:420;
 const surfaceClearance=baseSurfaceClearance(world),resources=[...world.oil,...world.nodes],result=[];
 const clear=(x,z)=>{
  if(surfaceClearance({x,z})<radius+.35
   ||resources.some(p=>Math.hypot(x-p.x,z-p.z)<4.5+radius)
   ||world.roads.some(r=>roadDistance({x,z},r)<r.width/2+.6+radius))return false;
  return Array.from({length:9},(_,k)=>k===8?{x,z}:{x:x+Math.cos(k*Math.PI/4)*radius,z:z+Math.sin(k*Math.PI/4)*radius})
   .every(p=>terrainAt(world,p)==='land'&&terrainSurfaceElevation(world,p)<.75);
 };
 const append=(x,z,seed,seat)=>{
  const island=Math.sin(x*.28+Math.cos(z*.14)*2.1)*Math.cos(z*.24-x*.05);
  if(island<-.3||!clear(x,z))return false;
  result.push({x,z,y:terrainSurfaceElevation(world,{x,z})-.025,seed,seat,height:.14+hash(seed*19)*.17});return true;
 };
 const localBudget=Math.min(1600,Math.floor(limit*.8)),perSeat=Math.floor(localBudget/seats);
 for(const [seat,b]of world.spawnLocations.entries()){
  let count=0;
  for(let i=0;i<perSeat*9&&count<perSeat;i++){
   const seed=i*71+seat*131,x=b.x+(hash(seed+13)-.5)*76,z=b.z+(hash(seed+29)-.5)*76;
   if(append(x,z,seed,seat))count++;
  }
 }
 // Spend part of the existing wild-meadow budget near actual crossings.
 // A large map otherwise dilutes these tufts across kilometres of unseen land.
 const bankBudget=Math.min(360,Math.floor(limit*.16));let bankCount=0;
 for(let i=0;i<bankBudget*12&&bankCount<bankBudget&&result.length<limit;i++){
  const seed=i*173+91009,z=[-112,0,112][i%3]+(hash(seed+31)-.5)*48;
  const profile=jadeRiverProfile(z,world),side=i%2?1:-1;
  const x=profile.center+side*(profile.halfWidth+4+hash(seed+47)*16);
  if(append(x,z,seed,-1))bankCount++;
 }
 for(let i=0;i<limit*7&&result.length<limit;i++){
  const seed=i*197+60031,x=world.minX+2+hash(seed)*(world.maxX-world.minX-4),z=world.minZ+2+hash(seed+17)*(world.maxZ-world.minZ-4);
  append(x,z,seed,-1);
 }
 return result;
}

export function makeValleyMeadowGrass(world){
 const tufts=valleyMeadowTufts(world);if(!tufts.length)return null;
 const vertices=[],colors=[],dark=new T.Color('#345b24'),green=new T.Color('#66863d'),straw=new T.Color('#9d994c'),petal=new T.Color('#ddd4af'),pollen=new T.Color('#b89e42');let flowers=0;
 const tri=(a,b,c,shade)=>{for(const [index,p]of [a,b,c].entries()){
  vertices.push(...p);const value=shade.clone().multiplyScalar(index===2?1.10:.86);colors.push(value.r,value.g,value.b);
 }};
 for(const p of tufts){
  // Small meadow flowers replace a few grass tufts rather than adding an
  // extra material/draw. Their footprint and height stay within the safe tuft.
  if(hash(p.seed+211)>.88){
   flowers++;const h=p.height*.88,top=[p.x+.03,p.y+h,p.z];
   tri([p.x-.012,p.y,p.z],[p.x+.012,p.y,p.z],top,dark);
   tri([p.x+.012,p.y,p.z],top,[p.x+.03,p.y+h*.7,p.z+.02],dark);
   for(const side of[-1,1]){
    const base=[p.x,p.y+h*.25,p.z],tip=[p.x+side*.14,p.y+h*.55,p.z+.04],rib=[p.x+side*.07,p.y+h*.59,p.z+.02];
    tri(base,tip,rib,green);tri(base,rib,[p.x+side*.08,p.y+h*.40,p.z-.035],green);
   }
   for(let j=0;j<5;j++){
    const a=j*Math.PI*2/5+hash(p.seed)*6.28,dx=Math.cos(a),dz=Math.sin(a),r=.075;
    const tip=[top[0]+dx*r,top[1]+.012,top[2]+dz*r],left=[top[0]+dx*r*.60-dz*.036,top[1]+.023,top[2]+dz*r*.60+dx*.036],right=[top[0]+dx*r*.60+dz*.036,top[1]+.023,top[2]+dz*r*.60-dx*.036];
    tri(top,left,tip,petal);tri(top,tip,right,petal);
   }
   tri([top[0]-.023,top[1]+.025,top[2]-.02],[top[0]+.023,top[1]+.025,top[2]-.02],[top[0]+.023,top[1]+.025,top[2]+.02],pollen);
   tri([top[0]-.023,top[1]+.025,top[2]-.02],[top[0]+.023,top[1]+.025,top[2]+.02],[top[0]-.023,top[1]+.025,top[2]+.02],pollen);
   continue;
  }
  // Broad plantain rosettes break up the repeated spiky grass silhouette.
  // Five folded leaves replace seven blades without increasing the mesh budget.
  if(hash(p.seed+103)>.72){
   for(let leaf=0;leaf<5;leaf++){
    const angle=leaf*2.399+hash(p.seed)*6.28,dx=Math.cos(angle),dz=Math.sin(angle);
    const length=.22+hash(p.seed+leaf*29)*.15,width=.06+hash(p.seed+leaf*37)*.025;
    const h=p.height*(.5+hash(p.seed+leaf*43)*.4),origin=[p.x,p.y,p.z];
    const left=[p.x+dx*length*.45-dz*width,p.y+h*.66,p.z+dz*length*.45+dx*width];
    const right=[p.x+dx*length*.45+dz*width,p.y+h*.66,p.z+dz*length*.45-dx*width];
    const rib=[p.x+dx*length*.48,p.y+h,p.z+dz*length*.48],tip=[p.x+dx*length,p.y+h*.56,p.z+dz*length];
    const shade=dark.clone().lerp(green,.5+hash(p.seed+leaf*71)*.3);
    tri(origin,left,rib,shade);tri(origin,rib,right,shade);tri(left,tip,rib,shade);tri(rib,tip,right,shade);
   }
   continue;
  }
  for(let blade=0;blade<7;blade++){
  const angle=hash(p.seed+blade*13)*Math.PI*2,spread=hash(p.seed+blade*31)*.33;
  const x=p.x+Math.cos(angle)*spread,z=p.z+Math.sin(angle)*spread;
  const turn=angle+hash(p.seed+blade*47)*1.6,dx=Math.cos(turn),dz=Math.sin(turn);
  const width=.045+hash(p.seed+blade*53)*.035,h=p.height*(.58+hash(p.seed+blade*67)*.44),bend=.13+hash(p.seed+blade*73)*.09;
  const a=[x-dz*width,p.y,z+dx*width],b=[x+dz*width,p.y,z-dx*width];
  const c=[x+dx*bend*.45-dz*width*.78,p.y+h*.62,z+dz*bend*.45+dx*width*.78];
  const d=[x+dx*bend*.45+dz*width*.78,p.y+h*.62,z+dz*bend*.45-dx*width*.78];
  const tip=[x+dx*bend,p.y+h,z+dz*bend];
  const shade=dark.clone().lerp(green,hash(p.seed+blade*97)*.75).lerp(straw,hash(p.seed+81)>.75?.36:0);
  tri(a,b,d,shade);tri(a,d,c,shade);tri(c,d,tip,shade);
 }
 }
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));geometry.computeVertexNormals();geometry.computeBoundingSphere();
 const material=new T.MeshStandardMaterial({vertexColors:true,roughness:1,side:T.DoubleSide});material.name='B_MeadowBlades';
 const mesh=new T.Mesh(geometry,material);mesh.name='ValleyMeadowGrass';mesh.receiveShadow=true;mesh.castShadow=false;
 mesh.userData={tufts:tufts.length,triangles:vertices.length/9,maxHeight:.32,flowers,artRevision:96};return mesh;
}
