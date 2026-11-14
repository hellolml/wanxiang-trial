import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {withGeometryDetail} from '../geometry.js';
import {makeUnitModel} from './models.js';
import {makeBuildingModel} from '../rts/building-models.js';
import {ENTITIES} from '../rts/definitions.js';
import {addTacticalDetails} from './tactical-detail.js';
import {measureGroundContact,usesGroundContact} from './ground-pose.js';
import {locomotionParts,tacticalMotionSource,TACTICAL_LOCOMOTION_GLSL} from './locomotion.js';

// Mid-distance instances use the same hull, working equipment and upgrade kits
// as the inspection model. Only articulation, tiny bolts and excess tessellation
// are removed. One palette-bearing geometry replaces dozens of material draws.
export function makeTacticalGeometry(kind,level=1){
 const d=ENTITIES[kind];
 const model=withGeometryDetail('tactical',()=>d.structure?makeBuildingModel(kind,{level}):makeUnitModel(kind,{battle:true,level}));
 const tacticalDetails=withGeometryDetail('tactical',()=>addTacticalDetails(model,d));
 const root=model.root,parts=[],components=new Set();root.updateMatrixWorld(true);
 const inverse=root.matrixWorld.clone().invert(),grounded=usesGroundContact(d),motionParts=grounded?locomotionParts(root):null,groundContact=grounded?measureGroundContact(root):null;let sourceMeshes=0;
 root.traverseVisible(source=>{
  if(!source.isMesh||!source.geometry.attributes.position)return;
  const material=source.material,matrix=new T.Matrix4().multiplyMatrices(inverse,source.matrixWorld);
  let g=source.geometry.clone();if(g.index){const expanded=g.toNonIndexed();g.dispose();g=expanded;}
  g.applyMatrix4(matrix);
  if(matrix.determinant()<0)for(const attr of Object.values(g.attributes))for(let i=0;i<attr.count;i+=3)for(let j=0;j<attr.itemSize;j++){const a=(i+1)*attr.itemSize+j,b=(i+2)*attr.itemSize+j,value=attr.array[a];attr.array[a]=attr.array[b];attr.array[b]=value;}
  const n=g.attributes.position.count,colors=new Float32Array(n*3),mask=new Float32Array(n),surface=new Float32Array(n*2),emission=new Float32Array(n*3),shade=new Float32Array(n).fill(1);
  const steel=material===model.palette.steel,glass=material===model.palette.glass,color=material.color.clone();
  // Mid-distance gunmetal needs a diffuse component to retain the silhouette
  // against dark terrain; this keeps hue and faction paint independent of light.
  if(steel)color.lerp(new T.Color('#7d929b'),.18);
  const roughness=T.MathUtils.clamp(material.roughness??.6,glass?.29:.34,.96),metalness=Math.min(material.metalness??0,glass?.2:steel?.54:.62);
  for(let i=0;i<n;i++){
   const team=material===model.palette.teal,vertex=material.vertexColors?g.attributes.color:null;colors.set(color.toArray().map((value,channel)=>value*(!team&&vertex?vertex.getComponent(i,channel):1)),i*3);mask[i]=team?1:0;shade[i]=team&&vertex?vertex.getX(i):1;
   surface.set([roughness,metalness],i*2);
   if(material.emissive)emission.set(material.emissive.toArray().map(c=>c*(material.emissiveIntensity??1)),i*3);
  }
  for(const name of Object.keys(g.attributes))if(name!=='position'&&name!=='normal')g.deleteAttribute(name);
  if(grounded){
   const motion=tacticalMotionSource(source,motionParts,inverse),pivots=new Float32Array(n*3),values=new Float32Array(n*4);
   if(kind==='tesla'&&motion.motion[0]>1.5)motion.motion[2]=.12;
   for(let index=0;index<n;index++){pivots.set(motion.pivot,index*3);values.set(motion.motion,index*4);}
   g.setAttribute('lodMotionPivot',new T.BufferAttribute(pivots,3));g.setAttribute('lodMotion',new T.BufferAttribute(values,4));
  }
  g.setAttribute('color',new T.BufferAttribute(colors,3));g.setAttribute('lodTeamShade',new T.BufferAttribute(shade,1));g.setAttribute('lodTeamMask',new T.BufferAttribute(mask,1));g.setAttribute('lodSurface',new T.BufferAttribute(surface,2));g.setAttribute('lodEmission',new T.BufferAttribute(emission,3));g.clearGroups();parts.push(g);sourceMeshes++;if(source.parent.name)components.add(source.parent.name);
 });
 const geometry=mergeGeometries(parts,false);for(const p of parts)p.dispose();
 geometry.computeBoundingSphere();geometry.computeBoundingBox();geometry.userData={detail:'tactical',kind,level,sourceMeshes,components:[...components],muzzleCount:model.muzzles.length,tacticalDetails,groundContact};model.dispose();return geometry;
}

export function tacticalMaterial({locomotion=false}={}){
 const material=new T.MeshStandardMaterial({color:0xffffff,roughness:1,metalness:1,vertexColors:true});material.name='WanxiangTacticalPalette';
 material.onBeforeCompile=shader=>{
  shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
attribute float lodTeamMask;
attribute float lodTeamShade;
attribute vec2 lodSurface;
attribute vec3 lodEmission;
varying vec2 vLodSurface;
varying vec3 vLodEmission;`).replace('#include <color_vertex>',`#include <color_vertex>
#if defined(USE_COLOR) && defined(USE_INSTANCING_COLOR)
 vColor.rgb = mix(color, instanceColor.rgb * lodTeamShade, lodTeamMask);
#endif
vLodSurface = lodSurface;
vLodEmission = lodEmission;`);
  if(shader.fragmentShader)shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
varying vec2 vLodSurface;
varying vec3 vLodEmission;`).replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor *= vLodSurface.x;').replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor *= vLodSurface.y;').replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance += vLodEmission;');
  if(locomotion)shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\n'+TACTICAL_LOCOMOTION_GLSL).replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\nobjectNormal=tacticalMovingVertex(objectNormal,true);').replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed=tacticalMovingVertex(transformed,false);');
 };
 material.customProgramCacheKey=()=> `wanxiang-role-palette-ao-v2-${locomotion}`;return material;
}

export function tacticalDepthMaterial(){
 const material=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking});
 material.onBeforeCompile=shader=>{shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\n'+TACTICAL_LOCOMOTION_GLSL).replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed=tacticalMovingVertex(transformed,false);');};
 material.customProgramCacheKey=()=> 'wanxiang-tactical-moving-shadow-v1';return material;
}
