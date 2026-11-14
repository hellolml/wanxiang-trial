export function detailValleyFord(material){
 material.transparent=true;material.depthWrite=false;
 material.onBeforeCompile=s=>{
  s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 fordWorld;').replace('#include <begin_vertex>','#include <begin_vertex>\nfordWorld=(modelMatrix*vec4(transformed,1.)).xz;');
  s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 fordWorld;').replace('#include <color_fragment>',`#include <color_fragment>
   float edge=abs(fordWorld.y-112.);
   float grain=sin(fordWorld.x*1.7+sin(fordWorld.y*.8))*sin(fordWorld.y*2.3);
   float wet=smoothstep(3.,7.5,edge);
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.10,.19,.16),wet*.45);
   diffuseColor.a*=1.-smoothstep(6.3,8.,edge+grain*.3);
  `);
 };
 material.customProgramCacheKey=()=> 'valley-gravel-ford-v1';return material;
}
