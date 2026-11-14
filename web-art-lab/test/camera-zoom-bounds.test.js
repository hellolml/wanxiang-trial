import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {MAPS,createMapWorld} from '../src/rts/maps.js';
import {frameRTSOverview,clampRTSCamera,groundFootprint} from '../src/rts/camera-framing.js';
import {zoomDistance,zoomPosition} from '../src/rts/zoom-control.js';
const rig=aspect=>{const camera=new T.PerspectiveCamera(34,aspect,.1,600),controls={target:new T.Vector3(),update(){camera.lookAt(this.target);camera.updateMatrixWorld();}};return{camera,controls};};
const inside=(camera,w)=>{const points=groundFootprint(camera);assert.equal(points.length,4);for(const p of points){assert.ok(p.x>=w.minX-1e-5&&p.x<=w.maxX+1e-5,`horizontal outside ${p.x}`);assert.ok(p.z>=w.minZ-1e-5&&p.z<=w.maxZ+1e-5,`vertical outside ${p.z}`);}};
test('farthest zoom uses real battlefield area at desktop and ultrawide phone ratios for every map and seat count',()=>{
 for(const map of MAPS)for(const seats of[2,8,32])for(const aspect of[1,16/9,2800/1264,3]){
  const w=createMapWorld(map.id,seats),{camera,controls}=rig(aspect);frameRTSOverview(camera,controls,w);inside(camera,w);
  const points=groundFootprint(camera),width=Math.max(...points.map(p=>p.x))-Math.min(...points.map(p=>p.x)),depth=Math.max(...points.map(p=>p.z))-Math.min(...points.map(p=>p.z));
  assert.ok(Math.max(width/(w.maxX-w.minX),depth/(w.maxZ-w.minZ))>.999,'at least one map dimension fills the view');
  const move=new T.Vector3(10000,0,-10000);camera.position.add(move);controls.target.add(move);controls.update();clampRTSCamera(camera,controls,w);inside(camera,w);
  const direction=camera.position.clone().sub(controls.target).normalize();for(const value of[0,.25,.5,.75,1]){const distance=zoomDistance(value,controls.minDistance,controls.maxDistance);camera.position.copy(controls.target).addScaledVector(direction,distance);controls.update();clampRTSCamera(camera,controls,w);assert.ok(Math.abs(zoomPosition(camera.position.distanceTo(controls.target),controls.minDistance,controls.maxDistance)-value)<1e-6);}
 }
});
test('resizing or switching to a smaller map retracts an old excessive zoom while retaining camera direction',()=>{
 const w=createMapWorld('jade-valley',2),{camera,controls}=rig(1);frameRTSOverview(camera,controls,w);const distance=controls.maxDistance,direction=camera.position.clone().sub(controls.target).normalize();camera.aspect=3;camera.updateProjectionMatrix();clampRTSCamera(camera,controls,w);assert.ok(controls.maxDistance<distance);inside(camera,w);assert.ok(camera.position.clone().sub(controls.target).normalize().distanceTo(direction)<1e-6);
 const small={mapId:'jade-valley',minX:-40,maxX:40,minZ:-30,maxZ:30};clampRTSCamera(camera,controls,small);inside(camera,small);
});
