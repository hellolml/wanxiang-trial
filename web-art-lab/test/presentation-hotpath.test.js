import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import * as T from 'three';
import {NetworkPresentation} from '../src/units/network-presentation.js';
import {BattleView} from '../src/units/battle-view.js';
import {WeaponEffects} from '../src/units/weapon-effects.js';
import {pruneSelection} from '../src/rts/selection-pruning.js';

const unit=(id,x=0)=>({id,kind:'tank',team:0,x,z:0,hp:300,level:1,heading:0,modules:[]});
const snapshot=(time,units,projectiles=[])=>({time,networkView:true,units,projectiles,map:'field',fogEnabled:false,firePatches:[],wrecks:[],nodes:[],oil:[]});
const projectile=(id,x=0)=>({id,fx:'missile',x,y:1,z:0,vx:10,vy:0,vz:0,age:.1});

test('the controller gives presentation actual elapsed frame time instead of the simulation-style 50ms clamp',()=>{
 const source=readFileSync(new URL('../src/rts/controller.js',import.meta.url),'utf8'),method=source.slice(source.indexOf('update(dt,elapsed=dt,diagnostics=null){'),source.lastIndexOf('}};')+1),received=[];
 const context={disposed:false,sim:{units:[]},running:false,panKeys:new Set(),selected:new Set(),pruneSelection,own:()=>true,battle:{update:(_sim,delta)=>received.push(delta)},pendingEvents:[],getSelected:()=>null,blueprint:null,rangeRing:{visible:false},uiTimer:0,render(){},clampRTSCamera(){},world:()=>({}),camera:{},controls:{}};
 const update=vm.runInNewContext(`({${method}}).update`,context);update(.05,.12);update(.05,10);update(.05,NaN);assert.deepEqual(received,[.12,.3,.05]);
});

test('presentation phase hooks preserve authority and cover model, terrain and effect work in order',()=>{
 const sim=snapshot(0,[unit(1)]),view=new BattleView(new T.Scene(),{strategic:true,maxActors:1}),marks=[],camera=new T.PerspectiveCamera(50,1.5,.1,1000);camera.position.set(0,44,44);camera.lookAt(0,0,0);view.reset(sim);const authority=structuredClone(sim);
 try{view.update(sim,.03,new Set([1]),camera,{markPhase:name=>marks.push(name)});assert.deepEqual(marks,['visibilityMs','modelMs','lodMs','fogMs','resourcesMs','effectsMs','prewarmMs']);assert.deepEqual(sim,authority);assert.equal(view.actors.size,1);}finally{view.dispose();}
});

test('presentation reuses contact objects while applying and removing snapshot state',()=>{
 const presentation=new NetworkPresentation(),first=snapshot(0,[{...unit(1),empUntil:3},unit(2)]);
 const original=presentation.update(first,first.units,[],0).units[0];
 const next=snapshot(.2,[{...unit(1,4),hp:150}]),authority=structuredClone(next);
 const midpoint=presentation.update(next,next.units,[],.1).units[0];
 assert.equal(midpoint,original);assert.equal(presentation.unitViews.get(1),original);assert.equal(midpoint.x,2);assert.equal(midpoint.hp,150);assert.equal('empUntil' in midpoint,false);assert.equal(presentation.unitViews.has(2),false);
 // A new stationary packet must not restart an unfinished movement blend.
 const repeated=snapshot(.3,[{...next.units[0]}]);presentation.update(repeated,repeated.units,[],.1);
 assert.equal(original.x,4);assert.deepEqual(next,authority);assert.equal(next.units[0].x,4);
 presentation.reset();assert.equal(presentation.unitViews.size,0);
});

test('empty event frames do not rescan projectiles or rebuild strategic effect buffers',()=>{
 const sim=snapshot(0,[unit(1)],[projectile(7)]),view=new BattleView(new T.Scene(),{strategic:true,maxActors:0});view.reset(sim);view.update(sim,0);
 const authoritativeIndex=view.byId;let projectileUpdates=0,strategicUpdates=0;
 const updateProjectiles=view.fx.updateProjectiles.bind(view.fx),updateStrategic=view.strategicFX.update.bind(view.strategicFX);
 view.fx.updateProjectiles=(...args)=>{projectileUpdates++;return updateProjectiles(...args);};view.strategicFX.update=(...args)=>{strategicUpdates++;return updateStrategic(...args);};
 assert.deepEqual(view.eventBatch([]),{raw:0,dispatched:0,visible:0,merged:0,acceptedEvents:[]});assert.equal(projectileUpdates,0);assert.equal(strategicUpdates,0);
 view.receiveSnapshot(sim);assert.equal(view.byId,authoritativeIndex);assert.equal(view.byId.get(1),sim.units[0]);
 const next=snapshot(.1,[unit(1,2)]);view.receiveSnapshot(next);assert.equal(view.byId,authoritativeIndex);assert.equal(view.byId.get(1),next.units[0]);view.dispose();
});

test('detailed projectile reuse preserves its shape, clears old trails, and releases pooled resources',()=>{
 const fx=new WeaponEffects(new T.Scene(),{poolProjectiles:true});fx.update({projectiles:[projectile(1)]},.02);
 const first=fx.projectiles.get(1),box=new T.Box3().setFromObject(first.root),geometries=new Set();first.root.traverse(o=>{if(o.geometry)geometries.add(o.geometry);});
 fx.update({projectiles:[projectile(1,1)]},.02);assert.equal(first.history.length,2);
 fx.update({projectiles:[projectile(2,8)]},.02);const replacement=fx.projectiles.get(2);
 assert.equal(replacement,first);assert.equal(fx.projectiles.has(1),false);assert.equal(replacement.root.position.x,8);assert.equal(replacement.history.length,1);assert.equal(replacement.history[0].x,8);assert.equal(fx.counters.created,1);assert.equal(fx.counters.reused,1);
 const size=new T.Box3().setFromObject(replacement.root).getSize(new T.Vector3()),oldSize=box.getSize(new T.Vector3());assert.ok(Math.abs(size.y-oldSize.y)<1e-6);assert.ok(Math.abs(size.z-oldSize.z)<1e-6);
 assert.ok(replacement.exhaust.parent);assert.equal(replacement.root.children.filter(o=>o.isMesh).length,4);assert.ok(replacement.exhaust.scale.x!==1);
 let disposed=0;for(const geometry of geometries)geometry.addEventListener('dispose',()=>disposed++);
 fx.update({projectiles:[]},.02);assert.equal(fx.pooledProjectiles,1);assert.equal(disposed,0);assert.equal(first.root.parent,null);assert.equal(first.trail.parent,null);fx.clear();assert.equal(disposed,geometries.size);assert.equal(fx.pooledProjectiles,0);
});

test('retired projectile pool remains bounded after a large effect burst',()=>{
 const fx=new WeaponEffects(new T.Scene(),{poolProjectiles:true});fx.update({projectiles:Array.from({length:60},(_,id)=>projectile(id,id))},0);fx.update({projectiles:[]},0);
 assert.equal(fx.projectiles.size,0);assert.equal(fx.pooledProjectiles,48);assert.equal(fx.root.children.length,0);fx.clear();assert.equal(fx.projectilePool.size,0);
});
