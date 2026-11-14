import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {makeUnitModel} from '../src/units/models.js';
import {makeBuildingModel} from '../src/rts/building-models.js';
import {BUILDINGS} from '../src/rts/definitions.js';

// Destroyer Mk III upgrades its single charged bore; pierce is not a second gun.
const upgrades={tank:[1,1,2],destroyer:[1,1,1],flamer:[1,2,3],tesla:[2,2,4],antiair:[4,6,8],rocket:[4,6,8],engineer:[1,2,3],miner:[1,2,3]};
function geometry(root){
 let vertices=0,triangles=0;
 root.updateMatrixWorld(true);root.traverse(o=>{
  assert.ok(o.matrixWorld.elements.every(Number.isFinite),o.name);
  if(!o.isMesh)return;
  const position=o.geometry.attributes.position;
  for(const value of position.array)assert.ok(Number.isFinite(value));
  vertices+=position.count;triangles+=(o.geometry.index?.count??position.count)/3;
 });
 assert.deepEqual(root.scale.toArray(),[1,1,1]);
 return {vertices,triangles,bounds:new T.Box3().setFromObject(root)};
}
function assertMuzzles(model,count){
 assert.equal(model.muzzles.length,count);
 for(const muzzle of model.muzzles){let node=muzzle;while(node.parent)node=node.parent;assert.equal(node,model.root);assert.ok(muzzle.getWorldPosition(new T.Vector3()).toArray().every(Number.isFinite));}
}

test('eight pilot units gain actual Mk II / III geometry while keeping articulated muzzle nodes',()=>{
 for(const [id,counts]of Object.entries(upgrades)){
  const signatures=[];
  for(const level of [1,2,3]){
   const model=makeUnitModel(id,{battle:true,level});
   const {vertices,triangles,bounds}=geometry(model.root);signatures.push(vertices);
   assert.equal(model.root.userData.level,level);
   assert.ok(bounds.min.y>-.1,id);assert.ok(bounds.getSize(new T.Vector3()).x<4,id);assert.ok(triangles<180000,id);
   assertMuzzles(model,counts[level-1]);
   model.root.rotation.y=.7;model.update(.8,true,1);geometry(model.root);assert.equal(model.root.rotation.y,.7);model.update(1,false,0);
   if(level>1)assert.ok(model.root.getObjectByName(`Mk${level}_ChassisEquipment`),id);
   model.dispose();
  }
  assert.ok(signatures[1]>signatures[0],`${id} Mk II requires additional geometry`);
  assert.ok(signatures[2]>signatures[1],`${id} Mk III requires additional geometry`);
 }
});

test('every building has three structurally distinct levels within grounded export bounds',()=>{
 for(const definition of BUILDINGS){
  const signatures=[];
  for(const level of [1,2,3]){
   const model=makeBuildingModel(definition.id,{level});model.update(1,true,.4,{heading:.7});
   const {vertices,bounds}=geometry(model.root);signatures.push(vertices);
   assert.ok(bounds.min.y>=-.001,definition.id);assert.ok(bounds.max.y<6,definition.id);assert.ok(bounds.getSize(new T.Vector3()).x<8,definition.id);
   assert.equal(model.root.userData.level,level);
   if(definition.damage){assert.ok(model.muzzles.length>0,definition.id);const a=model.muzzles[0].getWorldPosition(new T.Vector3());model.update(1,false,0,{heading:1.8});model.root.updateMatrixWorld(true);assert.ok(a.distanceTo(model.muzzles[0].getWorldPosition(new T.Vector3()))>.1,definition.id);}
   model.dispose();
  }
  assert.ok(signatures[1]>signatures[0],`${definition.id} level 2 requires additional geometry`);
  assert.ok(signatures[2]>signatures[1],`${definition.id} level 3 requires additional geometry`);
 }
});

test('constructor truck and new facilities have dedicated assemblies and stable muzzle counts',()=>{
 const builder=makeUnitModel('builder'),engineer=makeUnitModel('engineer');
 assert.ok(builder.root.getObjectByName('ConstructionCrane'));assert.ok(builder.root.getObjectByName('ConstructionTool'));assert.equal(engineer.root.getObjectByName('ConstructionCrane'),undefined);
 assert.notEqual(geometry(builder.root).vertices,geometry(engineer.root).vertices);assertMuzzles(builder,1);builder.update(.5,true);geometry(builder.root);builder.dispose();engineer.dispose();
 for(const [kind,component]of [['lab','ResearchArray'],['repair_bay','ServiceHoist']]){const model=makeBuildingModel(kind);assert.ok(model.root.getObjectByName(component));geometry(model.root);model.dispose();}
 const hangar=makeBuildingModel('experimental'),factory=makeBuildingModel('factory');assert.ok(geometry(hangar.root).bounds.getSize(new T.Vector3()).x>geometry(factory.root).bounds.getSize(new T.Vector3()).x);hangar.dispose();factory.dispose();
 for(const [kind,counts]of Object.entries({hq:[2,2,2],turret:[1,2,6],aa_tower:[4,8,12],artillery_tower:[1,1,2]}))for(const level of [1,2,3]){const model=makeBuildingModel(kind,{level});assertMuzzles(model,counts[level-1]);model.dispose();}
});

test('gallery tank upgrades retain recoil and model palettes are isolated across levels',()=>{
 const first=makeUnitModel('tank',{level:1}),third=makeUnitModel('tank',{level:3});
 assert.notEqual(first.palette.teal,third.palette.teal);const old=first.palette.teal.color.getHex();third.palette.teal.color.set('#cc1122');assert.equal(first.palette.teal.color.getHex(),old);
 assert.ok(third.turret);assertMuzzles(third,2);const restingBarrelZ=third.barrel.position.z;third.update(.5,true,1);assert.ok(Math.abs(third.barrel.position.z-(restingBarrelZ-.18))<1e-9);geometry(third.root);
 const resources=new Set();third.root.traverse(o=>{if(o.isMesh){resources.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])resources.add(m);}});
 const disposed=new Set();for(const resource of resources)resource.addEventListener('dispose',()=>disposed.add(resource));third.dispose();assert.equal(disposed.size,resources.size);first.dispose();
});

test('upgraded meshes and metadata serialize as binary glTF without custom rendering dependencies',async()=>{
 const previous=globalThis.FileReader;
 globalThis.FileReader=class {async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend?.();}async readAsDataURL(blob){this.result=`data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`;this.onloadend?.();}};
 const model=makeUnitModel('tank',{battle:true,level:3});
 try{
  const data=await new GLTFExporter().parseAsync(model.root,{binary:true});const header=new DataView(data);assert.equal(header.getUint32(0,true),0x46546c67);assert.equal(header.getUint32(4,true),2);
  const jsonLength=header.getUint32(12,true),json=JSON.parse(new TextDecoder().decode(new Uint8Array(data,20,jsonLength)));
  assert.ok(json.meshes.length>0);assert.ok(json.nodes.some(node=>node.extras?.level===3));assert.ok(json.nodes.filter(node=>node.name==='Muzzle').length>=2);
 }finally{globalThis.FileReader=previous;model.dispose();}
});
