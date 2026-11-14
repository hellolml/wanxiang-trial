import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {finishBoulder} from '../src/rts/boulder-finish.js';

test('stone finishing retains hard fracture planes and original footprint without splitting UV topology',()=>{
 const g=new T.BoxGeometry(3,4,2,2,2,2),uv=g.attributes.uv.array.slice(),indices=g.index.array.slice();
 g.computeBoundingBox();const bounds=g.boundingBox.clone(),normals=g.attributes.normal.array.slice();finishBoulder(g);
 assert.ok(g.boundingBox.equals(bounds));assert.deepEqual(g.attributes.uv.array,uv);assert.deepEqual(g.index.array,indices);
 for(let i=0;i<g.attributes.normal.count;i++){
  const before=new T.Vector3().fromArray(normals,i*3),after=new T.Vector3().fromBufferAttribute(g.attributes.normal,i);
  assert.ok(before.dot(after)>.999,'perpendicular fracture faces must not shade like a sphere');
  assert.ok(Math.abs(after.length()-1)<1e-6);
 }
 g.dispose();
});

test('weathered shoulder normals stay finite and outward across duplicated sphere UV seams',()=>{
 const g=new T.SphereGeometry(2,16,10);finishBoulder(g);
 const p=g.attributes.position,n=g.attributes.normal;
 for(let i=0;i<p.count;i++){
  const position=new T.Vector3().fromBufferAttribute(p,i),normal=new T.Vector3().fromBufferAttribute(n,i);
  assert.ok(position.toArray().every(Number.isFinite)&&normal.toArray().every(Number.isFinite));
  assert.ok(normal.dot(position.clone().normalize())>.95);
  assert.ok(Math.abs(normal.length()-1)<1e-6);
 }
 g.dispose();
});
