import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// Battle instances only. The inspection/export models keep their original materials.
// Rigid skinning lets all articulated assemblies share one draw without baking their
// motion: the original objects remain in the hierarchy as the animation's handles.
function packedMaterial(teamColor){
 const material=new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:1,metalness:1});
 material.name='BattlePalette';
 material.onBeforeCompile=shader=>{
  shader.uniforms.battleTeamColor={value:teamColor};
  shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
attribute vec3 battleSurface;
attribute float battleShade;
varying float vBattleShade;
attribute vec3 battleEmission;
varying vec3 vBattleSurface;
varying vec3 vBattleEmission;`).replace('#include <color_vertex>',`#include <color_vertex>
vBattleSurface = battleSurface;
vBattleShade = battleShade;
vBattleEmission = battleEmission;`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
uniform vec3 battleTeamColor;
varying float vBattleShade;
varying vec3 vBattleSurface;
varying vec3 vBattleEmission;`).replace('#include <color_fragment>',`#include <color_fragment>
diffuseColor.rgb = mix( diffuseColor.rgb, battleTeamColor * vBattleShade, vBattleSurface.z );`).replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
totalEmissiveRadiance += vBattleEmission * 4.0;`).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
roughnessFactor *= vBattleSurface.x;`).replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
metalnessFactor *= vBattleSurface.y;`);
 };
 material.customProgramCacheKey=()=> 'battle-rigid-palette-v2';
 return material;
}

function count(root){
 let draws=0,triangles=0;
 root.traverseVisible(o=>{if(!o.isMesh)return;const n=o.geometry.index?.count??o.geometry.attributes.position?.count??0;if(!n)return;draws+=Array.isArray(o.material)?o.geometry.groups.length:1;triangles+=n/3;});
 return{draws,triangles};
}
const byte=n=>Math.round(T.MathUtils.clamp(n,0,1)*255);
const channels=['r','g','b'];
const supported=m=>m&&!Array.isArray(m)&&!m.transparent&&!m.map&&!m.normalMap&&!m.alphaMap&&!m.wireframe&&m.side===T.FrontSide&&(m.isMeshStandardMaterial||m.isMeshPhysicalMaterial);

export function packBattleModel(model){
 if(model.battlePacked)return model;
 const root=model.root,sources=[];
 root.updateMatrixWorld(true);
 root.traverseVisible(o=>{if(o.isMesh&&!o.isSkinnedMesh&&!o.isInstancedMesh&&supported(o.material)&&o.geometry.attributes.position)sources.push(o);});
 const before=count(root),bones=[],geometries=[],ranges=[],rootInverse=root.matrixWorld.clone().invert();let offset=0;
 const originalGeometry=new Set(),empty=new T.BufferGeometry();
 empty.setAttribute('position',new T.Float32BufferAttribute([],3));empty.setDrawRange(0,0);
 for(const source of sources){
  const material=source.material,relative=new T.Matrix4().multiplyMatrices(rootInverse,source.matrixWorld);
  let geometry=source.geometry.clone();if(geometry.index){const expanded=geometry.toNonIndexed();geometry.dispose();geometry=expanded;}
  if(!geometry.attributes.normal)geometry.computeVertexNormals();
  geometry.applyMatrix4(relative);
  // A mirrored wing's world transform reverses winding. Its baked counterpart no
  // longer has that transform, so retain the original front-facing orientation.
  if(relative.determinant()<0)for(const attribute of Object.values(geometry.attributes)){
   const a=attribute.array,size=attribute.itemSize;for(let i=0;i<attribute.count;i+=3)for(let j=0;j<size;j++){const left=(i+1)*size+j,right=(i+2)*size+j,v=a[left];a[left]=a[right];a[right]=v;}
  }
  const n=geometry.attributes.position.count,colors=new Uint8Array(n*3),emissions=new Uint8Array(n*3),surfaces=new Uint8Array(n*3),indices=new Uint16Array(n*4),weights=new Uint8Array(n*4),oldColors=material.vertexColors?geometry.attributes.color:null,shades=new Uint8Array(n);
  const color=material.color,emission=material.emissive,intensity=material.emissiveIntensity??1,boneIndex=bones.length;
  for(let i=0;i<n;i++){
   for(let j=0;j<3;j++){const channel=channels[j];colors[i*3+j]=byte(color[channel]*(oldColors?oldColors.getComponent(i,j):1));emissions[i*3+j]=byte((emission?.[channel]??0)*intensity/4);}
   shades[i]=oldColors?byte(oldColors.getX(i)):255;
   surfaces[i*3]=byte(material.roughness??.6);surfaces[i*3+1]=byte(material.metalness??0);surfaces[i*3+2]=material===model.palette?.teal?255:0;indices[i*4]=boneIndex;weights[i*4]=255;
  }
  for(const name of Object.keys(geometry.attributes))if(name!=='position'&&name!=='normal')geometry.deleteAttribute(name);
  geometry.setAttribute('color',new T.Uint8BufferAttribute(colors,3,true));geometry.setAttribute('battleEmission',new T.Uint8BufferAttribute(emissions,3,true));geometry.setAttribute('battleShade',new T.Uint8BufferAttribute(shades,1,true));geometry.setAttribute('battleSurface',new T.Uint8BufferAttribute(surfaces,3,true));geometry.setAttribute('skinIndex',new T.Uint16BufferAttribute(indices,4));geometry.setAttribute('skinWeight',new T.Uint8BufferAttribute(weights,4,true));geometry.clearGroups();geometries.push(geometry);
  const bone=new T.Bone();bone.name=`BattleJoint_${boneIndex}`;bone.matrixAutoUpdate=false;source.add(bone);bones.push(bone);ranges.push({source,bone,start:offset,count:n});offset+=n;
  originalGeometry.add(source.geometry);source.geometry=empty;source.visible=false;
 }
 let batch=null,skeleton=null;
 if(geometries.length){
  const geometry=mergeGeometries(geometries,false);for(const g of geometries)g.dispose();
  root.updateMatrixWorld(true);skeleton=new T.Skeleton(bones);batch=new T.SkinnedMesh(geometry,packedMaterial(model.palette?.teal?.color??new T.Color(0xffffff)));batch.name='BattlePackedGeometry';batch.castShadow=true;batch.receiveShadow=true;
  // BattleView already performs sphere/frustum culling. Avoid CPU skinning every
  // vertex just to recalculate a deforming bounding sphere on each presentation.
  batch.frustumCulled=false;root.add(batch);batch.bind(skeleton,root.matrixWorld);root.updateMatrixWorld(true);
 }
 for(const g of originalGeometry)g.dispose();
 model.battlePacked={mesh:batch,skeleton,ranges};
 const cost=count(root);model.battleCost={...cost,drawCalls:cost.draws,beforeDrawCalls:before.draws,beforeTriangles:before.triangles,bones:bones.length};
 const dispose=model.dispose.bind(model);let disposed=false;
 model.dispose=()=>{if(disposed)return;disposed=true;skeleton?.dispose();dispose();if(!sources.length)empty.dispose();};
 return model;
}
