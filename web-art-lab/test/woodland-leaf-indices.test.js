import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import archive from '../src/art/nature-megakit-data.js';
import {woodlandLeafIndices} from '../src/rts/woodland-leaf-indices.js';
import {shapeWoodlandCrown} from '../src/rts/woodland-crown-shape.js';
test('lighter crowns preserve complete leaf silhouettes, UVs and all six outer bounds',()=>{
 const source=archive.CommonTree_1.parts.find(p=>p.material===1),g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(source.positions,3));g.setAttribute('uv',new T.Float32BufferAttribute(source.uv,2));g.setIndex(source.indices);shapeWoodlandCrown(g);
 const before=g.attributes.position.array.slice(),uv=g.attributes.uv.array.slice(),bounds=g.boundingBox.clone(),indices=woodlandLeafIndices(g),used=new Set(indices),actual=new T.Box3();
 assert.deepEqual(indices,woodlandLeafIndices(g));assert.ok(indices.length<=source.indices.length*.70&&indices.length>=source.indices.length*.60);
 for(let i=0;i<source.indices.length;i+=6){const card=source.indices.slice(i,i+6),corners=new Set(card);const retained=[...corners].filter(v=>used.has(v));assert.ok(retained.length===0||retained.length===corners.size,'a leaf cannot lose half of its cutout');}
 for(const id of used)actual.expandByPoint(new T.Vector3().fromBufferAttribute(g.attributes.position,id));
 assert.ok(actual.equals(bounds),'retain the actual indexed exterior, not unused vertices');assert.deepEqual(g.attributes.position.array,before);assert.deepEqual(g.attributes.uv.array,uv);g.dispose();
});
