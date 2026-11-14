import test from 'node:test';import assert from 'node:assert/strict';import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';import {withGeometryDetail} from '../src/geometry.js';import {packBattleModel} from '../src/units/battle-model-packing.js';
test('naval specialists keep attached sonar rigging and functional shore engineering at every mark',()=>{
 for(const id of['sonar_boat','amphibious_builder'])for(const detail of['inspection','tactical'])for(const level of[1,2,3]){
  const m=withGeometryDetail(detail,()=>makeUnitModel(id,{level}));assert.equal(m.root.userData.artRevision,111);assert.equal(m.muzzles.length,id==='sonar_boat'?0:1);
  for(const moving of[true,false]){m.update(.8,moving,.7,{buildJobs:[1]});m.root.updateMatrixWorld(true);const b=new T.Box3().setFromObject(m.root,true),size=b.getSize(new T.Vector3());assert.ok(size.x<2.4&&size.z<4.3&&b.min.y>-.07);m.root.traverse(o=>{if(o.isMesh)for(const a of Object.values(o.geometry.attributes))assert.ok(a.array.every(Number.isFinite));});}
  if(id==='sonar_boat'){assert.ok(!m.root.getObjectByName('PatrolAutocannon'));const probe=m.root.getObjectByName('RetractableSonarProbe'),cable=m.root.getObjectByName('SonarSuspensionCable');const y=probe.position.y;m.update(1,true);assert.ok(probe.position.y>y);assert.ok(Math.abs(cable.position.y-cable.scale.y/2-probe.position.y-.13)<.001);assert.ok(Math.abs(cable.position.y+cable.scale.y/2-1.02)<.001);}
  else{const arm=m.root.getObjectByName('TelescopicWeldingBoom'),bridge=m.root.getObjectByName('ShoreBridgeExtension');assert.ok(m.muzzles[0].parent===arm);m.update(.8,false,.7,{buildJobs:[1]});assert.equal(bridge.position.z,.25);const before=m.muzzles[0].getWorldPosition(new T.Vector3());m.update(.8,true,0);assert.equal(bridge.position.z,0);assert.ok(before.distanceTo(m.muzzles[0].getWorldPosition(new T.Vector3()))>.05);}
  if(detail==='tactical'){packBattleModel(m);assert.equal(m.battleCost.drawCalls,1);assert.ok(m.battleCost.triangles<18000);m.update(.8,false,.7,{buildJobs:[1]});}
  m.dispose();
 }
});
