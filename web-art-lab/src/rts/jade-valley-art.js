import {makeFloatingLeafGeometry} from './valley-floating-leaves.js';
import {GRANITE_KIT} from './assets/river-granite.js';
import {valleyShoulderPlants} from './valley-vegetation.js';
import {addCompactStoneBridge} from './valley-stone-bridge.js';
import {valleyRockSurfaceHeight} from './valley-surfaces.js';
import {jadeRiverProfile,isValleyFord,valleyCrossingMetrics} from './jade-valley.js';
import {CLIFF_KIT} from './assets/river-rock-kit.js';
import * as T from 'three';
import {terrainAt} from './maps.js';
import {terrainSurfaceElevation} from './terrain-elevation.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {isIndustrialCompoundCell} from './valley-industrial-layout.js';
// Geometry joins the terrain's material batches; no per-detail draw calls.
export function addJadeValleyArt(world,shape,m){
 if(world.mapId!=='jade-valley')return;
 const rockKit=world.layoutRevision>=14?GRANITE_KIT:CLIFF_KIT;
 const block=(name,size,mat,p,angle=0)=>shape(name,new RoundedBoxGeometry(...size,1,Math.min(.14,...size.map(v=>v*.2))),mat,p,[1,1,1],angle);
 const cyl=(name,r,h,mat,p)=>shape(name,new T.CylinderGeometry(r,r*1.12,h,12).toNonIndexed(),mat,p);
 for(const z of [-112,0,112]){
  const crossing=valleyCrossingMetrics(world,z),half=crossing.halfWidth;
  if(isValleyFord(world,z)){
   // Sparse bank markers and low gravel avoid a regular stone fence.
   for(const side of [-1,1])for(const x of [-30,30]){
    shape('ValleyFordStones',new T.IcosahedronGeometry(1,1),m.bank,[x,.02,z+side*8.2],[.8,.22,.5],x*.17);
   }
   for(let i=0;i<100;i++){
    const hash=v=>{const h=Math.sin(v*127.1+19.7)*43758.5453;return h-Math.floor(h);};
    const x=(hash(i+1)-.5)*48,pz=z+(hash(i+207)-.5)*14;
    if(terrainAt(world,{x,z:pz})!=='bridge')continue;
    const size=.08+hash(i+401)*.14;
    shape('ValleyFordStones',new T.IcosahedronGeometry(1,0),m.bank,[x,-.035,pz],[size*1.35,size*.3,size],hash(i+83)*6.28);
   }
   continue;
  }
  if(z===-112&&crossing.modern){addCompactStoneBridge(shape,m,z);continue;}
  if(z===-112){
   // North crossing: masonry arches and low stone parapets, outside the deck.
   for(const side of [-1,1]){
    const edge=z+side*(half+.8);
    for(let x=-28;x<=28;x+=8){
     const arch=new T.Shape();arch.moveTo(-4,.05);arch.lineTo(-4,3.15);arch.lineTo(4,3.15);arch.lineTo(4,.05);arch.lineTo(2.8,.05);arch.lineTo(2.8,.65);
     arch.quadraticCurveTo(0,3.7,-2.8,.65);arch.lineTo(-2.8,.05);arch.closePath();
     const g=new T.ExtrudeGeometry(arch,{depth:1.15,steps:1,bevelEnabled:true,bevelSize:.07,bevelThickness:.06,bevelSegments:1,curveSegments:10});g.translate(0,0,-.575);
     shape('ValleyStoneMasonry',g,m.bridgeMasonry,[x,0,edge]);
    }
    block('ValleyStoneMasonry',[64,.25,1.65],m.bridgeMasonry,[0,3.32,edge]);
    block('ValleyBridgeJade',[64,.4,.58],m.jade,[0,3.63,edge]);
    for(const face of [-1,1])block('ValleyBridgeGold',[64,.04,.045],m.metal,[0,3.86,edge+face*.27]);
    for(let x=-30;x<=30;x+=6){
     block('ValleyStoneMasonry',[1.15,1.1,1.2],m.bridgeMasonry,[x,3.92,edge]);
     block('ValleyBridgeJade',[1.3,.14,1.36],m.jade,[x,4.52,edge]);
     for(const face of [-1,1]){
      block('ValleyBridgeGold',[1.34,.035,.045],m.metal,[x,4.61,edge+face*.66]);
      block('ValleyBridgeGold',[.045,.035,1.3],m.metal,[x+face*.63,4.61,edge]);
     }
     // Recessed teal faces and narrow brass borders read at the tactical camera.
     for(const face of [-1,1]){
      block('ValleyBridgeJade',[.62,.69,.035],m.jade,[x,3.95,edge+face*.612]);
      block('ValleyBridgeGold',[.68,.035,.045],m.metal,[x,4.32,edge+face*.639]);
      block('ValleyBridgeGold',[.68,.035,.045],m.metal,[x,3.58,edge+face*.639]);
     }
    }
    for(const x of [-30,30]){
     cyl('ValleyBridgeJade',.43,.25,m.jade,[x,4.81,edge]);
     cyl('ValleyBridgeGold',.48,.065,m.metal,[x,4.96,edge]);
     block('ValleyBridgeLights',[.36,.47,.36],m.glow,[x,5.23,edge]);
     for(const dx of [-.22,.22])for(const dz of [-.22,.22])block('ValleyBridgeLanterns',[.05,.52,.05],m.dark,[x+dx,5.23,edge+dz]);
     block('ValleyBridgeLanterns',[.56,.09,.56],m.dark,[x,5.52,edge]);
    }
   }
   continue;
  }
  // Side structures sit beyond traversable deck cells, above water. Clear centre.
  for(const side of [-1,1]){
   const edge=z+side*(half+.55),span=crossing.span,reach=span/2-4;
   block('ValleyBridgeStructure',[span,.7,.85],m.dark,[0,2.64,edge]);
   block('ValleyBridgeStone',[span,.22,1.2],m.bank,[0,3.16,edge]);
   block('ValleyBridgeGold',[span,.10,.16],m.metal,[0,4.05,edge]);
   for(let x=-reach;x<=reach;x+=8){
    block('ValleyBridgeStone',[1.3,3.1,1.5],m.bank,[x,1.34,edge]);
    block('ValleyBridgeJade',[.68,.65,.68],m.jade,[x,3.6,edge]);
    block('ValleyBridgeGold',[.86,.10,.86],m.dark,[x,3.98,edge]);
    if(x<reach){block('ValleyBridgeJade',[6.6,.7,.34],m.jade,[x+4,3.7,edge]);for(const dx of [-2,0,2])block('ValleyBridgeGold',[.11,.65,.48],m.metal,[x+4+dx,3.7,edge]);}
   }
   // Brass diagonal trusses and rivets articulate the load-bearing frame.
   for(let x=-reach+4;x<reach;x+=8){
    const brace=new T.BoxGeometry(8.15,.14,.22);brace.rotateZ(.15*side);
    shape('ValleyTrusses',brace,m.metal,[x,2.35,edge]);
    for(const dx of [-3,3])shape('ValleyRivets',new T.SphereGeometry(.12,8,6),m.metal,[x+dx,3.72,edge+side*.23]);
   }
   for(const x of [-span/2+2,span/2-2]){
    block('ValleyBridgeStone',[2.1,1.2,2.1],m.bank,[x,3.5,edge]);
    block('ValleyBridgeJade',[.55,.6,.55],m.jade,[x,4.2,edge]);
    block('ValleyBridgeGold',[.68,.12,.68],m.dark,[x,4.57,edge]);
    block('ValleyBridgeSignals',[.38,.13,.38],m.glow,[x,4.73,edge]);
   }
  }
 }
 // Layered cliff shelves remain fully inside blocked rock tiles.
 for(let row=0;row<world.rows;row++)for(let col=0;col<world.cols;col++){
  if(world.terrain[row*world.cols+col]!==2)continue;
  if((world.baseGroves??[]).some(g=>Math.abs(g.x-(world.minX+(col+.5)*world.cellSize))<.1&&Math.abs(g.z-(world.minZ+(row+.5)*world.cellSize))<.1))continue;
  const shore=Math.abs(world.minX+(col+.5)*world.cellSize)<60;
  const bridgehead=(world.bridgeheadBanks??[]).some(p=>Math.abs(p.x-(world.minX+(col+.5)*world.cellSize))<.1&&Math.abs(p.z-(world.minZ+(row+.5)*world.cellSize))<.1);
  if(!shore&&row%2&&col%2)continue;
  // Bank outcrops use close, irregular groups; ridge trees stay sparse.
  if(shore&&Math.sin(row*3.71+col*8.93)<-.38)continue;
  const jitter=shore?.72:1.15;
  const x=world.minX+(col+.5)*world.cellSize+Math.sin(col*4.3+row)*jitter,z=world.minZ+(row+.5)*world.cellSize+Math.cos(row*3.7+col)*jitter;
  if(Math.abs(x)>136||Math.abs(z)>176)continue;
  if(Array.from({length:8},(_,k)=>({x:x+Math.cos(k*Math.PI/4)*1.9,z:z+Math.sin(k*Math.PI/4)*1.9})).some(p=>terrainAt(world,p)!=='rock'))continue;
  const n=(Math.sin(x*21.7+z*13.1)+1)/2;
  // Large coherent patches produce groves, exposed outcrops and quiet clearings.
  const grove=.5+.25*Math.sin(x*.115+z*.042)+.25*Math.cos(z*.14-x*.036);
  if(!shore&&((grove>.38&&grove<.58)||(grove<=.38&&n>.48)))continue;
  const isTree=shore?!bridgehead&&n>=.88:grove>=.58;
  const ground=valleyRockSurfaceHeight(world,x,z);
  if(!isTree){
   const addRock=(px,pz,sx,sy,sz,rotation,variant)=>{
    const asset=rockKit[variant%rockKit.length];
    // Check transformed footprint vertices, not just the centre: rocks must
    // never visually cover a traversable road or bridge approach.
    const cs=Math.cos(rotation),sn=Math.sin(rotation);
    for(let j=0;j<asset.position.length;j+=3){const ax=asset.position[j]*sx,az=asset.position[j+2]*sz;
     if(terrainAt(world,{x:px+ax*cs+az*sn,z:pz-ax*sn+az*cs})!=='rock')return;
    }
    const sculpt=new T.BufferGeometry();
    for(const [key,data]of Object.entries(asset)){if(key==='index')sculpt.setIndex(data);else sculpt.setAttribute(key,new T.Float32BufferAttribute(data,key==='uv'?2:3));}
    const localGround=valleyRockSurfaceHeight(world,px,pz);
    const base=shore?-.2:localGround-.65;
    // Shore rocks root below the ledge, rather than resting on its top.
    if(shore)sy=(localGround+(bridgehead?sy*1.8:4.5*sy)-.45)/4.5;
    shape('ValleyStrata',sculpt,m.sculptedRock,[px,base,pz],[sx,sy,sz],rotation);
   };
   // Modern river rocks are broad eroded boulders. The original ridge-scale
   // vertical stretch made identical granite silhouettes into six-metre poles.
   const roundedBank=shore&&world.layoutRevision>=14;
   addRock(x,z,1.05,roundedBank?.35+n*.32:.64+n*.85,.94,n*5,row+col);
   // Lower satellite ledges break the silhouette into a rock outcrop.
   const angle=n*17,dx=Math.cos(angle)*1.8,dz=Math.sin(angle)*1.8;
   addRock(x+dx,z+dz,.72,roundedBank?.22+n*.18:.30+n*.25,.7,angle,row+col+1);
  }
  // Textured trees are instanced by nature-environment on the same blocked cells.
 }
 // Root actual boulders in perimeter cells, rather than balancing all rock
 // meshes on the plateau. Their complete rotated footprint remains blocked.
 if(world.layoutRevision>=8)for(let row=1;row<world.rows-1;row++)for(let col=1;col<world.cols-1;col++){
  const index=row*world.cols+col;if(world.terrain[index]!==2||[index-1,index+1,index-world.cols,index+world.cols].every(i=>world.terrain[i]===2))continue;
  let x=world.minX+(col+.5)*4,z=world.minZ+(row+.5)*4;if(Math.abs(x)>230||Math.abs(z)>180||world.baseGroves.some(g=>Math.hypot(g.x-x,g.z-z)<1))continue;
  let nx=0,nz=0;for(const [dx,dz]of [[1,0],[-1,0],[0,1],[0,-1]])if(world.terrain[(row+dz)*world.cols+col+dx]!==2){nx+=dx;nz+=dz;}const length=Math.hypot(nx,nz)||1;x+=nx/length*.45;z+=nz/length*.45;
  const height=valleyRockSurfaceHeight(world,x,z);if(height<.5)continue;
  const seed=(Math.sin(row*17.3+col*31.9)+1)*.5;if(seed<.25)continue;const angle=seed*6.28,cs=Math.cos(angle),sn=Math.sin(angle),sx=.6,sz=.6,asset=rockKit[(row+col)%3];
  if(asset.position.some((_,j)=>j%3===0&&terrainAt(world,{x:x+asset.position[j]*sx*cs+asset.position[j+2]*sz*sn,z:z-asset.position[j]*sx*sn+asset.position[j+2]*sz*cs})!=='rock'))continue;
  const g=new T.BufferGeometry();for(const [key,data]of Object.entries(asset)){if(key==='index')g.setIndex(data);else g.setAttribute(key,new T.Float32BufferAttribute(data,key==='uv'?2:3));}
  const upperSource=g.clone(),lower=Math.min(2.2,height*.7+.3);shape('ValleyStrata',g,m.sculptedRock,[x,-.17,z],[sx,lower/4.5,sz],angle);
  const upperX=x-nx/length*.12,upperZ=z-nz/length*.12,uc=Math.cos(angle+.12),us=Math.sin(angle+.12);
  const upperSafe=!asset.position.some((_,j)=>j%3===0&&terrainAt(world,{x:upperX+asset.position[j]*sx*.86*uc+asset.position[j+2]*sz*.86*us,z:upperZ-asset.position[j]*sx*.86*us+asset.position[j+2]*sz*.86*uc})!=='rock');
  if(height>1.7&&upperSafe){shape('ValleyStrata',upperSource,m.sculptedRock,[x-nx/length*.12,lower*.7-.1,z-nz/length*.12],[sx*.86,(height-lower*.7+.3+seed*.3)/4.5,sz*.86],angle+.12);}else upperSource.dispose();
 }
 // Low granite fragments root the woodland in a natural stony verge. They
 // share the existing rock batch and occupy only stored blocked grove cells.
 // A fixed total budget avoids multiplying scenery by the multiplayer count.
 if(world.layoutRevision>=14&&world.spawnLocations.length<=8){
  const budget=Math.min(12,Math.floor(64/world.spawnLocations.length));
  for(const [seat,b] of world.spawnLocations.entries()){
   const candidates=(world.baseGroves??[]).filter(g=>!isIndustrialCompoundCell(world,g.x,g.z)&&Math.hypot(g.x-b.x,g.z-b.z)<43&&!(world.baseScenery??[]).some(p=>Math.hypot(g.x-p.x,g.z-p.z)<3))
    .sort((a,c)=>Math.sin(a.x*13+a.z*7)-Math.sin(c.x*13+c.z*7));
   const used=[];
   for(const p of candidates){
    if(used.length>=budget)break;
    if(used.some(q=>Math.hypot(q.x-p.x,q.z-p.z)<5))continue;
    const seed=(Math.sin(p.x*41.7+p.z*17.3)+1)*.5,angle=seed*6.28,cs=Math.cos(angle),sn=Math.sin(angle),scale=.34+seed*.19;
    const x=p.x+.63,z=p.z-.56,asset=rockKit[(seat+used.length)%3];
    if(asset.position.some((_,i)=>i%3===0&&terrainAt(world,{x:x+asset.position[i]*scale*cs+asset.position[i+2]*scale*sn,z:z-asset.position[i]*scale*sn+asset.position[i+2]*scale*cs})!=='rock'))continue;
    const g=new T.BufferGeometry();for(const [key,data]of Object.entries(asset))g.setAttribute(key,new T.Float32BufferAttribute(data,key==='uv'?2:3));
    shape('ValleyStrata',g,m.sculptedRock,[x,valleyRockSurfaceHeight(world,x,z)-.12,z],[scale,(.40+seed*.64)/4.5,scale],angle);used.push(p);
   }
  }
 }
 // Low vegetation breaks up road shoulders without becoming a fake obstacle.
 const grass=[],grassUV=[];
 for(const {x,z,seed} of valleyShoulderPlants(world)){
  const y=terrainSurfaceElevation(world,{x,z})-.04;
  for(let k=0;k<6;k++){const a=seed*2.4+k*1.7,px=x+Math.cos(a)*.48,pz=z+Math.sin(a)*.48,w=.055,h=.22+(Math.sin(a*7)+1)*.15;
   grass.push(px-w,y,pz,px+w,y,pz,px+.1*Math.cos(a),y+h,pz+.1*Math.sin(a));grassUV.push(0,0,1,0,.5,1);
  }
 }
 const grassGeometry=new T.BufferGeometry();grassGeometry.setAttribute('position',new T.Float32BufferAttribute(grass,3));grassGeometry.setAttribute('uv',new T.Float32BufferAttribute(grassUV,2));grassGeometry.computeVertexNormals();shape('ValleyRoadsideGrass',grassGeometry,m.grass,[0,0,0]);
 // A crest inlaid flush into the central bridge, with concentric brass detail.
 for(const radius of [2.1,2.5]){const ring=new T.TorusGeometry(radius,.045,5,48);ring.rotateX(Math.PI/2);shape('ValleyCrest',ring,m.inlay,[0,3.19,0]);}
 for(const side of [-1,1])block('ValleyCrestBars',[.16,.035,2.4],m.inlay,[side*.65,3.19,0],side*.48);
 // Uneven pockets of bent reeds follow the actual bank. Quiet stretches stay
 // empty; bridges retain clear approaches. Each blade is rooted below water.
 if(world.layoutRevision>=16)shape('ValleyReeds',makeFloatingLeafGeometry(world),m.grass,[0,0,0]);
 const reedHash=n=>{const a=Math.sin(n*127.1+37.9)*43758.5453;return a-Math.floor(a);};
 for(let sample=0;sample<110;sample++){
  const z=-176+sample*3.2+reedHash(sample+41)*2;
  if([-112,0,112].some(q=>Math.abs(z-q)<23))continue;
  for(const side of [-1,1]){
   const seed=sample*19+side*31;if(reedHash(seed)<.65)continue;
   const river=world.layoutRevision>=2?jadeRiverProfile(z,world):{center:0,halfWidth:24+Math.round(Math.sin(z*.025)*2)*4};
   const x=river.center+side*(river.halfWidth-.45-reedHash(seed+2)*.6),vertices=[];
   for(let i=0;i<8;i++){
    const angle=reedHash(seed+i*7)*6.28,px=x+Math.cos(angle)*reedHash(seed+i)*.5,pz=z+Math.sin(angle)*reedHash(seed+i+3)*.7,h=.45+reedHash(seed+i+17)*.65,w=.045,dx=Math.cos(angle)*w,dz=Math.sin(angle)*w,bend=.12+reedHash(seed+i+29)*.14;
    const a=[px-dx,-.19,pz-dz],b=[px+dx,-.19,pz+dz],c=[px+dx,-.19+h*.6,pz+dz],d=[px-dx,-.19+h*.6,pz-dz],tip=[px+Math.cos(angle)*bend,h-.19,pz+Math.sin(angle)*bend];vertices.push(...a,...b,...c,...a,...c,...d,...d,...c,...tip);
   }
   const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.computeVertexNormals();shape('ValleyReeds',g,m.grass,[0,0,0]);
  }
 }
}
