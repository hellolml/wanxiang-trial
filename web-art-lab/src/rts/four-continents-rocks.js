import * as T from 'three';
import {finishScenery} from './four-continents-build.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {FOUR_CONTINENTS, MOUNTAIN_RIDGES, PLATEAUS, fbm, getFourContinentsSpawns, onAccessLane, sampleFourContinents} from './four-continents.js';
import {campGroundClearance} from './four-continents-camp.js';
import {onTrail} from './four-continents-trails.js';

export async function loadGraniteKit(baseUrl) {
 if (typeof document === 'undefined') return null;
 try {
  const {scene} = await new GLTFLoader().loadAsync(baseUrl + '/rocks.glb');
  const kit = {};
  for (const name of ['CliffA','CliffB','CliffC','CliffD','CliffE','CliffSpur','CliffFin','CliffCrown','CliffBench','CliffShoulder','CliffPinnacle','RockA','RockB','RockC','Scree']) {
   const part = scene.getObjectByName(name);
   if (!part?.isMesh || !part.geometry.attributes.color) throw new Error('Missing granite mesh ' + name);
   kit[name] = part;
   if(name.startsWith('Cliff')){
    const distant=scene.getObjectByName(name+'_Far');
    if(distant?.geometry.attributes.color)kit[name+'_Far']=distant;
   }
  }
  return kit;
 } catch (error) {
  console.warn('[four-continents] Using simple boulders', error);
  return null;
 }
}

// Outcrops are clustered along faults. Each range has its own dominant
// bedding, local joints, erosion threshold and runout at the foot of a scarp.
const strata = {
 NW:{bed:'CliffD',joint:'CliffA',cut:.28,spread:1.24,rise:.97,runout:1.18},
 NE:{bed:'CliffB',joint:'CliffE',cut:.37,spread:.99,rise:1.06,runout:.95},
 SW:{bed:'CliffC',joint:'CliffD',cut:.40,spread:1.30,rise:.88,runout:1.28},
 SE:{bed:'CliffE',joint:'CliffB',cut:.33,spread:1.04,rise:1.02,runout:1.08},
};

// Test each separate base exported from Blender against the rendered
// triangles. A centre sample alone leaves the downhill fragments suspended.
const foot=new T.Vector3();
export function seatRock(matrix,feet,height,crest=false){
 if(!feet)return;
 const m=matrix.elements,rise=Math.hypot(m[4],m[5],m[6]);
 for(let attempt=0;;attempt++){
  let sink=0,overhang=0;
  for(let i=0;i<feet.length;){
   const n=feet[i++];
   let gap=Infinity;
   for(let j=0;j<n;j++,i+=3){
    foot.fromArray(feet,i).applyMatrix4(matrix);
    const d=foot.y-height(foot.x,foot.z);
    gap=Math.min(gap,d);
    overhang=Math.max(overhang,d);
   }
   sink=Math.max(sink,gap+.012);
  }
  // A wide crest across a narrow spur can hang far beyond the slope
  // even if each foot touches. Narrow it before burying the lower rim.
  if(crest && overhang>rise*.27 && attempt<4){
   for(let j=0;j<3;j++){m[j]*=.79;m[8+j]*=.79;}
   continue;
  }
  m[13]-=Math.max(sink,overhang-Math.min(1.25,rise*.13));
  return;
 }
}

function nearestSpine(x,z){
 let best,score=Infinity;
 for(const ridge of MOUNTAIN_RIDGES){
  const dx=ridge.x2-ridge.x1,dz=ridge.z2-ridge.z1;
  const t=T.MathUtils.clamp(((x-ridge.x1)*dx+(z-ridge.z1)*dz)/(dx*dx+dz*dz),0,1);
  const d=Math.hypot(x-ridge.x1-t*dx,z-ridge.z1-t*dz)/ridge.halfWidth;
  if(d<score){score=d;best=ridge;}
 }
 return best;
}

// Keep the baked vertex occlusion. Sample veins in metres, so a small rock
// and a 20 m face share grain size even under non-uniform instance scales.
export function finishGranite(material, texture, landColor=null) {
 material.onBeforeCompile = shader => {
  shader.uniforms.uStrata = {value:texture};
  shader.uniforms.uLandColor = {value:landColor};
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
   varying vec3 vStone;`).replace('#include <begin_vertex>', `#include <begin_vertex>
   #ifdef USE_INSTANCING
    vStone = (modelMatrix * instanceMatrix * vec4(transformed,1.)).xyz;
   #else
    vStone = (modelMatrix * vec4(transformed,1.)).xyz;
   #endif
`);
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
   varying vec3 vStone;
   uniform sampler2D uStrata, uLandColor;`).replace('#include <color_fragment>', `#include <color_fragment>
   vec3 face = normalize(cross(dFdx(vStone),dFdy(vStone)));
   vec3 w = pow(abs(face),vec3(3.));
   w /= max(.0001,w.x+w.y+w.z);
   vec3 bands = vec3(texture2D(uStrata, vStone.zy*vec2(.086,.134)).a,
                     texture2D(uStrata, vStone.xz*.10).a,
                     texture2D(uStrata, vStone.xy*vec2(.086,.134)).a);
   float stone = dot(w,bands);
   float grain = texture2D(uStrata,(vStone.xz+vStone.y*vec2(.74,.43))*.59).a;
   float vein = 1. - smoothstep(.19,.34,stone);
   diffuseColor.rgb *= .82 + .46*stone + .33*(grain-.45) - vein*.16;
   diffuseColor.rgb *= mix(vec3(.47,.56,.59),vec3(1.),smoothstep(.03,1.24,vStone.y+stone*.45));
   // Local strata meet the terrain in the same band of sediment. The snow
   // line comes from the eroded land colour, including the low northern cape.
   float layer = vStone.y*.73 + dot(vStone.xz,vec2(.046,-.093)) + (stone-.5)*1.5;
   float joint = 1. - smoothstep(.0,.12+fwidth(layer),abs(fract(layer)-.5));
   diffuseColor.rgb *= 1. + (1.-w.y)*(.05*cos(layer*2.8)-joint*.22);
   vec2 mapUV = vStone.xz/vec2(${FOUR_CONTINENTS.width}.0,${FOUR_CONTINENTS.depth}.0)+.5;
   float cover = smoothstep(.25,.66,texture2D(uLandColor,mapUV).b)*smoothstep(2.,6.,vStone.y);
   float drift = (stone-.5)*.74 + (grain-.5)*.48 + dot(face.xz,vec2(.07,-.1));
   float frost = max(cover,.8*smoothstep(39.,65.,vStone.y+drift*10.));
   float snow = smoothstep(.49,.88,face.y + drift + cover*.18)*frost;
   diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.61,.69,.76)*(.88+.21*grain),snow);
  `);
 };
}

// Sample the eroded profile at each outcrop. Blender meshes have their origin at
// the foot of the rock; rotating about Y puts their chipped face downslope.
export function buildGranite(...args){return finishScenery(buildGraniteSteps(...args));}
export function* buildGraniteSteps(world, height, kit, contact, rockTexture, landings=[], landColor=null) {
 const root = new T.Group();
 root.name = 'CoastalAndCliffRocks';
 const resources = [...world.oil, ...world.nodes];
 const starts = world.spawnLocations ?? getFourContinentsSpawns(4);
 const groups = new Map();
 let count = 0;
 function plant(name, x, y, z, w, h, d, yaw, tint, clearance, tilt=null) {
  if (onAccessLane(x,z,clearance) || onTrail(x,z,height(x,z),clearance) ||
      landings.some(p=>Math.hypot(x-p.x,z-p.z)<clearance+10) ||
      starts.some(s => campGroundClearance(x-s.x,z-s.z,Math.hypot(w,d)*.5+.17) || (clearance > 1 && Math.hypot(x-s.x,z-s.z)<54)) ||
      resources.some(p => Math.hypot(x-p.x,z-p.z) < clearance + (p.offshore ? 21 : p.tier==='home' ? 6 : 9))) return;
  if (!groups.has(name)) groups.set(name, []);
  groups.get(name).push({x,y,z,w,h,d,yaw,tint,tilt});
  if (name !== 'Scree') contact(x,z,w*.61+1,.37);
  count++;
 }
 function boulder(x,z,w,yaw,seed) {
  const y = height(x,z);
  const h = w*(.38+.45*seed);
  plant(seed<.32?'RockA':seed<.71?'RockB':'RockC',x,y-h*.27,z,w,h,w*(.58+.35*seed),
        yaw,.74+seed*.36,w*.55);
 }
 const up=new T.Vector3(0,1,0), normal=new T.Vector3();
 function debris(x,z,w,yaw) {
  const y=height(x,z);
  let tilt=null;
  if(kit){
   const r=w*.42, west=height(x-r,z), east=height(x+r,z);
   const north=height(x,z-r), south=height(x,z+r);
   // Loose chips share one plane. On broken ground where that plane
   // straddles a ledge leave the larger fractured blocks exposed instead.
   if(Math.max(Math.abs(west+east-2*y),Math.abs(north+south-2*y))>w*.085) return;
   normal.set(west-east,2*r,north-south).normalize();
   if(normal.y<.82) return;
   tilt=new T.Quaternion().setFromUnitVectors(up,normal);
  }
  plant('Scree',x,y-w*.054,z,w,w*.23,w*.75,yaw,.97,w*.36,tilt);
 }

 // Locate each lip in the actual warped plateau, not in its original ellipse.
 for (const p of PLATEAUS) {
  yield;
  const range=strata[p.continent];
  const steps = Math.ceil(Math.PI*(p.rx+p.rz)/15);
  const ca = Math.cos(p.angle), sa = Math.sin(p.angle);
  for (let i=0;i<steps;i++) {
   const j=fbm(i*.51+p.cx,p.cz*.4,2);
   const t=(i+.78*(j-.5))*2*Math.PI/steps, u=p.rx*Math.cos(t), v=p.rz*Math.sin(t);
   const dx=u*ca-v*sa, dz=u*sa+v*ca;
   let low=.67, high=1.31;
   for (let j=0;j<8;j++) {
    const r=(low+high)*.5;
    if (height(p.cx+dx*r,p.cz+dz*r)>10) low=r;
    else high=r;
   }
   const x=p.cx+dx*high, z=p.cz+dz*high;
   const yaw=Math.atan2(height(x-4,z)-height(x+4,z),height(x,z-4)-height(x,z+4));
   const ox=Math.sin(yaw), oz=Math.cos(yaw);
   const foot=height(x+ox*9,z+oz*9), crest=height(x-ox*9,z-oz*9);
   if (crest-foot<9) continue;
   const seed=fbm(x*.076,z*.076,2);
   const fault=fbm(x*.013+1.9,z*.013-8.7,3), exposed=fault>range.cut;
   const w=(10+seed*16)*range.spread, d=8+fault*13;
   const bottom=Math.min(foot-1.6,1.4), offset=(seed-.36)*5;
   const rise=range.rise*(.72+.48*T.MathUtils.smoothstep(fault,.24,.71));
   if (exposed) {
    const name=fault>.52 && seed<.47?'CliffShoulder':j<.16?'CliffC':seed>.55?range.joint:range.bed;
    plant(name,x+ox*offset,bottom,z+oz*offset,w,(crest-bottom)*rise,d,
          yaw+(j-.5)*.58,.53+seed*.34,Math.hypot(w,d)*.5);
   }
   // Fans spread below the broken faces, leaving some grassy cuts exposed.
   if (fault<range.cut-.09) continue;
   const reach=(6+seed*6)*range.runout;
   const width=(exposed?3:1.6)+j*6;
   boulder(x+ox*reach,z+oz*reach,width,yaw+.9,seed);
   debris(x+ox*(reach+4),z+oz*(reach+4),3+seed*5,yaw);
   if (j>.55) boulder(x+ox*reach+oz*5,z+oz*reach-ox*5,width*.56,yaw-.9,1-seed);
  }
  // Short, partly buried exposures alternate with unbroken cuts and talus.
  // Build these upright from the low datum, so a long slab cannot hang
  // above a cut when the terrain falls away along its length.
  for (const r of p.ramps) {
   const length=Math.hypot(r.x2-r.x1,r.z2-r.z1);
   const ux=(r.x2-r.x1)/length, uz=(r.z2-r.z1)/length;
   for(const side of [-1,1]){
    const nx=-uz*side,nz=ux*side;
    const sample=k=>{
     const v=Math.sin(r.x1*1.33+r.z1*.81+side*21.05+k*71.73)*38411.91;
     return v-Math.floor(v);
    };
    let t=3+sample(0)*9;
    for(let i=1;t<length;i++,t+=7+sample(i)*14){
     const roll=k=>sample(i*19+k);
     const x=r.x1+ux*t, z=r.z1+uz*t;
     const half=r.width*.5;
     const across=d=>height(x+nx*d,z+nz*d);
     const inside=across(half),outside=across(half+7);
     const step=outside-inside;
     if(outside<1.3 || Math.abs(step)<1.45)continue;
     const fault=fbm(x*.034+nx,z*.034+nz,2);
     if(fault+roll(1)*.41>.54){
      const w=8+roll(2)*13, d=6+roll(3)*6;
      const angle=(roll(5)-.5)*.34;
      const yaw=Math.atan2(-nx*step,-nz*step)+angle;
      const clearance=.5*(w*Math.abs(Math.sin(angle))+d*Math.cos(angle));
      const offset=half+clearance+.12+roll(6)*.97;
      const a=x+nx*offset, b=z+nz*offset;
      const rollBed=roll(7);
      const name=rollBed<.26?'CliffE':rollBed<.63?'CliffShoulder':rollBed<.82?'CliffC':range.bed;
      const bottom=Math.min(inside,outside,across(offset))-1.45;
      const h=(Math.max(inside,outside)-bottom)+1.75+roll(4)*3.7;
      plant(name,a,bottom,b,w,h,d,yaw,.55+roll(8)*.28,clearance);
      if(roll(15)>.37){
       const shoulder=(roll(16)>.5?1:-1)*w*.51;
       const ax=a+ux*shoulder,bz=b+uz*shoulder;
       boulder(ax,bz,3.6+roll(17)*3.4,yaw+.68,roll(18));
       debris(ax+nx*3,bz+nz*3,3+roll(19)*2.5,yaw);
      }
     }
     if(roll(9)>.46){
      const run=half+2.6+roll(10)*7, width=1.15+roll(11)*3.2;
      const a=x+nx*run, b=z+nz*run;
      boulder(a,b,width,roll(12)*6.28,roll(13));
      debris(a+ux*width,b+uz*width,1.14+roll(14)*3.6,roll(15)*6.28);
     }
    }
   }
  }
 }
 // Find the eroded summit along each ridge cross-section. The larger
 // crests interrupt the smooth heightfield and link the shorter outcrops.
 const peaks=[];
 for(const ridge of MOUNTAIN_RIDGES){
  yield;
  const dx=ridge.x2-ridge.x1,dz=ridge.z2-ridge.z1,len=Math.hypot(dx,dz);
  const nx=dz/len,nz=-dx/len;
  for(let t=.11;t<.91;t+=.055){
   const cx=ridge.x1+t*dx, cz=ridge.z1+t*dz;
   let x=cx,z=cz,y=-Infinity;
   for(let i=-11;i<=11;i++){
    const a=cx+nx*i*2.1,b=cz+nz*i*2.1,h=height(a,b);
    if(h>y){x=a;z=b;y=h;}
   }
   if(y<32)continue;
   if(kit && y>35){
    let summit={x,z,y,yaw:Math.atan2(-dz,dx)};
    for(let j=-4;j<=4;j++)for(let i=-4;i<=4;i++){
     const a=x+i*3.2,b=z+j*3.2,h=height(a,b);
     if(h>summit.y)summit={x:a,z:b,y:h,yaw:summit.yaw};
    }
    peaks.push(summit);
   }
   const patch=fbm(x*.041,z*.041,3),seed=fbm(x*.34+7,z*.28,2);
   if(patch<.36 && y<52)continue;
   const name=seed<.35?'CliffSpur':z<0?'CliffCrown':x<0?'CliffBench':'CliffFin';
   const yaw=Math.atan2(-dz,dx)+(patch-.5)*1.52+(seed>.58?Math.PI:0);
   const w=18+seed*23,d=w*(.46+patch*.23),h=(9+seed*10)*(x<0&&z>0 ? .78 : 1);
   const tilt=new T.Quaternion().setFromUnitVectors(up,normal.set(height(x-6,z)-height(x+6,z),18,height(x,z-6)-height(x,z+6)).normalize());
   plant(name,x,y-h*.45,z,w,h,d,yaw,.64+seed*.29,Math.hypot(w,d)*.5+h*.25,tilt);
  }
 }
 // A crossing of two ranges may nominate the same peak. Place one
 // sculpted crown at its highest sample and keep the saddles open.
 const placed=[];
 for(const peak of peaks.sort((a,b)=>b.y-a.y)){
  const {x,y,z,yaw}=peak;
  if(placed.some(p=>Math.hypot(x-p.x,z-p.z)<57))continue;
  const seed=fbm(x*.19,z*.12,2),southwest=x<0&&z>0;
  const name=southwest?'CliffBench':'CliffPinnacle';
  const w=17+14*seed,d=w*(.64+seed*.23),h=w*(southwest ? .49 : .91);
  plant(name,x,y-h*.51,z,w,h,d,yaw+2.5*(seed-.5),.61+seed*.22,Math.hypot(w,d)*.5);
  placed.push(peak);
 }
 // Orient neighbouring outcrops along the same regional strike, with a
 // local downslope tilt. A low foot seats the exposed spine on the actual
 // triangle plane without burying the modelling on the upper ridgeline.
 function outcrop(x,z,y,seed,patch,mask){
  const west=x<0,north=z<0;
  const main=nearestSpine(x,z);
  const ax=main.x2-main.x1,az=main.z2-main.z1,length=Math.hypot(ax,az);
  const gx=height(x-6,z)-height(x+6,z),gz=height(x,z-6)-height(x,z+6);
  const side=(az*gx-ax*gz>=0?1:-1)/length;
  const turn=(fbm(x*.034,z*.031,2)-.5)*2.33+(seed-.5)*1.86;
  const yaw=Math.atan2(az*side+gx*.068,-ax*side+gz*.068)+turn;
  const roll=fbm(x*.174+5.8,z*.17,2);
  const profile=west ? (north?'CliffSpur':'CliffBench') : (north?'CliffCrown':'CliffFin');
  const name=roll<.37?'CliffSpur':roll>.66?'CliffBench':patch>.58 && mask>.58?'CliffCrown':seed<.39?'CliffFin':profile;
  const w=(10+26*seed)*(west?1.11:.98)*(.74+.31*mask);
  const d=w*(.42+roll*.23);
  const h=w*(west?(north ? .34 : .26):(north ? .4 : .49))*(.72+patch*.48);
  const tilt=new T.Quaternion().setFromUnitVectors(up,normal.set(gx,15,gz).normalize());
  const offset=Math.max(1.45,h*.29);
  plant(name,x,y-offset,z,w,h,d,yaw,.56+seed*.32,Math.hypot(w,d)*.5+h*.25,tilt);
 }
 // Separate wave-cut shelves, beaches with loose stone, and mountain spurs.
 for (let z=world.minZ+12;z<world.maxZ-12;z+=17) {
  yield;
  for (let x=world.minX+12;x<world.maxX-12;x+=17) {
   const seed=fbm(x*.083,z*.083,2);
   const a=x+(seed-.5)*21, b=z+(fbm(x*.057,z*.043,2)-.5)*22;
   const y=height(a,b);
   if (y < -.65 || (y>1.7 && y<6)) continue;
   const patch=fbm(a*.014,b*.014,3), yaw=seed*9.3;
   if (y>=6) {
    const {ridgeMask}=sampleFourContinents(a,b);
    if (ridgeMask<.22 || (patch<.52-.06*ridgeMask && y<43)) continue;
    outcrop(a,b,y,seed,patch,ridgeMask);
    continue;
   }
   if (patch<.37) continue;
   if (patch>.52) {
    const width=3+(patch-.52)*18;
    boulder(a,b,width,yaw,seed);
    boulder(a+Math.cos(yaw)*width*.52,b+Math.sin(yaw)*width*.52,width*.42,yaw+1.4,1-seed);
   }
   for (let j=0;j<(patch>.52 ? 3 : 1);j++) {
    const angle=yaw+j*2.39, r=3+j*2;
    debris(a+r*Math.cos(angle),b+r*Math.sin(angle),1.5+seed*3,angle);
   }
  }
 }
 for (const sp of world.spawnLocations) {
  for (let i=0;i<64;i++) {
   const angle=i*2.399+sp.seat, r=12+(i%19)*1.24;
   const x=sp.x+Math.cos(angle)*r, z=sp.z+Math.sin(angle)*r;
   const seed=fbm(x*.56,z*.56,2);
   if (seed>.4) debris(x,z,.39+seed*1.25,angle);
  }
 }
 const dummy = new T.Object3D(), tint = new T.Color();
 const fallback = kit ? null : {
  geometry:new T.DodecahedronGeometry(.5).translate(0,.5,0),
  material:new T.MeshStandardMaterial({color:'#8a8171',roughness:.91}),
 };
 const materials = new Map();
 for (const [name,sites] of groups) {
  const part = kit?.[name] ?? fallback;
  if (!materials.has(part.material)) {
   const material = part.material.clone();
   finishGranite(material,rockTexture,landColor);
   materials.set(part.material,material);
  }
  const mesh = new T.InstancedMesh(part.geometry,materials.get(part.material),sites.length);
  mesh.name=name;
  mesh.castShadow=name!=='Scree';
  mesh.receiveShadow=true;
  sites.forEach((p,i)=>{
   dummy.position.set(p.x,p.y,p.z);
   dummy.scale.set(p.w,p.h,p.d);
   dummy.rotation.set(0,p.yaw,0);
   if(p.tilt) dummy.quaternion.premultiply(p.tilt);
   dummy.updateMatrix();
   seatRock(dummy.matrix,part.userData?.feet,height,name==='CliffPinnacle'||name==='CliffBench'||(p.tilt&&name.startsWith('Cliff')));
   mesh.setMatrixAt(i,dummy.matrix);
   const southwest=p.x<0 && p.z>0, southeast=p.x>0 && p.z>0;
   const base=p.tint;
   if(name.startsWith('Cliff') && southwest)tint.setRGB(base*1.19,base*.95,base*.74);
   else if(name.startsWith('Cliff') && southeast)tint.setRGB(base*.77,base*.81,base*.87);
   else tint.setRGB(base,base*.986,base*.943);
   mesh.setColorAt(i,tint);
  });
  root.add(mesh);
 }
 return {group:root,rockCount:count};
}
