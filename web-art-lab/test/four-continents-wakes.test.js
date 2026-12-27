import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {FourContinentsWakes} from '../src/rts/four-continents-wakes.js';
import {BattleView} from '../src/units/battle-view.js';
import {BaseBattle} from '../src/rts/base-battle.js';

const ship = (kind='patrol') => ({kind,id:1,hp:100,x:0,z:0,heading:0});
const create = () => new FourContinentsWakes(new T.Group());
function sail(w,u,dx,dz,steps,options) {
 for(let i=0;i<steps;i++) {
  u.x+=dx;
  u.z+=dz;
  w.update([u],.05,options);
 }
}

test('foam follows displacement, retains old headings through turns and dissipates at rest',()=>{
 const w=create(),u=ship();
 u.moving=true;
 sail(w,u,0,0,10);
 assert.equal(w.mesh.visible,false);
 sail(w,u,.28,0,20);
 const {geometry}=w.mesh;
 const {originDir,sizeGain}=geometry.attributes;
 assert.equal(originDir.getZ(0),1);
 assert.equal(originDir.getW(0),0);
 assert.equal(sizeGain.getW(0),0);
 assert.ok(Array.from({length:geometry.instanceCount},(_,i)=>sizeGain.getW(i)).includes(2));
 sail(w,u,0,-.28,10);
 assert.equal(originDir.getZ(0),0);
 assert.equal(originDir.getW(0),-1);
 assert.ok(w.tracks.get(1).samples.some(p=>p.fx===1));
 const energy=sizeGain.getZ(0);
 sail(w,u,0,0,8);
 assert.ok(w.mesh.visible && sizeGain.getZ(0)<energy);
 sail(w,u,0,0,51);
 assert.equal(w.mesh.visible,false);
 assert.equal(geometry.instanceCount,0);
});

test('waterline dimensions, speed and camera distance control foam size and density',()=>{
 function run(kind,step,height=25) {
  const w=create();
  sail(w,ship(kind),step,0,30,{height});
  const {attributes,instanceCount}=w.mesh.geometry;
  return [attributes.sizeGain.getX(0),attributes.sizeGain.getY(0),attributes.sizeGain.getZ(0),instanceCount];
 }
 const fast=run('patrol',.3), slow=run('patrol',.065), large=run('carrier',.10);
 assert.ok(fast[2]>slow[2] && fast[3]>slow[3]);
 assert.ok(large[0]>fast[0] && large[1]>fast[1]);
 assert.ok(run('patrol',.3,100)[3]<fast[3]);
 assert.equal(run('patrol',.3,250)[3],0);
 assert.equal(run('submarine',.2)[3],0);
 assert.equal(run('tank',.2)[3],0);
});

test('side foam fades continuously across the former camera cutoff',()=>{
 const w=create(),u=ship('frigate');
 sail(w,u,.2,0,48);
 const energy=height=>{
  w.update([u],0,{height});
  const {attributes,instanceCount}=w.mesh.geometry;
  const a=attributes.sizeGain;
  let sum=0;
  for(let i=0;i<instanceCount;i++)if(a.getW(i)===2)sum+=a.getZ(i);
  return sum;
 };
 const start=energy(60),before=energy(86.99),after=energy(87.01);
 assert.ok(start>before && before>after && after>0);
 assert.ok((before-after)/start<.002);
 assert.equal(energy(104),0);
 assert.equal(energy(60),start);
});

test('foam saturation never drops water contact for later ships',()=>{
 const w=create();
 const fleet=Array.from({length:100},(_,id)=>({...ship(),id}));
 for(let i=0;i<80;i++){
  for(const u of fleet)u.x+=.32;
  w.update(fleet,.05);
 }
 assert.ok(w.mesh.geometry.instanceCount>3800);
 assert.equal(w.tracks.size,fleet.length);
 assert.equal(w.tracks.get(99).x,fleet[99].x);
});

test('no wake persists through hidden contacts, offscreen gaps, landing or teleport',()=>{
 const w=create(),u=ship('amphibious_builder');
 const world={terrain:[1],rows:1,cols:1,cellSize:100,minX:-50,minZ:-50};
 sail(w,u,.2,0,20,{world});
 assert.ok(w.mesh.visible);
 w.update([u],.05,{world,inSight:point=>point.x>3.9});
 assert.equal(w.mesh.visible,false,'do not draw a stamp spanning a hidden cell');
 w.update([], .05,{world});
 assert.equal(w.tracks.size,0);
 assert.equal(w.mesh.visible,false);
 sail(w,u,.2,0,15,{world});
 assert.ok(w.mesh.visible);
 u.x+=20;
 w.update([u],.05,{world});
 assert.equal(w.mesh.visible,false);
 w.update([u],.05,{world,onScreen:()=>false});
 assert.equal(w.tracks.size,0);
 world.terrain[0]=0;
 sail(w,u,.2,0,12,{world});
 assert.equal(w.tracks.size,0);
});

test('moored ships do not exhaust the foam budget and unseen contacts leave no tracks',()=>{
 const w=create();
 const fleet=Array.from({length:50},(_,id)=>({...ship(),id}));
 const moving=fleet.at(-1);
 w.update(fleet,.05);
 moving.x+=.3;
 w.update(fleet,.05);
 assert.equal(w.mesh.visible,true);
 assert.equal(w.mesh.geometry.instanceCount,1);
 w.update(fleet,.05,{inSight:point=>point.x<=0});
 assert.equal(w.tracks.has(moving.id),false);
 assert.equal(w.mesh.visible,false);
 w.update(fleet,.05);
 assert.equal(w.mesh.visible,false);
});

test('battle view batches surface ships on Four Continents and releases the batch at reset',()=>{
 const sim=new BaseBattle({mapId:'four-continents',fogEnabled:false});
 const u=sim.spawn('frigate',0,{x:-10,z:-40});
 const view=new BattleView(new T.Scene(),{localTeam:0,strategic:true,maxActors:0});
 view.reset(sim);
 const mesh=view.wakes.mesh;
 view.update(sim,.05);
 for(let i=0;i<10;i++) {
  sim.move(u,{x:20,z:-40},.05);
  view.update(sim,.05);
 }
 assert.ok(mesh.visible);
 assert.equal(mesh.renderOrder,1);
 assert.equal(mesh.material.depthWrite,false);
 assert.ok(mesh.geometry.isInstancedBufferGeometry);
 view.reset(new BaseBattle({mapId:'jade-plains',fogEnabled:false}));
 assert.equal(view.wakes,null);
 assert.equal(mesh.parent,null);
 view.dispose();
});
