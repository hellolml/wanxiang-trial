import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createMapWorld} from '../src/rts/maps.js';
import {naturePlacements,addNatureEnvironment} from '../src/rts/nature-environment.js';
import {makeFrontier} from '../src/rts/terrain.js';
import {TREE_BARK_LOD} from '../src/rts/assets/tree-bark-lod.js';
import {WOODLAND_BARK_INDICES} from '../src/rts/woodland-bark-indices.js';
import archive from '../src/art/nature-megakit-data.js';

const isTree=p=>p.kind.includes('Tree')||p.kind.startsWith('Pine');
const dispose=root=>root.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});

test('rounded broadleaf woods dominate every compact base without changing its terrain or resource pads',()=>{
 for(const seats of [2,4,6,8]){
  const w=createMapWorld('jade-valley',seats),before=JSON.stringify(w),trees=naturePlacements(w).filter(isTree);
  assert.ok(trees.filter(p=>p.canopyProfile==='rounded').length>trees.length*.65,'woods have a broadleaf majority');
  for(const b of w.spawnLocations){
   const local=trees.filter(p=>Math.hypot(p.x-b.x,p.z-b.z)<45);
   assert.ok(local.filter(p=>p.canopyProfile==='rounded').length>=local.length*.5,'later multiplayer seats retain a broadleaf majority too');
  }
  assert.equal(JSON.stringify(w),before,'vegetation never rewrites navigation terrain');
 }
});

test('tactical bark LOD preserves original authored UVs, normals and bounds with at most one percent simplification error',()=>{
 for(const kind of ['CommonTree_1','Pine_4']){
  const original=TREE_BARK_LOD[kind][0],lod=WOODLAND_BARK_INDICES[kind];
  assert.ok(lod.error<=.01);assert.ok(lod.indices.length<original.indices.length*.6);
  assert.ok(lod.indices.every(index=>Number.isInteger(index)&&index>=0&&index<original.positions.length/3));
  const root=new T.Group(),world=createMapWorld('jade-valley',2),env=addNatureEnvironment(root,world),bark=env.getObjectByName(`Nature_${kind}_0`);
  try{
   assert.ok(bark);assert.deepEqual([...bark.geometry.index.array],lod.indices);
   assert.deepEqual([...bark.geometry.attributes.position.array],Array.from(new Float32Array(original.positions)));
   assert.deepEqual([...bark.geometry.attributes.normal.array],Array.from(new Float32Array(original.normals)));
   assert.deepEqual([...bark.geometry.attributes.uv.array],Array.from(new Float32Array(original.uv)));
  }finally{dispose(root);}
 }
});

test('full scenery retains the existing 50 draw and 1.8M triangle limits after broadleaf rebalancing',()=>{
 for(const seats of [2,4,6,8,32]){
  const root=makeFrontier(createMapWorld('jade-valley',seats));let triangles=0,draws=0;
  try{
   root.traverse(o=>{if(o.isMesh){triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3*(o.count??1);draws+=Math.max(1,o.geometry.groups.length);}});
   assert.ok(triangles<1800000,`${seats}: ${triangles}`);assert.ok(draws<=50,`${seats}: ${draws}`);
  }finally{dispose(root);}
 }
});

test('legacy and crowded worlds retain their existing crown profile and authored bark LOD',()=>{
 for(const [revision,seats] of [[15,2],[16,32]]){
  const w=createMapWorld('jade-valley',seats);w.layoutRevision=revision;
  assert.ok(naturePlacements(w).filter(isTree).every(p=>!p.canopyProfile));
  const root=new T.Group(),env=addNatureEnvironment(root,w);
  try{
   if(seats===2)assert.equal(env.getObjectByName('Nature_CommonTree_1_0').geometry.index.count,TREE_BARK_LOD.CommonTree_1[0].indices.length);
  }finally{dispose(root);}
 }
});

test('confined woodland trees retain natural crown proportions and smooth lighting keeps leaf UVs and silhouette intact',()=>{
 for(const seats of [2,4,6,8]){
  const w=createMapWorld('jade-valley',seats),trees=naturePlacements(w).filter(isTree);
  for(const p of trees)assert.ok(p.height/p.width<1.6,`${seats}: a road-edge tree must not become a tall compressed pole`);
 }
 const root=new T.Group(),env=addNatureEnvironment(root,createMapWorld('jade-valley',2));
 try{
  const source=archive.CommonTree_1.parts.find(p=>p.material===1),leaves=env.getObjectByName('Nature_CommonTree_1_1').geometry;
  let lowered=0;for(let i=0;i<leaves.attributes.position.count;i++){const p=leaves.attributes.position;assert.ok(Math.abs(p.getX(i)-source.positions[i*3])<1e-6&&Math.abs(p.getZ(i)-source.positions[i*3+2])<1e-6,'crown retains the blocked horizontal footprint');const shift=source.positions[i*3+1]-p.getY(i);assert.ok(shift>=-.000001&&shift<=.721);if(shift>.15)lowered++;}assert.ok(lowered>leaves.attributes.position.count*.3,'middle branch lobes descend to a fuller natural crown');
  assert.deepEqual([...leaves.attributes.uv.array],Array.from(new Float32Array(source.uv)),'retain the actual cutout silhouettes');
  const normals=leaves.attributes.normal,n=new T.Vector3();let difference=0;
  for(let i=0;i<normals.count;i++){
   n.fromBufferAttribute(normals,i);assert.ok(n.toArray().every(Number.isFinite));assert.ok(Math.abs(n.length()-1)<1e-5,'canopy normals remain valid for camera and sunlight transforms');
   difference+=n.distanceTo(new T.Vector3().fromArray(source.normals,i*3));
  }
  assert.ok(difference>normals.count*.1,'rendered crowns receive the continuous lighting field');
 }finally{dispose(root);}
});

test('broadleaf lighting separates leaf clusters with bounded card colours and continuous occlusion',()=>{
 const root=new T.Group(),env=addNatureEnvironment(root,createMapWorld('jade-valley',2));
 try{
  const leaf=env.getObjectByName('Nature_CommonTree_1_1'),g=leaf.geometry,ao=g.attributes.canopyOcclusion,color=g.attributes.color;
  assert.equal(ao.count,g.attributes.position.count);assert.equal(color.count,ao.count);
  assert.ok(ao.array.every(v=>v>=.559&&v<=1));assert.ok(Math.max(...ao.array)-Math.min(...ao.array)>.12);
  assert.ok(color.array.every(v=>v>=.719&&v<=1.001));
  // All corners of each leaf retain a single pigment/occlusion value: no tiny
  // gradient or triangle seam can turn a card into a visibly striped tile.
  for(let i=0;i<g.index.count;i+=3){const ids=[0,1,2].map(j=>g.index.getX(i+j));for(const id of ids){assert.equal(ao.getX(id),ao.getX(ids[0]));assert.equal(color.getX(id),color.getX(ids[0]));}}
  assert.equal(leaf.material.vertexColors,true);
  const shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};leaf.material.onBeforeCompile(shader);
  assert.match(shader.vertexShader,/leafCanopyAO=canopyOcclusion/);assert.match(shader.fragmentShader,/diffuseColor\.rgb\*=leafCanopyAO/);
 }finally{dispose(root);}
 const legacy=new T.Group(),world=createMapWorld('jade-valley',2);world.layoutRevision=15;const envOld=addNatureEnvironment(legacy,world);
 try{const old=envOld.getObjectByName('Nature_CommonTree_1_1');assert.equal(old.geometry.attributes.canopyOcclusion,undefined);assert.equal(old.material.vertexColors,false);}finally{dispose(legacy);}
});

test('reshaped woodland moves whole leaf cards without stretching their silhouettes or expanding crown bounds',async()=>{
 const {shapeWoodlandCrown}=await import('../src/rts/woodland-crown-shape.js'),s=archive.CommonTree_1.parts.find(p=>p.material===1),g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(s.positions,3));g.setAttribute('uv',new T.Float32BufferAttribute(s.uv,2));g.setIndex(s.indices);g.computeBoundingBox();const original=g.boundingBox.clone(),p=g.attributes.position;
 shapeWoodlandCrown(g);assert.ok(original.clone().expandByScalar(.000001).containsBox(g.boundingBox));
 const beforeA=new T.Vector3(),beforeB=new T.Vector3(),afterA=new T.Vector3(),afterB=new T.Vector3();
 for(let i=0;i<g.index.count;i+=3)for(const [a,b] of [[0,1],[1,2],[2,0]]){const ia=g.index.getX(i+a),ib=g.index.getX(i+b);beforeA.fromArray(s.positions,ia*3);beforeB.fromArray(s.positions,ib*3);afterA.fromBufferAttribute(p,ia);afterB.fromBufferAttribute(p,ib);assert.ok(Math.abs(beforeA.distanceTo(beforeB)-afterA.distanceTo(afterB))<.000002,'leaf cards preserve physical proportions');}
 assert.deepEqual([...g.attributes.uv.array],Array.from(new Float32Array(s.uv)));assert.equal(g.index.count,s.indices.length);g.dispose();
});


test('modern compact worlds spend the lighter crown budget on more safe forest trees',()=>{
 for(const [seats,minimum] of [[2,270],[4,250],[8,215]]){const w=createMapWorld('jade-valley',seats);assert.ok(naturePlacements(w).filter(isTree).length>=minimum);}
 const w=createMapWorld('jade-valley',32);assert.equal(naturePlacements(w).filter(isTree).length,216);assert.equal(naturePlacements({...w,layoutRevision:16}).filter(isTree).length,220);
});
