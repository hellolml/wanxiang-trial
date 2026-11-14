import test from 'node:test';import assert from 'node:assert/strict';import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';import {withGeometryDetail} from '../src/geometry.js';import {packBattleModel} from '../src/units/battle-model-packing.js';
test('heavy shield fighter and pulse bomber retain distinct airframes, finite geometry and stable flight through every refit',()=>{
 for(const id of['heavy_interceptor','emp_bomber'])for(const detail of['inspection','tactical'])for(const level of[1,2,3]){
  const m=withGeometryDetail(detail,()=>makeUnitModel(id,{level}));assert.ok(m.root.getObjectByName('HeavySculptedFuselage'));assert.ok(m.root.getObjectByName(id==='emp_bomber'?'ArmouredPulseBay':'DorsalShieldGenerator'));assert.ok(m.root.getObjectByName('FactionIdentification'));
  for(const t of[0,.43,1.7]){m.update(t,true,.8);m.root.updateMatrixWorld(true);const b=new T.Box3().setFromObject(m.root);assert.ok(b.min.y>.5&&b.max.y<3,'flight altitude remains stable');assert.ok(b.max.x-b.min.x<6&&b.max.z-b.min.z<4.5,'readable aircraft silhouette with bounded visual footprint');for(const muzzle of m.muzzles)assert.ok(muzzle.getWorldPosition(new T.Vector3()).toArray().every(Number.isFinite));}
  m.root.traverse(o=>{if(o.isMesh)for(const a of Object.values(o.geometry.attributes))assert.ok(a.array.every(Number.isFinite));});
  if(id==='emp_bomber'){const flap=m.root.getObjectByName('PulseBayCover');m.update(0,false,0);assert.ok(Math.abs(flap.rotation.z)<1e-8);m.update(0,false,1);assert.ok(Math.abs(flap.rotation.z)>.3);}
  if(detail==='tactical'){packBattleModel(m);assert.equal(m.battleCost.drawCalls,1);assert.ok(m.battleCost.triangles<18000);m.update(.5,true,.5);m.root.updateMatrixWorld(true);}
  m.dispose();
 }
});
