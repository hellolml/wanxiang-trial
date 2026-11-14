import {basePavingRects} from './base-paving.js';
import {valleyShrubPlacements} from './valley-shrublands.js';
import {MEADOW_GLSL} from './meadow-shading.js';
import {riverProfileGLSL,smoothRiverEnabled} from './river-shore.js';
import * as T from 'three';
import {isIndustrialCompoundCell} from './valley-industrial-layout.js';
import {naturePlacements} from './nature-environment.js';
function surfaceTexture(rgb,grain=2){
 const size=256,data=new Uint8Array(size*size*4);
 for(let z=0;z<size;z++)for(let x=0;x<size;x++){const n=Math.sin(x*2.71+z*1.93)*Math.cos(x*.73-z*1.47)*grain,i=(z*size+x)*4;for(let c=0;c<3;c++)data[i+c]=rgb[c]+n;data[i+3]=255;}
 const texture=new T.DataTexture(data,size,size,T.RGBAFormat);texture.colorSpace=T.SRGBColorSpace;texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter;texture.generateMipmaps=true;texture.anisotropy=8;texture.needsUpdate=true;return texture;
}
// World-space colour islands have different scales, rather than a repeated green
// tile. Warm sparse grass, dark undergrowth and tiny dry leaves share one draw.
export function applyValleyGroundArt(ground,approach,world){
 const texture=surfaceTexture([113,141,75]);ground.map?.dispose();ground.map=approach.map=texture;
 const paint={albedo:{value:texture},weight:{value:0}};ground.userData.valleyPaint=paint;let disposed=false,painted=null;
 // Smooth soil/litter beneath actual woodland makes trees root in the meadow.
 // This is a colour field only; the stored navigation tiles remain authoritative.
 const floorData=new Uint8Array(world.cols*world.rows*4);
 const woodlandSites=[...(world.baseGroves??[])];
 if(world.layoutRevision>=16)woodlandSites.push(...naturePlacements(world).filter(p=>p.kind.includes('Tree')||p.kind.startsWith('Pine')));
 if(world.layoutRevision>=10)for(const g of woodlandSites){
  if(isIndustrialCompoundCell(world,g.x,g.z))continue;
  const c=Math.floor((g.x-world.minX)/world.cellSize),r=Math.floor((g.z-world.minZ)/world.cellSize);
  for(let dz=-2;dz<=2;dz++)for(let dx=-2;dx<=2;dx++){
   const x=c+dx,z=r+dz;if(x<0||z<0||x>=world.cols||z>=world.rows)continue;
   const weight=Math.round(Math.max(0,1-Math.hypot(dx,dz)/2.4)*255),i=(z*world.cols+x)*4;
   floorData[i]=Math.max(floorData[i],weight);
   if(world.layoutRevision>=12&&dx===0&&dz===0)floorData[i+2]=255;
  }
 }
 // A separate channel shades soil beneath actual shrub islands. This gives
 // the leaves a rooted transition without sprinkling dark discs across the map.
 for(const p of valleyShrubPlacements(world)){
  const c=Math.floor((p.x-world.minX)/world.cellSize),r=Math.floor((p.z-world.minZ)/world.cellSize);
  for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
   const col=c+dx,row=r+dz;if(col<0||row<0||col>=world.cols||row>=world.rows)continue;
   const x=world.minX+(col+.5)*world.cellSize,z=world.minZ+(row+.5)*world.cellSize;
   const weight=Math.round(Math.max(0,1-Math.hypot(x-p.x,z-p.z)/4.3)*255),i=(row*world.cols+col)*4;
   floorData[i+1]=Math.max(floorData[i+1],weight);
  }
 }
 // A bounded dust field follows the actual paved footprint. It is colour only,
 // so exposed soil never adds a false cliff, road or construction restriction.
 if(world.layoutRevision>=14)for(const b of world.spawnLocations)for(const pad of basePavingRects(world,b)){
  const c0=Math.max(0,Math.floor((pad.minX-5-world.minX)/world.cellSize)),c1=Math.min(world.cols-1,Math.floor((pad.maxX+5-world.minX)/world.cellSize));
  const r0=Math.max(0,Math.floor((pad.minZ-5-world.minZ)/world.cellSize)),r1=Math.min(world.rows-1,Math.floor((pad.maxZ+5-world.minZ)/world.cellSize));
  for(let r=r0;r<=r1;r++)for(let c=c0;c<=c1;c++){
   const x=world.minX+(c+.5)*world.cellSize,z=world.minZ+(r+.5)*world.cellSize;
   const distance=Math.hypot(Math.max(pad.minX-x,0,x-pad.maxX),Math.max(pad.minZ-z,0,z-pad.maxZ));
   const i=(r*world.cols+c)*4+3;floorData[i]=Math.max(floorData[i],Math.round(Math.max(0,1-distance/4.2)*255));
  }
 }
 const floor=new T.DataTexture(floorData,world.cols,world.rows,T.RGBAFormat);floor.minFilter=floor.magFilter=T.LinearFilter;floor.needsUpdate=true;
 paint.riverProfileGLSL=smoothRiverEnabled(world)?riverProfileGLSL(world):'';paint.layoutRevision=world.layoutRevision;paint.floor={value:floor};paint.floorBounds={value:new T.Vector4(world.minX,world.minZ,world.maxX-world.minX,world.maxZ-world.minZ)};
 if(typeof document!=='undefined')painted=new T.TextureLoader().load(`${import.meta.env?.BASE_URL??'/'}textures/tactical-b/meadow-albedo-v1.png`,image=>{if(disposed){image.dispose();return;}image.colorSpace=T.SRGBColorSpace;image.wrapS=image.wrapT=T.RepeatWrapping;image.minFilter=T.LinearMipmapLinearFilter;image.magFilter=T.LinearFilter;image.anisotropy=8;image.generateMipmaps=true;image.needsUpdate=true;paint.albedo.value=image;paint.weight.value=1;},undefined,()=>{});
 for(const material of [ground,approach]){
  material.color.set('#ffffff');material.normalScale.set(.035,.035);
  material.onBeforeCompile=shader=>{shader.uniforms.valleyAlbedo=paint.albedo;shader.uniforms.valleyPaintedBlend=paint.weight;shader.uniforms.valleyWoodlandFloor={value:floor};
   shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 meadowWorld;').replace('#include <begin_vertex>','#include <begin_vertex>\nmeadowWorld=(modelMatrix*vec4(transformed,1.)).xz;');
   shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
    varying vec2 meadowWorld; uniform sampler2D valleyAlbedo; uniform float valleyPaintedBlend; uniform sampler2D valleyWoodlandFloor;
    ${smoothRiverEnabled(world)?riverProfileGLSL(world):''}
    ${MEADOW_GLSL}
   `).replace('#include <color_fragment>',`#include <color_fragment>
    ${smoothRiverEnabled(world)?`if(${world.layoutRevision>=17?'':`meadowWorld.y>=${world.minZ.toFixed(1)}&&meadowWorld.y<=${world.maxZ.toFixed(1)}&&`}valleyRiverSignedDistance(meadowWorld)<-.05)discard;`:''}
    vec3 meadow=valleyMeadowColor(meadowWorld);
    ${world.layoutRevision>=12?'diffuseColor.rgb=meadow;':'diffuseColor.rgb=mix(diffuseColor.rgb,meadow,.82);'}
    diffuseColor.rgb=mix(diffuseColor.rgb,valleyPaintedMeadow(valleyAlbedo,meadowWorld),valleyPaintedBlend*.20);
    vec4 habitat=texture2D(valleyWoodlandFloor,(meadowWorld-vec2(${world.minX.toFixed(1)},${world.minZ.toFixed(1)}))/vec2(${(world.maxX-world.minX).toFixed(1)},${(world.maxZ-world.minZ).toFixed(1)})).rgba;
    diffuseColor.rgb=valleyMeadowEcotone(meadowWorld,diffuseColor.rgb,habitat,${smoothRiverEnabled(world)?'valleyRiverSignedDistance(meadowWorld)':'1000.'});
    diffuseColor.rgb=valleyWoodlandGroundColor(meadowWorld,diffuseColor.rgb,habitat);
    ${world.layoutRevision>=14?`
    diffuseColor.rgb=valleyYardGroundColor(meadowWorld,diffuseColor.rgb,habitat);
    `:''}

    float meadowHeight=valleyMeadowRelief(meadowWorld);
   `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
    vec3 groundDX=dFdx(-vViewPosition),groundDY=dFdy(-vViewPosition);
    vec3 groundR1=cross(groundDY,normal),groundR2=cross(normal,groundDX);
    float groundDet=dot(groundDX,groundR1);
    if(abs(groundDet)>1.e-8)normal=normalize(abs(groundDet)*normal-sign(groundDet)*(dFdx(meadowHeight)*groundR1+dFdy(meadowHeight)*groundR2));
   `);
  };material.customProgramCacheKey=()=> `valley-layered-meadow-v17-${smoothRiverEnabled(world)}-${world.layoutRevision}`;material.needsUpdate=true;
 }
 ground.addEventListener('dispose',()=>{disposed=true;texture.dispose();floor.dispose();painted?.dispose();});
}
export function applyValleyRoadArt(road){
 const texture=surfaceTexture([166,145,112],3);road.map?.dispose();road.map=texture;road.normalScale.set(.025,.025);road.needsUpdate=true;road.addEventListener('dispose',()=>texture.dispose());
}
