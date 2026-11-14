import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {NetworkPresentation} from '../src/units/network-presentation.js';
import {BattleView} from '../src/units/battle-view.js';
import {statsFor} from '../src/rts/definitions.js';

const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-6,`${actual} != ${expected}`);
const unit=(id,x=0)=>({id,kind:'tank',team:0,x,z:0,hp:statsFor({kind:'tank'}).hp,level:1,heading:0,shield:0,queue:[],buildRemaining:0,modules:[]});
const snapshot=(time,units,projectiles=[])=>({time,networkView:true,units,projectiles,map:'field',fogEnabled:false,firePatches:[],wrecks:[],nodes:[],oil:[]});

test('two network snapshots interpolate midpoint and endpoint without changing authority',()=>{
 const smoothing=new NetworkPresentation(),first=snapshot(0,[unit(1)]),second=snapshot(.2,[{...unit(1,4),heading:Math.PI/2}]);
 smoothing.update(first,first.units,[],0);const untouched=structuredClone(second);
 let visual=smoothing.update(second,second.units,[],.1);near(visual.units[0].x,2);near(visual.units[0].heading,Math.PI/4);assert.notEqual(visual.units[0],second.units[0]);
 visual=smoothing.update(second,second.units,[],.1);near(visual.units[0].x,4);near(visual.units[0].heading,Math.PI/2);assert.deepEqual(second,untouched);
 smoothing.update(second,second.units,[],2);near(visual.units[0].x,4);
});

test('new contacts and teleports snap, headings take the short turn, and hidden contacts are discarded',()=>{
 const smoothing=new NetworkPresentation(),first=snapshot(0,[{...unit(1),heading:Math.PI-.1}]);smoothing.update(first,first.units,[],0);
 const second=snapshot(.2,[{...unit(1,2),heading:-Math.PI+.1},unit(2,8)]),visual=smoothing.update(second,second.units,[],.1);near(visual.units[0].heading,Math.PI);near(visual.units[1].x,8);
 const third=snapshot(.4,[unit(1,100)]);near(smoothing.update(third,third.units,[],0).units[0].x,100);assert.equal(smoothing.units.has(2),false);
 smoothing.update(third,[],[],0);assert.equal(smoothing.units.size,0);near(smoothing.update(third,third.units,[],0).units[0].x,100);
 const local={...third,networkView:false};assert.equal(smoothing.update(local,local.units,[],0).units,local.units);assert.equal(smoothing.units.size,0);
});

test('network models, selection UI, strategic LOD, projectile trails and muzzle effects share presentation coordinates',()=>{
 const first=snapshot(0,[unit(1),unit(2,2)],[{id:7,fx:'shell',x:0,y:1,z:3,vx:20,vy:0,vz:0,age:1}]);
 const view=new BattleView(new T.Scene(),{localTeam:0,strategic:true,maxActors:1}),camera=new T.PerspectiveCamera(50,1.5,.1,500);camera.position.set(0,44,45);camera.lookAt(0,0,0);
 view.reset(first);view.update(first,0,new Set([1]),camera);
 const second=snapshot(.2,[unit(1,2),unit(2,4)],[{...first.projectiles[0],x:4,y:3,z:5}]),authority=structuredClone(second);view.update(second,.1,new Set([1]),camera);
 const actor=view.actors.get(1),matrix=new T.Matrix4(),position=new T.Vector3();near(actor.model.root.position.x,1);near(actor.ring.position.x,1);near(actor.health.position.x,1);
 view.lod.batches.get('tank:1').mesh.getMatrixAt(0,matrix);position.setFromMatrixPosition(matrix);near(position.x,3);
 const projectile=view.fx.projectiles.get(7);near(projectile.root.position.x,2);near(projectile.root.position.y,2);near(projectile.root.position.z,4);near(projectile.history.at(-1).x,2);
 let shotFrom;view.fx.event=(event,from)=>{shotFrom=from.clone();};view.event({type:'shot',source:1,target:2,fx:'shell',from:{x:2,z:0},to:{x:4,z:0}});near(actor.model.root.position.x,1);actor.model.root.updateMatrixWorld(true);actor.model.muzzles[0].getWorldPosition(position);near(shotFrom.x,position.x);near(shotFrom.z,position.z);
 view.update(second,.1,new Set([1]),camera);near(actor.model.root.position.x,2);near(projectile.root.position.x,4);assert.deepEqual(second,authority);view.dispose();
});

test('network deaths, cargo boarding, projectile removal and new fog hide immediately during interpolation',()=>{
 const first=snapshot(0,[unit(1),unit(2,2),{...unit(3,4),team:1}],[{id:7,fx:'shell',x:0,y:1,z:0}]);first.fogEnabled=true;first.visibility={0:new Set([1,2,3])};first.visibilityCells={0:{'0,0':true,'1,0':true}};
 const view=new BattleView(new T.Scene(),{localTeam:0});view.reset(first);view.update(first,0);assert.equal(view.actors.size,3);assert.equal(view.fx.projectiles.size,1);
 const second={...first,time:.2,units:first.units.map(u=>({...u,x:u.x+2})),projectiles:[]};second.units[0].hp=0;second.units[1].embarkedIn=10;second.visibility={0:new Set([2])};second.visibilityCells={0:{}};view.receiveSnapshot(second);
 assert.equal(view.event({type:'impact',x:4,z:0,fx:'shell'}),false);view.update(second,0);assert.equal(view.actors.size,0);assert.equal(view.fx.projectiles.size,0);assert.equal(view.networkPresentation.units.size,0);view.dispose();
});

test('worker interpolation follows actual packet cadence when simulation time advances more slowly',()=>{
 const smoothing=new NetworkPresentation(),first=snapshot(0,[unit(1)]);smoothing.update(first,first.units,[],0);
 smoothing.update(first,first.units,[],.05);smoothing.update(first,first.units,[],.05);
 const next=snapshot(.05,[unit(1,1)]),authority=structuredClone(next);smoothing.update(next,next.units,[],0);
 near(smoothing.update(next,next.units,[],.05).units[0].x,.5);
 near(smoothing.update(next,next.units,[],.05).units[0].x,1);assert.deepEqual(next,authority);
});

test('same-time control snapshots do not erase the measured interval between advancing packets',()=>{
 const smoothing=new NetworkPresentation(),first=snapshot(0,[unit(1)]);smoothing.update(first,first.units,[],0);
 smoothing.update(first,first.units,[],.1);const control=snapshot(0,[unit(1)]);smoothing.update(control,control.units,[],0);smoothing.update(control,control.units,[],.1);
 const next=snapshot(.05,[unit(1,2)]);smoothing.update(next,next.units,[],0);near(smoothing.update(next,next.units,[],.1).units[0].x,1);
});
