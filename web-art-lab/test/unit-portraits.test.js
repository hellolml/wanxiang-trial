import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {fitPortraitCamera,createUnitPortraits} from '../src/rts/unit-portraits.js';
import {makeUnitModel} from '../src/units/models.js';
import {ENTITIES} from '../src/rts/definitions.js';
import {makeBuildingModel} from '../src/rts/building-models.js';
test('all unit and building model portraits fit inside the icon with a consistent margin',()=>{
 for(const unit of Object.values(ENTITIES)){
  const model=unit.structure?makeBuildingModel(unit.id,{level:1}):makeUnitModel(unit.id,{battle:false});
  try{
   const bounds=new T.Box3().setFromObject(model.root),center=bounds.getCenter(new T.Vector3()),radius=bounds.getSize(new T.Vector3()).length()/2;
   const camera=new T.OrthographicCamera(-1,1,1,-1,.01,radius*12);
   camera.position.copy(center).add(new T.Vector3(1.5,1.05,2).normalize().multiplyScalar(radius*5));camera.lookAt(center);camera.updateMatrixWorld();fitPortraitCamera(camera,bounds);
   let extent=0;
   for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y])for(const z of [bounds.min.z,bounds.max.z]){
    const p=new T.Vector3(x,y,z).project(camera);extent=Math.max(extent,Math.abs(p.x),Math.abs(p.y));assert.ok(Math.abs(p.x)<1&&Math.abs(p.y)<1,unit.id+' clipped');
   }
   assert.ok(extent>.9&&extent<.94,unit.id+' wasted icon area');
  }finally{model.dispose();}
 }
});

test('building and unit purchase roots share the portrait queue without starving either menu',()=>{
 const frames=new Map(),rendered=[];let next=0;
 const portraits=createUnitPortraits({renderPortrait:id=>{rendered.push(id);return `portrait:${id}`;},schedule:cb=>{frames.set(++next,cb);return next;},cancelFrame:id=>frames.delete(id)});
 const image=id=>({dataset:{unitPortrait:id},src:''}),hq=image('hq'),tank=image('tank'),roots=[{isConnected:true,querySelectorAll:()=>[hq]},{isConnected:true,querySelectorAll:()=>[tank]}];
 portraits.hydrate(roots[0]);portraits.hydrate(roots[1]);
 for(let i=0;i<4&&frames.size;i++){const [id,cb]=frames.entries().next().value;frames.delete(id);cb();}
 assert.equal(hq.src,'portrait:hq');assert.equal(tank.src,'portrait:tank');assert.deepEqual(rendered,['hq','tank']);
 const repeated=image('tank');portraits.hydrate({isConnected:true,querySelectorAll:()=>[repeated]});assert.equal(repeated.src,'portrait:tank');assert.equal(rendered.length,2);portraits.dispose();assert.equal(frames.size,0);
});

test('hidden portraits wait for visibility and resume without regenerating cached images',()=>{
 const frames=new Map(),observed=new Set(),rendered=[];let next=0,notify,disconnected=0;
 const portraits=createUnitPortraits({renderPortrait:id=>{rendered.push(id);return`portrait:${id}`;},schedule:callback=>{frames.set(++next,callback);return next;},cancelFrame:id=>frames.delete(id),createVisibilityObserver:callback=>{notify=callback;return{observe:img=>observed.add(img),unobserve:img=>observed.delete(img),disconnect(){disconnected++;observed.clear();}};}});
 const tank={dataset:{unitPortrait:'tank'},src:'',isConnected:true},carrier={dataset:{unitPortrait:'carrier'},src:'',isConnected:true},root={isConnected:true,querySelectorAll:()=>[tank,carrier]},flush=()=>{for(let turn=0;turn<10&&frames.size;turn++){const [id,callback]=frames.entries().next().value;frames.delete(id);callback();}};
 portraits.hydrate(root);flush();assert.deepEqual(rendered,[]);assert.equal(frames.size,0);assert.equal(observed.size,2);
 notify([{target:tank,isIntersecting:true}]);flush();assert.deepEqual(rendered,['tank']);assert.equal(tank.src,'portrait:tank');assert.equal(carrier.src,'');assert.equal(observed.has(tank),false);
 notify([{target:carrier,isIntersecting:true}]);flush();assert.deepEqual(rendered,['tank','carrier']);assert.equal(carrier.src,'portrait:carrier');assert.equal(observed.size,0);
 portraits.hydrate(root);flush();assert.equal(rendered.length,2);portraits.dispose();assert.equal(disconnected,1);assert.equal(frames.size,0);
});

test('closing or replacing a panel before its frame cancels expensive portrait generation and releases observations',()=>{
 const frames=new Map(),observed=new Set(),rendered=[];let next=0,notify;
 const portraits=createUnitPortraits({renderPortrait:id=>{rendered.push(id);return`portrait:${id}`;},schedule:callback=>{frames.set(++next,callback);return next;},cancelFrame:id=>frames.delete(id),createVisibilityObserver:callback=>{notify=callback;return{observe:img=>observed.add(img),unobserve:img=>observed.delete(img),disconnect:()=>observed.clear()};}});
 const carrier={dataset:{unitPortrait:'carrier'},isConnected:true},root={isConnected:true,querySelectorAll:()=>[carrier]},flush=()=>{for(let turn=0;turn<5&&frames.size;turn++){const [id,callback]=frames.entries().next().value;frames.delete(id);callback();}};
 portraits.hydrate(root);notify([{target:carrier,isIntersecting:true},{target:carrier,isIntersecting:false}]);flush();assert.equal(rendered.length,0);
 notify([{target:carrier,isIntersecting:true}]);carrier.isConnected=false;root.isConnected=false;flush();assert.equal(rendered.length,0);assert.equal(observed.size,0);assert.equal(frames.size,0);
 portraits.dispose();notify([{target:carrier,isIntersecting:true}]);assert.equal(frames.size,0);
});

test('browsers without visibility observers retain the original queue and do not strand hidden icons',()=>{
 const frames=[],rendered=[],image={dataset:{unitPortrait:'tank'},getClientRects:()=>[],src:''},portraits=createUnitPortraits({renderPortrait:id=>{rendered.push(id);return`portrait:${id}`;},schedule:callback=>{frames.push(callback);return frames.length;},cancelFrame:()=>{},createVisibilityObserver:()=>null});
 portraits.hydrate({isConnected:true,querySelectorAll:()=>[image]});while(frames.length)frames.shift()();assert.deepEqual(rendered,['tank']);assert.equal(image.src,'portrait:tank');portraits.dispose();
});
