import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {BattleModelCache} from '../src/units/battle-model-cache.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';
import {makeUnitModel} from '../src/units/models.js';
import {UNITS} from '../src/units/catalog.js';
import {makeBuildingModel} from '../src/rts/building-models.js';

function smallModel(){
 const root=new T.Group(),wheel=new T.Group(),fixed=new T.Group(),palette={teal:new T.MeshStandardMaterial()};wheel.name='AnimatedWheel';fixed.name='FixedPart';root.add(wheel,fixed);fixed.rotation.set(.2,.3,.4,'ZYX');
 return{root,palette,muzzles:[],update(time,moving){if(moving)wheel.rotation.x=time;},dispose(){palette.teal.dispose();}};
}
function assertPose(actual,expected,label){
 const nodes=[],references=[];actual.root.updateMatrixWorld(true);expected.root.updateMatrixWorld(true);actual.root.traverse(node=>nodes.push(node));expected.root.traverse(node=>references.push(node));assert.equal(nodes.length,references.length,label);
 for(let index=0;index<nodes.length;index++){
  const node=nodes[index],reference=references[index];assert.equal(node.name,reference.name,label);assert.equal(node.visible,reference.visible,label);assert.equal(node.rotation.order,reference.rotation.order,label);
  assert.ok(node.position.distanceTo(reference.position)<1e-9,`${label}/${node.name}/position`);assert.ok(node.scale.distanceTo(reference.scale)<1e-9,`${label}/${node.name}/scale`);assert.ok(1-Math.abs(node.quaternion.dot(reference.quaternion))<1e-9,`${label}/${node.name}/rotation`);
 }
 const mesh=actual.battlePacked.mesh,other=expected.battlePacked.mesh;
 for(const range of actual.battlePacked.ranges){const index=range.start,point=new T.Vector3().fromBufferAttribute(mesh.geometry.attributes.position,index),reference=new T.Vector3().fromBufferAttribute(other.geometry.attributes.position,index);mesh.applyBoneTransform(index,point);other.applyBoneTransform(index,reference);assert.ok(point.distanceTo(reference)<1e-5,`${label}/${range.source.name}/skinned point`);}
 for(let index=0;index<actual.muzzles.length;index++)assert.ok(actual.muzzles[index].getWorldPosition(new T.Vector3()).distanceTo(expected.muzzles[index].getWorldPosition(new T.Vector3()))<1e-5,`${label}/muzzle ${index}`);
}

test('unchanged cached rotations skip redundant Euler-to-quaternion rebuilding',()=>{
 const cache=new BattleModelCache(),instance=cache.acquire('small',smallModel),entry=cache.templates.get('small');instance.update(0,false);let recomputations=0;
 for(const root of [entry.model.root,instance.root])root.traverse(node=>{const original=node.quaternion.setFromEuler;node.quaternion.setFromEuler=function(...args){recomputations++;return original.apply(this,args);};});
 for(let frame=0;frame<20;frame++)instance.update(frame,false);assert.equal(recomputations,0);instance.update(2,true);assert.ok(recomputations>0);assert.equal(instance.root.getObjectByName('AnimatedWheel').rotation.x,2);cache.dispose();
});

test('rotation fast path preserves Euler order, unwrapped wheels and independent paused instance poses',()=>{
 const cache=new BattleModelCache(),first=cache.acquire('small',smallModel),second=cache.acquire('small',smallModel),firstWheel=first.root.getObjectByName('AnimatedWheel'),secondWheel=second.root.getObjectByName('AnimatedWheel'),fixed=first.root.getObjectByName('FixedPart');
 firstWheel.rotation.x=101*Math.PI+.8;secondWheel.rotation.x=-93*Math.PI+.6;fixed.rotation.order='XYZ';fixed.position.set(3,4,5);fixed.scale.set(.4,.7,.9);fixed.visible=false;
 for(let frame=0;frame<12;frame++){first.update(frame,false);second.update(frame,false);assert.equal(firstWheel.rotation.x,101*Math.PI+.8);assert.equal(secondWheel.rotation.x,-93*Math.PI+.6);assert.equal(fixed.rotation.order,'XYZ');assert.deepEqual(fixed.position.toArray(),[3,4,5]);assert.deepEqual(fixed.scale.toArray(),[.4,.7,.9]);assert.equal(fixed.visible,false);assert.equal(second.root.getObjectByName('FixedPart').rotation.order,'ZYX');}
 first.update(2,true);second.update(5,true);first.update(6,false);assert.equal(firstWheel.rotation.x,2);assert.equal(secondWheel.rotation.x,5);cache.dispose();
});

test('cached clones retain authored Euler axes before partial-axis leg animation',()=>{
 const factory=()=>{const model=smallModel(),leg=model.root.getObjectByName('FixedPart');leg.rotation.set(0,3*Math.PI/4,0);model.update=time=>{leg.rotation.x=time;};return model;},cache=new BattleModelCache(),instance=cache.acquire('leg',factory),control=factory(),actual=instance.root.getObjectByName('FixedPart'),expected=control.root.getObjectByName('FixedPart');
 assert.deepEqual(actual.rotation.toArray(),expected.rotation.toArray());for(const time of [.4,-.3,0]){instance.update(time);control.update(time);assert.deepEqual(actual.rotation.toArray(),expected.rotation.toArray());assert.ok(1-Math.abs(actual.quaternion.dot(expected.quaternion))<1e-12);}cache.dispose();control.dispose();
});

test('rigid helper bones keep fixed local matrices while following animated source meshes and cloned roots',()=>{
 for(const [kind,building]of [['tank',false],['assault_mech',false],['air_transport',false],['carrier',false],['extractor',true]]){
  const cache=new BattleModelCache(),factory=()=>packBattleModel(building?makeBuildingModel(kind,{level:3}):makeUnitModel(kind,{battle:true,level:3})),model=cache.acquire(kind,factory),identity=new T.Matrix4();
  for(const time of [.4,1.3,2.2]){
   model.update(time,true,.6,{heading:time,unloading:true,launchProgress:.7,queue:[{kind:'tank'}]});model.root.position.set(time*7,2,-5);model.root.rotation.set(.1,time,.05);model.root.scale.set(.48,.7,.48);model.root.updateMatrixWorld(true);
   for(const range of model.battlePacked.ranges){assert.equal(range.bone.matrixAutoUpdate,false);assert.equal(range.bone.matrixWorldAutoUpdate,true);assert.ok(range.bone.matrix.equals(identity));assert.equal(range.bone.parent,range.source);assert.ok(range.bone.matrixWorld.equals(range.source.matrixWorld),`${kind}/${range.source.name}`);}
  }
  cache.dispose();
 }
});

test('all unit families at Mk I–III retain uncached animation, skinning and muzzle poses',()=>{
 for(const unit of UNITS)for(const level of [1,2,3]){
  const cache=new BattleModelCache(),factory=()=>packBattleModel(makeUnitModel(unit.id,{battle:true,level})),first=cache.acquire(unit.id,factory),second=cache.acquire(unit.id,factory),control=factory();
  for(const [time,moving,recoil,state]of [[.4,true,.6,{heading:.9,unloading:true,launchProgress:.7,queue:[{kind:'tank'}]}],[1.3,false,0,{heading:-.7,unloading:false,launchProgress:0,queue:[]}],[2.2,true,.2,{heading:.3,unloading:true,launchProgress:1,queue:[{kind:'tank'}]}]]){
   for(const model of [first,control]){model.root.position.set(8,2,-5);model.root.rotation.set(.1,state.heading,.05,'ZYX');model.root.scale.set(.48,.7,.48);model.update(time,moving,recoil,state);}
   assertPose(first,control,`${unit.id}/${level}/${time}`);second.update(time+3,!moving,.8,{heading:-1,unloading:false,launchProgress:0,queue:[]});
  }
  cache.dispose();control.dispose();
 }
});
