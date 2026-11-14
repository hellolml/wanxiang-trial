import test from 'node:test';import assert from 'node:assert/strict';import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';import {withGeometryDetail} from '../src/geometry.js';import {packBattleModel} from '../src/units/battle-model-packing.js';
test('dual ducted gunships keep moving fans inside stationary ducts and distinct weapons at every mark',()=>{
 for(const id of['gunship','beam_gunship'])for(const detail of['inspection','tactical'])for(const level of[1,2,3]){
  const m=withGeometryDetail(detail,()=>makeUnitModel(id,{level})),fans=[],rotors=[];
  m.root.traverse(o=>{if(o.name==='ArmouredFanDuct')fans.push(o);if(o.name==='DuctedRotor')rotors.push(o);});assert.equal(fans.length,2);assert.equal(rotors.length,2);assert.ok(m.root.getObjectByName(id==='gunship'?'VTOLRecoilCannon':'GimballedBeamProjector'));
  for(const time of[0,.43,1.71]){m.update(time,true,.8);m.root.updateMatrixWorld(true);assert.ok(fans.every(f=>f.rotation.y===0));const bounds=new T.Box3().setFromObject(m.root);assert.ok(bounds.min.y>.5&&bounds.max.y<3);assert.ok(bounds.max.x-bounds.min.x<4.5&&bounds.max.z-bounds.min.z<4.5);
   for(const rotor of rotors)rotor.traverse(o=>{if(!o.isMesh)return;const p=o.geometry.attributes.position;for(let i=0;i<p.count;i++){const v=rotor.parent.worldToLocal(new T.Vector3().fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld));assert.ok(Math.hypot(v.x,v.z)<.49,'rotor never enters the inner duct wall');}});
  }
  assert.ok(rotors[0].rotation.y*rotors[1].rotation.y<0,'paired fans counter-rotate');
  const start=m.muzzles.map(t=>t.getWorldPosition(new T.Vector3()));m.update(1.71,false,0);m.root.updateMatrixWorld(true);if(id==='gunship')assert.ok(start.every((v,i)=>v.distanceTo(m.muzzles[i].getWorldPosition(new T.Vector3()))>.05),'cannon muzzle follows recoil');
  m.root.traverse(o=>{if(o.isMesh)for(const a of Object.values(o.geometry.attributes))assert.ok(a.array.every(Number.isFinite));});
  if(detail==='tactical'){packBattleModel(m);assert.equal(m.battleCost.drawCalls,1);assert.ok(m.battleCost.triangles<18000);m.update(.8,true,.5);}
  m.dispose();
 }
});
