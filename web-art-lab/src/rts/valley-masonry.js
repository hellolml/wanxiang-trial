import * as T from 'three';
// One masonry draw uses world-aligned courses, inset mortar and restrained
// stone-to-stone variation. It avoids adding separate objects for every block.
export function makeValleyMasonry(){
 const m=new T.MeshStandardMaterial({color:'#adac95',roughness:.91});
 m.onBeforeCompile=s=>{
  s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 masonryWorld; varying vec3 masonryNormal;').replace('#include <begin_vertex>','#include <begin_vertex>\nmasonryWorld=(modelMatrix*vec4(transformed,1.)).xyz; masonryNormal=normalize(mat3(modelMatrix)*normal);');
  s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
   varying vec3 masonryWorld; varying vec3 masonryNormal;
   float masonryHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
   float masonryNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(masonryHash(i),masonryHash(i+vec2(1,0)),f.x),mix(masonryHash(i+vec2(0,1)),masonryHash(i+vec2(1,1)),f.x),f.y);}
  `).replace('#include <color_fragment>',`#include <color_fragment>
   float top=smoothstep(.55,.8,abs(masonryNormal.y));
   vec2 p=mix(vec2(masonryWorld.x+masonryWorld.z,masonryWorld.y),masonryWorld.xz,top);
   vec2 size=mix(vec2(1.15,.42),vec2(1.1,.85),top);
   float row=floor(p.y/size.y);p.x+=mod(row,2.)*size.x*.5;
   vec2 cell=floor(p/size),edge=min(mod(p,size),size-mod(p,size));
   float distance=min(edge.x,edge.y),aa=max(fwidth(p.x),fwidth(p.y));
   float mortar=1.-smoothstep(.012,.024+aa,distance);
   float rim=1.-smoothstep(.024,.075+aa,distance);
   float stone=masonryHash(cell),grain=masonryNoise(p*14.);
   diffuseColor.rgb*=.88+stone*.18+(grain-.5)*.025;
   diffuseColor.rgb*=1.-mortar*.25+rim*.055;
   // Quiet ochre weathering and moss collect in irregular joints, not a flat tint.
   float weather=masonryNoise(masonryWorld.xz*1.6);
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.23,.21,.15),rim*weather*.09);
   float moss=mortar*smoothstep(.6,.95,weather)*.28;
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.105,.17,.075),moss);
   float damp=(1.-smoothstep(-.15,.9,masonryWorld.y))*.13;
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.10,.17,.14),damp);
   // Joints and chipped stone shoulders have actual relief in the light, not
   // only dark lines in albedo. The small world-scale grain stays smooth when
   // zooming; it does not turn each distant stone into a sparkling pixel.
   float masonryRelief=smoothstep(.014,.078,distance)*.018+(grain-.5)*.0025;
  `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
   vec3 masonryDX=dFdx(-vViewPosition),masonryDY=dFdy(-vViewPosition);
   vec3 masonryR1=cross(masonryDY,normal),masonryR2=cross(normal,masonryDX);
   float masonryDet=dot(masonryDX,masonryR1);
   vec3 masonryGrad=sign(masonryDet)*(dFdx(masonryRelief)*masonryR1+dFdy(masonryRelief)*masonryR2);
   normal=normalize(max(abs(masonryDet),.0000001)*normal-masonryGrad);
  `);
 };m.customProgramCacheKey=()=> 'valley-course-masonry-v3';return m;
}
