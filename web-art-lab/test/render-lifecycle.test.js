import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {WebGLObjects} from 'three/src/renderers/webgl/WebGLObjects.js';
import {StrategicEffects} from '../src/units/strategic-effects.js';
import {BattleView} from '../src/units/battle-view.js';

// Exercise Three's real renderer disposal listeners. Geometry.dispose alone
// cannot release the per-mesh instance attributes maintained by WebGLObjects.
function trackedGPU(){
 const attributes=new Set(),states=new Set();
 const objects=WebGLObjects({ARRAY_BUFFER:1},{get:(object,geometry)=>geometry,update(){}},{update:attribute=>attributes.add(attribute),remove:attribute=>attributes.delete(attribute)},{releaseStatesOfObject:object=>states.delete(object)},{render:{frame:1}});
 return{attributes,states,upload(mesh){states.add(mesh);objects.update(mesh);}};
}

test('disposing strategic effects releases renderer-owned instance matrices, colors, and binding states',()=>{
 const parent=new T.Group(),effects=new StrategicEffects(parent),gpu=trackedGPU();
 effects.event({type:'impact',fx:'shell',x:1,z:1});effects.event({type:'scan',x:2,z:2,radius:4});effects.update({},0);
 gpu.upload(effects.flares);gpu.upload(effects.rings);assert.equal(gpu.attributes.size,4);assert.equal(gpu.states.size,2);
 effects.dispose();assert.equal(gpu.attributes.size,0);assert.equal(gpu.states.size,0);assert.equal(parent.children.length,0);
});

test('disposing a battlefield releases its persistent wreck instance buffer',()=>{
 const scene=new T.Scene(),view=new BattleView(scene,{strategic:true,maxActors:0}),gpu=trackedGPU();
 const sim={map:'field',world:{minX:-40,maxX:40,minZ:-25,maxZ:25},time:0,fogEnabled:false,units:[],oil:[],nodes:[],projectiles:[],firePatches:[],wrecks:[{id:1,x:0,z:0,kind:'tank',amount:60}]};
 view.reset(sim);assert.equal(view.wreckMesh.count,1);gpu.upload(view.wreckMesh);assert.equal(gpu.attributes.size,1);
 view.dispose();assert.equal(gpu.attributes.size,0);assert.equal(gpu.states.size,0);assert.equal(scene.children.length,0);
});
