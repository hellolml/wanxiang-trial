import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createMapWorld, terrainLineClear} from '../src/rts/maps.js';
import {jadeRiverProfile, valleyCrossingMetrics} from '../src/rts/jade-valley.js';
import {riverProfileGLSL, makeRiverShore} from '../src/rts/river-shore.js';
import {addCompactStoneBridge} from '../src/rts/valley-stone-bridge.js';

test('narrow crossing rendering follows the new navigation while saved layouts retain their width',()=>{
 const fresh=createMapWorld('jade-valley',2),saved={...fresh,layoutRevision:10};
 assert.equal(jadeRiverProfile(-112,fresh).halfWidth,16);
 assert.equal(jadeRiverProfile(-112,saved).halfWidth,24);
 assert.equal(valleyCrossingMetrics(fresh,-112).halfWidth,4);
 assert.equal(valleyCrossingMetrics(saved,-112).halfWidth,8);
 assert.equal(valleyCrossingMetrics(fresh,-112).span,44);
 assert.equal(valleyCrossingMetrics(saved,-112).span,64);
 assert.ok(riverProfileGLSL(fresh).includes('16.+sin(z*.047)*3.*blend'));
 assert.ok(riverProfileGLSL(saved).includes('24.+sin(z*.047)*4.*blend'));
 for(const world of [fresh,saved]){
  const shore=makeRiverShore(world),p=shore.getAttribute('position');
  const profile=jadeRiverProfile(world.minZ,world);
  assert.ok(Math.abs(p.getX(0)-(profile.center-profile.halfWidth+4))<.001);
  shore.dispose();
 }
 assert.ok(terrainLineClear(fresh,{x:-24,z:-112},{x:24,z:-112},'ground',1.5));
 assert.equal(terrainLineClear(fresh,{x:-24,z:-106},{x:24,z:-106},'ground',1.5),false);
});

test('continuous bridge arch clears the river without internal piers and leaves the road free of props',()=>{
 const parts=[],material=new T.MeshBasicMaterial({side:T.DoubleSide});
 addCompactStoneBridge((name,g,m,p)=>{const mesh=new T.Mesh(g,material);mesh.position.set(...p);mesh.updateMatrixWorld();parts.push(mesh);},{bridgeMasonry:material,jade:material,metal:material},-112);
 for(const x of [-14,-11,-5.5,0,5.5,11,14]){
  const ray=new T.Raycaster(new T.Vector3(x,.65,-122),new T.Vector3(0,0,1),0,20);
  assert.equal(ray.intersectObjects(parts).length,0,'arch opening must contain no masonry');
 }
 for(const x of [-19,19])assert.ok(new T.Raycaster(new T.Vector3(x,1.5,-122),new T.Vector3(0,0,1),0,20).intersectObjects(parts).length>0,'supports remain solid on the banks');
 let triangles=0;
 for(const mesh of parts){
  const bounds=new T.Box3().setFromObject(mesh);
  assert.ok(bounds.max.x<=22.1&&bounds.min.x>=-22.1);
  assert.ok(bounds.max.y<4.4);
  assert.ok(bounds.max.z<-116||bounds.min.z>-108,'walls remain outside the eight metre road');
  assert.ok(mesh.geometry.getAttribute('position').array.every(Number.isFinite));
  triangles+=(mesh.geometry.index?.count??mesh.geometry.attributes.position.count)/3;
  mesh.geometry.dispose();
 }
 assert.ok(triangles<16000,`bridge grew to ${triangles} triangles`);
 material.dispose();
});
