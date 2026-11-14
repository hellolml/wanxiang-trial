import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import archive from '../src/art/tactical-b-data.js';
import {makeBuildingModel} from '../src/rts/building-models.js';
import {makeTacticalGeometry} from '../src/units/tactical-model.js';

const partBounds=parts=>{
 const box=new T.Box3();
 for(const part of parts)for(let i=0;i<part.positions.length;i+=3)box.expandByPoint(new T.Vector3(...part.positions.slice(i,i+3)));
 return box;
};

test('authored headquarters and factory fit their existing slabs and phone HUD height in both detail levels',()=>{
 for(const [kind,halfWidth]of [['hq',2.525],['factory',2.30]]){
  const model=makeBuildingModel(kind),actual=new T.Box3().setFromObject(model.root),tactical=makeTacticalGeometry(kind);
  assert.ok(actual.max.y<=4.95,`${kind}: unupgraded silhouette exceeds the phone HUD envelope`);
  for(const key of ['x','z']){
   assert.ok(actual.min[key]>=-halfWidth-.00001&&actual.max[key]<=halfWidth+.00001,`${kind}: authored body spills outside existing foundation`);
   assert.ok(Math.abs(actual.min[key]-tactical.boundingBox.min[key])<.12);
   assert.ok(Math.abs(actual.max[key]-tactical.boundingBox.max[key])<.12);
  }
  assert.ok(tactical.boundingBox.max.y<=4.95);
  model.dispose();tactical.dispose();
 }
});

test('factory roof crane and hook remain clear of roof monitor and all forward upgrade machinery',()=>{
 const rearCrane=partBounds(archive.factory.filter(p=>p.name.startsWith('Crane')));
 const hook=partBounds(archive.factory.filter(p=>p.name.startsWith('Crane hook')||p.name==='Crane pulley block'));
 const monitor=partBounds(archive.factory.filter(p=>p.name.startsWith('Monitor')||p.name.startsWith('Rear monitor')));
 assert.ok(hook.min.z>monitor.max.z+.03,'hook intersects the monitor roof');
 for(const level of [2,3]){
  const model=makeBuildingModel('factory',{level});
  model.root.updateMatrixWorld(true);
  for(const name of ['AssemblyGantry','AdvancedFabricator']){
   const equipment=model.root.getObjectByName(name);if(!equipment)continue;
   const bounds=new T.Box3().setFromObject(equipment);
   assert.ok(rearCrane.max.z<bounds.min.z-.02,`T${level}: authored rear crane intersects ${name}`);
  }
  model.dispose();
 }
});

test('large headquarters reflector clears central command roof and preserves the observation-upgrade slot',()=>{
 const dish=archive.hq.find(p=>p.name==='Tilted satellite reflector'),bounds=partBounds([dish]);
 assert.ok(bounds.max.x-bounds.min.x>=1.88,'dish was shrunk to hide its HUD-height problem');
 assert.ok(bounds.min.y>2.40,'dish intersects its low wing roof');
 for(let i=0;i<dish.positions.length;i+=3){
  const [x,y,z]=dish.positions.slice(i,i+3);
  if(x>=-1.30&&z<=.90)assert.ok(y>3.93,'wide reflector intersects central command crown');
 }
 const model=makeBuildingModel('hq',{level:2});model.root.updateMatrixWorld(true);
 const tower=new T.Box3().setFromObject(model.root.getObjectByName('CommandObservationTower'));
 assert.ok(bounds.max.x<tower.min.x-.05,'reflector occupies the observation-upgrade slot');
 model.dispose();
});
