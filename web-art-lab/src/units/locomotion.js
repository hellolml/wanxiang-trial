import * as T from 'three';
import {updateMilitaryFootRig} from '../art/military-foot-rig.js';

const wheelName=name=>/^Wheel_\d|^MiddleAxleWheel$|^FortressRoadWheel$|^Tank_.*Wheel_/.test(name);
export class LocomotionClock {
 constructor(){this.states=new Map();}
 update(units){
  const live=new Set();for(const unit of units){live.add(unit.id);let state=this.states.get(unit.id);
   if(!state){state={x:unit.x,z:unit.z,distance:0,active:false};this.states.set(unit.id,state);}
   const distance=Math.hypot(unit.x-state.x,unit.z-state.z);if(distance<12)state.distance+=distance;
   state.active=!!unit.moving||distance>1e-5&&distance<12;state.x=unit.x;state.z=unit.z;
  }
  for(const id of this.states.keys())if(!live.has(id))this.states.delete(id);
 }
 clear(){this.states.clear();}
}
export function locomotionParts(root){
 root.updateWorldMatrix(true,true);
 const legs=[],wheels=[],inverse=root.matrixWorld.clone().invert();
 root.traverse(object=>{
  if(object.militaryFootRig)legs.push(object);
  if(!object.isGroup||!wheelName(object.name))return;
  const matrix=new T.Matrix4().multiplyMatrices(inverse,object.matrixWorld),center=new T.Vector3().setFromMatrixPosition(matrix),bounds=new T.Box3(),vertex=new T.Vector3();
  object.traverse(child=>{if(!child.isMesh)return;const transform=new T.Matrix4().multiplyMatrices(inverse,child.matrixWorld),positions=child.geometry.attributes.position;for(let index=0;index<positions.count;index++)bounds.expandByPoint(vertex.fromBufferAttribute(positions,index).applyMatrix4(transform));});
  const radius=Math.max(.04,(bounds.max.y-bounds.min.y)/2);
  wheels.push({node:object,center,radius});
 });
 return {legs,wheels};
}
export function poseLocomotion(model,motion,size){
 if(!motion)return;model.locomotionParts??=locomotionParts(model.root);
 const distance=motion.distance/size;
 for(const wheel of model.locomotionParts.wheels)wheel.node.rotation.x=distance/wheel.radius;
 for(const [index,leg]of model.locomotionParts.legs.entries())updateMilitaryFootRig(leg,Math.sin(distance*3+index%2*Math.PI),motion.active,model.root.userData.unit==='tesla'?.12:.16);
}
export function tacticalMotionSource(source,parts,inverse){
 let current=source,leg=null,foot=false,wheel=null;
 while(current){
  if(current.name==='LevelledAnkle')foot=true;
  if(parts.legs.includes(current)){leg=current;break;}
  wheel??=parts.wheels.find(entry=>entry.node===current);current=current.parent;
 }
 if(leg){
  const pivot=new T.Vector3().setFromMatrixPosition(leg.matrixWorld).applyMatrix4(inverse),sole=leg.militaryFootRig.foot.getWorldPosition(new T.Vector3()).applyMatrix4(inverse),phase=parts.legs.indexOf(leg)%2*Math.PI;
  return {pivot:pivot.toArray(),motion:[foot?3:2,phase,.16,sole.z-pivot.z]};
 }
 if(wheel)return {pivot:wheel.center.toArray(),motion:[1,0,wheel.radius,0]};
 return {pivot:[0,0,0],motion:[0,0,0,0]};
}
export const TACTICAL_LOCOMOTION_GLSL=`
attribute vec3 lodMotionPivot;
attribute vec4 lodMotion;
attribute vec2 instanceLocomotion;
vec3 tacticalMovingVertex(vec3 value,bool direction){
 float mode=lodMotion.x;
 if(mode<.5)return value;
 float cycle=instanceLocomotion.x*3.+lodMotion.y;
 float angle=mode<1.5?instanceLocomotion.x/max(.04,lodMotion.z):sin(cycle)*lodMotion.z*instanceLocomotion.y;
 float cosine=cos(angle),sine=sin(angle);
 float lift=mode>1.5?max(0.,sin(cycle))*.07*instanceLocomotion.y:0.;
 if(mode>2.5){
  if(!direction){value.z+=-lodMotionPivot.y*sine+lodMotion.w*(cosine-1.);value.y+=lift;}
  return value;
 }
 vec3 shifted=direction?value:value-lodMotionPivot;
 vec3 rotated=vec3(shifted.x,shifted.y*cosine-shifted.z*sine,shifted.y*sine+shifted.z*cosine);
 if(direction)return rotated;
 value=rotated+lodMotionPivot;
 if(mode>1.5)value.y+=-lodMotionPivot.y*(1.-cosine)+lodMotion.w*sine+lift;
 return value;
}`;
