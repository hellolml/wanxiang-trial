import {riverProfileGLSL,smoothRiverEnabled} from './river-shore.js';
import {hasValleySea} from './valley-maritime.js';
import * as T from 'three';
const clocks=new WeakMap();
export function enableMobileWater(material){
 const state=clocks.get(material);if(!state)return false;if(state.noise)return true;
 const size=256,pixels=new Uint8Array(size*size);
 for(let row=0;row<size;row++)for(let column=0;column<size;column++){const value=Math.sin(column*127.1+row*311.7)*43758.5453;pixels[row*size+column]=Math.round((value-Math.floor(value))*255);}
 const texture=new T.DataTexture(pixels,size,size,T.RedFormat);texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.minFilter=texture.magFilter=T.LinearFilter;texture.generateMipmaps=false;texture.name='ValleyMobileNoise';texture.needsUpdate=true;
 state.noise=texture;material.needsUpdate=true;return true;
}
// Eight-neighbour distance transform; bridges count as water below their deck.
export function valleyShoreDistances(world){
 const {cols,rows,terrain,cellSize}=world,d=new Float32Array(cols*rows);
 for(let i=0;i<d.length;i++)d[i]=terrain[i]===1||terrain[i]===3?10000:0;
 for(const direction of [1,-1])for(let rr=0;rr<rows;rr++)for(let cc=0;cc<cols;cc++){
  const r=direction===1?rr:rows-1-rr,c=direction===1?cc:cols-1-cc,i=r*cols+c;
  for(const [dc,dr,cost]of [[-direction,0,1],[0,-direction,1],[-direction,-direction,Math.SQRT2],[direction,-direction,Math.SQRT2]]){
   const x=c+dc,z=r+dr;if(x>=0&&x<cols&&z>=0&&z<rows)d[i]=Math.min(d[i],d[z*cols+x]+cost);
  }
 }
 return d.map(v=>Math.max(0,Math.min(24,v*cellSize-cellSize*.5)));
}
// World-space value noise avoids the conspicuous repeating square texture.
export function createValleyWater(world){
 const material=new T.MeshStandardMaterial({color:'#286985',roughness:.41,metalness:.02,vertexColors:true});
 const distances=valleyShoreDistances(world),pixels=new Uint8Array(distances.length*4);
 for(let i=0;i<distances.length;i++){pixels[i*4]=Math.round(distances[i]/24*255);pixels[i*4+3]=255;}
 const shore=new T.DataTexture(pixels,world.cols,world.rows,T.RGBAFormat);shore.minFilter=shore.magFilter=T.LinearFilter;shore.needsUpdate=true;
 const state={time:{value:0},noise:null};material.addEventListener('dispose',()=>{shore.dispose();state.noise?.dispose();});
 clocks.set(material,state);material.name='Wanxiang_ValleyFlowWater';
 material.onBeforeCompile=shader=>{
  shader.uniforms.valleyTime=state.time;shader.uniforms.valleyShore={value:shore};shader.uniforms.valleyBounds={value:new T.Vector4(world.minX,world.minZ,world.maxX-world.minX,world.maxZ-world.minZ)};if(state.noise)shader.uniforms.valleyNoiseMap={value:state.noise};
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 valleyWorld;').replace('#include <begin_vertex>','#include <begin_vertex>\nvalleyWorld=(modelMatrix*vec4(transformed,1.0)).xz;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
   ${smoothRiverEnabled(world)?riverProfileGLSL(world):''}
   varying vec2 valleyWorld; uniform float valleyTime; uniform sampler2D valleyShore; uniform vec4 valleyBounds;
   ${state.noise?'uniform sampler2D valleyNoiseMap; float valleyNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return texture2D(valleyNoiseMap,(i+f+vec2(.5))/256.).r;}':`float valleyHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
   float valleyNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(valleyHash(i),valleyHash(i+vec2(1,0)),f.x),mix(valleyHash(i+vec2(0,1)),valleyHash(i+vec2(1,1)),f.x),f.y);}`}
   float valleyWaveHeight(vec2 p,float t){
    float bend=valleyNoise(p*.19+vec2(7.,t*.025));
    float swell=sin(dot(p,${hasValleySea(world)?'vec2(.23,.41)':'vec2(.43,.87)'})+bend*2.1-t*.72)*.018;
    float ripple=sin(dot(p,${hasValleySea(world)?'vec2(-.38,.52)':'vec2(-.71,1.36)'})+bend*1.3-t*1.12)*${hasValleySea(world)?'.003':'.007'};
    return swell+ripple+(valleyNoise(p*.83+vec2(0.,t*.16))-.5)*.005;
   }
  `).replace('#include <color_fragment>',`#include <color_fragment>
   ${smoothRiverEnabled(world)?'float waterShoreDistance=valleyRiverSignedDistance(valleyWorld); if(waterShoreDistance>.05)discard;':''}
   vec2 riverP=valleyWorld+vec2(0.,valleyTime*.32);
   float broad=valleyNoise(riverP*.065);
   float ripple=valleyNoise(riverP*vec2(.32,.12)+vec2(broad*2.,0.));
   float glint=pow(max(0.,sin(riverP.y*2.6+valleyNoise(riverP*.30)*7.)),24.);
   float filtered=1.-smoothstep(.4,1.5,max(fwidth(riverP.x),fwidth(riverP.y)));
   float brokenCrest=smoothstep(.75,.91,valleyNoise(riverP*vec2(1.20,.58)));
   diffuseColor.rgb*=.94+(broad-.5)*.18+(ripple-.5)*.09;
   float shoreD=${smoothRiverEnabled(world)?'max(0.,-waterShoreDistance)':'texture2D(valleyShore,(valleyWorld-valleyBounds.xy)/valleyBounds.zw).r*24.'};
   // Deep channel and sandy shallows use distinct linear-light colours.
   // Blending only a small dark tint into the old teal left the river milky
   // under the map's bright daylight, with almost no readable depth.
   float channel=smoothstep(2.,13.,shoreD);
   vec3 channelColour=mix(vec3(.016,.084,.154),vec3(.028,.134,.203),broad);
   vec3 shallowsColour=mix(vec3(.028,.146,.159),vec3(.060,.218,.225),ripple);
   vec3 waterTone=mix(shallowsColour,channelColour,channel);
   waterTone*=.94+(ripple-.5)*.07;
   diffuseColor.rgb=mix(diffuseColor.rgb,waterTone,.92);
   // Broken, slowly drifting sky highlights replace dense repeated white
   // strokes. The detail fades out at the strategic zoom to prevent shimmer.
   float skyPatch=smoothstep(.60,.86,valleyNoise(riverP*vec2(.055,.10)+vec2(broad*1.4,0.)));
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.11,.235,.285),skyPatch*channel*.20);
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.32,.46,.51),glint*brokenCrest*filtered*.09);
   float broken=valleyNoise(valleyWorld*.7+vec2(0.,valleyTime*.12));
   float foam=(1.-smoothstep(.4,2.4,shoreD))*smoothstep(.36,.7,broken);
   float wash=pow(max(0.,sin(shoreD*3.-valleyTime*.8+broken*2.)),12.)*(1.-smoothstep(1.,5.,shoreD));
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.35,.54,.52),foam*.24+wash*.07);
  `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
   // Small flowing waves change the lit surface, rather than painting white
   // streaks onto a flat sheet. Fade sub-pixel ripples at the strategic camera.
   float waterDetail=1.-smoothstep(.8,2.5,length(fwidth(valleyWorld)));
   float waveHeight=valleyWaveHeight(valleyWorld,valleyTime)*waterDetail;
   vec3 waterDX=dFdx(-vViewPosition),waterDY=dFdy(-vViewPosition);
   vec3 waterR1=cross(waterDY,normal),waterR2=cross(normal,waterDX);
   float waterDet=dot(waterDX,waterR1);
   if(abs(waterDet)>1.e-8)normal=normalize(abs(waterDet)*normal-sign(waterDet)*(dFdx(waveHeight)*waterR1+dFdy(waveHeight)*waterR2));
  `);
 };
 material.customProgramCacheKey=()=> `valley-world-water-v9-${smoothRiverEnabled(world)}-${world.layoutRevision}${state.noise?'-mobile-noise-v1':''}`;return material;
}
export function updateValleyWater(material,seconds){const clock=clocks.get(material);if(clock&&Number.isFinite(seconds))clock.time.value=Math.max(0,seconds);}
