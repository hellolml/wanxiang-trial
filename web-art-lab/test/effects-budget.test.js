import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {BattleView} from '../src/units/battle-view.js';
import {statsFor} from '../src/rts/definitions.js';

const unit=(id,x=0,z=0)=>({id,kind:'tank',team:0,x,z,hp:statsFor({kind:'tank'}).hp,level:1,heading:0,queue:[],modules:[]});
const simulation=units=>({units,map:'field',time:0,fogEnabled:false,projectiles:[],firePatches:[],nodes:[],oil:[],wrecks:[]});
function camera(height=44){const c=new T.PerspectiveCamera(50,1.5,.1,5000);c.position.set(0,height,height);c.lookAt(0,0,0);return c;}
const shot=(source=1,x=0,muzzleSlot=0)=>({type:'shot',source,target:2,slot:muzzleSlot,muzzleSlot,fx:'shell',from:{x,y:1,z:0},to:{x:x+4,y:1,z:0}});

test('offscreen events allocate no detailed or strategic effects',()=>{
 const sim=simulation([unit(1,300)]),view=new BattleView(new T.Scene(),{strategic:true});view.reset(sim);view.update(sim,0,new Set(),camera());
 const result=view.eventBatch(Array.from({length:1000},(_,i)=>({...shot(1,300),type:i%2?'shot':'impact',x:300,z:0})));
 assert.equal(result.visible,0);assert.equal(view.fx.effects.length,0);assert.equal(view.strategicFX.events.length,0);assert.equal(view.fx.launchOffsets.size,0);view.dispose();
});

test('overview combat uses at most three persistent batches with no detailed projectile or flame meshes',()=>{
 const sim=simulation([unit(1),unit(2,4)]);sim.projectiles=Array.from({length:300},(_,i)=>({id:i,fx:i%2?'missile':'shell',x:i%30-15,y:1,z:Math.floor(i/30)-5,vx:12,vy:0,vz:2}));sim.firePatches=Array.from({length:100},(_,i)=>({id:i,x:i%10-5,z:Math.floor(i/10)-5,radius:2,remaining:2}));
 const view=new BattleView(new T.Scene(),{strategic:true});view.reset(sim);view.update(sim,0,new Set(),camera(800));const untouched=structuredClone(sim),buffers=view.strategicFX.lines.geometry.attributes.position.array;
 const result=view.eventBatch(Array.from({length:500},(_,i)=>({type:'impact',fx:i%2?'arc':'plasma',x:i%30-15,z:Math.floor(i/30)-8,blast:3})));
 assert.equal(result.visible,500);assert.equal(view.fx.effects.length,0);assert.equal(view.fx.projectiles.size,0);assert.equal(view.fx.patches.size,0);assert.equal(view.strategicFX.root.children.length,3);assert.ok(view.strategicFX.events.length<=128);assert.ok(view.strategicFX.counts.flares>0);assert.ok(view.strategicFX.counts.lines>0);assert.ok(view.strategicFX.counts.rings>0);
 view.eventBatch([shot()]);assert.equal(view.strategicFX.lines.geometry.attributes.position.array,buffers);assert.deepEqual(sim,untouched);view.dispose();
});

test('close combat keeps detailed weapons while excess effects use bounded batches',()=>{
 const sim=simulation([unit(1),unit(2,4)]);sim.projectiles=Array.from({length:40},(_,i)=>({id:i,fx:'missile',x:i%10-5,y:1,z:Math.floor(i/10),vx:12,vy:0,vz:2}));sim.firePatches=Array.from({length:12},(_,i)=>({id:i,x:i%6-3,z:Math.floor(i/6),radius:2,remaining:2}));
 const view=new BattleView(new T.Scene(),{strategic:true});view.reset(sim);view.update(sim,0,new Set([1]),camera());view.eventBatch(Array.from({length:80},(_,i)=>({type:'impact',fx:'arc',x:i%10-5,z:Math.floor(i/10)-4,blast:3})));
 assert.ok(view.actors.size>0);assert.ok(view.fx.effects.length>0);assert.ok(view.fx.effectDraws<=160);assert.equal(view.fx.projectiles.size,24);assert.equal(view.fx.patches.size,8);assert.ok(view.strategicFX.events.length>0);assert.equal(view.farProjectiles.length,16);
 view.update(sim,1,new Set([1]),camera());assert.equal(view.fx.effectDraws,0);view.dispose();
});

test('full models obey a geometry budget and all other units retain visible silhouettes',()=>{
 const sim=simulation(Array.from({length:60},(_,i)=>unit(i+1,i%10-5,Math.floor(i/10)-3))),view=new BattleView(new T.Scene(),{strategic:true});view.reset(sim);const c=camera();view.update(sim,0,new Set([1]),c);view.update(sim,0,new Set([1]),c);
 assert.ok(view.actors.has(1));assert.ok(view.actors.size<60);assert.ok(view.modelBudget.triangles<=view.modelBudget.triangleBudget);assert.ok(view.modelBudget.draws<=view.modelBudget.drawBudget);assert.equal(view.presentation.fullActors+view.presentation.strategicCount,60);view.dispose();
});

test('frame batching preserves separate barrels and impacts and returns only accepted audio events',()=>{
 const sim=simulation([unit(1),unit(2,4)]),view=new BattleView(new T.Scene());view.reset(sim);view.update(sim,0);const events=[shot(),shot(),shot(1,0,1),{type:'impact',fx:'shell',x:4,z:0},{type:'impact',fx:'shell',x:4,z:0}],result=view.eventBatch(events);
 assert.deepEqual({raw:result.raw,dispatched:result.dispatched,visible:result.visible,merged:result.merged},{raw:5,dispatched:4,visible:4,merged:1});assert.equal(result.acceptedEvents.length,4);assert.equal(result.acceptedEvents.filter(e=>e.type==='impact').length,2);
 sim.units.find=()=>{throw new Error('An impact without an entity must not scan all units');};assert.equal(view.event({type:'impact',fx:'shell',x:4,z:0}),true);view.dispose();
});

test('simulation deadlines are converted to presentation durations after pauses and resets',()=>{
 const sim=simulation([]);sim.time=1000;const view=new BattleView(new T.Scene());view.reset(sim);view.fx.time=20;view.event({type:'strategicWarning',x:0,z:0,radius:5,until:1003});assert.equal(view.fx.effects.at(-1).life,3);view.dispose();
});
