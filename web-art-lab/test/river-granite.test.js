import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {GRANITE_KIT} from '../src/rts/assets/river-granite.js';
import {makeFrontier} from '../src/rts/terrain.js';
import {createMapWorld,terrainAt} from '../src/rts/maps.js';

const dispose=root=>root.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
test('authored granite forms three finite watertight masses with outward smooth corner normals',()=>{
 assert.equal(GRANITE_KIT.length,3);assert.equal(new Set(GRANITE_KIT.map(g=>JSON.stringify(g.position))).size,3);
 for(const asset of GRANITE_KIT){
  const edges=new Map(),key=p=>p.toArray().map(v=>v.toFixed(5)).join(','),bounds=new T.Box3();
  assert.ok(asset.position.length/9<=512);
  for(let i=0;i<asset.position.length;i+=9){
   const ps=[0,3,6].map(j=>new T.Vector3().fromArray(asset.position,i+j));
   const cross=ps[1].clone().sub(ps[0]).cross(ps[2].clone().sub(ps[0]));assert.ok(cross.length()>1e-7,'small bevel corner triangles must remain nondegenerate');cross.normalize();
   for(let k=0;k<3;k++){
    bounds.expandByPoint(ps[k]);assert.ok(ps[k].toArray().every(Number.isFinite));
    const n=new T.Vector3().fromArray(asset.normal,i+k*3);assert.ok(Math.abs(n.length()-1)<.0001);assert.ok(n.dot(cross)>.5);
    const a=key(ps[k]),b=key(ps[(k+1)%3]),edge=a<b?a+'|'+b:b+'|'+a;edges.set(edge,(edges.get(edge)??0)+1);
   }
  }
  assert.ok([...edges.values()].every(n=>n===2));
  assert.ok(Math.abs(bounds.min.y)<.0001&&Math.abs(bounds.max.y-4.5)<.0001);
  assert.ok(bounds.min.x>=-1.601&&bounds.max.x<=1.601&&bounds.min.z>=-1.601&&bounds.max.z<=1.601);
 }
});

test('granite and yard wear preserve navigation; all small layouts and representative crowded layouts retain bounded scene cost',()=>{
 for(const n of [2,3,4,5,6,7,8,16,32]){
  const w=createMapWorld('jade-valley',n),before=JSON.stringify(w),root=makeFrontier(w);
  const rock=root.getObjectByName('ValleyStrata'),p=rock.geometry.attributes.position;
  for(let i=0;i<p.count;i++)assert.equal(terrainAt(w,{x:p.getX(i),z:p.getZ(i)}),'rock');
  const floor=root.getObjectByName('PlayableLand').material.userData.valleyPaint.floor.value.image.data;
  assert.ok(floor.some((v,i)=>i%4===3&&v>0));
  // A distant corner has no yard dust. The channel is spatial, not a whole-map tint.
  assert.equal(floor[3],0);assert.equal(root.getObjectByName('BaseCourtyards').material.userData.pavingStyle,'weathered-staggered-granite');
  let tris=0,draws=0;root.traverse(o=>{if(o.isMesh){tris+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3*(o.count??1);draws+=Math.max(1,o.geometry.groups.length);}});
  assert.ok(tris<1800000,`${n}: ${tris}`);assert.ok(draws<=50);assert.equal(JSON.stringify(w),before);dispose(root);
 }
});
