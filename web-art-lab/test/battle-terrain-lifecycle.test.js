import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {BattleView} from '../src/units/battle-view.js';

const simulation=map=>({map,world:{minX:-39,maxX:39,minZ:-25,maxZ:26,coastZ:-11.5},time:0,fogEnabled:false,units:[],oil:[],nodes:[],projectiles:[],firePatches:[],wrecks:[]});
const resources=root=>{const geometries=new Set(),materials=new Set();root.traverse(object=>{if(object.isMesh){geometries.add(object.geometry);for(const material of Array.isArray(object.material)?object.material:[object.material])materials.add(material);}});return[...geometries,...materials];};

test('battle construction defers all terrain until its map is known',()=>{
 const scene=new T.Scene(),view=new BattleView(scene,{strategic:true});
 try{assert.equal(view.field,null);assert.equal(view.harbor,null);assert.equal(view.frontier,null);view.reset(simulation('frontier'));assert.equal(view.field,null);assert.equal(view.harbor,null);assert.ok(view.frontier);assert.equal(view.frontier.parent,view.group);}finally{view.dispose();}
 assert.equal(scene.children.length,0);
});

test('same-map resets reuse training terrain while map switches release each inactive resource exactly once',()=>{
 const scene=new T.Scene(),view=new BattleView(scene),disposed=new Map();
 const track=root=>{for(const resource of resources(root)){disposed.set(resource,0);resource.addEventListener('dispose',()=>disposed.set(resource,disposed.get(resource)+1));}};
 try{
  view.reset(simulation('field'));const field=view.field;track(field);view.reset(simulation('field'));assert.equal(view.field,field);assert.ok([...disposed.values()].every(value=>value===0));assert.equal(view.harbor,null);
  view.reset(simulation('harbor'));assert.equal(view.field,null);assert.equal(field.parent,null);assert.ok([...disposed.values()].every(value=>value===1));const harbor=view.harbor;track(harbor);view.reset(simulation('harbor'));assert.equal(view.harbor,harbor);
  view.reset(simulation('frontier'));assert.equal(view.harbor,null);assert.equal(harbor.parent,null);assert.ok([...disposed.values()].every(value=>value===1));assert.ok(view.frontier);
  view.reset(simulation('field'));assert.equal(view.frontier,null);assert.notEqual(view.field,field);assert.equal(view.harbor,null);
 }finally{view.dispose();}
 assert.ok([...disposed.values()].every(value=>value===1));assert.equal(scene.children.length,0);
});

test('training scenes retain mesh transforms and accept new parent transforms with static local matrices',()=>{
 const view=new BattleView(new T.Scene());
 try{for(const map of ['field','harbor']){view.reset(simulation(map));const root=map==='field'?view.field:view.harbor;let meshes=0;root.traverse(object=>{if(object.isMesh){meshes++;assert.equal(object.matrixAutoUpdate,false);}});assert.ok(meshes>0);view.group.updateMatrixWorld(true);const first=root.children.find(object=>object.isMesh),before=first.matrixWorld.elements[12];view.group.position.x+=5;view.group.updateMatrixWorld(true);assert.equal(first.matrixWorld.elements[12],before+5);}}
 finally{view.dispose();}
});
