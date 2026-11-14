import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeTacticalGeometry} from '../src/units/tactical-model.js';
import {makeUnitModel} from '../src/units/models.js';
import {makeBuildingModel} from '../src/rts/building-models.js';
import {ENTITIES} from '../src/rts/definitions.js';

test('mobile tactical platforms retain functional manufacturing details within their original silhouettes',()=>{
 const cases={tank:['TrackShoes','TurretBearing','MachinedMuzzle'],interceptor:['AirframeSeams'],hq:['CommandCornices'],factory:['FactoryPortal','ExhaustCollars'],extractor:['PumpCrossbracing','PumpManifold'],turret:['DefenceFoundation','MachinedMuzzle'],aa_tower:['DefenceFoundation']};
 for(const [kind,features]of Object.entries(cases))for(const level of [1,2,3]){
  const geometry=makeTacticalGeometry(kind,level),model=ENTITIES[kind].structure?makeBuildingModel(kind,{level}):makeUnitModel(kind,{battle:true,level});model.root.position.set(0,0,0);const original=new T.Box3().setFromObject(model.root);
  for(const feature of features)assert.ok(geometry.userData.tacticalDetails.includes(`Tactical${feature}`),`${kind}: ${feature}`);
  assert.ok(geometry.boundingBox.min.distanceTo(original.min)<.12,`${kind}: lower envelope retained`);assert.ok(geometry.boundingBox.max.distanceTo(original.max)<.12,`${kind}: upper envelope retained`);
  assert.equal(geometry.groups.length,0,'palette details remain one instanced draw');assert.ok(geometry.attributes.position.count/3<12000,`${kind}: detail budget`);
  assert.equal(geometry.attributes.normal.count,geometry.attributes.position.count);geometry.dispose();model.dispose();
 }
});

test('tank detail keeps 100 medium-distance instances under the existing 900k triangle budget',()=>{
 const geometry=makeTacticalGeometry('tank',1);assert.ok(geometry.attributes.position.count/3*100<900000);assert.ok(geometry.userData.tacticalDetails.length===3);geometry.dispose();
});

test('baked tactical surface channels keep dark weapons readable without changing faction or role paint',()=>{
 const geometry=makeTacticalGeometry('tank',1),surface=geometry.attributes.lodSurface,color=geometry.attributes.color,mask=geometry.attributes.lodTeamMask,paint=new T.Color('#356f64');let faction=0,metal=0;
 for(let i=0;i<surface.count;i++){
  assert.ok(surface.getX(i)>=.28&&surface.getX(i)<=.961);assert.ok(surface.getY(i)<=.621);
  if(mask.getX(i)===1){faction++;assert.ok(Math.abs(color.getX(i)-paint.r)<1e-5&&Math.abs(color.getY(i)-paint.g)<1e-5&&Math.abs(color.getZ(i)-paint.b)<1e-5);}
  if(surface.getY(i)>.5)metal++;
 }
 assert.ok(faction>100);assert.ok(metal>100,'weapon metal and copper keep a distinct metal response');geometry.dispose();
});
