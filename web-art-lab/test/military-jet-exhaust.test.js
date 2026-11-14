import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';
import {withGeometryDetail} from '../src/geometry.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';

test('all jet aircraft have visible recessed exhaust throats rather than closed painted cones or external light discs',()=>{
 for(const id of ['interceptor','heavy_interceptor','emp_bomber','bomber'])for(const level of [1,2,3])for(const detail of ['inspection','tactical']){
  const model=withGeometryDetail(detail,()=>makeUnitModel(id,{level})),nozzles=[];
  model.root.traverse(part=>{if(part.name==='OpenJetExhaust')nozzles.push(part);});
  assert.equal(nozzles.length,2);model.root.rotation.y=.53;model.update(.43,true,.7);model.root.updateMatrixWorld(true);
  for(const nozzle of nozzles){
   const inverse=nozzle.matrixWorld.clone().invert(),radius=nozzle.userData.apertureRadius/.74;
   const trace=x=>{
    const origin=new T.Vector3(x,0,-.30).applyMatrix4(nozzle.matrixWorld),direction=new T.Vector3(0,0,1).transformDirection(nozzle.matrixWorld);
    const hit=new T.Raycaster(origin,direction).intersectObject(model.root,true)[0];
    assert.ok(hit,`${id}: physical exhaust surface is visible from behind`);
    return {material:hit.object.material,depth:hit.point.clone().applyMatrix4(inverse).z};
   };
   const throat=trace(0),lip=trace(radius*.88);
   assert.ok(throat.material===model.palette.black||throat.material===model.palette.steel,`${id}: no painted cap or external glowing disc blocks the throat`);
   assert.ok(throat.depth>.005&&throat.depth<.15,`${id}: real recessed turbine cavity (${throat.depth})`);
   assert.ok(lip.material===model.palette.steel,`${id} Mk ${level} ${detail}: steel lip at depth ${lip.depth}`);assert.ok(lip.depth<0);
   assert.ok(throat.depth-lip.depth>.035,`${id}: lip and turbine have physical depth`);
  }
  packBattleModel(model);assert.equal(model.battleCost.draws,1);model.dispose();
 }
});

test('paired vertical fins on fixed wing and VTOL aircraft both rise above their mounting plane',()=>{
 const names=new Set(['TwinRudder','ArmouredTailFin','TwinVerticalFin','VTOLTailFin']);
 for(const id of ['interceptor','heavy_interceptor','emp_bomber','bomber','recon_drone','air_transport','gunship','beam_gunship'])for(const level of [1,2,3])for(const detail of ['inspection','tactical']){
  const model=withGeometryDetail(detail,()=>makeUnitModel(id,{level})),fins=[];
  model.update(.43,true,.6);model.root.updateMatrixWorld(true);
  model.root.traverse(part=>{if(names.has(part.name))fins.push(part);});
  assert.equal(fins.length,2);
  const bounds=fins.map(fin=>{
   const box=new T.Box3().setFromObject(fin),origin=fin.getWorldPosition(new T.Vector3());
   assert.ok(box.min.y>=origin.y-.03,`${id}: fin does not fold below the airframe`);
   assert.ok(box.max.y-origin.y>.25,`${id}: fin has a real upright profile`);
   return box;
  });
  assert.ok(Math.abs(bounds[0].min.y-bounds[1].min.y)<.001&&Math.abs(bounds[0].max.y-bounds[1].max.y)<.001,`${id}: matched upright fin heights`);
  model.dispose();
 }
});
