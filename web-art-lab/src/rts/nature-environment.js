import {woodlandLeafIndices} from './woodland-leaf-indices.js';
import {shapeWoodlandCrown} from './woodland-crown-shape.js';
import * as T from 'three';
import archive from '../art/nature-megakit-data.js';
import {TREE_BARK_LOD} from './assets/tree-bark-lod.js';
import {WOODLAND_BARK_INDICES} from './woodland-bark-indices.js';
import {softenCrownNormals} from './woodland-shading.js';
import {weatherValleyRock} from './valley-rock-material.js';
import {finishBoulder} from './boulder-finish.js';
import {authoredFieldBoulder} from './authored-field-boulder.js';
import {composeFieldBoulders} from './field-boulder-composition.js';
import {shadeVerge} from './verge-shading.js';
import {makePineNeedleAtlas} from './pine-needles.js';
import {jadeRiverProfile} from './jade-valley.js';
import {smoothRiverEnabled} from './river-shore.js';
import {terrainAt} from './maps.js';
import {valleyRockSurfaceHeight} from './valley-surfaces.js';
import {terrainSurfaceElevation} from './terrain-elevation.js';
import {isIndustrialCompoundCell,industrialCompoundClearance} from './valley-industrial-layout.js';
// Measure authored trees once so navigation reserves the whole rotated crown,
// rather than compressing a seven-metre tree into one four-metre tile.
const treeBounds=new Map();
for(const [kind,data] of Object.entries(archive))if(kind.includes('Tree')||kind.startsWith('Pine')){
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(const part of data.parts)for(let i=0;i<part.positions.length;i++){const axis=i%3;min[axis]=Math.min(min[axis],part.positions[i]);max[axis]=Math.max(max[axis],part.positions[i]);}
 treeBounds.set(kind,{width:max[0]-min[0],height:max[1]-min[1],depth:max[2]-min[2]});
}
export function crownFootprint(world,p){
 const b=treeBounds.get(p.kind);if(!b)return [];
 const scale=treeScale(p,b).x,c=Math.cos(p.angle),s=Math.sin(p.angle),points=[];
 // All four corners plus the interior tile grid: checking only the tree centre
 // misses roads and grass holes in an irregular connected woodland.
 for(let x=-b.width*scale/2;x<=b.width*scale/2+.001;x+=Math.min(.8,b.width*scale/2))for(let z=-b.depth*scale/2;z<=b.depth*scale/2+.001;z+=Math.min(.8,b.depth*scale/2))points.push({x:p.x+x*c+z*s,z:p.z-x*s+z*c});
 for(const x of [-b.width*scale/2,b.width*scale/2])for(const z of [-b.depth*scale/2,b.depth*scale/2])points.push({x:p.x+x*c+z*s,z:p.z-x*s+z*c});
 // A wider, rotated crown can clip the corner of a tile between grid samples.
 // Test every tile intersected by its bounding rectangle using separating axes.
 // Cell centres represent those complete nav cells, even for a tiny overlap.
 if(p.canopyProfile==='rounded'){
 const halfX=b.width*scale/2,halfZ=b.depth*scale/2,cell=world.cellSize,half=cell/2;
 const extentX=Math.abs(c)*halfX+Math.abs(s)*halfZ,extentZ=Math.abs(s)*halfX+Math.abs(c)*halfZ,localCellExtent=half*(Math.abs(c)+Math.abs(s));
 for(let row=Math.floor((p.z-extentZ-world.minZ+1e-5)/cell);row<=Math.floor((p.z+extentZ-world.minZ-1e-5)/cell);row++)for(let col=Math.floor((p.x-extentX-world.minX+1e-5)/cell);col<=Math.floor((p.x+extentX-world.minX-1e-5)/cell);col++){
  const x=world.minX+(col+.5)*cell,z=world.minZ+(row+.5)*cell,dx=x-p.x,dz=z-p.z;
  if(Math.abs(dx*c-dz*s)<halfX+localCellExtent-1e-5&&Math.abs(dx*s+dz*c)<halfZ+localCellExtent-1e-5)points.push({x,z});
 }
 }
 return points;
}
// The rounded local broadleaf profile widens the authored branch canopy without
// stretching its height. The exact same scale drives collision-footprint checks
// and rendered matrices; wide foliage can never spill into an open road.
function treeScale(p,b){
 const uniform=Math.min(p.height/b.height,p.width/Math.max(b.width,b.depth));
 return p.canopyProfile==='rounded'?{x:Math.min(p.width/Math.max(b.width,b.depth),p.height/b.height*1.18),y:p.height/b.height}:{x:uniform,y:uniform};
}
const hash=n=>{const v=Math.sin(n*127.1+61.7)*43758.5453;return v-Math.floor(v);};
export function naturePlacements(world){
 if(world.mapId!=='jade-valley')return [];
 const roundedWoodland=world.layoutRevision>=16&&world.spawnLocations.length<=8;
 const result=[],rocks=[],resources=[...(world.oil??[]),...(world.nodes??[])],groves=world.baseGroves??[];
 for(let row=1;row<world.rows-1;row++)for(let col=1;col<world.cols-1;col++){
  if(world.terrain[row*world.cols+col]!==2)continue;
  const x=world.minX+(col+.5)*world.cellSize,z=world.minZ+(row+.5)*world.cellSize;
  if(Math.abs(x)>world.maxX-12||Math.abs(z)>world.maxZ-12||isIndustrialCompoundCell(world,x,z)||(world.baseScenery??[]).some(p=>Math.hypot(p.x-x,p.z-z)<1))continue;
  rocks.push({x,z,seed:hash(row*171+col*71),edge:[[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dz])=>world.terrain[(row+dz)*world.cols+col+dx]!==2)});
 }
 const groveCells=new Set(groves.map(g=>`${g.x},${g.z}`)),interiorCache=new WeakMap();
 const isGrove=p=>groveCells.has(`${p.x},${p.z}`);
 const interior=p=>{if(!interiorCache.has(p))interiorCache.set(p,[-4,0,4].every(dx=>[-4,0,4].every(dz=>terrainAt(world,{x:p.x+dx,z:p.z+dz})==='rock')));return interiorCache.get(p);};
 const rank=p=>world.layoutRevision>=15?(isGrove(p)?4:0)+(interior(p)?2:0):Number(isGrove(p));
 rocks.sort((a,b)=>rank(b)-rank(a)||a.seed-b.seed);
 let trees=0,boulders=0,broadleafTrees=0;const crownsPlaced=[],treeLimit=world.layoutRevision>=16&&world.spawnLocations.length<=8?(world.spawnLocations.length<=2?280:world.spawnLocations.length<=4?260:224):(world.layoutRevision>=14&&world.spawnLocations.length>4&&world.spawnLocations.length<=8?190:world.layoutRevision>=17?216:220);
 const planted=new Set();
 const fullTree=p=>{
  const grove=isGrove(p),seed=p.seed;
  const nearCompound=grove&&world.spawnLocations.some(b=>Math.hypot(p.x-b.x,p.z-b.z)<25);
  const broadleaf=hash(seed*1031+73)<(roundedWoodland?(nearCompound?.86:.74):(nearCompound?.56:.28))&&broadleafTrees<(roundedWoodland?Math.floor(treeLimit*.88):64);
  const tree={x:p.x,z:p.z,y:valleyRockSurfaceHeight(world,p.x,p.z)-.06,kind:broadleaf?'CommonTree_1':'Pine_4',height:grove?7.2+seed*1.6:6+seed*1.8,width:roundedWoodland?(grove?5.8+seed*.95:5.4+seed*.65):(grove?6.2:5.4),angle:seed*6.28};
  if(roundedWoodland&&broadleaf)tree.canopyProfile='rounded';
  for(let attempt=0;attempt<3&&crownFootprint(world,tree).some(q=>terrainAt(world,q)!=='rock'||isIndustrialCompoundCell(world,q.x,q.z));attempt++){
   tree.width*=.78;
   // A confined woodland edge needs a smaller tree, not an eight-metre trunk
   // with a compressed crown. Preserve the crown/body aspect while fitting the
   // same blocked footprint. Legacy worlds keep their original tree profile.
   if(roundedWoodland)tree.height*=.78;
  }
  if(crownFootprint(world,tree).some(q=>terrainAt(world,q)!=='rock'||isIndustrialCompoundCell(world,q.x,q.z))||crownsPlaced.some(q=>Math.hypot(tree.x-q.x,tree.z-q.z)<(tree.width+q.width)*.34))return null;
  return tree;
 };
 const accept=(p,tree)=>{result.push(tree);crownsPlaced.push(tree);planted.add(p);trees++;if(tree.kind==='CommonTree_1')broadleafTrees++;};
 if(world.layoutRevision>=15&&world.spawnLocations.length<=8){
  // Guarantee a readable local canopy at each base, then spend remaining trees
  // on full-width interior sites. Narrow boundary saplings cannot exhaust the
  // whole scene budget before the broad forest crowns are placed.
  const localCanopyBudget=Math.min(24,Math.floor(treeLimit/world.spawnLocations.length));
  for(const b of world.spawnLocations){let local=0;
   const localSites=rocks.filter(p=>isGrove(p)&&Math.hypot(p.x-b.x,p.z-b.z)<45).sort((a,c)=>Number(interior(c))-Number(interior(a))||Math.hypot(a.x-b.x,a.z-b.z)-Math.hypot(c.x-b.x,c.z-b.z)||a.seed-c.seed);
   for(const p of localSites){
    if(local>=localCanopyBudget)break;
    if(planted.has(p)||!isGrove(p)||Math.hypot(p.x-b.x,p.z-b.z)>=45||resources.some(r=>Math.hypot(p.x-r.x,p.z-r.z)<6))continue;
    const tree=fullTree(p);if(!tree)continue;accept(p,tree);local++;
   }
  }
  rocks.sort((a,b)=>Number(interior(b))-Number(interior(a))||Number(isGrove(b))-Number(isGrove(a))||a.seed-b.seed);
 }
 for(const p of rocks){
  if(planted.has(p))continue;
  if(resources.some(r=>Math.hypot(p.x-r.x,p.z-r.z)<6))continue;
  let hasTree=false;const seed=p.seed,grove=isGrove(p),shore=Math.abs(p.x)<65;
  const forest=.5+.25*Math.sin(p.x*.083+p.z*.034)+.25*Math.cos(p.z*.09-p.x*.023);
  if(trees<treeLimit&&(grove||(!p.edge&&forest>.34&&!shore)||shore&&seed<.12)){
   const modern=world.layoutRevision>=10;
   let tree={x:p.x,z:p.z,y:valleyRockSurfaceHeight(world,p.x,p.z)-.06,kind:modern?(world.spawnLocations.length<=8?(seed>(world.layoutRevision>=14?.40:.25)?'Pine_2':'CommonTree_3'):(seed>.20?(seed>.60?'Pine_2':'Pine_5'):'CommonTree_3')):grove?(seed>.65?(seed>.85?'Pine_4':'Pine_5'):seed>.3?'CommonTree_3':'CommonTree_1'):seed>.30?(seed>.65?'Pine_4':'Pine_5'):'CommonTree_1',height:grove?(modern?6.4:5.2):4.2+seed*2.8,width:world.cellSize*.92,angle:seed*6.28};
   if(world.layoutRevision>=14&&world.spawnLocations.length<=8){
    // Full-height crowns in the interior; compact crowns on the woodland edge.
    // Crowns overlap lightly but cannot cover a traversable lane or resource.
    tree=fullTree(p);if(!tree)continue;
   }
   accept(p,tree);hasTree=true;
  }
  if(!hasTree&&boulders<210&&(p.edge||seed<.28)){
   result.push({x:p.x,z:p.z,y:valleyRockSurfaceHeight(world,p.x,p.z)-.3,kind:'Rock_Medium_1',height:.9+seed*1.1,width:world.cellSize*.86,angle:seed*17});boulders++;
  }
 }
 // Low plants create clustered verges, rather than evenly spaced tiny dots.
 // Construction pads, oil, roads and ramps remain unobscured.
 let plants=0;
 const plant=(x,z,seed,woodland=false)=>{
  const surface=terrainAt(world,{x,z});
  if(isIndustrialCompoundCell(world,x,z))return;
  const footprint=woodland?1.3:.7;
  if(industrialCompoundClearance(world,x,z)<=footprint)return;
  if(woodland&&(surface!=='rock'||Array.from({length:16},(_,i)=>({x:x+Math.cos(i*Math.PI/8)*footprint,z:z+Math.sin(i*Math.PI/8)*footprint})).some(p=>terrainAt(world,p)!=='rock')))return;
  if(plants>=320||(!woodland&&(surface!=='land'||terrainSurfaceElevation(world,{x,z})>.75))||resources.some(p=>Math.hypot(x-p.x,z-p.z)<5)||(!woodland||!roundedWoodland)&&world.spawnLocations.some(p=>Math.abs(x-p.x)<15&&Math.abs(z-p.z)<18))return;
  if((world.roads??[]).some(p=>{const dx=p.x2-p.x1,dz=p.z2-p.z1,t=Math.max(0,Math.min(1,((x-p.x1)*dx+(z-p.z1)*dz)/(dx*dx+dz*dz||1)));return Math.hypot(x-p.x1-t*dx,z-p.z1-t*dz)<p.width/2+1;}))return;
  const bush=seed>(woodland?.66:.78),fern=!bush&&(woodland||seed>.46);
  const height=woodland?(bush?.88+seed*.4:.52):bush?.55:fern?.33:.38,width=woodland?(bush?2.2:1.7):bush?1.05:fern?1.25:.7;
  result.push({x,z,y:(woodland?valleyRockSurfaceHeight(world,x,z):terrainSurfaceElevation(world,{x,z}))-.07,woodland,kind:bush?'Bush_Common':fern?'Fern_1':world.layoutRevision>=10?'Grass_Wispy_Short':'Grass_Common_Short',height,width,angle:seed*6.28});plants++;
 };
 for(const [seat,b]of world.spawnLocations.entries()){const limit=plants+Math.floor(145/world.spawnLocations.length);for(let i=0;i<180&&plants<limit;i++){
  const a=i*2.399,r=16+hash(i+seat*100)*28;plant(b.x+Math.sin(a)*r,b.z+Math.cos(a)*r,hash(i*43+seat));
 }}
 if(smoothRiverEnabled(world))for(let i=0;i<190&&plants<225;i++){
  const z=world.minZ+8+hash(i*17+31)*(world.maxZ-world.minZ-16),p=jadeRiverProfile(z,world),side=i%2?1:-1,x=p.center+side*(p.halfWidth+3+hash(i*19)*5);plant(x,z,hash(i*11+93));
  if(i%3===0&&boulders<240&&terrainAt(world,{x,z})==='land'&&terrainSurfaceElevation(world,{x,z})<.1&&resources.every(r=>Math.hypot(x-r.x,z-r.z)>5)&&!world.roads.some(r=>Math.abs(z-r.z1)<12)){result.push({x,z,y:-.12,kind:'Rock_Medium_1',height:.18+hash(i*29)*.3,width:.5+hash(i*53)*.8,angle:hash(i)*6.28});boulders++;}
 }
 // Root forest-floor clusters below actual tree crowns. Their full footprint
 // remains blocked, so no shrub makes an open tactical lane look impassable.
 const crowns=result.filter(p=>p.kind.includes('Tree')||p.kind.startsWith('Pine'));
 const forestLimit=Math.min(320,plants+(roundedWoodland?140:96));
 for(const [i,p]of crowns.entries())for(let k=0;k<(roundedWoodland?5:3)&&plants<forestLimit;k++){
  const angle=hash(i*47+k*19)*6.28,r=.7+hash(i*23+k)*.55;
  plant(p.x+Math.cos(angle)*r,p.z+Math.sin(angle)*r,.48+hash(i*13+k)*.51,true);
 }
 for(let i=0;i<1500&&plants<320;i++)plant(world.minX+hash(i*23+1)*(world.maxX-world.minX),world.minZ+hash(i*57+3)*(world.maxZ-world.minZ),hash(i*11+7));
 return composeFieldBoulders(world,result,(x,z)=>valleyRockSurfaceHeight(world,x,z));
}
export function addNatureEnvironment(root,world){
 const placements=naturePlacements(world);if(!placements.length)return;
 const group=new T.Group();group.name='B_NatureEnvironment';root.add(group);const textures=new Map();let disposed=false;
 const getTexture=(file,srgb)=>{if(!file||typeof document==='undefined')return null;if(textures.has(file))return textures.get(file);const tex=new T.TextureLoader().load(`${import.meta.env?.BASE_URL??'/'}vendor/quaternius-nature-megakit/${file}`,t=>{if(disposed)t.dispose();},undefined,()=>{});tex.colorSpace=srgb?T.SRGBColorSpace:T.NoColorSpace;tex.anisotropy=4;textures.set(file,tex);return tex;};
 const batches=new Map();for(const p of placements){if(!batches.has(p.kind))batches.set(p.kind,[]);batches.get(p.kind).push(p);}
 let triangles=0;
 for(const [kind,items]of batches){const data=archive[kind],geometries=data.parts.map(part=>{const source=world.layoutRevision>=14&&world.spawnLocations.length<=8?(TREE_BARK_LOD[kind]?.[part.material]??part):part;const modernBark=world.layoutRevision>=16&&world.spawnLocations.length<=8&&part.material===0?WOODLAND_BARK_INDICES[kind]:null;const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(source.positions,3));g.setAttribute('normal',new T.Float32BufferAttribute(source.normals,3));g.setAttribute('uv',new T.Float32BufferAttribute(source.uv,2));g.setIndex(modernBark?.indices??source.indices);g.computeBoundingBox();if(world.layoutRevision>=16&&kind.startsWith('Rock_')){const authored=authoredFieldBoulder(g);g.dispose();return authored;}return g;}),bounds=new T.Box3();for(const g of geometries)bounds.union(g.boundingBox);const size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3());
  const rounded=world.layoutRevision>=16&&world.spawnLocations.length<=8&&kind==='CommonTree_1';
  if(world.layoutRevision>=16&&kind.startsWith('Rock_'))for(const geometry of geometries)if(!geometry.userData.boulderFinish)finishBoulder(geometry);
  if(rounded)geometries.forEach((g,i)=>{if(data.materials[data.parts[i].material].name.startsWith('Leaves_')){shapeWoodlandCrown(g);softenCrownNormals(g);g.setIndex(woodlandLeafIndices(g));g.userData.woodlandLeafDensity='exterior-and-interior-cards-v1';}});
  const materials=data.materials.map(m=>{const pine=m.name==='Leaves_Pine';if(pine&&!textures.has('authored-pine'))textures.set('authored-pine',makePineNeedleAtlas());const cut=m.alphaMode!=='OPAQUE',mat=new T.MeshStandardMaterial({color:new T.Color().setRGB(...m.color.slice(0,3)),map:pine?textures.get('authored-pine'):getTexture(m.map,true),normalMap:getTexture(m.normal,false),roughness:Math.max(.8,m.roughness),vertexColors:rounded&&m.name.startsWith('Leaves_'),alphaTest:cut?(m.alphaCutoff??.2):0,alphaToCoverage:cut,side:cut||m.doubleSided?T.DoubleSide:T.FrontSide});if(['Bush_Common','Fern_1','Grass_Common_Short','Grass_Wispy_Short'].includes(kind)){
    shadeVerge(mat,kind,bounds);
   }else if(m.name.startsWith('Leaves_')){
    // Keep the authored alpha silhouette. Height tint separates light crown tips
    // from the shaded lower canopy; individual tree tones are instance colours.
    mat.onBeforeCompile=shader=>{shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying float canopyHeight;').replace('#include <begin_vertex>',`#include <begin_vertex>\ncanopyHeight=clamp((position.y-(${bounds.min.y.toFixed(5)}))/${size.y.toFixed(5)},0.,1.);`);const tone=world.layoutRevision>=16&&kind==='CommonTree_1'?'vec3(.72,.80,.62),vec3(1.30,1.23,.85)':'vec3(.64,.78,.68),vec3(1.16,1.14,.91)';shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying float canopyHeight;').replace('#include <color_fragment>',`#include <color_fragment>\ndiffuseColor.rgb*=mix(${tone},smoothstep(.18,.95,canopyHeight));`);
     // These normals represent the complete crown rather than a two-sided card.
     // Undo the card's back-face flip so both sides follow the same crown light.
     if(rounded){
      shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute float canopyOcclusion; varying float leafCanopyAO;').replace('#include <begin_vertex>','#include <begin_vertex>\nleafCanopyAO=canopyOcclusion;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying float leafCanopyAO;').replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb*=leafCanopyAO;').replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal *= gl_FrontFacing ? 1. : -1.;');
     }
    };mat.customProgramCacheKey=()=>`valley-canopy-${kind}-${rounded?'lobes-v5':world.layoutRevision>=16?'v2':'v1'}`;
   }
   if(world.mapId==='jade-valley'&&world.layoutRevision>=14&&kind.startsWith('Rock_')){
    // The vendor's flat grey atlas made these secondary stones look unpainted
    // beside the authored granite. Give both the same mineral/moss response.
    mat.color.set('#ffffff');mat.map=null;mat.normalMap=null;mat.roughness=.96;
    weatherValleyRock(mat,null,{exposedStone:true});mat.userData.valleyMineral=true;
   }
   if(world.layoutRevision>=16&&m.name.startsWith('Bark_')){mat.color.set('#c9c4b1');mat.normalScale.set(.45,.45);mat.roughness=.94;mat.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
float barkValue=dot(diffuseColor.rgb,vec3(.299,.587,.114)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(barkValue)*vec3(1.08,1.02,.90),.70);`);};mat.customProgramCacheKey=()=> 'valley-grey-brown-bark-v1';}
   mat.name=`Nature_${kind}_${m.name}`;mat.shadowSide=T.DoubleSide;return mat;});
  for(const [index,g]of geometries.entries()){const instanced=new T.InstancedMesh(g,materials[data.parts[index].material],items.length);instanced.name=`Nature_${kind}_${index}`;instanced.castShadow=instanced.receiveShadow=true;triangles+=g.index.count/3*items.length;
   items.forEach((p,i)=>{const scale=treeScale(p,{height:size.y,width:size.x,depth:size.z}),sy=scale.y,sx=scale.x,transform=new T.Matrix4().compose(new T.Vector3(p.x,p.y,p.z),new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),p.angle),new T.Vector3(sx,sy,sx));transform.multiply(new T.Matrix4().makeTranslation(-center.x,-bounds.min.y,-center.z));instanced.setMatrixAt(i,transform);if(kind.includes('Tree')||kind.startsWith('Pine')){const tone=hash(p.x*11+p.z*17);instanced.setColorAt(i,p.canopyProfile==='rounded'?new T.Color().setRGB(.84+tone*.17,.89+tone*.12,.76+tone*.18):new T.Color().setRGB(.89+tone*.12,.91+tone*.1,.86+tone*.13));}});instanced.computeBoundingSphere();g.addEventListener('dispose',()=>instanced.dispose());group.add(instanced);
  }
 }
 group.userData={assetSource:world.layoutRevision>=16?'Quaternius foliage / CC0 + authored field granite':'Quaternius Stylized Nature MegaKit Standard / CC0',instances:placements.length,triangles};root.userData.natureInstances=placements.length;
 // Terrain disposal traverses geometry/materials. Dispose atlas images once,
 // and guard async loads so leaving a match cannot resurrect GPU textures.
 group.traverse(o=>{if(o.isMesh)o.material.addEventListener('dispose',()=>{if(!disposed){disposed=true;for(const tex of textures.values())tex.dispose();}});});
 return group;
}
