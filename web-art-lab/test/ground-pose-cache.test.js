import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createMapWorld} from '../src/rts/maps.js';
import {groundPose,cachedGroundPose} from '../src/units/ground-pose.js';
import {BattleView} from '../src/units/battle-view.js';

const contact=()=>({minY:-.31,left:-.7,right:.7,back:-1.1,front:1.1});
const poseValues=pose=>({y:pose.y,quaternion:pose.quaternion.toArray(),heights:Array.from(pose.heights)});

test('stationary detailed grounding reuses exact poses while skipping repeated surface queries',()=>{
 const source=createMapWorld('jade-valley',2),terrain=source.terrain;let reads=0;Object.defineProperty(source,'terrain',{get(){reads++;return terrain;},configurable:true});
 const unit={x:-23,z:0,heading:Math.PI/2},shape=contact(),pose=cachedGroundPose(source,unit,shape,.6),expected=poseValues(groundPose(source,unit,shape,.6));assert.deepEqual(poseValues(pose),expected);
 reads=0;for(let frame=0;frame<100;frame++)assert.equal(cachedGroundPose(source,{...unit,hp:frame},shape,.6,'frontier',pose),pose);assert.equal(reads,100);
 reads=0;for(let frame=0;frame<100;frame++)groundPose(source,unit,shape,.6);assert.ok(reads>1000);assert.deepEqual(poseValues(pose),expected);
});

test('ground cache invalidates on motion, direction, contact, scale, map, world and terrain revisions',()=>{
 let world=createMapWorld('jade-valley',2),map='frontier',size=.6;const unit={x:-23,z:0,heading:0},shape=contact();let pose=cachedGroundPose(world,unit,shape,size,map);
 const mutations=[()=>unit.x+=.17,()=>unit.z+=.2,()=>unit.heading=.7,()=>shape.minY-=.1,()=>shape.left-=.2,()=>shape.front+=.3,()=>size=.9,()=>map='field',()=>map='harbor',()=>map='frontier',()=>world.topologyVersion++,()=>world.layoutRevision--,()=>world.terrain=[...world.terrain],()=>world=createMapWorld('river-crossing',2)];
 for(const mutate of mutations){mutate();pose=cachedGroundPose(world,unit,shape,size,map,pose);assert.deepEqual(poseValues(pose),poseValues(groundPose(world,unit,shape,size,map)));assert.equal(pose.surfaceCache.world,world);assert.equal(pose.surfaceCache.version,world.topologyVersion);}
});

test('actual detailed models keep independent cached poses through movement and model replacement',()=>{
 const first={id:1,kind:'tank',level:1,team:0,x:-23,z:0,heading:Math.PI/2,hp:500,modules:[],buildRemaining:0,queue:[]},second={...first,id:2,x:-26},world=createMapWorld('jade-valley',2),sim={units:[first,second],world,map:'frontier',time:0,fogEnabled:false,nodes:[],oil:[],wrecks:[],projectiles:[],firePatches:[]},view=new BattleView(new T.Scene());
 view.reset(sim);
 try{
  view.update(sim,.03);const initial=view.actors.get(1).groundPose,other=view.actors.get(2).groundPose;assert.notEqual(initial,other);
  first.x+=.3;first.moving=true;view.update(sim,.03);assert.equal(view.actors.get(1).groundPose,initial);assert.equal(initial.surfaceCache.x,first.x);assert.equal(other.surfaceCache.x,second.x);
  first.level=3;view.update(sim,.03);assert.equal(initial.surfaceCache.size,view.actors.get(1).model.root.scale.x);
  const actor=view.actors.get(1),reference=groundPose(world,first,actor.model.root.userData.groundContact,actor.model.root.scale.x);assert.deepEqual(poseValues(actor.groundPose),poseValues(reference));
 }finally{view.dispose();}
});
