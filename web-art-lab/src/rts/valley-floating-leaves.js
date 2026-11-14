import * as T from 'three';
import {jadeRiverProfile} from './jade-valley.js';
import {terrainAt} from './maps.js';
const hash=n=>{const v=Math.sin(n*127.1+91.7)*43758.5453;return v-Math.floor(v);};
// Small waterline leaves decorate quiet shore pockets; they are never tall
// obstacles, and every leaf clears the actual land, bridge and ford cells.
export function valleyFloatingLeaves(world){
 if(world.mapId!=='jade-valley'||world.layoutRevision<16)return [];
 const result=[];
 for(let i=0;i<140&&result.length<160;i++){
  const z=world.minZ+14+hash(i*37)*(world.maxZ-world.minZ-28);
  if([-112,0,112].some(c=>Math.abs(z-c)<24)||hash(i*17)<.65)continue;
  const side=i%2?1:-1,river=jadeRiverProfile(z,world),x=river.center+side*(river.halfWidth-2.1-hash(i*71)*1.8);
  for(let k=0;k<5;k++){
   const seed=hash(i*83+k*41),a=seed*6.28,r=Math.sqrt(hash(i*61+k*23))*.8;
   const leaf={x:x+Math.cos(a)*r,z:z+Math.sin(a)*r,radius:.21+hash(i*47+k*13)*.20,angle:hash(i*29+k*43)*6.28};
   const footprint=[leaf,...Array.from({length:16},(_,j)=>({x:leaf.x+Math.cos(j*Math.PI/8)*leaf.radius,z:leaf.z+Math.sin(j*Math.PI/8)*leaf.radius}))];
   if(footprint.some(p=>terrainAt(world,p)!=='water')||result.some(p=>Math.hypot(p.x-leaf.x,p.z-leaf.z)<(p.radius+leaf.radius)*.65))continue;
   result.push(leaf);
  }
 }
 return result;
}
export function makeFloatingLeafGeometry(world){
 const vertices=[];
 for(const p of valleyFloatingLeaves(world)){
  // A radial notch and slightly raised centre give real leaf silhouettes and
  // folded normals, rather than circular texture stickers on the water.
  const point=a=>[p.x+Math.cos(a+p.angle)*p.radius,-.170,p.z+Math.sin(a+p.angle)*p.radius*.83];
  const center=[p.x,-.163,p.z];
  for(let i=0;i<12;i++){const a=.23+i*(Math.PI*2-.46)/12,b=.23+(i+1)*(Math.PI*2-.46)/12;vertices.push(...center,...point(b),...point(a));}
 }
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));geometry.computeVertexNormals();return geometry;
}
