import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import archive from '../src/art/nature-megakit-data.js';
import {authoredFieldBoulder} from '../src/rts/authored-field-boulder.js';

test('authored field stone retains vendor placement bounds and reduces instance triangles',()=>{
 for(const source of archive.Rock_Medium_1.parts){
  const original=new T.BufferGeometry();original.setAttribute('position',new T.Float32BufferAttribute(source.positions,3));original.setIndex(source.indices);original.computeBoundingBox();
  const boulder=authoredFieldBoulder(original);
  assert.ok(boulder.boundingBox.min.distanceTo(original.boundingBox.min)<1e-5);
  assert.ok(boulder.boundingBox.max.distanceTo(original.boundingBox.max)<1e-5);
  assert.ok(boulder.index.count<original.index.count);
  assert.equal(boulder.attributes.normal.count,boulder.attributes.position.count);
  for(let i=0;i<boulder.attributes.normal.count;i++){
   const n=new T.Vector3().fromBufferAttribute(boulder.attributes.normal,i);
   assert.ok(n.toArray().every(Number.isFinite));assert.ok(Math.abs(n.length()-1)<1e-5);
  }
  boulder.dispose();original.dispose();
 }
});
