import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeBuildingModel} from '../src/rts/building-models.js';
import {makeTacticalGeometry} from '../src/units/tactical-model.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';

test('aviation compound and all upgrades fit the established foundation and survive battle packing',()=>{
 let previous=0;
 for(const level of [1,2,3]){
  const model=makeBuildingModel('airfield',{level});
  for(const name of ['AirfieldRecessedLandingDeck','AirfieldPanoramicControlTower','AirfieldFuelAndGroundService','AirfieldTowerCooling'])assert.ok(model.root.getObjectByName(name));
  model.update(12,true,0,{queue:[{kind:'interceptor'}]});
  const bounds=new T.Box3().setFromObject(model.root);
  assert.ok(bounds.min.x>=-2.5651&&bounds.max.x<=2.5651);
  assert.ok(bounds.min.z>=-2.5651&&bounds.max.z<=2.5651);
  model.root.traverse(o=>{if(o.isMesh&&o.material.vertexColors)assert.equal(o.geometry.attributes.color?.count,o.geometry.attributes.position.count,'shared tinted materials must not leave the foundation black');});
  packBattleModel(model);
  assert.equal(model.battleCost.draws,1);
  assert.ok(model.battleCost.triangles>previous);
  previous=model.battleCost.triangles;
  const tactical=makeTacticalGeometry('airfield',level);
  assert.ok(tactical.attributes.position.array.every(Number.isFinite));
  assert.ok(tactical.attributes.color.array.some(v=>v>0));
  for(const name of ['AirfieldPanoramicControlTower','AirfieldFuelAndGroundService'])assert.ok(tactical.userData.components.includes(name));
  assert.ok(tactical.boundingBox.min.x>=-2.5651&&tactical.boundingBox.max.x<=2.5651);
  tactical.dispose();model.dispose();
 }
});
