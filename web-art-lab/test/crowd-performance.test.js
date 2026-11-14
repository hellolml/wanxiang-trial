import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {battleFrameLimit,battleRenderBudget,createShadowCadence} from '../src/rts/battle-render-budget.js';
import {renderProfile} from '../src/rts/legion-settings.js';
import {createSceneTarget} from '../src/rts/render-quality.js';
import {SpatialIndex} from '../src/rts/visibility.js';
import {BattleView} from '../src/units/battle-view.js';
import {statsFor} from '../src/rts/definitions.js';

test('mobile battle avoids high-density multisample buffers without reducing native resolution',()=>{
 const viewport={width:802,height:393},balanced=renderProfile({quality:'balanced'},2.75,true,viewport),high=renderProfile({quality:'high'},2.75,true,viewport);
 assert.equal(balanced.pixelRatio,2.75);assert.equal(balanced.samples,0);assert.equal(high.samples,2);
 assert.equal(renderProfile({quality:'balanced'},2,false,viewport).samples,4);
 const renderer={extensions:{has:()=>false},capabilities:{maxSamples:4},getContext:()=>({RENDERBUFFER:1,RGBA8:2,SAMPLES:3,getInternalformatParameter:()=>[4,2]})};
 const target=createSceneTarget(renderer,{samples:0});assert.equal(target.samples,0);target.dispose();
 assert.equal(battleFrameLimit(60,true,'rts'),30);assert.equal(battleFrameLimit(60,true,'gallery'),60);assert.equal(battleFrameLimit(60,false,'rts'),0);
});

test('mobile shadows update twelve times a second without throttling moving units or desktop rendering',()=>{
 for(const callbacks of [30,60,90]){
  const cadence=createShadowCadence();let updates=0;
  for(let frame=0;frame<callbacks;frame++)if(cadence.shouldUpdate(frame*1000/callbacks,{mobile:true,mode:'rts'}))updates++;
  assert.equal(updates,12);assert.equal(cadence.shouldUpdate(20000,{mobile:true,mode:'rts'}),true);assert.equal(cadence.shouldUpdate(20001,{mobile:true,mode:'rts'}),false);
  assert.equal(cadence.shouldUpdate(20002,{mobile:true,mode:'rts',enabled:false}),false);assert.equal(cadence.shouldUpdate(20003,{mobile:true,mode:'rts'}),true);
  cadence.reset();assert.equal(cadence.shouldUpdate(20004,{mobile:true,mode:'rts'}),true);
 }
 const desktop=createShadowCadence();for(let frame=0;frame<60;frame++)assert.equal(desktop.shouldUpdate(frame,{mode:'rts'}),true);
});

test('mobile crowd budget retains selected close models and renders every remaining visible unit',()=>{
 const units=Array.from({length:100},(_,index)=>({id:index+1,kind:'tank',team:0,level:1,hp:statsFor({kind:'tank'}).hp,x:(index%10-4.5)*1.5,z:(Math.floor(index/10)-4.5)*1.5,heading:0,queue:[],modules:[]}));
 const sim={units,map:'field',world:{minX:-100,maxX:100,minZ:-100,maxZ:100},time:0,fogEnabled:false,projectiles:[],firePatches:[],nodes:[],oil:[],wrecks:[]};
 const camera=new T.PerspectiveCamera(50,1.5,.1,500);camera.position.set(0,44,44);camera.lookAt(0,0,0);camera.updateMatrixWorld();
 const view=new BattleView(new T.Scene(),{strategic:true,mobile:true});view.reset(sim);view.update(sim,.1,new Set([100]),camera);
 const rendered=()=>view.actors.size+[...view.lod.batches.values()].reduce((sum,batch)=>sum+(batch.mesh?.visible?batch.mesh.count:0),0);
 assert.equal(view.crowded,true);assert.ok(view.actors.has(100));assert.ok(view.actors.size<=8);assert.ok(view.lod.tacticalTriangles<=200000);assert.equal(rendered(),100);
 sim.units=units.slice(0,20);sim.time+=.1;view.update(sim,.1,new Set(),camera);assert.equal(view.crowded,true);assert.equal(rendered(),20);
 sim.units=units.slice(0,15);sim.time+=.1;view.update(sim,.1,new Set(),camera);assert.equal(view.crowded,false);assert.equal(rendered(),15);
 assert.equal(view.renderBudget,battleRenderBudget({mobile:true}));assert.equal(battleRenderBudget({mobile:false,crowded:true}).tacticalTriangles,900000);
 sim.units=units;sim.time+=.1;view.update(sim,.1,new Set(),camera);assert.equal(view.crowded,true);sim.units=units.slice(0,20);view.reset(sim);view.update(sim,.1,new Set(),camera);assert.equal(view.crowded,false);view.dispose();
});

function referenceQuery(index,point,radius,excludeTeam,minimumId){
 const found=[];
 for(let column=Math.floor((point.x-radius)/index.size);column<=Math.floor((point.x+radius)/index.size);column++)for(let row=Math.floor((point.z-radius)/index.size);row<=Math.floor((point.z+radius)/index.size);row++){
  for(const entry of index.cells.get((column+32768)*65536+row+32768)??[]){
   if(excludeTeam!==undefined&&entry.team===excludeTeam||minimumId!==undefined&&entry.id<=minimumId)continue;
   if((point.x-entry.x)**2+(point.z-entry.z)**2<=radius*radius)found.push(entry);
  }
 }
 return found;
}

test('sparse queries retain exact candidate ordering across rebuilds, all teams and dead or carried units',()=>{
 const units=Array.from({length:320},(_,index)=>({id:index+1,x:(index%32-16)*23.3,z:(Math.floor(index/32)-5)*17.7,team:index%32,hp:100})),spatial=new SpatialIndex(units);
 let seed=719;
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 for(let pass=0;pass<2;pass++){
  for(let sample=0;sample<180;sample++){
   const point={x:(random()-.5)*900,z:(random()-.5)*400},radius=4+random()*250,team=sample%3?sample%32:undefined,minimumId=sample%4?undefined:sample;
   assert.deepEqual(spatial.query(point,radius,team,minimumId),referenceQuery(spatial,point,radius,team,minimumId));
  }
  units[0].hp=0;units[31].embarkedIn=1;units[319].x=-390;units[319].team=0;spatial.rebuild(units);
 }
});

test('wide sparse searches visit occupied cells rather than thousands of empty map cells',()=>{
 const spatial=new SpatialIndex([{id:1,x:-200,z:100,team:0,hp:100},{id:2,x:200,z:-100,team:31,hp:100}]);
 let reads=0;const get=spatial.cells.get.bind(spatial.cells);spatial.cells.get=key=>{reads++;return get(key);};
 assert.deepEqual(spatial.query({x:0,z:0},300,0).map(entry=>entry.id),[2]);assert.equal(reads,2);
 spatial.rebuild([]);reads=0;assert.deepEqual(spatial.query({x:0,z:0},300),[]);assert.equal(reads,0);
});
