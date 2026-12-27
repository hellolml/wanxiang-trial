import * as T from 'three';
import {FOUR_CONTINENTS, onAccessLane} from './four-continents.js';

// Preferred approaches in clockwise sectors around each resource island.
// Fit a straight quay to a real shore sample, not to its unwarped ellipse.
export function planLandings(world,height) {
 const sites=[];
 for(const n of world.nodes.filter(n=>n.tier==='islet')){
  const cx=n.x, cz=n.z-18;
  const sector=cz<0 ? -.54 : cx>0 ? 1.49 : cz>1000 ? -.14 : .99;
  let best=null;
  for(let i=-7;i<=7;i++){
   const a=sector+i*.057, dx=Math.sin(a), dz=Math.cos(a);
   const at=r=>height(cx+r*dx,cz+r*dz);
   let hi=32;
   while(hi<172 && at(hi)>0) hi+=4;
   if(hi>=172) continue;
   let lo=hi-4;
   for(let j=0;j<8;j++){
    const mid=(hi+lo)*.5;
    if(at(mid)>0) lo=mid; else hi=mid;
   }
   const x=cx+hi*dx, z=cz+hi*dz;
   if(onAccessLane(x,z,12)) continue;
   const yaw=Math.atan2(height(x-4,z)-height(x+4,z),height(x,z-4)-height(x,z+4));
   const u=Math.sin(yaw), v=Math.cos(yaw);
   const sample=(t,r)=>height(x+v*t+u*r,z-u*t+v*r);
   if(sample(0,9)>-1 || sample(0,-8)<.45) continue;
   let error=Math.abs(i)*.05;
   for(const t of [-7,-4,0,4,7]){
    error+=Math.abs(sample(t,0))+.6*Math.abs(sample(t,-2)-.44);
   }
   if(!best || error<best.error) best={x,z,yaw,error};
  }
  if(best) sites.push(best);
 }
 return sites;
}

export function addLandings(rocks,part,sites) {
 if(!part || !sites.length) return;
 const mesh=new T.InstancedMesh(part.geometry,part.material,sites.length);
 mesh.name='IsletLandings';
 mesh.castShadow=mesh.receiveShadow=true;
 const matrix=new T.Matrix4(), color=new T.Color();
 sites.forEach(({x,z,yaw},i)=>{
  mesh.setMatrixAt(i,matrix.makeRotationY(yaw).setPosition(x,0,z));
  mesh.setColorAt(i,color.set(z<0?'#e0f6ff':'#ffe5c9'));
 });
 mesh.raycast=()=>{};
 rocks.add(mesh);
}

// One soft, ground-hugging patch per known deposit. The discontinuous
// aggregate and paired wheel marks wear away before the edge of the mesh.
function gradedSoil(detail){
 const material=new T.MeshStandardMaterial({roughness:.98,transparent:true,depthWrite:false});
 material.onBeforeCompile=shader=>{
  shader.uniforms.alluvium={value:detail};
  shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
   attribute float ore;
   varying float mineral;
   varying vec2 localSoil,groundPoint;`).replace('#include <begin_vertex>',`#include <begin_vertex>
   mineral=ore;
   localSoil=position.xz;
   groundPoint=(instanceMatrix*vec4(position,1.)).xz;`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
   varying vec2 localSoil,groundPoint;
   varying float mineral;
   uniform sampler2D alluvium;`).replace('#include <color_fragment>',`#include <color_fragment>
   vec2 p=localSoil;
   float aa=length(fwidth(p));
   mat2 turn=mat2(.78,.626,-.626,.78);
   float stain=texture2D(alluvium,groundPoint*.094).a-.47;
   float chips=texture2D(alluvium,turn*groundPoint*.71).a-.47;
   float dust=texture2D(alluvium,groundPoint*1.53).a-.47;
   float edge=length(p*vec2(1.,1.22))+2.38*stain+1.28*chips+.35*dust;
   float ruts=abs(abs(p.y+.36*sin(p.x*.61)+stain*.27)-.89);
   float track=(1.-smoothstep(.12,.36+aa,ruts))*(1.-smoothstep(.3,1.,aa));
   float soil=1.-smoothstep(2.6,7.6,edge);
   float lane=1.-smoothstep(.7,2.94,abs(p.y)+chips+stain*.6);
   // Bluish fractured shale at the quarry, a dark service stain around the valve.
   vec3 bed=mix(vec3(.29,.227,.15),vec3(.195,.214,.203),mineral);
   float seam=abs(p.x+.35*p.y+.32*abs(p.y)+.76*stain+.28*chips);
   float split=(1.-smoothstep(.065,.19+aa,seam))*(1.-smoothstep(4.,6.7,edge));
   float spill=1.-smoothstep(2.67,3.97,edge+.43*p.y);
   bed*=1.-mix(.48*spill,.45*split,mineral);
   diffuseColor.rgb=bed*(1.+.60*chips+.55*dust+.39*stain-.28*track-.12*soil);
   float pad=mix(2.8,3.12,mineral);
   float inside=(1.-smoothstep(pad-.2,pad+.1,length(p)))*smoothstep(pad-1.67,pad-1.36,length(p));
   diffuseColor.a*=max(soil,.68*lane)*(1.-smoothstep(6.7,9.7,length(p)))*(1.-inside);
  `);
 };
 return material;
}

// Camera-facing oil drops and faceted quartz. The border is part of the
// glyph, so the icon stays readable against either grass or a dark cliff.
function makeMarkers(count){
 const geometry=new T.PlaneGeometry(2,2);
 geometry.setAttribute('ore',new T.InstancedBufferAttribute(new Float32Array(count),1));
 const uniforms={screen:{value:new T.Vector2(1,1)},size:{value:0},fade:{value:0}};
 const material=new T.ShaderMaterial({
  transparent:true,depthWrite:false,depthTest:false,toneMapped:false,uniforms,
  vertexShader:/* glsl */`
   uniform vec2 screen;
   uniform float size;
   attribute float ore;
   varying vec2 vPoint;
   varying float vOre;
   void main(){
    vPoint=position.xy; vOre=ore;
    vec4 centre=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
    centre.xy+=(position.xy+vec2(0.,.35))*size*centre.w/screen;
    gl_Position=centre;
   }`,
  fragmentShader:/* glsl */`
   uniform float fade;
   varying vec2 vPoint;
   varying float vOre;
   void main(){
    vec2 p=vPoint;
    float d;
    vec3 tint;
    if(vOre>.5){
     d=max(abs(p.x)*.79+abs(p.y)*.61-.435,abs(p.x)-.48);
     tint=mix(vec3(.014,.54,.49),vec3(.38,1.,.84),step(.36*p.x,p.y));
     if(p.x<-.05) tint=mix(tint,vec3(.60,1.,.96),.55);
    }else{
     p.y+=.18;
     d=p.y<.24 ? length(p)-.478 : abs(p.x)*.866+p.y*.5-.478;
     tint=mix(vec3(.95,.35,.028),vec3(1.,.82,.19),smoothstep(-.32,.63,p.y-.5*p.x));
     tint=mix(tint,vec3(1.,.96,.72),1.-smoothstep(.05,.16,length(p+vec2(.21,.12))));
    }
    float aa=max(.023,.54*fwidth(d));
    float border=1.-smoothstep(.158-aa,.158+aa,d);
    vec3 col=mix(vec3(.009,.021,.025),tint,1.-smoothstep(-aa,aa,d));
    gl_FragColor=vec4(col,border*fade);
    #include <colorspace_fragment>
   }`,
 });
 const mesh=new T.InstancedMesh(geometry,material,count);
 mesh.name='IsletResourceMarkers';
 mesh.renderOrder=15;
 mesh.onBeforeRender=renderer=>renderer.getSize(uniforms.screen.value);
 return mesh;
}

// Two low outcrops follow the fracture on either side of the concrete.
function veinGeometry(){
 const stone=new T.DodecahedronGeometry(1);
 const pos=stone.getAttribute('position'), v=new T.Vector3(), tint=new T.Color();
 const vertices=[],colors=[];
 for(const sign of [-1,1])for(let i=0;i<10;i++){
  const z=(3.5+2.27*((i*7)%10)/10)*sign;
  const x=-.35*z-.32*Math.abs(z)+Math.sin(i*4.6)*.72;
  const size=.46-i*.034;
  tint.set(['#596760','#5e8d7a','#81877e','#769486','#5f6960'][i%5]);
  for(let j=0;j<pos.count;j++){
   v.fromBufferAttribute(pos,j);
   vertices.push(x+(v.x*.78-.37*v.z)*size,(v.y*.57-.14+.17*v.x)*size,z+v.z*size);
   const ao=.78+.24*v.y;
   colors.push(tint.r*ao,tint.g*ao,tint.b*ao);
  }
 }
 stone.dispose();
 const bed=new T.BufferGeometry();
 bed.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
 bed.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 bed.computeVertexNormals();
 return bed;
}

function depositBatch(group,world,kit,detail,tier,height){
 const mainland=tier==='expansion';
 const deposits=[...world.oil,...world.nodes].filter(n=>n.tier===tier);
 const sites=deposits.map(p=>{
  const ore=world.nodes.includes(p);
  const yaw=mainland ? Math.sin(p.x*.07+p.z*.43)*1.32 : ore ? .31 : p.z<0 ? .06 : -.21;
  const at=y=>new T.Matrix4().makeRotationY(yaw).setPosition(p.x,y,p.z);
  const y=height(p.x,p.z);
  return {p,ore,center:new T.Vector3(p.x,y,p.z),base:at(y+.028),ground:at(y+.04),mark:at(y+1.65)};
 });
 const layers=[];
 const add=(mesh,key,accept)=>{
  mesh.raycast=()=>{};
  mesh.frustumCulled=false;
  mesh.visible=false;
  mesh.count=0;
  group.add(mesh);
  layers.push({mesh,key,accept,active:[]});
 };
 const markers=mainland ? null : makeMarkers(sites.length);
 if(markers) add(markers,'mark',site=>!site.spent);
 const bed=new T.PlaneGeometry(20,20).rotateX(-Math.PI/2);
 bed.setAttribute('ore',new T.InstancedBufferAttribute(new Float32Array(sites.length),1));
 const soil=new T.InstancedMesh(bed,gradedSoil(detail),sites.length);
 soil.name=mainland?'ExpansionGravel':'ResourceGravel';
 soil.receiveShadow=true;
 add(soil,'ground',()=>true);
 if(mainland){
  const seams=new T.InstancedMesh(veinGeometry(),new T.MeshStandardMaterial({vertexColors:true,roughness:.87}),sites.length);
  seams.name='ExpansionSeams';
  seams.receiveShadow=true;
  add(seams,'base',s=>s.ore&&!s.spent);
 }
 for(const name of ['WellBase','OreBase']){
  const part=kit?.[name];
  if(!part) continue;
  part.material.onBeforeCompile=shader=>{
   shader.uniforms.aggregateMap={value:detail};
   shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
    varying vec2 padXZ;`).replace('#include <begin_vertex>',`#include <begin_vertex>
    padXZ=(instanceMatrix*vec4(position,1.)).xz;`);
   shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
    varying vec2 padXZ;
    uniform sampler2D aggregateMap;`).replace('#include <color_fragment>',`#include <color_fragment>
    float gravel=texture2D(aggregateMap,padXZ*1.61).a;
    float age=texture2D(aggregateMap,padXZ*.32).a;
    diffuseColor.rgb*=.78+.24*gravel+.21*age;`);
  };
  const mesh=new T.InstancedMesh(part.geometry,part.material,sites.length);
  mesh.name=mainland?'Expansion'+name:name;
  mesh.receiveShadow=true;
  add(mesh,'base',s=>s.ore===(name==='OreBase'));
 }
 // Compact only when membership changes. An index list avoids the 32-site
 // limit of a bit mask and does not allocate or upload on steady frames.
 return (h,known,remaining)=>{
  if(markers){
   const {fade,size}=markers.material.uniforms;
   fade.value=T.MathUtils.smoothstep(h,103,185);
   size.value=24-6*T.MathUtils.smoothstep(h,440,1140)-9*T.MathUtils.smoothstep(h,1140,2850);
  }
  for(const s of sites){
   s.show=(!mainland||h<620) && (!known || known(s.p,s.center));
   s.spent=s.ore && s.show && remaining && !remaining(s.p);
  }
  for(const {mesh,key,accept,active} of layers){
   const enabled=mesh===markers ? markers.material.uniforms.fade.value>0 : h<620;
   let n=0,changed=false;
   if(enabled) for(let i=0;i<sites.length;i++){
    const s=sites[i];
    if(!s.show || !accept(s)) continue;
    if(active[n]!==i){
     active[n]=i;
     mesh.geometry.attributes.ore?.setX(n,s.ore?1:0);
     mesh.setMatrixAt(n,s[key]);
     changed=true;
    }
    n++;
   }
   active.length=mesh.count=n;
   mesh.visible=n>0;
   if(changed){
    mesh.instanceMatrix.needsUpdate=true;
    if(mesh.geometry.attributes.ore)mesh.geometry.attributes.ore.needsUpdate=true;
   }
  }
 };
}

// Keep the existing island-only strategic glyphs. Expansion pads, chips and
// seams must follow the same exploration and last-observed rules as the ore.
export function buildIsletResources(world,kit,detail,height=()=>FOUR_CONTINENTS.plainsHeight){
 const group=new T.Group();
 group.name='IsletResources';
 const islands=depositBatch(group,world,kit,detail,'islet',height);
 const mainland=depositBatch(group,world,kit,detail,'expansion',height);
 return {group,update(h,known,remaining){
  islands(h,known,remaining);
  mainland(h,known,remaining);
 }};
}
