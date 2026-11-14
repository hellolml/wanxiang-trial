import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import archive from '../src/art/military-helicopter-data.js';
import {makeUnitModel} from '../src/units/models.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';

test('authored helicopter retains both rotors, finite source normals and material separation',()=>{
 assert.equal(archive.nodes.length,3);
 assert.equal(archive.nodes.reduce((sum,n)=>sum+n.parts.reduce((s,p)=>s+p.positions.length/9,0),0),2264);
 for(const node of archive.nodes)for(const part of node.parts){
  assert.equal(part.normals.length,part.positions.length);assert.equal(part.colors.length,part.positions.length);
  for(let i=0;i<part.normals.length;i+=3)assert.ok(Math.abs(Math.hypot(...part.normals.slice(i,i+3))-1)<1.e-5);
 }
 const model=makeUnitModel('light_gunship');
 for(const name of ['MainRotor','TailRotor','Airframe','ChinOptics','FactionIdentification'])assert.ok(model.root.getObjectByName(name),name);
 assert.ok(model.root.getObjectByName('Airframe').children.some(o=>o.isMesh&&o.material===model.palette.glass));
 const hull=model.palette.army.color.clone();model.palette.teal.color.set('#e54f37');assert.ok(model.palette.army.color.equals(hull));model.dispose();
});

test('main and tail rotors turn around independent authored pivots while guns recoil without moving the airframe',()=>{
 const model=makeUnitModel('light_gunship'),body=model.root.getObjectByName('Airframe'),main=model.mainRotor,tail=model.tailRotor;
 const mainPivot=main.position.clone(),tailPivot=tail.position.clone(),bodyPosition=body.position.clone();
 model.root.rotation.y=.63;model.root.updateMatrixWorld(true);
 const muzzle=model.muzzles[0].getWorldPosition(new T.Vector3());model.update(.71,true,1);model.root.updateMatrixWorld(true);
 assert.ok(main.rotation.y>10&&tail.rotation.x>15);assert.equal(main.rotation.x,0);assert.equal(tail.rotation.y,0);
 assert.deepEqual(main.position,mainPivot);assert.deepEqual(tail.position,tailPivot);assert.deepEqual(body.position,bodyPosition);assert.equal(model.root.rotation.y,.63);
 assert.ok(muzzle.distanceTo(model.muzzles[0].getWorldPosition(new T.Vector3()))>.03);model.dispose();
});

test('three helicopter refits preserve phone packing, weapon sockets and bounded airborne geometry',()=>{
 const triangles=[];
 for(const level of [1,2,3]){
  const model=makeUnitModel('light_gunship',{level});packBattleModel(model);model.update(1.31,true,.7);model.root.updateMatrixWorld(true);
  const g=model.battlePacked.mesh.geometry;triangles.push(g.attributes.position.count/3);
  assert.equal(model.battleCost.draws,1);assert.ok(triangles.at(-1)<12000);
  const bounds=new T.Box3().setFromObject(model.root),size=bounds.getSize(new T.Vector3());assert.ok(bounds.min.y>1&&size.x<4.5&&size.z<4.9);
  assert.ok(model.muzzles.length>=2);for(const muzzle of model.muzzles)assert.ok(muzzle.getWorldPosition(new T.Vector3()).toArray().every(Number.isFinite));
  assert.ok(g.attributes.battleSurface.array.every(Number.isFinite));model.dispose();
 }
 assert.ok(triangles[1]>triangles[0]&&triangles[2]>triangles[1]);
});
