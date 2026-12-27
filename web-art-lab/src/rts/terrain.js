import {trimMeadowAtShore} from './river-ground-join.js';
import {valleyShorePebbles} from './valley-shore-pebbles.js';
import {detailValleyPaving} from './valley-paving.js';
import {addValleyCampProps} from './valley-camp-props.js';
import {addValleyIndustrialCompound} from './valley-industrial-compound.js';
import {makeValleyMasonry} from './valley-masonry.js';
import {makeRiverShore,makeRiverShoreMaterial,smoothRiverEnabled} from './river-shore.js';
import {basePavingRects,basePavingOutline,pavingPolygon,foundationDistance} from './base-paving.js';
import {addNatureEnvironment} from './nature-environment.js';
import {addBStandardScene} from './b-standard-scene.js';
import {addBroadleafTree,addShoreReeds} from './tactical-landscape.js';
import {makeValleyShrublands} from './valley-shrublands.js';
import {makeValleyMeadowGrass} from './valley-meadow-grass.js';
import {makeValleyUnderstory} from './valley-understory.js';
import {detailValleyFord} from './valley-ford.js';
import {isValleyFord} from './jade-valley.js';
import {hasValleySea} from './valley-maritime.js';
import {weatherValleyRock} from './valley-rock-material.js';
import {applyValleyGroundArt,applyValleyRoadArt} from './valley-ground.js';
import {detailValleyDeck} from './valley-bridge-material.js';
import {createValleyWater,updateValleyWater} from './valley-water.js';
import {valleyCliffs,featherRoadMaterial} from './valley-surfaces.js';
import {addJadeValleyArt} from './jade-valley-art.js';
import {createFourContinentsFrontier} from './four-continents-scene.js';
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {box,cylinder,mesh,consolidate} from '../geometry.js';
import {TERRAIN,terrainAt} from './maps.js';
import {terrainRectangles,worldDimensions} from './terrain-grid.js';
import {terrainSurfaceElevation,BRIDGE_HEIGHT} from './terrain-elevation.js';
import {terrainMaterial as biomeMaterial} from './terrain-materials.js';
export const frontierBounds=world=>({...world,minX:world?.minX??-39,maxX:world?.maxX??39,minZ:world?.minZ??-25,maxZ:world?.maxZ??26,coastZ:world?.coastZ??-11.5});
const noise=(x,y)=>{const n=Math.sin(x*127.1+y*311.7)*43758.5453;return n-Math.floor(n);};
// Small deterministic surface maps add readable material breakup in a single draw.
// They are generated once per terrain, require no downloads and work in Node tests.
function surfaceMaterial(type){
 const size=128,data=new Uint8Array(size*size*4),base=type==='stone'?[174,166,139]:type==='water'?[44,111,117]:[106,120,91];
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const grain=noise(x,y),broad=noise(Math.floor(x/16),Math.floor(y/16));let shade=(grain-.5)*7+(broad-.5)*8;
  if(type==='stone'){
   const row=Math.floor(y/32),joint=y%32<2||(x+row%2*16)%32<2;
   if(joint)shade=-25;else if(y%32===2||(x+row%2*16)%32===2)shade=9;
  }else if(type==='water')shade+=Math.sin((y+x*.19)*.28)*3+Math.sin(y*.075+x*.15)*4;
  else shade+=Math.sin(x*.08)*Math.cos(y*.065)*7;
  const offset=(y*size+x)*4;for(let c=0;c<3;c++)data[offset+c]=Math.max(0,Math.min(255,base[c]+shade));data[offset+3]=255;
 }
 const texture=new T.DataTexture(data,size,size,T.RGBAFormat);texture.colorSpace=T.SRGBColorSpace;texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter;texture.generateMipmaps=true;texture.anisotropy=4;texture.needsUpdate=true;
 const material=new T.MeshStandardMaterial({map:texture,color:0xffffff,roughness:type==='water'?.42:.92,metalness:type==='water'?.16:0});material.name=`Wanxiang_${type}`;material.addEventListener('dispose',()=>texture.dispose());return material;
}
function makeLegacyFrontier(world){
 const w=frontierBounds(world),root=new T.Group(),mat=(c,roughness=.92)=>new T.MeshStandardMaterial({color:c,roughness}),stone=mat('#999b86'),stoneLight=mat('#b6ad93'),edge=mat('#536960'),gold=mat('#b79957',.58),wood=mat('#4a5344'),leaf=mat('#547e65'),leafLight=mat('#77966c'),land=surfaceMaterial('grass'),road=surfaceMaterial('stone'),water=surfaceMaterial('water');
 depthLayer(road,2);root.name='FrontierTerrain';root.userData.world={...w};const width=w.maxX-w.minX,depth=w.maxZ-w.minZ,cx=(w.minX+w.maxX)/2,cz=(w.minZ+w.maxZ)/2,textured=new Set();
 const slab=(size,material,p)=>mesh(root,new T.BoxGeometry(...size),material,p);
 const surface=(name,width,depth,material,x,z,y=-.08,repeat=12)=>{
  const geometry=new T.PlaneGeometry(width,depth),uv=geometry.getAttribute('uv');for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*width/repeat,uv.getY(i)*depth/repeat);
  const tile=mesh(root,geometry,material,[x,y,z],[-Math.PI/2,0,0]);tile.name=name;tile.castShadow=false;textured.add(tile);return tile;
 };
 // Surround the playable area with a continuous landscape instead of a raised
 // presentation plinth. The coast and brass boundary markers remain unambiguous.
 surface('ScenicApron',width+160,depth+160,land,cx,cz,-.6,24);
 surface('PlayableLand',width,w.maxZ-w.coastZ,land,cx,(w.maxZ+w.coastZ)/2,-.08,18);
 surface('JadeWater',width+160,w.coastZ-w.minZ+80,water,cx,(w.minZ-80+w.coastZ)/2,-.12,18);
 surface('StoneSupplyRoad',width,6.4,road,cx,5,-.005,10);
 for(const z of [1.7,8.3])slab([width,.11,.16],edge,[cx,.025,z]);
 slab([width,.32,.62],stoneLight,[cx,-.035,w.coastZ-.15]);slab([width,.12,.11],gold,[cx,.16,w.coastZ+.18]);
 // Wide paving outside the active supply lane makes the base a constructed
 // courtyard; changes in texture retain the green field around resource sites.
 const pads=Math.max(1,Math.min(32,Math.round(width/44))),courtyards=[];
 for(let i=0;i<pads;i++){
  const x=pads===2?(i?w.maxX-12:w.minX+12):w.minX+(i+.5)*width/pads;
  const pad=surface(`BaseCourtyard_${i}`,Math.min(24,width/pads-2),17,road,x,9,-.025,10);pad.updateMatrix();courtyards.push(pad.geometry.clone().applyMatrix4(pad.matrix));pad.removeFromParent();pad.geometry.dispose();textured.delete(pad);
 }
 const courtyard=mesh(root,mergeGeometries(courtyards,false),road);courtyard.name='BaseCourtyards';courtyard.castShadow=false;root.userData.courtyardCount=pads;textured.add(courtyard);courtyards.forEach(g=>g.dispose());
 const markers=Math.min(180,Math.ceil(width/6));for(let i=0;i<markers;i++){
  const x=w.minX+(i+.5)*width/markers;slab([1.4,.045,.12],gold,[x,.025,w.coastZ+3]);
  if(i%2===0){slab([.45,.45,.5],stone,[x,.2,w.coastZ-.13]);slab([.56,.1,.58],gold,[x,.47,w.coastZ-.13]);}
 }
 // Static peripheral clusters use eight merged materials. Their number is capped
 // even on the 32-player map; none obstructs or implies a new collision obstacle.
 const clusters=Math.min(82,Math.max(18,Math.round(width/4)));
 for(let i=0;i<clusters;i++){
  const x=w.minX+noise(i,3)*width,z=w.maxZ+2+noise(i,9)*8,s=.7+noise(i,11)*1.1;
  const rock=mesh(root,new T.DodecahedronGeometry(s,0),stone,[x,-.12,z]);rock.scale.set(1.2,.6,1);
  if(i%3===0)continue;
  const tx=x+.7,tz=z+1.5;slab([.2,1.6,.2],wood,[tx,.5,tz]);
  for(let crown=0;crown<3;crown++){
   const crownMesh=mesh(root,new T.IcosahedronGeometry(.78+crown*.08,1),crown%2?leafLight:leaf,[tx+Math.sin(crown*2.4)*.55,1.2+crown*.45,tz+Math.cos(crown*2.4)*.4]);crownMesh.scale.set(s,1.1*s,s);
  }
 }
 for(const side of [-1,1])for(let i=0;i<9;i++){
  const x=(side<0?w.minX:w.maxX)+side*(2+noise(i,19)*5),z=w.coastZ+2+i*(w.maxZ-w.coastZ)/9;
  const outcrop=mesh(root,new T.IcosahedronGeometry(1.6+noise(i,15),0),edge,[x,-.2,z]);outcrop.scale.set(1.1,.6,1.3);
  const shrub=mesh(root,new T.IcosahedronGeometry(.7,1),leaf,[x-side*.5,.7,z]);shrub.scale.set(1.6,1,1.2);
 }
 // Low boundary plinths show where units stop without turning the map into a box.
 const borderPosts=Math.min(70,Math.max(8,Math.round(width/12)));for(let i=0;i<=borderPosts;i++){
  const x=w.minX+i*width/borderPosts;slab([.65,.7,.65],stoneLight,[x,.16,w.maxZ+.25]);slab([.73,.08,.73],gold,[x,.55,w.maxZ+.25]);
 }
 consolidate(root,textured);root.userData.surfaceStyle='wanxiang-jade-courtyard';return root;
}
export {makeOilPad,makeCrystalDeposit} from './resource-models.js';

function clippedRoad(rect,road,width,roads=[]){
 const dx=road.x2-road.x1,dz=road.z2-road.z1,length=Math.hypot(dx,dz)||1,nx=-dz/length*width/2,nz=dx/length*width/2;
 const offset=(adjacent)=>{if(!adjacent)return {x:nx,z:nz};const ax=adjacent.x2-adjacent.x1,az=adjacent.z2-adjacent.z1,al=Math.hypot(ax,az)||1,sx=-az/al-dz/length,sz=ax/al+dx/length,den=sx*(-dz/length)+sz*(dx/length);return Math.abs(den)<.2?{x:nx,z:nz}:{x:sx/den*width/2,z:sz/den*width/2};};
 const start=offset(roads.find(r=>r!==road&&r.x2===road.x1&&r.z2===road.z1)),end=offset(roads.find(r=>r!==road&&r.x1===road.x2&&r.z1===road.z2));
 let polygon=[{x:road.x1+start.x,z:road.z1+start.z},{x:road.x2+end.x,z:road.z2+end.z},{x:road.x2-end.x,z:road.z2-end.z},{x:road.x1-start.x,z:road.z1-start.z}];
 for(const [axis,edge,sign]of [['x',rect.minX,1],['x',rect.maxX,-1],['z',rect.minZ,1],['z',rect.maxZ,-1]]){const input=polygon;polygon=[];for(let i=0;i<input.length;i++){const a=input[i],b=input[(i+1)%input.length],insideA=(a[axis]-edge)*sign>=0,insideB=(b[axis]-edge)*sign>=0;if(insideA)polygon.push(a);if(insideA!==insideB){const t=(edge-a[axis])/(b[axis]-a[axis]);polygon.push({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t});}}if(!polygon.length)break;}return polygon;
}
// All raised terrain and its decals share a two-metre triangle lattice. A road
// clipped on a different fan could cut underneath the ramp between sample points.
function clipToTriangle(polygon,triangle){
 for(let edge=0;edge<3;edge++){const a=triangle[edge],b=triangle[(edge+1)%3],side=p=>(b.x-a.x)*(p.z-a.z)-(b.z-a.z)*(p.x-a.x),input=polygon;polygon=[];for(let i=0;i<input.length;i++){const p=input[i],q=input[(i+1)%input.length],sp=side(p),sq=side(q),ip=sp<=1e-8,iq=sq<=1e-8;if(ip)polygon.push(p);if(ip!==iq){const t=sp/(sp-sq);polygon.push({x:p.x+(q.x-p.x)*t,z:p.z+(q.z-p.z)*t});}}if(polygon.length<3)return [];}return polygon;
}
function triangleHeight(triangle,p){const [a,b,c]=triangle,area=(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x),v=((p.x-a.x)*(c.z-a.z)-(p.z-a.z)*(c.x-a.x))/area,w=((b.x-a.x)*(p.z-a.z)-(b.z-a.z)*(p.x-a.x))/area;return a.y+(b.y-a.y)*v+(c.y-a.y)*w;}
function depthLayer(material,layer){material.polygonOffset=true;material.polygonOffsetFactor=-layer;material.polygonOffsetUnits=-layer*2;return material;}
const segmentDistance=(point,road)=>{const dx=road.x2-road.x1,dz=road.z2-road.z1,len=dx*dx+dz*dz,t=len?Math.max(0,Math.min(1,((point.x-road.x1)*dx+(point.z-road.z1)*dz)/len)):0;return Math.hypot(point.x-road.x1-t*dx,point.z-road.z1-t*dz);};

export function makeFrontier(world,mobileQuality=null){
 if(!world?.terrain)return makeLegacyFrontier(world);
 if(world.mapId==='four-continents')return createFourContinentsFrontier(world,mobileQuality);
 const root=new T.Group(),{width,depth}=worldDimensions(world),p=world.palette,snow=world.biome==='snow'||world.mapId==='frost-frontier',desert=world.biome==='desert'||world.mapId==='red-canyon',volcanic=world.biome==='volcanic'||world.mapId==='ember-basin';
 root.name='FrontierTerrain';root.userData.world={mapId:world.mapId,minX:world.minX,maxX:world.maxX,minZ:world.minZ,maxZ:world.maxZ};root.userData.surfaceStyle='wanxiang-biome-terrain';root.userData.topologyVersion=world.topologyVersion;
 const materials={ground:biomeMaterial('Ground',p.ground,{pattern:snow?'snow':desert?'sand':volcanic?'rock':'soil'}),alternate:biomeMaterial('GroundVariation',p.groundAlt,{pattern:'meadow'}),road:biomeMaterial('StoneSupplyRoad',p.road,{pattern:'paving'}),water:biomeMaterial('JadeWater',p.water,{pattern:'water',roughness:.32,metalness:.18}),rock:biomeMaterial('RockBarrier',p.rock,{pattern:'rock'}),lava:biomeMaterial('LavaRift',p.lava??'#ce6127',{pattern:'lava',roughness:.65,emissive:p.lava??'#ce6127'}),metal:new T.MeshStandardMaterial({color:p.accent,roughness:.61,metalness:.35}),dark:new T.MeshStandardMaterial({color:'#223d43',roughness:.78}),leaf:new T.MeshStandardMaterial({color:p.vegetation,roughness:1}),leafTip:new T.MeshStandardMaterial({color:snow?'#8facb7':p.groundAlt,roughness:1}),trunk:new T.MeshStandardMaterial({color:desert?'#675039':'#4c4940',roughness:1})};
 // Negative depth bias keeps coincident decal layers stable at strategic zoom.
 // Ground -> approach/soft meadow -> road/metal edging -> courtyard/bridge paving.
 materials.approach=depthLayer(materials.ground.clone(),1);
 depthLayer(materials.alternate,1);depthLayer(materials.road,2);depthLayer(materials.metal,2);
 materials.courtyard=depthLayer(biomeMaterial('CourtyardStone',world.mapId==='jade-valley'?'#90998c':new T.Color(p.road).lerp(new T.Color('#82918b'),.48),{pattern:'paving'}),3);materials.bridgePaving=depthLayer(materials.road.clone(),3);
 materials.shallows=new T.MeshStandardMaterial({color:new T.Color(p.water).lerp(new T.Color(p.groundAlt),.24),roughness:.46,metalness:.09});
 materials.foam=new T.MeshStandardMaterial({color:snow?'#c2dfe3':'#88b9b3',roughness:.68,transparent:true,opacity:.42,depthWrite:false});
 materials.bank=new T.MeshStandardMaterial({color:new T.Color(p.rock).lerp(new T.Color(p.road),.3),roughness:.95});
 materials.grass=new T.MeshStandardMaterial({color:new T.Color(p.vegetation).lerp(new T.Color(p.groundAlt),.38),roughness:1,side:T.DoubleSide});
 materials.ground.vertexColors=true;materials.approach.vertexColors=true;
 if(world.mapId==='jade-valley'){materials.courtyard.normalScale.multiplyScalar(.3);detailValleyPaving(materials.courtyard,world);}
 const groundColor=(x,z)=>{const patch=Math.sin(x*.085+Math.sin(z*.053)*1.8)*Math.cos(z*.094),value=.91+patch*.075+Math.sin(x*.21-z*.13)*.018;return snow||desert||volcanic?[value,value,value]:[value*.97,value,value*.94];};
 if(world.mapId==='jade-valley'){materials.bridgeMasonry=makeValleyMasonry();materials.bridgePaving.color.set('#ffffff');materials.ford=detailValleyFord(depthLayer(biomeMaterial('ValleyFordGravel','#7a8064',{pattern:'rock'}),1));materials.treeLeaf=materials.leaf.clone();materials.treeLeaf.vertexColors=true;materials.treeLeafTip=materials.treeLeaf.clone();materials.treeLeafTip.color.lerp(new T.Color('#92ac70'),.22);applyValleyGroundArt(materials.ground,materials.approach,world);detailValleyDeck(materials.bridgePaving,world);materials.inlay=depthLayer(materials.metal.clone(),4);materials.cliffSurface=new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.96});weatherValleyRock(materials.cliffSurface,materials.ground.userData.valleyPaint,{shelfMask:world.layoutRevision>=16});materials.sculptedRock=new T.MeshStandardMaterial({color:world.layoutRevision>=14?'#ffffff':'#718487',vertexColors:true,roughness:.9});weatherValleyRock(materials.sculptedRock,materials.ground.userData.valleyPaint,{exposedStone:world.layoutRevision>=14});materials.water.dispose();materials.water=createValleyWater(world);materials.bridgeStoneSource=materials.road;materials.road=depthLayer(biomeMaterial('ValleyDirtRoad','#968568',{pattern:'soil'}),2);applyValleyRoadArt(materials.road);featherRoadMaterial(materials.road);materials.jade=new T.MeshStandardMaterial({color:'#296a65',roughness:.48,metalness:.3});materials.glow=new T.MeshStandardMaterial({color:'#a1e7d7',emissive:'#4bb89e',emissiveIntensity:.7,roughness:.35});}
 const bins=new Map(),keep=[];
 function addGeometry(name,geometry,material){if(!bins.has(name))bins.set(name,{material,geometries:[]});bins.get(name).geometries.push(geometry);}
 function layeredGeometry(name,rect,polygon,material,y,repeat){
  const vertices=[],uv=[],step=2,startX=world.minX+Math.floor((rect.minX-world.minX)/step)*step,startZ=world.minZ+Math.floor((rect.minZ-world.minZ)/step)*step;
  for(let z=startZ;z<rect.maxZ-1e-8;z+=step)for(let x=startX;x<rect.maxX-1e-8;x+=step){
   const corners=[{x,z},{x:x+step,z},{x,z:z+step},{x:x+step,z:z+step}];for(const p of corners)p.y=terrainSurfaceElevation(world,p);
   for(const triangle of [[corners[0],corners[2],corners[1]],[corners[2],corners[3],corners[1]]]){const clipped=clipToTriangle(polygon,triangle);
    for(let i=1;i<clipped.length-1;i++){const points=[clipped[0],clipped[i],clipped[i+1]],area=(points[1].x-points[0].x)*(points[2].z-points[0].z)-(points[1].z-points[0].z)*(points[2].x-points[0].x);if(Math.abs(area)<1e-8)continue;if(area>0)[points[1],points[2]]=[points[2],points[1]];for(const p of points){vertices.push(p.x,y+triangleHeight(triangle,p),p.z);uv.push(p.x/repeat,p.z/repeat);}}
   }
  }
  if(!vertices.length)return;const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));if(material.vertexColors){const colors=[];for(let i=0;i<vertices.length;i+=3)colors.push(...groundColor(vertices[i],vertices[i+2]));geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));}if(world.mapId==='jade-valley'&&name==='StoneSupplyRoad'){const alpha=[],roadDistances=[],roadSignedDistances=[],roadAlong=[],roadMargins=[];for(let i=0;i<vertices.length;i+=3){const point={x:vertices[i],z:vertices[i+2]};let inside=0,nearest=Infinity,signed=0,along=0;const flare=1-.28*Math.max(0,Math.min(1,(Math.abs(point.x)-44)/40));for(const road of world.roads??[]){const distance=segmentDistance(point,road);if(distance<nearest){nearest=distance;const dx=road.x2-road.x1,dz=road.z2-road.z1,length=Math.hypot(dx,dz)||1;along=(point.x-road.x1)*dx/length+(point.z-road.z1)*dz/length;signed=((point.z-road.z1)*dx-(point.x-road.x1)*dz)/length;}inside=Math.max(inside,(road.width-(world.layoutRevision>=12?1.2:3))*flare/2-distance);}roadDistances.push(nearest);roadSignedDistances.push(signed);roadAlong.push(along);roadMargins.push(inside);const grain=.16*Math.sin(point.x*2.7+point.z*1.9);alpha.push(Math.max(0,Math.min(1,(inside+grain)/(world.layoutRevision>=12?.85:1.65))));}geometry.setAttribute('edgeOpacity',new T.Float32BufferAttribute(alpha,1));geometry.setAttribute('roadMargin',new T.Float32BufferAttribute(roadMargins,1));geometry.setAttribute('roadDistance',new T.Float32BufferAttribute(roadDistances,1));geometry.setAttribute('roadSignedDistance',new T.Float32BufferAttribute(roadSignedDistances,1));geometry.setAttribute('roadAlong',new T.Float32BufferAttribute(roadAlong,1));}geometry.computeVertexNormals();addGeometry(name,geometry,material);
 }
 function surface(name,rect,material,y=-.08,repeat=14,elevated=false){
  if(elevated){layeredGeometry(name,rect,[{x:rect.minX,z:rect.minZ},{x:rect.minX,z:rect.maxZ},{x:rect.maxX,z:rect.maxZ},{x:rect.maxX,z:rect.minZ}],material,y,repeat);return;}
  const width=rect.maxX-rect.minX,depth=rect.maxZ-rect.minZ,subdivide=material.vertexColors&&name!=='ScenicApron'&&!(hasValleySea(world)&&name==='JadeWater');
  const relief=smoothRiverEnabled(world)&&name==='PlayableLand';
  let geometry=new T.PlaneGeometry(width,depth,subdivide?Math.ceil(width/(relief?2:12)):1,subdivide?Math.ceil(depth/(relief?2:12)):1);geometry.rotateX(-Math.PI/2);geometry.translate((rect.minX+rect.maxX)/2,y,(rect.minZ+rect.maxZ)/2);
  const vertices=geometry.getAttribute('position'),uv=geometry.getAttribute('uv'),colors=[];if(relief){for(let i=0;i<vertices.count;i++)vertices.setY(i,y+terrainSurfaceElevation(world,{x:vertices.getX(i),z:vertices.getZ(i)}));geometry.computeVertexNormals();}for(let i=0;i<uv.count;i++){uv.setXY(i,vertices.getX(i)/repeat,vertices.getZ(i)/repeat);if(material.vertexColors)colors.push(...(world.mapId==='jade-valley'&&name==='JadeWater'?(()=>{const x=vertices.getX(i),z=vertices.getZ(i),v=.76+Math.min(1,Math.abs(x)/32)*.24+.025*Math.sin(z*.16);return [v*.92,v,v];})():groundColor(vertices.getX(i),vertices.getZ(i))));}if(colors.length)geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));if(relief&&world.layoutRevision>=16)geometry=trimMeadowAtShore(world,geometry);if(geometry.attributes.position.count)addGeometry(name,geometry,material);else geometry.dispose();
 }
 function pavedStrip(name,rect,road,material,y,width){const polygon=clippedRoad(rect,road,width,world.mapId==='jade-valley'?world.roads:[]);if(polygon.length>=3)layeredGeometry(name,rect,polygon,material,y,8);}
 function shape(name,geometry,material,position,scale=[1,1,1],rotation=0){const matrix=new T.Matrix4().compose(new T.Vector3(...position),new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),rotation),new T.Vector3(...scale));geometry.applyMatrix4(matrix);addGeometry(name,geometry,material);}
 const apron=180;surface('ScenicApron',{minX:world.minX-apron,maxX:world.maxX+apron,minZ:world.minZ-apron,maxZ:world.maxZ+apron},materials.ground,-.76,20);
 const rectangles=terrainRectangles(world);root.userData.terrainRectangles=rectangles.map(rect=>({...rect}));
 for(const rect of rectangles){
  if(world.mapId==='jade-valley'&&rect.value===TERRAIN.ROCK){
   // Bank bevels retreat inside blocked cells. Continue the meadow underneath
   // their low toes, otherwise the lower scenic apron appears as triangular
   // holes between the occupied grid and the sculpted rock silhouette.
   if(world.layoutRevision>=16)surface('PlayableLand',rect,materials.ground,-.08,14);
   continue;
  }
  if(smoothRiverEnabled(world)&&rect.value===TERRAIN.WATER)continue;
  const ford=rect.value===TERRAIN.BRIDGE&&isValleyFord(world,(rect.minZ+rect.maxZ)/2);
  const material=ford?materials.ford:rect.value===TERRAIN.WATER?materials.water:rect.value===TERRAIN.ROCK?materials.rock:rect.value===TERRAIN.BRIDGE?materials.rock:rect.value===TERRAIN.LAVA?materials.lava:materials.ground;
  const name=ford?'ValleyFordBed':rect.value===TERRAIN.WATER?'JadeWater':rect.value===TERRAIN.ROCK?'RockBarriers':rect.value===TERRAIN.BRIDGE?'BridgeDecks':rect.value===TERRAIN.LAVA?'LavaRifts':'PlayableLand';
  surface(name,rect,material,rect.value===TERRAIN.WATER?-.19:rect.value===TERRAIN.ROCK?(world.mapId==='jade-valley'?3.4:.18):rect.value===TERRAIN.BRIDGE?-.06:rect.value===TERRAIN.LAVA?-.12:-.08,14,rect.value===TERRAIN.BRIDGE);
  if(rect.value===TERRAIN.BRIDGE&&!smoothRiverEnabled(world))surface('JadeWater',rect,materials.water,-.19);
  if(rect.value===TERRAIN.ROCK){const walls=new T.BoxGeometry(rect.maxX-rect.minX,world.mapId==='jade-valley'?3.6:.52,rect.maxZ-rect.minZ),indices=Array.from(walls.index.array);walls.setIndex([...indices.slice(0,12),...indices.slice(18)]);walls.clearGroups();shape('RockCliffs',walls,materials.rock,[(rect.minX+rect.maxX)/2,world.mapId==='jade-valley'?1.6:-.08,(rect.minZ+rect.maxZ)/2]);}
 }
 if(smoothRiverEnabled(world)){
  surface('JadeWater',hasValleySea(world)?{minX:world.minX-apron,maxX:world.maxX+apron,minZ:world.minZ-apron,maxZ:world.maxZ+apron}:{minX:-40,maxX:40,minZ:world.minZ,maxZ:world.maxZ},materials.water,-.19,14);
  materials.naturalShore=makeRiverShoreMaterial(materials.ground.userData.valleyPaint,world);depthLayer(materials.naturalShore,1);
  addGeometry('ValleyNaturalShore',makeRiverShore(world),materials.naturalShore);
  for(const p of valleyShorePebbles(world))shape('ValleyFordStones',new T.IcosahedronGeometry(1,0),materials.bank,[p.x,p.y,p.z],[p.radius*1.4,p.height,p.radius],p.angle);
 }
 // Build ground roads from land cells only. Neither paving nor courtyard art
 // paints a false crossing across water, rock or lava.
 const cell=world.cellSize,nearHome=(x,z,r=25)=>world.spawnLocations.some(b=>Math.abs(b.x-x)<r&&Math.abs(b.z-z)<r);
 const shores=[],rocks=[],bridgeEdges=[];
 for(let row=0;row<world.rows;row++)for(let col=0;col<world.cols;col++){
  const value=world.terrain[row*world.cols+col],x=world.minX+(col+.5)*cell,z=world.minZ+(row+.5)*cell,rect={minX:x-cell/2,maxX:x+cell/2,minZ:z-cell/2,maxZ:z+cell/2};
  if(value===TERRAIN.LAND){
   if(!smoothRiverEnabled(world)&&terrainSurfaceElevation(world,{x,z})>.0001)surface('BridgeApproaches',rect,materials.approach,-.071,14,true);
   if((world.roads??[]).some(road=>segmentDistance({x,z},road)<road.width/2)){for(const road of world.roads??[])if(segmentDistance({x,z},road)<road.width/2+cell)pavedStrip('StoneSupplyRoad',rect,road,materials.road,-.055,road.width-(world.mapId==='jade-valley'&&world.layoutRevision>=12?1.2:3));}
   else if(world.mapId!=='jade-valley'&&noise(col,row)>.982&&!nearHome(x,z)&&terrainSurfaceElevation(world,{x,z})===0){const radius=5+noise(row,col)*5;if(Array.from({length:8},(_,i)=>({x:x+Math.cos(i*Math.PI/4)*radius,z:z+Math.sin(i*Math.PI/4)*radius})).every(point=>terrainAt(world,point)==='land'&&terrainSurfaceElevation(world,point)===0))shape('MeadowPatches',new T.PlaneGeometry(radius*2,radius*2).rotateX(-Math.PI/2),materials.alternate,[x,-.069,z],[1,1,1],noise(col,9)*6);}
  }
  if(value===TERRAIN.BRIDGE&&!isValleyFord(world,z))for(const road of world.roads??[])if(segmentDistance({x,z},road)<road.width/2+cell){pavedStrip('BridgeRim',rect,road,materials.metal,-.045,world.mapId==='jade-valley'&&world.layoutRevision>=11?(Math.abs(z)<56?15.8:7.8):road.width-1.8);pavedStrip('BridgePaving',rect,road,materials.bridgePaving,-.035,world.mapId==='jade-valley'&&world.layoutRevision>=11?(Math.abs(z)<56?15.4:7.4):road.width-2.3);}
  if(value===TERRAIN.ROCK&&!nearHome(x,z,20))rocks.push({x,z,col,row});
  for(const [dx,dz]of [[1,0],[0,1],[-1,0],[0,-1]]){
   const neighbor=world.terrain[(row+dz)*world.cols+col+dx];
   if(col+dx<0||col+dx>=world.cols||row+dz<0||row+dz>=world.rows)continue;
   if(value===TERRAIN.LAND&&(neighbor===TERRAIN.WATER||neighbor===TERRAIN.LAVA))shores.push({x:x+dx*cell/2,z:z+dz*cell/2,dx,dz,lava:neighbor===TERRAIN.LAVA});
   if(value===TERRAIN.BRIDGE&&neighbor===TERRAIN.WATER)bridgeEdges.push({x:x+dx*cell/2,z:z+dz*cell/2,dx,dz});
  }
 }
 // Jade water already shades continuous shallows and foam from shore distance.
 // Legacy per-cell edging duplicates it and outlines every navigation step.
 for(const s of world.mapId==='jade-valley'?[]:shores){
  const elevation=terrainSurfaceElevation(world,s),variation=noise(s.x,s.z);
  shape('CoastalBanks',new T.BoxGeometry(s.dx?.32:cell,.32+elevation,s.dz?.32:cell),materials.rock,[s.x,-.05+elevation/2,s.z]);
  // A shallow ribbon lies wholly inside the water cell. It never paints over a
  // ford or creates a decorative crossing that the simulation cannot traverse.
  if(!s.lava){
   const width=.5+variation*.38,cx=s.x+s.dx*(width/2+.05),cz=s.z+s.dz*(width/2+.05);
   shape('CoastalShallows',new T.PlaneGeometry(s.dx?width:cell,s.dz?width:cell).rotateX(-Math.PI/2),materials.shallows,[cx,-.179,cz]);
   if(variation>.48)shape('FoamEdges',new T.PlaneGeometry(s.dx?.055:cell*.56,s.dz?.055:cell*.56).rotateX(-Math.PI/2),materials.foam,[s.x+s.dx*.28,-.168,s.z+s.dz*.28]);
  }
 }
 const bankStride=Math.max(1,Math.ceil(shores.length/180));
 for(let i=0;i<(smoothRiverEnabled(world)?0:shores.length);i+=bankStride){
  const s=shores[i],n=noise(i,12),size=.12+n*.16;if(terrainSurfaceElevation(world,s)>.05)continue;
  shape('BankPebbles',new T.IcosahedronGeometry(1,1),materials.bank,[s.x+s.dx*.27,-.08,s.z+s.dz*.27],[size*1.5,size*.65,size],noise(i,18)*6);
  if(!s.lava&&!desert&&!volcanic&&!snow&&n>.55)addShoreReeds(shape,materials,s,n);
 }
 for(const s of world.mapId==='jade-valley'?[]:bridgeEdges){
  if(noise(s.x,s.z)>.7){shape('BridgePiers',new T.BoxGeometry(.5,BRIDGE_HEIGHT,.5),materials.dark,[s.x,BRIDGE_HEIGHT/2-.15,s.z]);shape('BridgePiers',new T.BoxGeometry(.8,.2,.8),materials.dark,[s.x,BRIDGE_HEIGHT-.2,s.z]);}
  shape('BridgeRailings',new T.BoxGeometry(s.dx?.1:cell,.13,s.dz?.1:cell),materials.metal,[s.x,BRIDGE_HEIGHT+.37,s.z]);
  shape('BridgeRailings',new T.BoxGeometry(.17,.6,.17),materials.metal,[s.x,BRIDGE_HEIGHT+.14,s.z]);
 }
 // Chamfered stone aprons and inset edging replace the abrupt yellow square.
 for(const b of world.spawnLocations){
  for(const rect of basePavingRects(world,b))layeredGeometry('BaseCourtyards',rect,pavingPolygon(rect),materials.courtyard,-.025,3.2);
  for(const {a,b:c} of basePavingOutline(world,b)){
   const length=Math.hypot(c.x-a.x,c.z-a.z),count=Math.ceil(length/1.35),angle=Math.atan2(c.x-a.x,c.z-a.z);
   for(let i=0;i<count;i++){const t=(i+.5)/count,x=a.x+(c.x-a.x)*t,z=a.z+(c.z-a.z)*t;
    if(world.mapId==='jade-valley'&&world.layoutRevision>=14&&world.spawnLocations.length<=8&&foundationDistance(world,{x,z})>.3)continue;
    shape('BaseStoneEdging',new T.BoxGeometry(.23,.045,length/count-.055),materials.bank,[x,-.03+terrainSurfaceElevation(world,{x,z}),z],[1,1,1],angle);
   }
  }
 }

 // Low grass and weathered pebbles frame the usable base area. Nothing is tall
 // enough to read as a wall or hide a unit; base pads, resources and roads stay
 // clear. All blades share one draw, with a fixed budget even at 32 seats.
 const grassVertices=[],grassUV=[],detailBudget=Math.min(1100,world.spawnLocations.length*90+160);let detailCount=0;
 const clearDetail=(x,z)=>terrainAt(world,{x,z})==='land'&&terrainSurfaceElevation(world,{x,z})<.75
  &&world.spawnLocations.every(b=>!(x>b.x-14&&x<b.x+10&&z>b.z-7&&z<b.z+16))
  &&(world.roads??[]).every(road=>segmentDistance({x,z},road)>road.width/2+.6)
  &&[...(world.oil??[]),...(world.nodes??[])].every(r=>Math.hypot(r.x-x,r.z-z)>3);
 for(let seat=0;seat<world.spawnLocations.length&&detailCount<detailBudget;seat++)for(let i=0;i<150&&detailCount<detailBudget;i++){
  const b=world.spawnLocations[seat],angle=i*2.399+seat*.81,radius=13+noise(i+seat*67,5)*15,x=b.x+Math.sin(angle)*radius,z=b.z+Math.cos(angle)*radius;
  if(!clearDetail(x,z))continue;detailCount++;const fieldY=terrainSurfaceElevation(world,{x,z});
  if(desert||volcanic||i%4===0){shape('FieldPebbles',new T.IcosahedronGeometry(1,0),materials.bank,[x,fieldY+.035,z],[.14+noise(i,4)*.12,.08,.18],angle);if(desert||volcanic)continue;}
  if(world.mapId!=='jade-valley'&&!snow&&!desert&&!volcanic&&i%7===0){for(let k=0;k<3;k++)shape('FieldShrubs',new T.IcosahedronGeometry(1,0),k===2?materials.leafTip:materials.leaf,[x+Math.sin(k*2.3)*.35,fieldY+.12,z+Math.cos(k*2.3)*.28],[.4,.18,.35],angle+k);}
  for(let blade=0;blade<9;blade++){
   const a=angle+blade*2.1,px=x+Math.cos(a)*.29,pz=z+Math.sin(a)*.29,h=(snow?.12:.18)+noise(i,blade)*.16,w=.028,dx=Math.cos(a)*w,dz=Math.sin(a)*w,bx=Math.cos(a+.7)*.08,bz=Math.sin(a+.7)*.08;
   grassVertices.push(px-dx,fieldY-.035,pz-dz,px+dx,fieldY-.035,pz+dz,px+bx,fieldY+h,pz+bz);grassUV.push(0,0,1,0,.5,1);
  }
 }
 if(grassVertices.length){const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(grassVertices,3));geometry.setAttribute('uv',new T.Float32BufferAttribute(grassUV,2));geometry.computeVertexNormals();addGeometry('FieldGrass',geometry,materials.grass);}
 root.userData.groundDetailClusters=detailCount;
 // Rounded boulders and firs sit inside blocked rock cells. Open land gets only
 // low grass markings, so no decorative tree suggests a pathfinding obstacle.
 const stride=Math.max(1,Math.ceil(rocks.length/200));
 for(let i=0;i<rocks.length;i+=stride){if(world.mapId==='jade-valley')continue;const r=rocks[i],n=noise(r.col*1.31,r.row*.77),sx=.85+noise(i,17)*.95,sz=.78+noise(i,21)*1.02,height=(volcanic?1.8:desert?2.2:1.35)+noise(i,29)*2.15,rx=r.x+(noise(i,47)-.5)*(cell-2*Math.max(sx,sz))*.94,rz=r.z+(noise(i,63)-.5)*(cell-2*Math.max(sx,sz))*.94;
  shape('SculptedOutcrops',new T.DodecahedronGeometry(1,1).rotateX((n-.5)*.5).rotateZ((noise(i,33)-.5)*.4),materials.rock,[rx,.24,rz],[sx,height,sz],n*6.28);
  if(i%3===0)shape('SculptedOutcrops',new T.IcosahedronGeometry(1,1),materials.rock,[r.x+(noise(i,41)-.5)*2.4,.12,r.z+(noise(i,51)-.5)*2.4],[.42,.4+noise(i,74)*.5,.45],n*3);
  if(!desert&&!volcanic&&n>.54){
   const tx=r.x+.35,tz=r.z-.25;
   if(!snow)addBroadleafTree(shape,materials,tx,tz,n);
   else{
    shape('ForestTrunks',new T.CylinderGeometry(.09,.19,2.4,10),materials.trunk,[tx,1.2,tz]);
    for(let layer=0;layer<3;layer++)shape(layer===2?'ForestTips':'ForestCanopies',new T.ConeGeometry(1.02-layer*.2,1.5,12),layer===2?materials.leafTip:materials.leaf,[tx,1.9+layer*.49,tz],[1,1,1],layer*.7);
   }
  }
 }
 // Distant scenery surrounds the map without raising the battlefield on a plinth.
 for(let i=0;i<100;i++){const side=i%4,t=(i+.5)/100*4%1,x=side===0?world.minX-13-noise(i,2)*20:side===1?world.maxX+13+noise(i,2)*20:world.minX+t*width,z=side===2?world.minZ-13-noise(i,7)*20:side===3?world.maxZ+13+noise(i,7)*20:world.minZ+t*depth,s=2+noise(i,5)*3;shape('DistantOutcrops',new T.DodecahedronGeometry(1,1),materials.rock,[x,-.4,z],[s,s*.7,s],noise(i,8)*6);}
 if(world.mapId==='jade-valley')addGeometry('ValleyContinuousCliffs',valleyCliffs(world),materials.cliffSurface);
 addJadeValleyArt(world,shape,materials);
 addBStandardScene(world,shape,materials);
 addValleyCampProps(world,shape,materials);
 addValleyIndustrialCompound(world,shape,materials);
 for(const [name,{material,geometries}]of bins){const merged=mergeGeometries(geometries,false),part=mesh(root,merged,material);part.name=name;if(name==='JadeWater'&&world.mapId==='jade-valley')part.onBeforeRender=()=>updateValleyWater(material,performance.now()/1000);part.renderOrder=material.polygonOffset?Math.abs(material.polygonOffsetFactor):0;part.castShadow=!['ScenicApron','PlayableLand','MeadowPatches','JadeWater','StoneSupplyRoad','LavaRifts','BaseCourtyards','BridgeDecks','BridgePaving','BridgeApproaches','CoastalShallows','FoamEdges','ValleyNaturalShore'].includes(name);geometries.forEach(g=>g.dispose());keep.push(material);}
 for(const material of Object.values(materials))if(!keep.includes(material)&&material!==materials.bridgeStoneSource)material.dispose();if(materials.bridgeStoneSource)materials.bridgePaving.addEventListener('dispose',()=>materials.bridgeStoneSource.dispose());root.userData.courtyardCount=world.spawnLocations.length;root.userData.biome=world.mapId;root.userData.detailVersion=12;addNatureEnvironment(root,world);const understory=makeValleyUnderstory(world);if(understory)root.add(understory);const shrubs=makeValleyShrublands(world);if(shrubs)root.add(shrubs);const meadowGrass=makeValleyMeadowGrass(world);if(meadowGrass)root.add(meadowGrass);return root;
}
