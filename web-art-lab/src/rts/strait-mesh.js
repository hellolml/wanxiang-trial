import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// All fixed pieces of one moving part become one opaque draw. Positions
// below are local metres. A pivot can animate without rebuilding buffers.
export function assembly(){
 const parts=[];
 function add(geometry,color,at,rotation,scale){
  if(scale)geometry.scale(...scale);
  if(rotation)geometry.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...rotation)));
  if(at)geometry.translate(...at);
  if(geometry.index){
   const original=geometry;
   geometry=original.toNonIndexed();original.dispose();
  }
  const baked=geometry.attributes.color;
  for(const name of Object.keys(geometry.attributes))if(!['normal','position'].includes(name))geometry.deleteAttribute(name);
  const tint=new T.Color(color),rgb=new Float32Array(geometry.attributes.position.count*3);
  for(let i=0;i<rgb.length;i+=3){
   tint.toArray(rgb,i);
   if(baked){
    rgb[i]*=baked.getX(i/3);rgb[i+1]*=baked.getY(i/3);rgb[i+2]*=baked.getZ(i/3);
   }
  }
  geometry.setAttribute('color',new T.BufferAttribute(rgb,3));
  parts.push(geometry);
 }
 function box(color,at,size,rotation){add(new T.BoxGeometry(...size),color,at,rotation);}
 function drum(color,at,r,h,top=r,sides=12,rotation){add(new T.CylinderGeometry(top,r,h,sides),color,at,rotation);}
 function oval(color,at,size,rotation,segments=12){add(new T.SphereGeometry(1,segments,Math.max(6,segments>>1)),color,at,rotation,size);}
 function beam(color,a,b,r){
  const dir=new T.Vector3().subVectors(new T.Vector3(...b),new T.Vector3(...a));
  const length=dir.length(),center=new T.Vector3(...a).addScaledVector(dir,.5);
  const g=new T.CylinderGeometry(r,r,length,6);
  g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),dir.normalize()));
  add(g,color,center.toArray());
 }
 function finish(name,lit=true){
  const geometry=mergeGeometries(parts);
  for(const part of parts)part.dispose();
  parts.length=0;
  const material=lit?new T.MeshStandardMaterial({vertexColors:true,roughness:.78,metalness:.09}):
   new T.MeshBasicMaterial({vertexColors:true,toneMapped:false});
  const mesh=new T.Mesh(geometry,material);
  mesh.name=name;mesh.castShadow=mesh.receiveShadow=lit;
  mesh.raycast=()=>{};
  return mesh;
 }
 return {add,box,drum,oval,beam,finish};
}

export function freeScenery(root){
 const resources=new Set();
 root.traverse(o=>{
  if(o.geometry)resources.add(o.geometry);
  if(o.material)resources.add(o.material);
 });
 for(const item of resources)item.dispose();
 root.removeFromParent();
}
