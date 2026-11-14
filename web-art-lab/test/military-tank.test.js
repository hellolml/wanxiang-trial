import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';
import {makeTacticalGeometry} from '../src/units/tactical-model.js';

test('licensed tank is grounded, articulated and has an actual barrel-mouth socket',()=>{
 for(const level of [1,2,3]){
  const m=makeUnitModel('tank',{level});assert.equal(m.root.userData.assetSource,'ITHappy Military Free / Tank_006');const bounds=new T.Box3().setFromObject(m.root);assert.ok(Math.abs(bounds.min.y)<1e-4);assert.ok(bounds.max.x<1.6&&bounds.min.x> -1.6);
  m.root.updateMatrixWorld(true);const before=m.muzzles[0].getWorldPosition(new T.Vector3());assert.ok(before.z>2.5&&before.y>.7&&before.y<1.3);
  m.turret.rotation.y=Math.PI/2;m.root.updateMatrixWorld(true);const rotated=m.muzzles[0].getWorldPosition(new T.Vector3());assert.ok(rotated.x>2.4&&Math.abs(rotated.z)<.5);const z=m.barrel.position.z;m.update(1,true,1);assert.ok(Math.abs(m.barrel.position.z-z+.18)<1e-6);m.dispose();
 }
});

test('camouflage survives both mobile batches and battle rigid skinning',()=>{
 const m=makeUnitModel('tank'),camo=[];m.root.traverse(o=>{if(o.material?.name==='B_Camouflage')camo.push(o);});assert.ok(camo.length===2);assert.ok(camo.every(o=>o.geometry.attributes.color.count===o.geometry.attributes.position.count));
 const g=makeTacticalGeometry('tank');assert.ok(g.attributes.position.count/3<9000);const colors=g.attributes.color;assert.ok(new Set(Array.from(colors.array,v=>v.toFixed(3))).size>40);g.dispose();
 packBattleModel(m);assert.equal(m.battleCost.draws,1);assert.ok(m.battleCost.triangles<9000);assert.ok(m.battlePacked.ranges.some(r=>r.source.name==='Tank_gun_006_steel'));m.dispose();
});
