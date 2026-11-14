import {makeJoinedRiverShore} from './river-ground-join.js';
import {MEADOW_GLSL} from './meadow-shading.js';
import * as T from 'three';
import {jadeRiverProfile,jadeWaterDistance} from './jade-valley.js';
import {hasValleySea,MARITIME_GLSL} from './valley-maritime.js';
// Rendering and terrain shading share the engineered crossings and smooth bends.
// Navigation retains its saved four-metre cells. The broad, shallow shoulder
// covers their <= two-metre discrepancy, instead of exposing tile stair steps.
export const RIVER_PROFILE_GLSL=`
 vec2 valleyRiverProfile(float z){
  float blend=min(1.,min(min(abs(z+112.),abs(z)),abs(z-112.))/32.);
  return vec2(sin(z*.034)*7.*blend,24.+sin(z*.047)*4.*blend);
 }
 float valleyRiverSignedDistance(vec2 p){vec2 profile=valleyRiverProfile(p.y);return abs(p.x-profile.x)-profile.y;}
`;
export function smoothRiverEnabled(world){return world?.mapId==='jade-valley'&&world.layoutRevision>=7;}
export function riverProfileGLSL(world){
 let source=world?.layoutRevision>=11?RIVER_PROFILE_GLSL.replace("24.+sin(z*.047)*4.*blend","16.+sin(z*.047)*3.*blend"):RIVER_PROFILE_GLSL;
 if(hasValleySea(world))source=source.replace('16.+sin(z*.047)*3.*blend','16.+sin(z*.047)*3.*blend+pow(clamp((abs(z)-196.)/40.,0.,1.),2.)*48.').replace(' float valleyRiverSignedDistance',`${MARITIME_GLSL}\n float valleyRiverSignedDistance`).replace('return abs(p.x-profile.x)-profile.y;','return valleyMaritimeDistance(p,abs(p.x-profile.x)-profile.y);');
 return source;
}
export function riverSignedDistance(point,world){return jadeWaterDistance(world,point);}
export function makeRiverShore(world){
 if(world.layoutRevision>=16)return makeJoinedRiverShore(world);
 const positions=[],colors=[],uv=[],indices=[],bands=[-4,-2,-.75,.15,1.2,3.8,5],heights=[-.27,-.20,-.07,.015,.08,.035,-.079];
 const palette=['#3b7988','#597b78','#718075','#899176','#859553','#78944e','#71904b'].map(c=>new T.Color(c));
 const steps=Math.ceil(world.maxZ-world.minZ);
 for(const side of [-1,1]){
  const start=positions.length/3;
  for(let i=0;i<=steps;i++){
   const z=world.minZ+(world.maxZ-world.minZ)*i/steps,profile=jadeRiverProfile(z,world);
   for(let band=0;band<bands.length;band++){
    const distance=bands[band],x=profile.center+side*(profile.halfWidth+distance),variation=band>2&&band<6?.018*Math.sin(z*1.33)+.014*Math.sin(z*2.7):0;
    positions.push(x,heights[band]+variation,z);uv.push(x*.2,z*.2);
    const shade=.94+.045*Math.sin(z*.49+x*.8)+.025*Math.cos(z*1.7),color=palette[band];colors.push(color.r*shade,color.g*shade,color.b*shade);
   }
  }
  for(let i=0;i<steps;i++)for(let j=0;j<bands.length-1;j++){
   const a=start+i*bands.length+j,b=a+1,c=a+bands.length,d=c+1;
   // Winding depends on which bank travels outward in +X.
   indices.push(...(side>0?[a,c,b,b,c,d]:[a,b,c,b,d,c]));
  }
 }
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingBox();return geometry;
}

export function makeRiverShoreMaterial(paint,world){
 const material=new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.94});
 material.onBeforeCompile=shader=>{if(paint){shader.uniforms.shoreAlbedo=paint.albedo;shader.uniforms.shorePaintBlend=paint.weight;}if(paint?.floor){shader.uniforms.shoreHabitat=paint.floor;shader.uniforms.shoreHabitatBounds=paint.floorBounds;}
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 shoreWorld;').replace('#include <begin_vertex>','#include <begin_vertex>\nshoreWorld=(modelMatrix*vec4(transformed,1.)).xz;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>\nvarying vec2 shoreWorld;\n${riverProfileGLSL(world)}\n${MEADOW_GLSL}\n${paint?'uniform sampler2D shoreAlbedo; uniform float shorePaintBlend;':''}
${paint?.floor?'uniform sampler2D shoreHabitat; uniform vec4 shoreHabitatBounds;':''}`).replace('#include <color_fragment>',`#include <color_fragment>
   float distance=valleyRiverSignedDistance(shoreWorld);
   float patches=meadowNoise(shoreWorld*.43+vec2(19.,7.));
   float wet=1.-smoothstep(-.5,.9+patches*.9,distance);
   float bankPocket=meadowNoise(shoreWorld*.17+vec2(71.,23.));
   float landBlend=smoothstep(.45+patches*.7,2.6+bankPocket*1.2,distance);
   vec3 grass=valleyMeadowColor(shoreWorld);
   ${paint?'grass=mix(grass,valleyPaintedMeadow(shoreAlbedo,shoreWorld),shorePaintBlend*.20);':''}
   ${paint?.floor?`vec4 habitat=texture2D(shoreHabitat,(shoreWorld-shoreHabitatBounds.xy)/shoreHabitatBounds.zw);
   grass=valleyMeadowEcotone(shoreWorld,grass,habitat,distance);
   grass=valleyWoodlandGroundColor(shoreWorld,grass,habitat);
   ${paint.layoutRevision>=14?'grass=valleyYardGroundColor(shoreWorld,grass,habitat);':''}`:''}
   vec3 gravel=mix(vec3(.19,.165,.115),vec3(.285,.275,.205),patches);
   gravel*=mix(1.,.55,wet);
   // Broken cobble deposits are large enough to read from the tactical camera.
   // Jittered ellipses and gaps prevent an evenly stippled strip of beach.
   vec2 cobbleP=shoreWorld*2.2,cobbleCell=floor(cobbleP),cobbleUV=fract(cobbleP)-.5;
   vec2 cobbleOffset=vec2(meadowHash(cobbleCell+vec2(13.,41.)),meadowHash(cobbleCell+vec2(29.,7.)))*.44-.22;
   vec2 cobbleDelta=(cobbleUV-cobbleOffset)*vec2(1.,1.3);
   float cobbleSize=.10+meadowHash(cobbleCell+vec2(61.,3.))*.14;
   float cobbleAA=max(length(fwidth(cobbleP)),.014);
   float cobble=(1.-smoothstep(cobbleSize,cobbleSize+cobbleAA,length(cobbleDelta)))*step(.32,meadowHash(cobbleCell))*smoothstep(.30,.60,bankPocket);
   float cobbleCrown=1.-clamp(length(cobbleDelta)/cobbleSize,0.,1.);
   vec3 cobbleColor=mix(vec3(.21,.205,.175),vec3(.39,.375,.31),meadowHash(cobbleCell+vec2(9.,19.)))*(.79+cobbleCrown*.21)*mix(1.,.63,wet);
   gravel=mix(gravel,cobbleColor,cobble*.8);
   vec2 grainCell=floor(shoreWorld*11.),grainUV=fract(shoreWorld*11.)-.5;
   vec2 offset=vec2(meadowHash(grainCell+11.),meadowHash(grainCell+29.))*.66-.33;
   float grainSize=.04+meadowHash(grainCell+17.)*.075;
   float grainAA=max(length(fwidth(shoreWorld*11.)),.015);
   float grain=(1.-smoothstep(grainSize,grainSize+grainAA,length(grainUV-offset)))*step(.48,meadowHash(grainCell))*(1.-smoothstep(.18,.55,grainAA));
   gravel=mix(gravel,vec3(.43,.42,.35)*mix(1.,.66,wet),grain*.24);
   // Broken silt, wet gravel and meadow blend on the existing shallow shoulder.
   // The underwater band retains its depth colour instead of becoming dry sand.
   vec3 bank=mix(gravel,grass,landBlend);
   diffuseColor.rgb=mix(diffuseColor.rgb,bank,smoothstep(-2.8,-.55,distance));
   diffuseColor.rgb*=.98+.025*meadowNoise(shoreWorld*3.);
   float shoreRelief=mix((grain*.007+patches*.003+cobble*cobbleCrown*.035)*smoothstep(-2.,0.,distance),valleyMeadowRelief(shoreWorld),landBlend);
  `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
   vec3 shoreDX=dFdx(-vViewPosition),shoreDY=dFdy(-vViewPosition);
   vec3 shoreR1=cross(shoreDY,normal),shoreR2=cross(normal,shoreDX);
   float shoreDet=dot(shoreDX,shoreR1);
   if(abs(shoreDet)>1.e-8)normal=normalize(abs(shoreDet)*normal-sign(shoreDet)*(dFdx(shoreRelief)*shoreR1+dFdy(shoreRelief)*shoreR2));
  `);
 };material.customProgramCacheKey=()=> `valley-shore-meadow-v9-${!!paint}-${world?.layoutRevision??0}`;return material;
}
