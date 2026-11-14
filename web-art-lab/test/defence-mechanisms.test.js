import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeBuildingModel} from '../src/rts/building-models.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';

test('defence heads track targets independently of their grounded service foundations',()=>{
 for(const kind of['turret','aa_tower'])for(const level of[1,2,3]){
  const m=makeBuildingModel(kind,{level}),base=m.root.getObjectByName('DefenceServiceFoundation'),optics=m.root.getObjectByName('DefenceTargetOptics');
  assert.ok(base&&optics);m.root.updateMatrixWorld(true);const baseline=base.matrixWorld.clone(),before=optics.getWorldPosition(new T.Vector3());
  m.update(1,true,.6,{heading:.8});m.root.updateMatrixWorld(true);assert.ok(base.matrixWorld.equals(baseline));assert.ok(optics.getWorldPosition(new T.Vector3()).distanceTo(before)>.05);
  for(const socket of m.muzzles)assert.ok(socket.getWorldPosition(new T.Vector3()).toArray().every(Number.isFinite));
  packBattleModel(m);assert.equal(m.battleCost.draws,1);assert.ok(m.battleCost.triangles<18000);m.update(2,true,0,{heading:1.2});m.dispose();
 }
});

test('anti-air launch sockets follow inclined pods, while cannon muzzle has an actual recessed bore',()=>{
 const aa=makeBuildingModel('aa_tower'),pods=[];aa.root.traverse(o=>{if(o.name==='ElevatedAirDefencePod')pods.push(o);});assert.equal(pods.length,2);
 for(const pod of pods){const sockets=aa.muzzles.filter(s=>s.parent===pod);assert.equal(sockets.length,2);assert.equal(pod.rotation.x,-.35);for(const s of sockets)assert.ok(s.position.z>.73);}
 aa.dispose();const cannon=makeBuildingModel('turret'),lip=cannon.root.getObjectByName('OpenCannonMuzzle');assert.ok(lip);
 lip.updateWorldMatrix(true,true);const ray=new T.Raycaster(lip.localToWorld(new T.Vector3(0,0,.4)),lip.localToWorld(new T.Vector3(0,0,0)).sub(lip.localToWorld(new T.Vector3(0,0,.4))).normalize());
 const hit=ray.intersectObject(lip,true)[0];assert.ok(hit);assert.ok(lip.worldToLocal(hit.point.clone()).z<0,'mouth is not a filled cap');cannon.dispose();
});
