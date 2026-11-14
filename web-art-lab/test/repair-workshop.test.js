import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeBuildingModel} from '../src/rts/building-models.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';
import {makeTacticalGeometry} from '../src/units/tactical-model.js';

test('open repair workshop retains hydraulic equipment in tactical packing and all upgrade footprints',()=>{
 for(const level of [1,2,3]){
  const model=makeBuildingModel('repair_bay',{level});
  for(const name of ['RepairHydraulicServiceDeck','RepairShortServiceCanopy','RepairRoofAirHandler','RepairDiagnosticEquipment','RepairPneumaticHoseReels'])assert.ok(model.root.getObjectByName(name));
  model.update(13,true,0,{queue:[]});
  const bounds=new T.Box3().setFromObject(model.root);
  assert.ok(bounds.min.x>=-2.2501&&bounds.max.x<=2.2501);
  assert.ok(bounds.min.z>=-2.2501&&bounds.max.z<=2.259);
  model.root.traverse(o=>{if(o.isMesh&&o.material.vertexColors)assert.equal(o.geometry.attributes.color?.count,o.geometry.attributes.position.count);});
  packBattleModel(model);assert.equal(model.battleCost.draws,1);
  const tactical=makeTacticalGeometry('repair_bay',level);
  assert.ok(tactical.attributes.position.array.every(Number.isFinite));
  assert.ok(tactical.userData.components.includes('RepairHydraulicServiceDeck'));
  assert.ok(tactical.attributes.color.array.some(v=>v>0));
  tactical.dispose();model.dispose();
 }
});
