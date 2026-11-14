import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {BattleView} from '../src/units/battle-view.js';
import {statsFor} from '../src/rts/definitions.js';
const unit=(id,kind='tank',team=0,x=0,z=0)=>({id,kind,team,x,z,hp:statsFor({kind}).hp,level:1,heading:0,shield:0,queue:[],buildRemaining:0,modules:[]});
const simulation=units=>({units,map:'frontier',world:{minX:-39,maxX:39,minZ:-25,maxZ:26,coastZ:-11.5},oil:[{id:0,x:-20,z:17}],nodes:[{id:'crystal',x:-10,z:10,amount:200,initialAmount:200}],time:0,fogEnabled:false,projectiles:[],firePatches:[],wrecks:[]});
function camera(x=0,height=44){const c=new T.PerspectiveCamera(50,1.5,.1,5000);c.position.set(x,height,45);c.lookAt(x,0,0);c.updateMatrixWorld();return c;}

test('local visibility hides enemies and carried units and rejects their unseen effects',()=>{
 const ally=unit(1),seen=unit(2,'tank',1,4),hidden=unit(3,'tank',1,30),cargo=unit(4);cargo.embarkedIn=1;const sim=simulation([ally,seen,hidden,cargo]);sim.fogEnabled=true;sim.visibility={0:new Set([1,2])};sim.visibilityCells={0:{'0,0':true,'1,0':true}};sim.explored={0:{'0,0':true,'1,0':true}};
 const view=new BattleView(new T.Scene(),{localTeam:0});view.reset(sim);view.update(sim,.1,new Set(),camera());assert.deepEqual([...view.actors.keys()],[1,2]);assert.equal(view.event({type:'impact',x:30,z:0,fx:'shell'}),false);assert.equal(view.fx.effects.length,0);assert.equal(view.event({type:'impact',x:0,z:0,fx:'shell'}),true);assert.equal(view.fx.effects.length,1);
 sim.projectiles=[{id:1,fx:'shell',x:30,y:1,z:0},{id:2,fx:'shell',x:1,y:1,z:0}];view.update(sim,.1,new Set(),camera());assert.deepEqual([...view.fx.projectiles.keys()],[2]);assert.ok(view.fog.material.map.image.data.some((v,i)=>i%4===3&&v===249));
 sim.visibility[0].delete(2);view.update(sim,.1,new Set(),camera());assert.equal(view.actors.has(2),false);view.dispose();
});

test('strategic mode caps detailed models and preserves all other visible entities as instanced silhouettes',()=>{
 const units=Array.from({length:1920},(_,i)=>unit(i+1,'tank',i%32,(i%96-48)*1.7,Math.floor(i/96)*1.5-12)),sim=simulation(units);sim.world={...sim.world,minX:-704,maxX:704};const view=new BattleView(new T.Scene(),{localTeam:0,strategic:true,maxActors:8});view.reset(sim);assert.equal(view.actors.size,0);const c=camera();view.update(sim,.016,new Set(units.filter(u=>u.team===0).map(u=>u.id)),c);
 assert.ok(view.actors.size<=8);assert.equal(view.presentation.fullActors+view.presentation.strategicCount,1920);assert.equal([...view.lod.batches.values()].reduce((n,b)=>n+b.mesh.count,0),view.presentation.strategicCount);assert.ok(view.lod.batches.size<=2,'one tactical and one overview batch per platform');assert.ok(view.presentation.tacticalActors>16,'overflow actors keep their actual platform geometry');assert.ok(view.presentation.tacticalTriangles<=900000);
 c.position.set(0,1200,700);c.lookAt(0,0,0);view.update(sim,.016,new Set(),c);assert.equal(view.actors.size,0);assert.equal(view.presentation.strategicCount,1920);assert.equal(view.presentation.tacticalActors,0);assert.equal([...view.lod.batches.values()].filter(b=>b.mesh.visible).length,1,'overview remains one draw for a homogeneous army');view.dispose();
});

test('reset rebuilds coast and oil pads for a new 32-player world and releases the prior terrain',()=>{
 const view=new BattleView(new T.Scene()),small=simulation([]);view.reset(small);const old=view.frontier;let disposed=false;old.children.find(o=>o.isMesh).geometry.addEventListener('dispose',()=>disposed=true);
 const large=simulation([]);large.world={minX:-704,maxX:704,minZ:-25,maxZ:26,coastZ:-11.5};large.oil=[{id:1,x:-600,z:17},{id:2,x:600,z:17}];view.reset(large);assert.equal(old.parent,null);assert.equal(disposed,true);assert.equal(view.oilPads.length,2);const bounds=new T.Box3().setFromObject(view.frontier);assert.ok(bounds.min.x<=-704);assert.ok(bounds.max.x>=704);assert.deepEqual(view.oilPads.map(p=>p.position.x),[-600,600]);view.dispose();
});

test('crystal deposits deplete, recoverable wrecks appear, and finite shield visuals end with their pool',()=>{
 const shield=unit(1,'shield_generator');shield.shieldPool=350;const sim=simulation([shield]),view=new BattleView(new T.Scene());view.reset(sim);view.update(sim,.1,new Set(),camera());assert.equal(view.shields.get(1).userData.poolRatio,.5);const entry=view.crystals.get('crystal');assert.equal(entry.root.userData.ore.visible,true);
 sim.nodes[0].amount=0;sim.wrecks=[{id:'wreck-1',x:2,z:2,kind:'tank',amount:60}];shield.shieldPool=0;view.update(sim,.1,new Set(),camera());assert.equal(entry.root.userData.ore.visible,false);assert.equal(view.wreckMesh.count,1);assert.equal(view.shields.size,0);sim.wrecks=[];view.update(sim,.1,new Set(),camera());assert.equal(view.wreckMesh.count,0);view.dispose();
});

test('module installation adds real components without replacing selection UI and pooled profiles stay isolated',()=>{
 const tank=unit(1),sim=simulation([tank]),view=new BattleView(new T.Scene());view.reset(sim);view.update(sim,.1,new Set([1]),camera());const actor=view.actors.get(1),health=actor.health,ring=actor.ring,base=actor.model;tank.modules=['heat_armor','radar'];view.update(sim,.1,new Set([1]),camera());assert.notEqual(actor.model,base);assert.ok(actor.model.root.getObjectByName('Module_heat_armor'));assert.ok(actor.model.root.getObjectByName('Module_radar'));assert.equal(actor.health,health);assert.equal(actor.ring,ring);
 tank.modules=[];view.update(sim,.1,new Set([1]),camera());assert.equal(actor.model,base);assert.equal(actor.model.root.getObjectByName('InstalledModules'),undefined);view.dispose();
});

test('offscreen fire does not allocate full models beyond the strategic budget',()=>{
 const source=unit(1,'tank',0,160),sim=simulation([source]),view=new BattleView(new T.Scene(),{localTeam:0,strategic:true,maxActors:2});view.reset(sim);view.update(sim,.1,new Set(),camera());assert.equal(view.actors.size,0);view.event({type:'shot',source:1,from:{x:160,z:0},to:{x:170,z:0},fx:'shell'});assert.equal(view.actors.size,0);view.dispose();
});

test('sonar detection displays submerged impacts and torpedoes outside ordinary ground vision',()=>{
 const sonar=unit(1,'sonar_boat');sonar.level=3;const sub=unit(2,'submarine',1,30,0),sim=simulation([sonar,sub]);sim.fogEnabled=true;sim.visibility={0:new Set([1,2])};sim.visibilityCells={0:{'0,0':true}};sim.explored={0:{'0,0':true}};sim.projectiles=[{id:1,fx:'torpedo',x:30,y:0,z:0}];const view=new BattleView(new T.Scene(),{localTeam:0});view.reset(sim);view.update(sim,.1,new Set(),camera());assert.equal(view.fx.projectiles.size,1);assert.equal(view.event({type:'impact',fx:'torpedo',x:30,z:0}),true);
 sonar.empUntil=5;sim.visibility[0].delete(2);view.update(sim,.1,new Set(),camera());assert.equal(view.fx.projectiles.size,0);assert.equal(view.event({type:'impact',fx:'torpedo',x:30,z:0}),false);view.dispose();
});

test('four construction phases use foundation, framework, equipment and commissioning geometry',()=>{
 const building=unit(1,'factory'),d=statsFor(building),sim=simulation([building]),view=new BattleView(new T.Scene());building.buildRemaining=d.buildTime*.95;view.reset(sim);const actor=view.actors.get(1),states=[];
 for(const progress of [.1,.4,.7,.93]){building.buildRemaining=d.buildTime*(1-progress);view.update(sim,.1,new Set(),camera());const c=actor.construction;states.push(c.root.userData.phase);assert.equal(c.frame.visible,progress>=.25&&progress<.85);assert.equal(c.equipment.visible,progress>=.55&&progress<.85);assert.equal(c.startup.visible,progress>=.85);assert.equal(actor.model.root.visible,progress>=.55);if(progress>=.55)assert.equal(actor.model.root.scale.y,1);}
 assert.deepEqual(states,['foundation','framework','equipment','commissioning']);const root=actor.construction.root;building.buildRemaining=0;view.update(sim,.1,new Set(),camera());assert.equal(actor.construction,null);assert.equal(root.parent,null);assert.equal(actor.model.root.visible,true);view.dispose();
});

test('independent weapon mounts retain distinct headings and recoil only their own barrel',()=>{
 const tank=unit(1,'heavy_tank');tank.weaponState=[{heading:.8,cooldown:1},{heading:-.6,cooldown:.4}];const sim=simulation([tank]),view=new BattleView(new T.Scene());view.reset(sim);view.update(sim,0,new Set(),camera());const actor=view.actors.get(1),mounts=actor.model.battleMounts;assert.equal(mounts.length,2);assert.equal(mounts[0].yaw.rotation.y,.8);assert.equal(mounts[1].yaw.rotation.y,-.6);actor.slotRecoils[1]=1;view.poseActor(actor,tank);assert.equal(mounts[0].recoil.position.z,mounts[0].baseZ);assert.equal(mounts[1].recoil.position.z,mounts[1].baseZ-.17);view.dispose();
});
