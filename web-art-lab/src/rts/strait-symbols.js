import * as T from 'three';
import {ENTITIES} from './definitions.js';
import {teamColor} from './strategic-view.js';
import {terrainElevation} from './terrain-elevation.js';

// At this scale a normal tank spans about two screen pixels. A single
// instanced chart preserves heading, owner, selection and role without one
// separate batch for every combination of model and refit tier.
function chart(capacity){
 const geometry=new T.InstancedBufferGeometry();
 const plane=new T.PlaneGeometry(2,2);
 geometry.index=plane.index;geometry.setAttribute('position',plane.attributes.position);
 geometry.instanceCount=0;
 for(const name of ['anchor','bearing','paint']){
  geometry.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage));
 }
 const material=new T.ShaderMaterial({
  depthWrite:false,depthTest:false,transparent:true,
  vertexShader:`attribute vec4 anchor,bearing,paint;
   varying vec2 v;varying vec4 tint;varying float kind;
   void main(){
    vec4 center=projectionMatrix*modelViewMatrix*vec4(anchor.xyz,1.);
    vec2 axes=vec2(projectionMatrix[0][0]/projectionMatrix[1][1],1.);
    gl_Position=center;
    gl_Position.xy+=position.xy*anchor.w*axes*center.w;
    vec2 h=normalize((modelViewMatrix*vec4(bearing.x,0.,bearing.y,0.)).xy);
    v=bearing.z<2.?position.xy:vec2(dot(position.xy,vec2(h.y,-h.x)),dot(position.xy,h));
    tint=paint;kind=bearing.z;
   }`,
  fragmentShader:`varying vec2 v;varying vec4 tint;varying float kind;
   void main(){
    vec2 p=abs(v);
    float d;
    if(kind<.5)d=p.x+p.y-.76;
    else if(kind<1.5)d=max(p.x,p.y)-.61;
    else if(kind<2.5)d=max(max(p.x-.46,p.y-.75),p.x+.97*v.y-.87);
    else if(kind<3.5)d=max(max(.98*p.x+.59*v.y-.58,-v.y-.59),-.21-.55*p.x-v.y);
    else if(kind<4.5)d=max(min(p.x,p.y)-.28,max(p.x,p.y)-.73);
    else d=length(v)-.57;
    float aa=clamp(fwidth(d)*.42,.045,.24);
    vec3 edge=mix(vec3(.007,.021,.031),vec3(1.,.86,.39),tint.a);
    vec3 rgb=mix(tint.rgb,edge,smoothstep(-aa,.07+aa,d));
    if(kind<.5)rgb=mix(vec3(1.,.75,.27),rgb,smoothstep(.13,.32,p.x+p.y));
    gl_FragColor=vec4(rgb,1.-smoothstep(.19-aa,.19+aa,d));
    #include <colorspace_fragment>
   }`
 });
 const mesh=new T.Mesh(geometry,material);
 mesh.name='StraitUnitSymbols';mesh.frustumCulled=false;mesh.renderOrder=90;
 mesh.raycast=()=>{};
 return mesh;
}
function kindOf(u,d){
 if(u.kind==='hq')return 0;
 if(d.structure)return 1;
 if(d.category==='naval')return 2;
 if(d.category==='air')return 3;
 if(d.builder||d.repair||d.mineRate)return 4;
 return 5;
}
export class StraitSymbols{
 constructor(parent){this.parent=parent;this.active=false;this.palette=new Map();this.samples=[];}
 update(units,world,team,height,selected,onScreen){
  this.active=height>(this.active?245:285);
  if(!this.active||!units.length){
   if(this.mesh)this.mesh.visible=false;
   return false;
  }
  if(!this.mesh||this.mesh.geometry.attributes.anchor.count<units.length){
   this.dispose();
   this.mesh=chart(Math.max(64,2**Math.ceil(Math.log2(units.length))));
   this.parent.add(this.mesh);
  }
  if(this.team!==team){this.palette.clear();this.team=team;}
  if(this.world!==world){this.samples.length=0;this.world=world;}
  const geo=this.mesh.geometry,{anchor,bearing,paint}=geo.attributes;
  let n=0;
  for(const u of units){
   if(!onScreen(u,Math.max(6,height*.003)))continue;
   const d=ENTITIES[u.kind],kind=kindOf(u,d),angle=u.heading||0;
   const highlight=selected.has(u.id)&&team===u.team;
   const scale=(kind===0?.016:kind===1?.0105:kind<4?.009:.0079)*(highlight?1.39:1);
   // Units are projected afresh by the worker. Cache by visible slot,
   // position and definition instead of retaining old snapshot objects.
   const s=this.samples[n]??={};
   if(s.x!==u.x||s.z!==u.z||s.kind!==u.kind){
    s.x=u.x;s.z=u.z;s.kind=u.kind;
    s.y=kind===3?5.2:terrainElevation(world,u,d.mobility??'ground');
   }
   let color=this.palette.get(u.team);
   if(!color){
    color=new T.Color(u.team===team?'#52e6c2':teamColor(u.team,team)).multiplyScalar(u.team===team?1:1.3);
    this.palette.set(u.team,color);
   }
   anchor.setXYZW(n,u.x,s.y+1,u.z,scale);
   bearing.setXYZW(n,Math.sin(angle),Math.cos(angle),kind,0);
   paint.setXYZW(n,color.r,color.g,color.b,highlight?1:0);
   n++;
  }
  geo.instanceCount=n;this.mesh.visible=n>0;
  if(n)for(const attr of [anchor,bearing,paint]){
   attr.clearUpdateRanges();attr.addUpdateRange(0,n*4);attr.needsUpdate=true;
  }
  return true;
 }
 dispose(){
  this.samples.length=0;this.world=null;this.palette.clear();
  if(!this.mesh)return;
  this.mesh.removeFromParent();this.mesh.geometry.dispose();this.mesh.material.dispose();this.mesh=null;
 }
}
