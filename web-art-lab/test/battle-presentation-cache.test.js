import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {BattleModelCache} from '../src/units/battle-model-cache.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';
import {makeUnitModel} from '../src/units/models.js';
import {makeBuildingModel} from '../src/rts/building-models.js';
import {BattleView} from '../src/units/battle-view.js';
import {StrategicView} from '../src/rts/strategic-view.js';
import {statsFor} from '../src/rts/definitions.js';

const unit=(id,x=0,z=0)=>({id,kind:'tank',team:0,x,z,hp:statsFor({kind:'tank'}).hp,level:1,heading:0,queue:[],modules:[]});
const simulation=units=>({units,map:'frontier',world:{minX:-704,maxX:704,minZ:-25,maxZ:26,coastZ:-11.5},time:0,fogEnabled:false,projectiles:[],firePatches:[],nodes:[],oil:[],wrecks:[]});
function camera(x=0,height=44){const c=new T.PerspectiveCamera(50,1.5,.1,5000);c.position.set(x,height,height);c.lookAt(x,0,0);return c;}
function assertPose(actual,expected){const a=[],b=[];actual.root.updateMatrixWorld(true);expected.root.updateMatrixWorld(true);actual.root.traverse(node=>a.push(node));expected.root.traverse(node=>b.push(node));assert.equal(a.length,b.length);for(let i=0;i<a.length;i++){assert.ok(a[i].position.distanceTo(b[i].position)<1e-6,a[i].name);assert.ok(1-Math.abs(a[i].quaternion.dot(b[i].quaternion))<1e-6,a[i].name);}const mesh=actual.battlePacked.mesh,other=expected.battlePacked.mesh;for(const range of actual.battlePacked.ranges){const index=range.start,p=new T.Vector3().fromBufferAttribute(mesh.geometry.attributes.position,index),q=new T.Vector3().fromBufferAttribute(other.geometry.attributes.position,index);mesh.applyBoneTransform(index,p);other.applyBoneTransform(index,q);assert.ok(p.distanceTo(q)<1e-5,range.source.name);}}

test('cached models share geometry while independent animation closures preserve prior wheel, turret and tool poses',()=>{
 for(const [kind,building]of [['tank',false],['air_transport',false],['frigate',false],['extractor',true],['strategic_missile',true]]){
  const factory=()=>packBattleModel(building?makeBuildingModel(kind,{level:3}):makeUnitModel(kind,{battle:true,level:3})),cache=new BattleModelCache(),a=cache.acquire(kind,factory),b=cache.acquire(kind,factory),controlA=factory(),controlB=factory();
  assert.equal(cache.createdTemplates,1);assert.equal(a.battlePacked.mesh.geometry,b.battlePacked.mesh.geometry);assert.notEqual(a.battlePacked.skeleton,b.battlePacked.skeleton);if(a.muzzles.length)assert.notEqual(a.muzzles[0],b.muzzles[0]);
  for(const [time,moving,recoil,state]of [[.4,true,.6,{heading:.9,unloading:true,launchProgress:.7}],[1.3,false,0,{heading:-.7,unloading:false,launchProgress:0}],[2.2,true,.2,{heading:.3,unloading:true,launchProgress:1}]]){a.update(time,moving,recoil,state);controlA.update(time,moving,recoil,state);b.update(time+3,!moving,.8,{heading:-1,unloading:false});controlB.update(time+3,!moving,.8,{heading:-1,unloading:false});assertPose(a,controlA);assertPose(b,controlB);}
  cache.dispose();controlA.dispose();controlB.dispose();
 }
});

test('instance colors and disposal never mutate or free another cached model',()=>{
 const cache=new BattleModelCache(),factory=()=>packBattleModel(makeUnitModel('tank',{battle:true})),a=cache.acquire('tank',factory),b=cache.acquire('tank',factory),geometry=a.battlePacked.mesh.geometry;let disposed=0;geometry.addEventListener('dispose',()=>disposed++);
 a.palette.teal.color.set('red');b.palette.teal.color.set('blue');for(const [instance,color]of [[a,0xff0000],[b,0x0000ff]]){const shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};instance.battlePacked.mesh.material.onBeforeCompile(shader);assert.equal(shader.uniforms.battleTeamColor.value.getHex(),color);}
 a.dispose();assert.equal(disposed,0);b.update(2,true,.4);assert.ok(b.muzzles[0].getWorldPosition(new T.Vector3()).toArray().every(Number.isFinite));cache.dispose();assert.equal(disposed,1);
});

test('unchanged strategic instances do not upload matrices or recolor every frame',()=>{
 const view=new StrategicView(new T.Group()),units=[unit(1),unit(2,3)];view.update(units,0);const batch=view.batches.get('tank:1'),matrixVersion=batch.mesh.instanceMatrix.version,colorVersion=batch.mesh.instanceColor.version;view.update(units,0);assert.equal(batch.mesh.instanceMatrix.version,matrixVersion);assert.equal(batch.mesh.instanceColor.version,colorVersion);assert.deepEqual(view.uploads,{matrices:0,colors:0});
 units[1].x=4;view.update(units,0);assert.equal(view.uploads.matrices,1);assert.equal(view.uploads.colors,0);view.update(units,1);assert.equal(view.uploads.colors,2);view.clear();
});

test('repeated camera movement reuses model geometry and selection UI after the first visit',()=>{
 const sim=simulation(Array.from({length:24},(_,i)=>unit(i+1,i<12?-50:50,(i%12-6)*1.4))),view=new BattleView(new T.Scene(),{strategic:true,maxActors:4}),left=camera(-50),right=camera(50);view.reset(sim);view.update(sim,.1,new Set(),left);view.update(sim,.1,new Set(),right);view.update(sim,.1,new Set(),left);const templates=view.modelCache.createdTemplates,created=view.modelCounters.created,ui=view.modelCounters.uiCreated;
 for(let i=0;i<8;i++)view.update(sim,.1,new Set(),i%2?left:right);
 assert.equal(view.modelCache.createdTemplates,templates);assert.equal(templates,1);assert.equal(view.modelCounters.created,created);assert.equal(view.modelCounters.uiCreated,ui);assert.ok(view.modelCounters.reused>0);assert.ok(view.modelCounters.uiReused>0);assert.ok(view.actors.size<=4);view.dispose();
});

test('resource instances preserve every visible oil pad and depleting crystal in four batches',()=>{
 const sim=simulation([]);sim.oil=Array.from({length:32},(_,i)=>({id:i,x:(i-16)*35,z:18}));sim.nodes=Array.from({length:64},(_,i)=>({id:i,x:(i-32)*18,z:10,amount:100,initialAmount:100}));const view=new BattleView(new T.Scene(),{strategic:true}),c=camera(0,1000);view.reset(sim);view.update(sim,0,new Set(),c);const batches=[...view.resourceView.batches.entries()];assert.equal(batches.length,4);assert.deepEqual(batches.map(([key,b])=>[key,b.mesh.count]),[['oil:0',32],['oil:1',32],['crystal:0',64],['crystal:1:0',64]]);
 view.update(sim,0,new Set(),c);assert.equal(view.resourceView.uploads,0);sim.nodes[0].amount=0;view.update(sim,0,new Set(),c);assert.equal(view.resourceView.batches.get('crystal:1:0').mesh.count,63);assert.equal(view.resourceView.batches.get('crystal:0').mesh.count,64);view.dispose();
});

test('paused preparation builds upcoming visible profiles before the camera first reaches them',()=>{
 const units=[unit(1),...['scout','artillery','frigate'].map((kind,i)=>({...unit(i+2,120,i*3),kind,hp:statsFor({kind}).hp}))],sim=simulation(units),view=new BattleView(new T.Scene(),{strategic:true}),c=camera();view.reset(sim);
 for(let i=0;i<12;i++)view.update(sim,.05,new Set(),c);assert.equal(view.modelCache.createdTemplates,4);const count=view.modelCache.createdTemplates;view.update(sim,.05,new Set(),camera(120));assert.equal(view.modelCache.createdTemplates,count);assert.ok(view.actors.size>0);view.dispose();
});

test('offscreen strategic instances do not consume transforms or draw slots and return intact',()=>{
 const view=new StrategicView(new T.Group()),units=Array.from({length:100},(_,index)=>unit(index+1,index*4));
 view.update(units,0,{cameraHeight:150,onScreen:entry=>entry.id<=2});const batch=view.batches.get('tank:1:overview');assert.equal(batch.mesh.count,2);
 view.update(units,0,{cameraHeight:150,onScreen:()=>false});assert.equal(batch.mesh.count,0);assert.equal(batch.mesh.visible,false);
 view.update(units,0,{cameraHeight:150,onScreen:entry=>entry.id>=99});assert.equal(batch.mesh.count,2);assert.equal(batch.list[0].id,99);const matrix=new T.Matrix4();batch.mesh.getMatrixAt(0,matrix);assert.equal(matrix.elements[12],units[98].x);view.clear();
});

test('stationary instance grounding is reused but movement and map changes invalidate it',()=>{
 let reads=0;const world={get terrain(){reads++;return null;}},view=new StrategicView(new T.Group()),units=[unit(1)];view.update(units,0,{world,cameraHeight:150});assert.ok(reads>0);
 reads=0;view.update(units,0,{world,cameraHeight:150});assert.equal(reads,0);
 units[0].x+=1;view.update(units,0,{world,cameraHeight:150});assert.ok(reads>0);
 reads=0;view.update(units,0,{world,map:'field',cameraHeight:150});assert.ok(reads>0);view.clear();
});
