import * as T from 'three';
import {naturePlacements} from './nature-environment.js';
import {terrainAt} from './maps.js';
import {terrainSurfaceElevation} from './terrain-elevation.js';
import {valleyRockSurfaceHeight} from './valley-surfaces.js';
import {baseSurfaceClearance} from './base-paving.js';
import {roadDistance} from './valley-vegetation.js';
import {jadeRiverProfile} from './jade-valley.js';
import {isIndustrialCompoundCell,industrialCompoundClearance} from './valley-industrial-layout.js';

const hash=n=>{const v=Math.sin(n*127.1+73.3)*43758.5453;return v-Math.floor(v);};
const MAX_PATCHES=4200;
// Low leaf clumps surround the working yard and follow real wooded/river verges.
// Unlike trees these remain knee-height decoration, never an unseen blocker.
export function valleyUnderstoryPlacements(world){
 if(world.mapId!=='jade-valley'||world.layoutRevision<10)return [];
 const budget=world.spawnLocations.length>16?3300:MAX_PATCHES;
 const patches=[],occupied=new Set(),surfaceClearance=baseSurfaceClearance(world),resources=[...world.oil,...world.nodes];
 let activeBudget=Math.floor(budget*(world.layoutRevision>=16&&world.spawnLocations.length>16?.82:.76));
 const add=(x,z,seed,woodland=false)=>{
  if(patches.length>=activeBudget||x<world.minX+8||x>world.maxX-8||z<world.minZ+8||z>world.maxZ-8)return;
  const surface=terrainAt(world,{x,z}),wanted=woodland?'rock':'land';
  if(surface!==wanted||isIndustrialCompoundCell(world,x,z)||surfaceClearance({x,z})<.7||resources.some(p=>Math.hypot(x-p.x,z-p.z)<4.2)||world.roads.some(r=>roadDistance({x,z},r)<r.width/2+.7))return;
  const radius=.42+seed*.24;
  if(industrialCompoundClearance(world,x,z)<=radius)return;
  const footprint=Array.from({length:8},(_,i)=>({x:x+Math.cos(i*Math.PI/4)*radius,z:z+Math.sin(i*Math.PI/4)*radius}));
  if(footprint.some(p=>terrainAt(world,p)!==wanted||isIndustrialCompoundCell(world,p.x,p.z)))return;
  if(woodland&&world.layoutRevision>=16){const heights=footprint.map(p=>valleyRockSurfaceHeight(world,p.x,p.z));if(Math.max(...heights)-Math.min(...heights)>.65)return;}
  const key=`${Math.floor(x/.8)},${Math.floor(z/.8)}`;if(occupied.has(key))return;occupied.add(key);
  const y=woodland?valleyRockSurfaceHeight(world,x,z):terrainSurfaceElevation(world,{x,z});
  if(!woodland&&y>.8)return;
  const slope=woodland&&world.layoutRevision>=16?{
   slopeX:(valleyRockSurfaceHeight(world,x+radius,z)-valleyRockSurfaceHeight(world,x-radius,z))/(radius*2),
   slopeZ:(valleyRockSurfaceHeight(world,x,z+radius)-valleyRockSurfaceHeight(world,x,z-radius))/(radius*2),
  }:{slopeX:0,slopeZ:0};
  patches.push({x,y:y-.05,z,seed,woodland,radius,height:.22+seed*.23,...slope});
 };
 // Reserve forest-floor fronds before random meadow sampling spends the shared
 // budget. Grove order is interleaved so the first headquarters cannot consume
 // all of the planted edge detail on a large map.
 activeBudget=Math.floor(budget*(world.layoutRevision>=16?(world.spawnLocations.length>16?.24:.34):.20));
 const trees=world.layoutRevision>=16?naturePlacements(world).filter(p=>p.kind.includes('Tree')||p.kind.startsWith('Pine')):[];
 // Reserve the wild crowns first, then the selected planted trees. Groundcover
 // follows actual trunks rather than filling unoccupied decoration cells.
 const groves=world.baseGroves??[];
 const forestSites=world.layoutRevision>=16?trees.slice().sort((a,b)=>{
  const planted=p=>groves.some(g=>Math.hypot(g.x-p.x,g.z-p.z)<1);
  return Number(planted(a))-Number(planted(b))||hash(a.x*19+a.z*31)-hash(b.x*19+b.z*31);
 }):groves;

 for(let k=0;k<(world.layoutRevision>=16?8:5);k++)for(const [i,g]of forestSites.entries()){
  const a=hash(i*17+k*7)*6.28,r=world.layoutRevision>=16?.5+hash(i*11+k*31)*2.1:hash(i*11+k*31)*1.2;
  add(g.x+Math.sin(a)*r,g.z+Math.cos(a)*r,hash(i*43+k*23),true);
 }
 activeBudget=Math.floor(budget*(world.layoutRevision>=16&&world.spawnLocations.length>16?.82:.76));
 // Seat budgets share the frame's fixed geometry cost; 32-player maps do not
 // receive 32 copies of the small-match density. Sampling is deterministic.
 const attempts=Math.min(2300,Math.floor(9800/world.spawnLocations.length));
 for(let i=0;i<attempts;i++)for(const [seat,b]of world.spawnLocations.entries()){
  const seed=hash(i*31+seat*101),a=i*2.399+seat*.61,r=10+hash(i*43+seat*107)*27;
  const x=b.x+Math.sin(a)*r,z=b.z+Math.cos(a)*r;
  // Irregular meadow islands and gaps, rather than a uniform dotted ring.
  if(Math.sin(x*.29+Math.cos(z*.21)*2)*Math.cos(z*.24-x*.09)<-.42)continue;
  add(x,z,seed,terrainAt(world,{x,z})==='rock');
 }
 activeBudget=budget;
 if(world.layoutRevision>=17&&world.spawnLocations.length>16)for(const [seat,base]of world.spawnLocations.entries()){
  let local=patches.filter(p=>Math.hypot(p.x-base.x,p.z-base.z)<30).length;
  for(let attempt=0;attempt<160&&local<55;attempt++){const seed=hash(attempt*53+seat*107),angle=attempt*2.399+seat*.61,radius=12+hash(attempt*31+seat*41)*16,x=base.x+Math.sin(angle)*radius,z=base.z+Math.cos(angle)*radius,before=patches.length;add(x,z,seed,terrainAt(world,{x,z})==='rock');if(patches.length>before)local++;}
 }
 // Broken clusters along the river are grounded on land, outside bridge ramps.
 for(let i=0;i<2000;i++){
  const z=world.minZ+12+hash(i*23)*(world.maxZ-world.minZ-24),p=jadeRiverProfile(z,world),side=i%2?1:-1;
  add(p.center+side*(p.halfWidth+3+hash(i*31)*9),z,hash(i*41));
 }
 for(const [i,r]of world.roads.entries()){
  const dx=r.x2-r.x1,dz=r.z2-r.z1,length=Math.hypot(dx,dz)||1;
  for(let d=0;d<length;d+=2.3)for(const side of [-1,1]){
   const seed=hash(i*71+d*13+side*17);if(seed<.4)continue;
   const off=r.width/2+1.5+seed*2.5,t=d/length;
   add(r.x1+dx*t-dz/length*off*side,r.z1+dz*t+dx/length*off*side,seed);
  }
 }
 return patches;
}

export function makeValleyUnderstory(world){
 const patches=valleyUnderstoryPlacements(world);if(!patches.length)return null;
 const vertices=[],colors=[];
 const base=new T.Color('#536b2d'),tips=new T.Color('#99a652'),fern=new T.Color('#4d7740');
 const tri=(a,b,c,shade,tone)=>{for(const p of [a,b,c]){vertices.push(...p);const light=Math.max(0,Math.min(1,(p[1]-shade.y)/shade.height)),color=(tone>.68?fern:base).clone().lerp(tips,light*.48);color.multiplyScalar(.8+tone*.25);colors.push(color.r,color.g,color.b);}};
 for(const p of patches){
  // Pinnate fronds read as forest-floor plants at the gameplay camera. Keep
  // the same 40-triangle allowance as the old ten narrow blades per patch.
  if(p.woodland||p.seed>.64){
   for(let frond=0;frond<4;frond++){
    const angle=frond*Math.PI*.5+p.seed*6.28,dx=Math.cos(angle),dz=Math.sin(angle);
    const length=p.radius*(.68+hash(frond*13+p.seed)*.24),height=p.height;
    const point=(t,side=0)=>[p.x+dx*length*t-dz*side,p.y+height*Math.sin(t*Math.PI*.8),p.z+dz*length*t+dx*side];
    const shade={y:p.y,height},tone=.76+p.seed*.22;
    for(const t of [.32,.59])for(const side of [-1,1]){
     const width=length*(.32-t*.16),root=point(t-.11),end=point(t+.16,side*width);
     const front=point(t+.04,side*width*.48),back=point(t-.12,side*width*.45);
     tri(root,back,end,shade,tone);tri(root,end,front,shade,tone);
    }
    const root=point(.70),tip=point(1),width=length*.09;
    tri(root,point(.82,width),tip,shade,tone);tri(root,tip,point(.82,-width),shade,tone);
   }
   continue;
  }
  const leaves=10,broadleaf=p.seed>.24;
  for(let leaf=0;leaf<leaves;leaf++){
   const a=leaf*2.399+p.seed*6.28+hash(leaf*31+p.seed)*.9,r=p.radius*(.22+hash(leaf+p.seed)*.68),h=p.height*(.4+hash(leaf*7+p.seed)*.6),w=broadleaf?.055+p.seed*.095:.018+p.seed*.026;
   const dx=Math.cos(a),dz=Math.sin(a),sx=-dz*w,sz=dx*w,origin=[p.x+dx*.045,p.y,p.z+dz*.045];
   const left=[p.x+dx*r*.38+sx,p.y+h*.8,p.z+dz*r*.38+sz],right=[p.x+dx*r*.38-sx,p.y+h*.8,p.z+dz*r*.38-sz],tip=[p.x+dx*r,p.y+h*.9,p.z+dz*r];
   // Broad plantain rosettes alternate with fine grasses; their raised
   // midribs catch light without adding geometry or hiding a tank wheel.
   const rib=[p.x+dx*r*.44,p.y+h,p.z+dz*r*.44];
   const shade={y:p.y,height:h};tri(origin,left,rib,shade,p.seed);tri(origin,rib,right,shade,p.seed);tri(left,tip,rib,shade,p.seed);tri(rib,tip,right,shade,p.seed);
  }
 }
 // Tilt each complete low plant onto its local rock shoulder. Its leaf arch
 // remains intact, but the uphill side no longer disappears inside the ground.
 for(let i=0;i<vertices.length;i+=3){const p=patches[Math.floor(i/(40*9))];vertices[i+1]+=p.slopeX*(vertices[i]-p.x)+p.slopeZ*(vertices[i+2]-p.z);}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals();g.computeBoundingSphere();
 const mat=new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,side:T.DoubleSide,roughness:1});mat.name='ValleyUnderstoryLeaves';
 const mesh=new T.Mesh(g,mat);mesh.name='ValleyLivingUnderstory';mesh.receiveShadow=true;mesh.castShadow=false;mesh.userData={artRevision:79,patches:patches.length,triangles:vertices.length/9,maxHeight:.45};return mesh;
}
