import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createMapWorld,terrainAt} from '../src/rts/maps.js';
import {makeFrontier} from '../src/rts/terrain.js';
import {terrainElevation} from '../src/rts/terrain-elevation.js';
import {unitSurfaceHeight,terrainMeshElevation} from '../src/rts/unit-surface.js';
import {UNITS} from '../src/units/catalog.js';
import {statsFor} from '../src/rts/definitions.js';
import {BattleView} from '../src/units/battle-view.js';
import {makeUnitModel,disposeModel} from '../src/units/models.js';
import {makeTacticalGeometry} from '../src/units/tactical-model.js';
import {battleModelScale} from '../src/units/model-scale.js';
import {measureGroundContact,groundPose,usesGroundContact} from '../src/units/ground-pose.js';
import {LocomotionClock,poseLocomotion} from '../src/units/locomotion.js';
import {StrategicView} from '../src/rts/strategic-view.js';

const unit=(kind,id=1,level=1)=>({kind,id,level,team:0,x:0,z:12,heading:0,hp:statsFor({kind,level}).hp,moving:false,modules:[],queue:[],buildRemaining:0});
const sim=units=>({units,time:0,map:'frontier',world:{minX:-39,maxX:39,minZ:-25,maxZ:26,coastZ:-11.5},oil:[],nodes:[],wrecks:[],projectiles:[],firePatches:[],fogEnabled:false});

test('ground contact samples the visible triangulated meadow rather than the higher logical elevation',()=>{
 const world=createMapWorld('jade-valley',2),root=makeFrontier(world),land=root.getObjectByName('PlayableLand');root.updateMatrixWorld(true);
 let checked=0;
 for(let x=-150.3;x<151;x+=30.7)for(let z=-95.7;z<96;z+=27.3){
  const point={x,z};if(terrainAt(world,point)!=='land')continue;
  const hit=new T.Raycaster(new T.Vector3(x,10,z),new T.Vector3(0,-1,0)).intersectObject(land)[0];if(!hit)continue;
  assert.ok(Math.abs(hit.point.y-(terrainMeshElevation(world,point)-.08))<1e-5);
  if(Math.abs(unitSurfaceHeight(world,point)-hit.point.y)<1e-5){assert.ok(terrainElevation(world,point)-hit.point.y>.06,'the old logical-height placement leaves a visible gap');checked++;}
 }
 assert.ok(checked>=10);disposeModel(root);
});

test('all ground platforms and upgrades place actual tyres, tracks or soles on the same visible surface',()=>{
 const units=UNITS.filter(usesGroundContact).map((definition,index)=>unit(definition.id,index+1)),simulation=sim(units),view=new BattleView(new T.Scene()),lod=new StrategicView(new T.Group());view.reset(simulation);
 for(const level of[1,2,3]){
  for(const current of units){current.level=level;current.moving=true;current.x+=.17;}simulation.time+=.1;view.update(simulation,.1);
  for(const current of units){const model=view.actors.get(current.id).model;model.root.updateMatrixWorld(true);const minimum=new T.Box3().setFromObject(model.root,true).min.y;
   assert.ok(Math.abs(minimum-unitSurfaceHeight(simulation.world,current)+.003)<.015,`${current.kind} Mk${level}: contact ${minimum}`);
  }
  for(let warm=0;warm<Math.ceil(units.length/2);warm++)lod.update(units);
  for(const current of units){const batch=lod.batches.get(`${current.kind}:${level}`);assert.ok(batch?.mesh,`${current.kind} Mk${level}: tactical profile built`);const matrix=new T.Matrix4();batch.mesh.getMatrixAt(0,matrix);const minimum=batch.mesh.geometry.boundingBox.clone().applyMatrix4(matrix).min.y;assert.ok(Math.abs(minimum-unitSurfaceHeight(simulation.world,current)+.003)<.015,`${current.kind} Mk${level}: tactical ground contact`);}
 }
 view.dispose();lod.clear();
});

test('close and tactical platforms follow a real bridge approach without a height jump on LOD changes',()=>{
 const world=createMapWorld('jade-valley',2),current=unit('tank');Object.assign(current,{x:-23,z:0,heading:Math.PI/2});
 const simulation={...sim([current]),world},view=new BattleView(new T.Scene()),lod=new StrategicView(new T.Group());view.reset(simulation);view.update(simulation,0);
 const model=view.actors.get(1).model,contact=model.root.userData.groundContact,size=battleModelScale('tank');model.root.updateMatrixWorld(true);
 assert.ok(model.root.quaternion.angleTo(new T.Quaternion().setFromAxisAngle(T.Object3D.DEFAULT_UP,current.heading))>.15);
 let minimumGap=Infinity,maximumGap=-Infinity;
 for(const x of[contact.left,contact.right])for(const z of[contact.back,contact.front]){
  const point=new T.Vector3(x,contact.minY,z).applyMatrix4(model.root.matrixWorld),gap=point.y-unitSurfaceHeight(world,point);minimumGap=Math.min(minimumGap,gap);maximumGap=Math.max(maximumGap,gap);
 }
 assert.ok(minimumGap>-.004&&minimumGap<.004);assert.ok(maximumGap<.10);
 lod.update([current],0,{world,cameraHeight:60});const batch=lod.batches.get('tank:1'),matrix=new T.Matrix4();batch.mesh.getMatrixAt(0,matrix);
 const position=new T.Vector3(),rotation=new T.Quaternion(),scale=new T.Vector3();matrix.decompose(position,rotation,scale);
 assert.ok(Math.abs(position.y-model.root.position.y)<.015);assert.ok(rotation.angleTo(model.root.quaternion)<.015);assert.ok(Math.abs(scale.y-size)<1e-6);
 lod.update([current],0,{world,cameraHeight:500});const overview=lod.batches.get('tank:1:overview');overview.mesh.getMatrixAt(0,matrix);assert.ok(matrix.elements.every(Number.isFinite));
 view.dispose();lod.clear();
});

test('wheel rotation and walking phase follow displacement, stop at rest and survive teleport and unit removal',()=>{
 const clock=new LocomotionClock(),current=unit('scout'),model=makeUnitModel('scout');clock.update([current]);
 current.x=.6;current.moving=true;clock.update([current]);model.update(10,true);poseLocomotion(model,clock.states.get(1),.6);
 const wheel=model.locomotionParts.wheels[0],angle=wheel.node.rotation.x;assert.ok(angle>1);
 current.moving=false;clock.update([current]);model.update(99,false);poseLocomotion(model,clock.states.get(1),.6);assert.equal(wheel.node.rotation.x,angle);
 current.x+=100;clock.update([current]);assert.equal(clock.states.get(1).distance,.6);clock.update([]);assert.equal(clock.states.size,0);model.dispose();
});

test('instanced locomotion keeps hulls static, gives every leg and tyre channels, and isolates stationary neighbours',()=>{
 for(const kind of['tank','scout','artillery','assault_mech','tesla','bastion']){
  const geometry=makeTacticalGeometry(kind,3),motion=geometry.attributes.lodMotion;assert.ok(motion&&geometry.attributes.lodMotionPivot);
  const modes=new Set();for(let index=0;index<motion.count;index++)modes.add(motion.getX(index));assert.ok(modes.has(0));assert.ok(modes.has(kind.includes('mech')||['tesla','bastion'].includes(kind)?3:1),kind);geometry.dispose();
 }
 const moving=unit('scout',1),idle=unit('scout',2),lod=new StrategicView(new T.Group());lod.update([moving,idle]);moving.x+=.6;moving.moving=true;lod.update([moving,idle]);
 const batch=lod.batches.get('scout:1'),motion=batch.mesh.geometry.attributes.instanceLocomotion;assert.ok(motion.getX(0)>.9);assert.equal(motion.getY(0),1);assert.equal(motion.getX(1),0);assert.equal(motion.getY(1),0);assert.equal(batch.mesh.count,2);assert.ok(batch.mesh.customDepthMaterial);
 moving.moving=false;lod.update([idle,moving]);assert.equal(motion.getY(1),0);assert.ok(motion.getX(1)>.9);lod.clear();
});

test('pooled articulated mech instances retain independent foot rigs and grounded walking after reuse',()=>{
 const first=unit('assault_mech',1),second=unit('assault_mech',2),simulation=sim([first,second]),view=new BattleView(new T.Scene(),{strategic:true,maxActors:8}),camera=new T.PerspectiveCamera(50,1,.1,1000);camera.position.set(0,12,26);camera.lookAt(0,0,12);view.reset(simulation);view.update(simulation,.1,new Set([1,2]),camera);
 first.x+=.3;first.moving=true;view.update(simulation,.1,new Set([1,2]),camera);
 const models=[...view.actors.values()].map(actor=>actor.model),legs=models.map(model=>model.locomotionParts.legs[0]);assert.notEqual(legs[0].militaryFootRig.foot,legs[1].militaryFootRig.foot);
 for(const model of models){model.root.updateMatrixWorld(true);assert.ok(new T.Box3().setFromObject(model.root,true).min.y<-.06);}
 simulation.units=[second];view.update(simulation,.1,new Set([2]),camera);simulation.units=[first,second];view.update(simulation,.1,new Set([1,2]),camera);assert.ok(view.modelCounters.reused>0);view.dispose();
});

test('growing a tactical batch disposes its per-instance motion buffer and shadow material',()=>{
 const lod=new StrategicView(new T.Group()),units=Array.from({length:65},(_,index)=>unit('scout',index+1));lod.update(units.slice(0,2));
 const first=lod.batches.get('scout:1').mesh;let geometries=0,shadows=0;first.geometry.addEventListener('dispose',()=>geometries++);first.customDepthMaterial.addEventListener('dispose',()=>shadows++);
 lod.update(units);const next=lod.batches.get('scout:1').mesh;assert.notEqual(next,first);assert.equal(geometries,1);assert.equal(shadows,1);assert.equal(next.count,65);assert.equal(next.geometry.attributes.instanceLocomotion.count,next.instanceMatrix.count);
 assert.equal(lod.tacticalGeometries.get('scout:1').attributes.instanceLocomotion,undefined,'cached static geometry owns no instance state');lod.clear();
});
