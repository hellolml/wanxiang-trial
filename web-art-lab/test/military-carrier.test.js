import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';
import {statsFor} from '../src/rts/definitions.js';
import {withGeometryDetail} from '../src/geometry.js';
test('aviation carrier retains real elevator openings and service stations matching paid aircraft capacity',()=>{
 const costs=[];
 for(const level of[1,2,3]){
  const m=makeUnitModel('carrier',{level}),stations=[],lifts=[],meshes=[];m.root.traverse(o=>{if(o.name==='AircraftServiceStation')stations.push(o);if(o.name==='AircraftElevator')lifts.push(o);if(o.isMesh)meshes.push(o);});
  assert.equal(m.root.userData.navalHull,'flared-aviation-with-open-elevator-shafts');assert.equal(stations.length,statsFor({kind:'carrier',level}).hangarCapacity);assert.equal(m.muzzles.length,0);assert.equal(lifts.length,2);
  for(const name of['ContinuousFlightDeck','OffsetCarrierIsland','AviationControlMast','CarrierExhaustStack','OpenSideHangar','AircraftLiftShaft','FactionIdentification'])assert.ok(m.root.getObjectByName(name),name);if(level===3)assert.ok(m.root.getObjectByName('CarrierProjectileInterceptor'));
  const b=new T.Box3().setFromObject(m.root),size=b.getSize(new T.Vector3());assert.ok(b.min.y>=0);assert.ok(size.x>3.4&&size.x<3.8&&size.z>6.8&&size.z<7.2&&size.y>3.2&&size.y<3.6);
  m.root.rotation.y=.3;m.update(1,true,0,{queue:[{kind:'light_gunship'}]});assert.equal(m.root.rotation.y,.3);assert.ok(lifts[0].position.y<lifts[0].userData.deckHeight-.05);if(level>1)assert.ok(lifts[1].position.y<lifts[1].userData.deckHeight-.05);else assert.equal(lifts[1].position.y,lifts[1].userData.deckHeight);
  m.root.rotation.y=0;m.root.updateMatrixWorld(true);for(const lift of lifts){const hit=new T.Raycaster(new T.Vector3(lift.position.x,5,lift.position.z),new T.Vector3(0,-1,0)).intersectObjects(meshes,false)[0];assert.ok(hit);assert.ok(Math.abs(hit.point.y-(lift.position.y+.083))<.035,'visible deck opening reaches elevator rather than intersecting a fixed deck slab');}
  m.update(2,false,0,{});for(const lift of lifts)assert.equal(lift.position.y,lift.userData.deckHeight);
  packBattleModel(m);assert.equal(m.battleCost.draws,1);assert.ok(m.battleCost.triangles<18000);costs.push(m.battleCost.triangles);m.update(1,true,0,{aviationPreview:true});assert.ok(lifts[0].position.y<lifts[0].userData.deckHeight-.05);m.dispose();
 }
 assert.ok(costs[1]>costs[0]&&costs[2]>costs[1]);
});

test('both carrier shafts stay unobstructed across their full travel in both geometry tiers',()=>{
 for(const detail of['inspection','tactical'])for(const level of[1,2,3]){
  const model=withGeometryDetail(detail,()=>makeUnitModel('carrier',{level})),lifts=[],meshes=[];
  model.root.traverse(object=>{if(object.name==='AircraftElevator')lifts.push(object);if(object.isMesh)meshes.push(object);});
  for(const time of[0,Math.PI/3,Math.PI/1.5,Math.PI]){
   model.update(time,false,0,{aviationPreview:true});model.root.updateMatrixWorld(true);
   for(const lift of lifts)for(const x of[-.25,0,.25])for(const z of[-.35,0,.35]){
    const origin=new T.Vector3(lift.position.x+x,5,lift.position.z+z),hit=new T.Raycaster(origin,new T.Vector3(0,-1,0)).intersectObjects(meshes,false)[0];
    assert.ok(hit,`${detail} Mk${level}: lift surface exists`);
    let owner=hit.object;while(owner&&owner!==lift)owner=owner.parent;
    assert.equal(owner,lift,`${detail} Mk${level}: a fixed surface obstructs the moving lift`);
    assert.ok(Math.abs(hit.point.y-lift.position.y-.083)<.035);
   }
  }
  const carrierSize=new T.Box3().setFromObject(model.root).getSize(new T.Vector3()),escort=withGeometryDetail(detail,()=>makeUnitModel('frigate',{level})),escortSize=new T.Box3().setFromObject(escort.root).getSize(new T.Vector3());
  assert.ok(carrierSize.x>escortSize.x*2&&carrierSize.z>escortSize.z*1.6,'the flagship retains a larger silhouette at the shared battle scale');
  escort.dispose();model.dispose();
 }
});
