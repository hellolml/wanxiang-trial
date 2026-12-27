import * as T from 'three';
import {waterline,foamPatch} from './strait-waterline.js';
import {bearModel,cetaceanModel} from './strait-wildlife-art.js';
import {swellHeight} from './four-continents-waves.js';
import {sampleFourContinents} from './four-continents.js';

const tau=2*Math.PI;
export const ROUTES=[
 {animal:'whale',x:-82,z:25,rx:78,rz:42,rate:.047,lag:0,limit:166,r:10},
 {animal:'dolphin',x:113,z:-45,rx:64,rz:43,rate:.119,lag:0,limit:98,r:4},
 {animal:'dolphin',x:113,z:-45,rx:60,rz:39,rate:.119,lag:.29,limit:98,r:4},
 {animal:'bear',x:866,z:-1390,rx:12,rz:7,rate:.074,lag:0,limit:102,r:3},
];

// A closed course on deep water and one on the level northern snow shelf.
// These poses use only simulation time, so camera culling never advances them.
export function wildlifePose(p,seconds){
 const t=seconds-p.lag,a=t*p.rate,c=Math.cos(a),s=Math.sin(a);
 const x=p.x+p.rx*s,z=p.z-p.rz*c;
 const speed=Math.hypot(p.rx*c,p.rz*s)*p.rate;
 const yaw=Math.atan2(p.rx*c,p.rz*s);
 if(p.animal==='bear')return {x,z,yaw,speed};
 if(p.animal==='whale'){
  const phase=(t+2)%26;
  const surface=Math.min(T.MathUtils.smoothstep(phase,0,2.4),1-T.MathUtils.smoothstep(phase,10,14));
  const y=-3.98+3.66*surface+.096*Math.sin(t*1.69);
  const pitch=-.12*Math.cos(phase*.27)+.39*Math.exp(-((phase-11.72)**2)/2.05);
  return {x,z,y,yaw,pitch,breath:phase-1.86,speed,phase};
 }
 // Ballistic arc above the water. Follow its tangent in the air, then
 // ease back to level underwater, where a dolphin can propel itself.
 const phase=((t+.68)%7.6+7.6)%7.6,delta=phase<3.8?phase-.68:phase-8.28;
 const y=Math.max(-2.55,2.21-4.905*delta*delta);
 const pitch=Math.atan2(9.81*delta,speed)*(1-T.MathUtils.smoothstep(Math.abs(delta),.7,1.18));
 return {x,z,y,yaw,pitch,speed,phase};
}

function spray(whale){
 const count=whale?480:142,positions=new T.BufferAttribute(new Float32Array(count*3),3);
 const g=new T.BufferGeometry();g.setAttribute('position',positions);
 const m=new T.PointsMaterial({size:whale?.175:.082,color:'#e4f9ff',transparent:true,opacity:.75,depthWrite:false});
 const drops=new T.Points(g,m);drops.frustumCulled=false;
 drops.name=whale?'BlowMist':'BreachSpray';drops.renderOrder=1;
 const seed=i=>.5+.5*Math.sin(i*221.173+Math.sin(32*i));
 return {drops,update(age,speed,start,sign){
  if(age<0||age>(whale?2.84:.94)){drops.visible=false;return;}
  let j=0;
  for(let i=0;i<count;i++){
   const elapsed=age-seed(i)*(whale?.87:.149);
   if(elapsed<0)continue;
   const y=start+elapsed*((whale?6.45:1.62)+seed(i+31)*(whale?2.48:2.09)-4.905*elapsed);
   if(y<=0)continue;
   const r=elapsed*(.42+seed(i+124)*(whale?1.05:1.43));
   positions.setXYZ(j++,r*Math.sin(21*i)+elapsed*.2,y,sign*elapsed*speed+r*Math.cos(21*i));
  }
  g.setDrawRange(0,j);positions.needsUpdate=true;drops.visible=j>0;
 }};
}

export function wildlifeModel(p){
 if(p.animal==='bear')return bearModel();
 const whale=p.animal==='whale';
 const root=new T.Group(),animal=cetaceanModel(whale),mist=spray(whale);
 const wake=foamPatch();
 wake.material.uniforms.broad.value=whale?1:0;
 root.name=animal.root.name+'Course';
 animal.submerge=waterline(animal.root);
 root.add(animal.root,mist.drops,wake);
 return {root,animal,mist,wake};
}

export function animateWildlife(item,p,pose,seconds,surface){
 const {root,animal,mist,wake}=item;
 root.position.set(pose.x,0,pose.z);root.rotation.y=pose.yaw;
 if(p.animal==='bear'){
  root.position.y=surface?.groundHeight?.(pose.x,pose.z)??sampleFourContinents(pose.x,pose.z).naturalHeight;
  // Fourier approximation to arc length keeps foot cadence tied to speed.
  const a=seconds*p.rate;
  item.walk(9.665*a+1.24*Math.sin(2*a)-.039*Math.sin(4*a),seconds,pose.speed);
  return;
 }
 const level=surface?swellHeight(surface,pose.x,pose.z,20):0;
 animal.root.position.y=pose.y+level;
 animal.root.rotation.x=pose.pitch;
 animal.swim(seconds-p.lag);
 animal.submerge(surface);
 wake.material.uniforms.age.value=seconds;
 if(p.animal==='whale'){
  mist.drops.position.set(0,level,2.39);
  mist.update(pose.breath,pose.speed*.19,1.08,-1);
  wake.visible=pose.y>-1.56;
  const dive=T.MathUtils.smoothstep(pose.pitch,.1,.41);
  wake.position.set(0,level+.048,.62-3.73*dive);
  wake.scale.set(2.09+.07*Math.sin(4*seconds)-.47*dive,1,6.91-dive*3.38);
  wake.material.uniforms.gain.value=.91*T.MathUtils.smoothstep(pose.y,-1.56,-.68);
 }else{
  const age=pose.phase<1.34?pose.phase:pose.phase-1.34;
  mist.update(age,pose.speed,.1,-1);
  wake.visible=age<1.13;
  wake.scale.setScalar(.38+age*1.67);
  wake.position.set(0,level+.052,-age*pose.speed);
  wake.material.uniforms.gain.value=1.6*(1-Math.min(1,age/1.13));
 }
}
