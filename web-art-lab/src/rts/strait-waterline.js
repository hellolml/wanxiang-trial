import * as T from 'three';
import {swellGLSL} from './four-continents-waves.js';

// The open-sea shader normally hides everything under deep water. Blend the
// animal after the surface instead, using the very same per-vertex swell,
// so fins just under the waterline fade through cyan into the background.
export function waterline(mesh){
 const wave={value:new T.Vector4()};
 mesh.material.transparent=true;
 mesh.material.onBeforeCompile=shader=>{
  shader.uniforms.seaMotion=wave;
  shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
   uniform vec4 seaMotion;
   varying vec3 vWaterline;
   ${swellGLSL}
  `).replace('#include <project_vertex>',`#include <project_vertex>
   vWaterline=(modelMatrix*vec4(transformed,1.)).xyz;
   vWaterline.y-=swellAt(vWaterline.xz,seaMotion.xy,seaMotion.z,seaMotion.w,20.).x;
  `);
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
   varying vec3 vWaterline;
  `).replace('#include <opaque_fragment>',`
   float submerged=1.-smoothstep(-.19,.066,vWaterline.y);
   float flecks=sin(dot(vWaterline.xz,vec2(12.,7.)))+cos(dot(vWaterline.xz,vec2(9.,21.)));
   float foam=1.-smoothstep(.006,.066,abs(vWaterline.y+.028*flecks));
   outgoingLight=mix(outgoingLight,vec3(.005,.078,.115)+outgoingLight*vec3(.026,.126,.193),submerged);
   outgoingLight+=vec3(.47,.64,.68)*foam*(.61+.17*flecks);
   diffuseColor.a*=smoothstep(-1.65,.049,vWaterline.y);
   if(diffuseColor.a<.02)discard;
   #include <opaque_fragment>
  `);
 };
 return surface=>{
  if(surface)wave.value.set(surface.origin.value.x,surface.origin.value.y,surface.clock.value,surface.detail.value);
 };
}

// A short-lived, broken foam collar at the entry point. Avoid a solid ring,
// which would look like a selectable unit or a range indicator.
export function foamPatch(){
 const material=new T.ShaderMaterial({
  transparent:true,depthWrite:false,
  uniforms:{age:{value:0},gain:{value:0},broad:{value:0}},
  vertexShader:`varying vec2 v;
   void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec2 v;uniform float gain,age,broad;
   void main(){
    vec2 p=v*vec2(1.,1.+broad*1.8);
    float a=sin(p.x*46.+p.y*27.+4.*age)+sin(p.x*18.-p.y*35.-5.*age);
    float b=sin(p.x*103.+p.y*73.+age*4.)+cos(p.y*148.-p.x*26.);
    float d=length(v)+.038*a+.023*b;
    float crest=1.-smoothstep(.015,.16,abs(d-.76));
    float churn=(1.-smoothstep(.05,.8,d))*(1.-broad);
    float mask=.55*crest+.31*churn;
    mask*=smoothstep(-1.,1.7,.72*b+a);
    mask*=1.-smoothstep(.87,1.,length(v));
    gl_FragColor=vec4(.65,.89,.95,gain*mask);
    #include <colorspace_fragment>
   }`
 });
 const mesh=new T.Mesh(new T.PlaneGeometry(2,2).rotateX(-Math.PI/2),material);
 mesh.name='SurfaceCrest';mesh.renderOrder=.5;
 return mesh;
}
