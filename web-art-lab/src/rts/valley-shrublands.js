import * as T from 'three';
import {terrainAt} from './maps.js';
import {terrainSurfaceElevation} from './terrain-elevation.js';
import {jadeRiverProfile} from './jade-valley.js';
import {baseSurfaceClearance} from './base-paving.js';
import {roadDistance} from './valley-vegetation.js';
import {valleyRockSurfaceHeight} from './valley-surfaces.js';
import {industrialCompoundClearance} from './valley-industrial-layout.js';
import {naturePlacements} from './nature-environment.js';

const hash=n=>{const v=Math.sin(n*127.1+83.9)*43758.5453;return v-Math.floor(v);};
// Broad low plants sit on the meadow, unlike the trees/rocks on blocked cells.
// Every full footprint clears roads, foundations and resource interaction space.
export function valleyShrubPlacements(world){
 if(world.mapId!=='jade-valley'||world.layoutRevision<12)return [];
 const result=[],surfaceClearance=baseSurfaceClearance(world);
 const limit=world.spawnLocations.length>8?96:world.spawnLocations.length>4?224:320,resources=[...world.oil,...world.nodes];
 const counts=world.spawnLocations.map(()=>0),localLimit=Math.max(1,Math.floor(limit*.30/world.spawnLocations.length));
 const add=(x,z,seed,seat,woodland=false)=>{
  if(result.length>=limit)return;
  const radius=1.15+seed*.65,height=.58+hash(seed*771+seat*43)*.38;
  if(surfaceClearance({x,z})<radius+1
   ||resources.some(p=>Math.hypot(x-p.x,z-p.z)<radius+4.2)
   ||world.roads.some(r=>roadDistance({x,z},r)<r.width/2+radius+1)
   ||result.some(p=>Math.hypot(x-p.x,z-p.z)<(radius+p.radius)*.66))return;
  const footprint=Array.from({length:17},(_,k)=>k===16?{x,z}:{x:x+Math.cos(k*Math.PI/8)*radius,z:z+Math.sin(k*Math.PI/8)*radius});
  const surface=woodland?'rock':'land';
  if(footprint.some(p=>terrainAt(world,p)!==surface||industrialCompoundClearance(world,p.x,p.z)<=0||!woodland&&terrainSurfaceElevation(world,p)>.75))return;
  const ground=p=>woodland?valleyRockSurfaceHeight(world,p.x,p.z):terrainSurfaceElevation(world,p);
  const heights=footprint.map(ground);
  // A low shrub cannot disguise a steep impassable ledge or float above it.
  if(woodland&&Math.max(...heights)-Math.min(...heights)>.25)return;
  result.push({x,z,y:ground({x,z})-.04,radius,height,seed,seat,woodland});counts[seat]++;
 };
 if(world.layoutRevision>=16){
  const woodlandLimit=Math.floor(limit*.25),perSeat=Math.max(1,Math.ceil(woodlandLimit/world.spawnLocations.length));
  const groveEdges=(world.baseGroves??[]).filter(g=>[[4,0],[-4,0],[0,4],[0,-4]].some(([dx,dz])=>terrainAt(world,{x:g.x+dx,z:g.z+dz})==='land'))
   .sort((a,b)=>hash(a.x*11+a.z*17)-hash(b.x*11+b.z*17));
  const naturalTrees=naturePlacements(world).filter(p=>(p.kind.includes('Tree')||p.kind.startsWith('Pine'))&&!(world.baseGroves??[]).some(g=>Math.hypot(g.x-p.x,g.z-p.z)<1));
  const treeEdges=naturalTrees.map((p,i)=>({x:p.x+Math.cos(i*2.399)*1.5,z:p.z+Math.sin(i*2.399)*1.5}))
   .sort((a,b)=>hash(a.x*11+a.z*17)-hash(b.x*11+b.z*17));
  // Share the existing woodland budget between planted base groves and actual
  // natural forest crowns. The previous pool left most wild trees on bare soil.
  const edges=[];for(let i=0;i<Math.max(groveEdges.length,treeEdges.length);i++){if(treeEdges[i])edges.push(treeEdges[i]);if(groveEdges[i])edges.push(groveEdges[i]);}
  const woodlandCounts=world.spawnLocations.map(()=>0);
  for(let pass=0;pass<4&&result.length<woodlandLimit;pass++)for(const [i,g]of edges.entries()){
   if(result.length>=woodlandLimit)break;
   const seat=world.spawnLocations.reduce((best,b,j)=>Math.hypot(g.x-b.x,g.z-b.z)<Math.hypot(g.x-world.spawnLocations[best].x,g.z-world.spawnLocations[best].z)?j:best,0);
   if(woodlandCounts[seat]>=perSeat)continue;
   const before=result.length,seed=hash(i*31+pass*71);
   add(g.x+(hash(i*19+pass*11)-.5)*1.2,g.z+(hash(i*47+pass*17)-.5)*1.2,seed,seat,true);
   if(result.length>before)woodlandCounts[seat]++;
  }
 }
 for(let i=0;i<1200&&result.length<limit;i++)for(const [seat,b]of world.spawnLocations.entries()){
  if(counts[seat]>=localLimit)continue;
  const seed=hash(i*31+seat*111),x=b.x+(hash(i*19+seat*57)-.5)*72,z=b.z+(hash(i*47+seat*107)-.5)*72;
  const island=Math.sin(x*.19+Math.cos(z*.13)*1.8)*Math.cos(z*.16-x*.05);
  if(island<.03||Math.hypot(x-b.x,z-b.z)>35)continue;
  add(x,z,seed,seat);
 }
 // Spend the remaining shared budget on riparian thickets, rather than using
 // every plant beside headquarters and leaving the centre as empty lawn.
 for(let i=0;i<4400&&result.length<limit;i++){
  const cluster=Math.floor(i/7),z=world.minZ+17+hash(cluster*47)*(world.maxZ-world.minZ-34)+(hash(i*73)-.5)*9,river=jadeRiverProfile(z,world);
  const side=cluster%2?1:-1,seed=hash(i*67),x=river.center+side*(river.halfWidth+3.5+hash(cluster*31)*14)+(hash(i*59)-.5)*9;
  const nearest=world.spawnLocations.reduce((best,b,seat)=>Math.hypot(x-b.x,z-b.z)<best.distance?{seat,distance:Math.hypot(x-b.x,z-b.z)}:best,{seat:0,distance:Infinity});
  // Broken banks of shrubs alternate with open crossings and sunny grass.
  if(Math.sin(z*.14+side*1.7)<-.28)continue;
  add(x,z,seed,nearest.seat);
 }
 return result;
}

export function makeValleyShrublands(world){
 const shrubs=valleyShrubPlacements(world);if(!shrubs.length)return null;
 const vertices=[],colors=[],base=new T.Color('#23452a'),light=new T.Color('#647f38'),dry=new T.Color('#8c9051');
 const tri=(a,b,c,color)=>{for(const p of [a,b,c]){vertices.push(...p);colors.push(color.r,color.g,color.b);}};
 for(const [index,p]of shrubs.entries())for(let k=0;k<80;k++){
  const angle=k*2.399+p.seed*6.28,radial=Math.sqrt(hash(k*43+index*97))*.91;
  // Three overlapping crowns create a thicket, rather than one radial star.
  // Their entire silhouette stays inside the existing verified footprint.
  const lobe=(k%3)*Math.PI*2/3+p.seed*4.1;
  const x=p.x+Math.cos(lobe)*p.radius*.22+Math.cos(angle)*radial*p.radius*.32,z=p.z+Math.sin(lobe)*p.radius*.22+Math.sin(angle)*radial*p.radius*.32;
  // Layer the leaf sprays into a rounded mound. Random heights alone left a
  // flat scatter of disconnected leaves that disappeared at battle distance.
  const y=p.y+p.height*(.13+(k%3)*.055+Math.sqrt(1-radial*radial)*(.56+hash(k*17+index*79)*.22));
  const turn=angle+hash(k*13+index)*1.1,dx=Math.cos(turn),dz=Math.sin(turn),length=(.19+hash(k*31+index*71)*.13)*p.radius,width=(.10+hash(k*11+index)*.06)*p.radius;
  const rise=.055+hash(k*19+index)*.065;
  const origin=[x,y,z],left=[x+dx*length*.25-dz*width*.75,y+rise*.45,z+dz*length*.25+dx*width*.75],right=[x+dx*length*.25+dz*width*.75,y+rise*.45,z+dz*length*.25-dx*width*.75];
  const leftTip=[x+dx*length*.70-dz*width,y+rise*.60,z+dz*length*.70+dx*width],rightTip=[x+dx*length*.70+dz*width,y+rise*.60,z+dz*length*.70-dx*width],tip=[x+dx*length,y+rise,z+dz*length];
  const tone=Math.max(0,Math.min(1,(y-p.y)/p.height));
  const color=base.clone().lerp(light,tone*.68).lerp(dry,p.seed>.83?.18:0).multiplyScalar(.84+hash(k+index)*.2);
  // Broad six-sided leaves replace long spear tips, retaining four triangles
  // per leaf. Faceted curvature still gives each spray a readable highlight.
  tri(origin,left,leftTip,color);tri(origin,leftTip,tip,color);tri(origin,tip,rightTip,color);tri(origin,rightTip,right,color);
 }
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));geometry.computeVertexNormals();geometry.computeBoundingSphere();
 const material=new T.MeshStandardMaterial({vertexColors:true,roughness:1,side:T.DoubleSide});material.name='ValleyBroadleafShrubs';
 const mesh=new T.Mesh(geometry,material);mesh.name='ValleyMeadowShrublands';mesh.receiveShadow=true;mesh.castShadow=true;mesh.userData={artRevision:77,clusters:shrubs.length,triangles:vertices.length/9,maxHeight:1.15};return mesh;
}
