import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import archive from '../src/art/tactical-b-data.js';
import {makeBuildingModel} from '../src/rts/building-models.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';
import {makeTacticalGeometry} from '../src/units/tactical-model.js';

test('oilworks retains contact shading and an authored curved horsehead at both detail levels',()=>{
 for(const key of ['extractor','extractor_beam','extractor_crank'])for(const part of archive[key]){
  assert.equal(part.ao.length,part.positions.length/3);assert.equal(part.lodAo.length,part.lodPositions.length/3);assert.ok(part.ao.every(v=>v>=.5&&v<=1));
 }
 const head=archive.extractor_beam.find(p=>p.name==='Curved horsehead');assert.ok(head);assert.ok(new Set(head.positions.filter((_,i)=>i%3===2).map(n=>n.toFixed(3))).size>16);
 assert.ok(archive.extractor.some(p=>p.name==='Connected oil manifold'));assert.ok(archive.extractor.some(p=>p.name==='Saddle axle'));
});

test('rigid pitman links stay connected through a complete pumping cycle at every upgrade level',()=>{
 for(const level of [1,2,3]){
  const model=makeBuildingModel('extractor',{level});assert.equal(model.root.userData.artRevision,13);
  const upper=model.root.getObjectByName('PitmanUpperPin'),lower=model.root.getObjectByName('CrankEccentricPin'),cable=model.root.getObjectByName('HorseheadCableSocket');assert.ok(upper&&lower&&cable);
  const links=[];model.root.traverse(g=>{if(g.name==='PumpPitmanLink')links.push(g);});assert.equal(links.length,2);
  let minY=Infinity,maxY=-Infinity;
  for(let step=0;step<=32;step++){
   model.update(step*Math.PI*2/32/2.2,true);model.root.updateMatrixWorld(true);const a=lower.getWorldPosition(new T.Vector3()),b=upper.getWorldPosition(new T.Vector3());assert.ok(Math.abs(a.distanceTo(b)-1.65)<1e-6);
   for(const link of links){const low=new T.Vector3(0,-.5,0).applyMatrix4(link.matrixWorld),high=new T.Vector3(0,.5,0).applyMatrix4(link.matrixWorld);assert.ok(Math.abs(low.y-a.y)<1e-6&&Math.abs(low.z-a.z)<1e-6);assert.ok(Math.abs(high.y-b.y)<1e-6&&Math.abs(high.z-b.z)<1e-6);}
   const rod=model.root.getObjectByName('PumpPolishedRod'),wire=model.root.getObjectByName('PumpBridleCable'),rodTop=new T.Vector3(0,.5,0).applyMatrix4(rod.matrixWorld),wireBottom=new T.Vector3(0,.5,0).applyMatrix4(wire.matrixWorld);assert.ok(rodTop.distanceTo(wireBottom)<1e-6);assert.ok(new T.Vector3(0,-.5,0).applyMatrix4(wire.matrixWorld).distanceTo(cable.getWorldPosition(new T.Vector3()))<1e-6);
   minY=Math.min(minY,rodTop.y);maxY=Math.max(maxY,rodTop.y);const bounds=new T.Box3().setFromObject(model.root);assert.ok(bounds.min.y>=.01&&bounds.max.y<3.65);assert.ok(bounds.min.x>=-1.54&&bounds.max.x<=1.54&&bounds.min.z>=-1.54&&bounds.max.z<=1.54);
  }
  assert.ok(maxY-minY>.6);model.update(1,false);model.root.updateMatrixWorld(true);const stopped=upper.getWorldPosition(new T.Vector3());model.update(17,false);model.root.updateMatrixWorld(true);assert.ok(stopped.distanceTo(upper.getWorldPosition(new T.Vector3()))<1e-6);model.dispose();
 }
});

test('oilworks articulation and shading survive battle packing and tactical instancing',()=>{
 for(const level of [1,2,3]){
  const model=makeBuildingModel('extractor',{level});packBattleModel(model);assert.equal(model.battleCost.draws,1);assert.ok(model.battlePacked.mesh.geometry.attributes.battleShade.array.some(v=>v<240));
  for(let i=0;i<6;i++){model.update(i*.7,true);model.root.updateMatrixWorld(true);model.battlePacked.skeleton.update();assert.ok(model.battlePacked.skeleton.boneMatrices.every(Number.isFinite));}
  const tactical=makeTacticalGeometry('extractor',level);assert.ok(tactical.attributes.position.count/3<12000);assert.ok(tactical.attributes.lodTeamShade.array.some(v=>v<.98));tactical.dispose();model.dispose();
 }
});
