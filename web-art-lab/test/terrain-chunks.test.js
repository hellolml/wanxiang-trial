import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {chunkStaticTerrain,freezeTerrainMatrices} from '../src/rts/terrain-chunks.js';

test('static terrain skips local matrix recomposition without changing world transforms or shader callbacks',()=>{
 const scene=new T.Scene(),parent=new T.Group(),root=new T.Group(),branch=new T.Group(),geometry=new T.BoxGeometry(),material=new T.MeshBasicMaterial(),mesh=new T.Mesh(geometry,material);scene.add(parent);parent.add(root);root.add(branch);branch.add(mesh);branch.position.set(2,3,4);branch.rotation.y=.3;mesh.position.set(4,0,-2);mesh.castShadow=true;const callback=()=>{};mesh.onBeforeRender=callback;scene.updateMatrixWorld();const expected=mesh.matrixWorld.clone();
 assert.equal(freezeTerrainMatrices(root),2);let compositions=0;for(const object of [branch,mesh]){const compose=object.matrix.compose.bind(object.matrix);object.matrix.compose=(...args)=>{compositions++;return compose(...args);};}
 for(let frame=0;frame<10;frame++)scene.updateMatrixWorld();assert.equal(compositions,0);assert.deepEqual(mesh.matrixWorld.elements,expected.elements);assert.equal(mesh.onBeforeRender,callback);assert.equal(mesh.castShadow,true);
 parent.position.x=12;scene.updateMatrixWorld();assert.equal(mesh.matrixWorld.elements[12],expected.elements[12]+12);assert.equal(root.matrixAutoUpdate,true);const dynamic=new T.Group();root.add(dynamic);assert.equal(dynamic.matrixAutoUpdate,true);geometry.dispose();material.dispose();
});

test('freezing preserves explicitly supplied matrices instead of rebuilding them from stale transform properties',()=>{
 const root=new T.Group(),child=new T.Group();child.matrixAutoUpdate=false;child.matrix.makeTranslation(7,2,-3);root.add(child);freezeTerrainMatrices(root);root.updateMatrixWorld();assert.deepEqual(child.matrixWorld.elements,new T.Matrix4().makeTranslation(7,2,-3).elements);
});

const triangles=geometry=>{
 const index=geometry.index,count=index?.count??geometry.attributes.position.count,result=[];
 for(let offset=0;offset<count;offset+=3)result.push([0,1,2].map(step=>index?index.getX(offset+step):offset+step).join(','));
 return result.sort();
};

test('terrain chunks retain every indexed and non-indexed triangle, attributes, transforms and material flags',()=>{
 for(const indexed of [true,false]){
  let geometry=new T.PlaneGeometry(40,40,20,20).rotateX(-Math.PI/2);if(!indexed){const expanded=geometry.toNonIndexed();geometry.dispose();geometry=expanded;}
  geometry.userData.surface='unchanged';const expected=triangles(geometry),material=new T.MeshStandardMaterial(),source=new T.Mesh(geometry,material),root=new T.Group();source.name='Terrain';source.position.set(8,2,-7);source.rotation.y=.3;source.castShadow=true;source.receiveShadow=true;source.renderOrder=3;root.add(source);root.updateMatrixWorld(true);const matrix=source.matrixWorld.clone();
  let disposed=0;geometry.addEventListener('dispose',()=>disposed++);assert.ok(chunkStaticTerrain(root,{cellSize:10,minTriangles:100})>1);assert.equal(disposed,1);
  const actual=[];root.updateMatrixWorld(true);root.traverse(object=>{if(!object.isMesh)return;actual.push(...triangles(object.geometry));assert.equal(object.material,material);assert.equal(object.castShadow,true);assert.equal(object.receiveShadow,true);assert.equal(object.renderOrder,3);assert.deepEqual(object.matrixWorld.elements,matrix.elements);for(const [name,attribute]of Object.entries(geometry.attributes))assert.equal(object.geometry.attributes[name],attribute);assert.equal(object.geometry.userData.surface,'unchanged');object.geometry.dispose();});
  assert.deepEqual(actual.sort(),expected);material.dispose();
 }
});

test('chunk bounds cull offscreen terrain while retaining the entire map geometry',()=>{
 const geometry=new T.PlaneGeometry(512,512,128,128).rotateX(-Math.PI/2),source=new T.Mesh(geometry,new T.MeshStandardMaterial()),root=new T.Group();root.add(source);
 const camera=new T.PerspectiveCamera(45,1.5,1,1000);camera.position.set(0,40,26);camera.lookAt(0,0,0);camera.updateMatrixWorld();const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)),original=geometry.index.count/3;assert.equal(frustum.intersectsObject(source),true);
 chunkStaticTerrain(root);root.updateMatrixWorld(true);let total=0,submitted=0;root.traverse(object=>{if(!object.isMesh)return;const count=object.geometry.index.count/3;total+=count;if(frustum.intersectsObject(object))submitted+=count;object.geometry.dispose();});
 assert.equal(total,original);assert.ok(submitted>0&&submitted<original/3);source.material.dispose();
});

test('transparent, instanced, grouped and callback-driven terrain keeps its original rendering path',()=>{
 const root=new T.Group(),material=new T.MeshStandardMaterial(),geometry=new T.PlaneGeometry(512,512,16,16),transparent=new T.Mesh(geometry,new T.MeshStandardMaterial({transparent:true})),instanced=new T.InstancedMesh(geometry,material,2),callback=new T.Mesh(geometry,material),groupedGeometry=geometry.clone();groupedGeometry.addGroup(0,6,0);const grouped=new T.Mesh(groupedGeometry,material);callback.onBeforeRender=()=>{};root.add(transparent,instanced,callback,grouped);
 assert.equal(chunkStaticTerrain(root,{minTriangles:100}),0);assert.deepEqual(root.children,[transparent,instanced,callback,grouped]);geometry.dispose();groupedGeometry.dispose();material.dispose();transparent.material.dispose();
});

test('large source vertex indices retain 32-bit precision after partitioning',()=>{
 const positions=new Float32Array(70002*3);for(const vertex of [0,1,2])positions.set([-200+vertex,0,-200],vertex*3);for(const vertex of [69999,70000,70001])positions.set([200+vertex-69999,0,200],vertex*3);
 const geometry=new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(positions,3));geometry.setIndex([0,1,2,69999,70000,70001]);const material=new T.MeshBasicMaterial(),root=new T.Group();root.add(new T.Mesh(geometry,material));assert.equal(chunkStaticTerrain(root,{minTriangles:1}),2);
 const indices=[];root.traverse(object=>{if(!object.isMesh)return;assert.ok(object.geometry.index.array instanceof Uint32Array);indices.push(...object.geometry.index.array);object.geometry.dispose();});assert.deepEqual(indices,[0,1,2,69999,70000,70001]);material.dispose();
});

test('tree and rock instances retain all matrices and colors while gaining local bounds and disposal',()=>{
 const geometry=new T.BoxGeometry(2,8,2),material=new T.MeshStandardMaterial(),source=new T.InstancedMesh(geometry,material,64),root=new T.Group(),matrix=new T.Matrix4(),color=new T.Color(),expected=[];source.name='Trees';source.position.set(2,1,-3);source.castShadow=true;
 for(let index=0;index<64;index++){matrix.makeTranslation((index%8-4)*64,0,(Math.floor(index/8)-4)*64);source.setMatrixAt(index,matrix);source.setColorAt(index,color.setRGB(index/64,.5,.25));expected.push([Array.from(source.instanceMatrix.array.slice(index*16,index*16+16)),Array.from(source.instanceColor.array.slice(index*3,index*3+3))]);}root.add(source);
 assert.ok(chunkStaticTerrain(root)>1);root.updateMatrixWorld(true);const actual=[],parts=[];root.traverse(object=>{if(!object.isInstancedMesh)return;parts.push(object);assert.equal(object.geometry,geometry);assert.equal(object.material,material);assert.equal(object.castShadow,true);assert.ok(object.boundingSphere.radius<100);for(let index=0;index<object.count;index++)actual.push([Array.from(object.instanceMatrix.array.slice(index*16,index*16+16)),Array.from(object.instanceColor.array.slice(index*3,index*3+3))]);});
 const sort=values=>values.map(value=>JSON.stringify(value)).sort();assert.deepEqual(sort(actual),sort(expected));let disposed=0;for(const part of parts)part.addEventListener('dispose',()=>disposed++);geometry.dispose();assert.equal(disposed,parts.length);material.dispose();
});
