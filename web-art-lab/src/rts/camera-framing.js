import {hasValleyCompound,hasCompactValleyCompound} from './valley-base-layout.js';
import * as T from 'three';
import {frontierBounds} from './terrain.js';
import {continentCameraLift} from './four-continents-surface.js';

const ELEVATION=Math.PI*56/180,HOME_DISTANCE=47;
const recomposedHome=world=>hasCompactValleyCompound(world)||(world?.layoutRevision>=15&&world.spawnLocations?.length<=4);
const viewAngles=world=>({elevation:world?.mapId==='jade-valley'?Math.PI*48/180:ELEVATION,azimuth:0});
const viewOffset=(world,d)=>{const {elevation,azimuth}=viewAngles(world);return new T.Vector3(Math.sin(azimuth)*Math.cos(elevation)*d,Math.sin(elevation)*d,Math.cos(azimuth)*Math.cos(elevation)*d);};
const plane=new T.Plane(new T.Vector3(0,1,0),0),ray=new T.Raycaster(),hit=new T.Vector3();
const corners=[[-1,-1],[-1,1],[1,-1],[1,1]],delta=new T.Vector3();

// Perspective ground coverage is asymmetric: the far edge occupies more width.
// Limit by the first map dimension filled by the viewport, not a diagonal multiplier.
export function cameraZoomLimit(camera,world){
 const w=frontierBounds(world),{elevation}=viewAngles(world),t=Math.tan(T.MathUtils.degToRad(camera.fov)/2)/(camera.zoom||1);
 const sin=Math.sin(elevation),cos=Math.cos(elevation),far=Math.max(.001,sin-t*cos),near=sin+t*cos;
 const widthPerDistance=2*t*Math.max(.1,camera.aspect)*sin/far;
 const depthPerDistance=t/far+t/near;
 return Math.max(19,Math.min((w.maxX-w.minX)/widthPerDistance,(w.maxZ-w.minZ)/depthPerDistance));
}
function updateZoomBounds(camera,controls,world){
 controls.minDistance=19;controls.maxDistance=cameraZoomLimit(camera,world);
 const far=Math.max(600,controls.maxDistance*3);
 if(camera.far!==far){camera.far=far;camera.updateProjectionMatrix();}
}

// Keep the north-facing RTS view independent of the model viewer's orbit.
function configure(camera,controls,world){
 controls.enableRotate=false;controls.autoRotate=false;controls.enablePan=true;controls.screenSpacePanning=false;
 const span=Math.max((world?.maxX??0)-(world?.minX??0),(world?.maxZ??0)-(world?.minZ??0));
 controls.panSpeed=span>=2000?1.65:1.25;
 controls.zoomSpeed=span>=2000?1.35:1.1;
 updateZoomBounds(camera,controls,world);
 const {elevation,azimuth}=viewAngles(world);controls.minPolarAngle=Math.PI/2-elevation;controls.maxPolarAngle=Math.PI/2-elevation;
 controls.minAzimuthAngle=azimuth;controls.maxAzimuthAngle=azimuth;
}

export function frameRTSHome(camera,controls,world,base){
 const w=frontierBounds(world),middle=(w.minX+w.maxX)/2;
 configure(camera,controls,w);
 if(hasValleyCompound(world)){
  // Keep world east-west horizontal and north-south vertical. Frame the working
  // compound without rotating the whole battlefield to stage the buildings.
  const recomposed=recomposedHome(world),compact=hasCompactValleyCompound(world);
  controls.target.set(base.x+(recomposed?3:6),0,base.z+(compact?8:recomposed?11:17.5));
  camera.position.copy(controls.target).add(viewOffset(world,compact?45:recomposed?51:55));
  camera.lookAt(controls.target);controls.update();clampRTSCamera(camera,controls,world);return;
 }
 // Frame the headquarters, production lane and first resource deposit together.
 // Use actual building extents, rather than unit centers: the headquarters aerial
 // and factory stacks must clear the top rail while the oil pump clears the dock.
 // Legacy western outposts built east. New atlas maps consistently build west
 // of each headquarters, including both northern and southern spawn rows.
 const westOutpost=!world?.mapId&&w.maxX-w.minX<=80&&base.x<middle;
 const bridgehead=world?.mapId==='jade-valley'&&world.layoutRevision>=9&&world.spawnLocations?.length<=8;
 const homeOffset=bridgehead?-Math.sign(base.x)*14:westOutpost?6.5:-3.5;
 controls.target.set(base.x+homeOffset,0,base.z+7.3);
 camera.position.copy(controls.target).add(viewOffset(world,world?.mapId==='jade-valley'?(bridgehead?55:49):HOME_DISTANCE));
 camera.lookAt(controls.target);controls.update();clampRTSCamera(camera,controls,world);
}

export function frameRTSOverview(camera,controls,world){
 const w=frontierBounds(world);configure(camera,controls,w);
 const distance=controls.maxDistance;
 controls.target.set((w.minX+w.maxX)/2,0,(w.minZ+w.maxZ)/2);
 camera.position.copy(controls.target).add(viewOffset(world,distance));
 camera.lookAt(controls.target);controls.update();clampRTSCamera(camera,controls,world);
}

export function groundFootprint(camera){
 camera.updateMatrixWorld();const points=[];
 plane.constant=-(camera.userData.continentFocusY??0);
 for(const [x,y]of corners){ray.setFromCamera(new T.Vector2(x,y),camera);if(ray.ray.intersectPlane(plane,hit))points.push({x:hit.x,z:hit.z});}
 return points;
}

export function clampRTSCamera(camera,controls,world){
 const w=frontierBounds(world);updateZoomBounds(camera,controls,w);
 const offset=camera.position.clone().sub(controls.target),distance=offset.length();let zoomClamped=false;
 if(distance>controls.maxDistance+1e-6||distance<controls.minDistance-1e-6){
  if(distance>0)camera.position.copy(controls.target).add(offset.multiplyScalar(Math.max(controls.minDistance,Math.min(controls.maxDistance,distance))/distance));
  controls.update();zoomClamped=true;
 }
 if(world?.mapId==='four-continents'){
  const lift=continentCameraLift(world,camera.position,controls.target,camera.position.distanceTo(controls.target),camera.near);
  const rise=lift-controls.target.y;
  if(Math.abs(rise)>1e-6){
   camera.position.y+=rise;
   controls.target.y=lift;
   zoomClamped=true;
  }
  camera.userData.continentFocusY=lift;
 }else camera.userData.continentFocusY=0;
 const footprint=groundFootprint(camera);if(footprint.length!==4)return zoomClamped;
 const minX=Math.min(...footprint.map(p=>p.x)),maxX=Math.max(...footprint.map(p=>p.x)),minZ=Math.min(...footprint.map(p=>p.z)),maxZ=Math.max(...footprint.map(p=>p.z));
 // A narrow scenic apron gives context at the map boundary, without allowing
 // free panning into an empty tabletop. At the far limit the viewport stays inside the map.
 const correction=(lo,hi,start,end)=>hi-lo>end-start?(start+end-lo-hi)/2:lo<start?start-lo:hi>end?end-hi:0;
 // The landscape apron supplies useful edge context at base zoom. Keeping it
 // narrower than the viewport still prevents panning to a completely empty map.
 // Northern crowded starts need a little more backdrop for the taller factory
 // crane. This is camera context only; the playable boundary stays unchanged.
 const apronScale=Math.max(0,Math.min(1,(controls.maxDistance-camera.position.distanceTo(controls.target))/Math.max(1,controls.maxDistance-controls.minDistance)));
 const northApron=world?.mapId==='jade-valley'?12:6;
 delta.set(correction(minX,maxX,w.minX-20*apronScale,w.maxX+20*apronScale),0,correction(minZ,maxZ,w.minZ-northApron*apronScale,w.maxZ+8*apronScale));
 if(delta.lengthSq()<1e-8)return zoomClamped;
 camera.position.add(delta);controls.target.add(delta);controls.update();return true;
}
