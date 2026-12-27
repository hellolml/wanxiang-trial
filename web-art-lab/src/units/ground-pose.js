import * as T from 'three';
import {terrainAt} from '../rts/maps.js';
import {unitSurfaceHeight} from '../rts/unit-surface.js';
import {visibleGround} from '../rts/four-continents-surface.js';

const local=new T.Vector3(),inverse=new T.Matrix4(),up=new T.Vector3(0,1,0),normal=new T.Vector3(),yaw=new T.Quaternion(),slope=new T.Quaternion(),sample={x:0,z:0};
export const usesGroundContact=definition=>!definition.structure&&definition.mobility==='ground';
export function cachedGroundPose(world,unit,contact,size,map='frontier',result){
 // The Blender terrain can finish loading under a stationary unit.
 const cached=result?.surfaceCache,terrain=visibleGround(world)??world?.terrain,heading=unit.heading??0,version=world?.topologyVersion,revision=world?.layoutRevision;
 if(cached&&cached.world===world&&cached.terrain===terrain&&cached.version===version&&cached.revision===revision&&cached.map===map&&cached.x===unit.x&&cached.z===unit.z&&cached.heading===heading&&cached.size===size&&cached.minY===contact.minY&&cached.left===contact.left&&cached.right===contact.right&&cached.back===contact.back&&cached.front===contact.front)return result;
 const pose=groundPose(world,unit,contact,size,map,result),cache=cached??{};
 cache.world=world;cache.terrain=terrain;cache.version=version;cache.revision=revision;cache.map=map;cache.x=unit.x;cache.z=unit.z;cache.heading=heading;cache.size=size;cache.minY=contact.minY;cache.left=contact.left;cache.right=contact.right;cache.back=contact.back;cache.front=contact.front;pose.surfaceCache=cache;return pose;
}
export function measureGroundContact(root){
 root.updateMatrixWorld(true);inverse.copy(root.matrixWorld).invert();const bounds=new T.Box3(),parts=[];
 root.traverseVisible(source=>{if(!source.isMesh)return;const transform=new T.Matrix4().multiplyMatrices(inverse,source.matrixWorld),positions=source.geometry.attributes.position;parts.push({positions,transform});for(let index=0;index<positions.count;index++)bounds.expandByPoint(local.fromBufferAttribute(positions,index).applyMatrix4(transform));});
 let left=Infinity,right=-Infinity,back=Infinity,front=-Infinity;
 for(const {positions,transform}of parts)for(let index=0;index<positions.count;index++){
  local.fromBufferAttribute(positions,index).applyMatrix4(transform);if(local.y>bounds.min.y+.035)continue;
  left=Math.min(left,local.x);right=Math.max(right,local.x);back=Math.min(back,local.z);front=Math.max(front,local.z);
 }
 return {minY:bounds.min.y,left,right,back,front};
}
export function groundPose(world,unit,contact,size,map='frontier',result={quaternion:new T.Quaternion(),heights:new Float64Array(4)}){
 const heading=unit.heading??0,sine=Math.sin(heading),cosine=Math.cos(heading),center=unitSurfaceHeight(world,unit,map),heights=result.heights;
 for(let index=0;index<4;index++){
  const x=index<2?contact.left:contact.right,z=index%2?contact.front:contact.back;
  sample.x=unit.x+(x*cosine+z*sine)*size;sample.z=unit.z+(z*cosine-x*sine)*size;
  const terrain=world?.terrain?terrainAt(world,sample):'land';heights[index]=terrain==='land'||terrain==='bridge'?unitSurfaceHeight(world,sample,map):center;
 }
 const width=Math.max(.1,(contact.right-contact.left)*size),length=Math.max(.1,(contact.front-contact.back)*size);
 let across=((heights[2]+heights[3])-(heights[0]+heights[1]))/(2*width),along=((heights[1]+heights[3])-(heights[0]+heights[2]))/(2*length);
 const steepness=Math.hypot(across,along),limit=Math.tan(Math.PI/7);if(steepness>limit){across*=limit/steepness;along*=limit/steepness;}
 normal.set(-across,1,-along).normalize();slope.setFromUnitVectors(up,normal);yaw.setFromAxisAngle(up,heading);result.quaternion.copy(yaw).multiply(slope);
 result.y=-Infinity;
 for(let index=0;index<4;index++){
  const x=index<2?contact.left:contact.right,z=index%2?contact.front:contact.back;
  local.set(x,contact.minY,z).multiplyScalar(size).applyQuaternion(result.quaternion);
  sample.x=unit.x+local.x;sample.z=unit.z+local.z;const terrain=world?.terrain?terrainAt(world,sample):'land';
  const height=terrain==='land'||terrain==='bridge'?unitSurfaceHeight(world,sample,map):center;result.y=Math.max(result.y,height-local.y);
 }
 result.y-=.003;return result;
}
