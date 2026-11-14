import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';
import {withGeometryDetail} from '../src/geometry.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';

const units=['assault_mech','flame_mech','aa_mech','plasma_mech','siege_mech','repair_mech','interceptor_mech','minigun_mech','bastion','tesla'];

test('articulated mech ankles keep soles level, stance feet planted and swing feet clear throughout the gait',()=>{
 const up=new T.Vector3(0,1,0),normal=new T.Vector3(),normalMatrix=new T.Matrix3();
 for(const detail of ['inspection','tactical'])for(const id of units)for(const level of [1,2,3]){
  const model=withGeometryDetail(detail,()=>makeUnitModel(id,{level})),legs=[];
  model.root.traverse(part=>{if(part.militaryFootRig)legs.push(part);});
  assert.equal(legs.length,id==='bastion'?6:['siege_mech','tesla'].includes(id)?4:2);
  model.root.rotation.y=.43;
  model.root.updateMatrixWorld(true);
  for(const leg of legs){
   const foot=leg.militaryFootRig.foot;
   normal.copy(up).applyMatrix3(normalMatrix.getNormalMatrix(foot.matrixWorld)).normalize();
   assert.ok(normal.dot(up)>.99999,`${id}: static tactical models start with level soles before their first update`);
   assert.ok(Math.abs(new T.Box3().setFromObject(foot).min.y-.001)<.0001);
  }
  const validate=(moving,time)=>{
   model.update(time,moving,.6);model.root.updateMatrixWorld(true);
   const heights=legs.map(leg=>{
    const foot=leg.militaryFootRig.foot;
    normal.copy(up).applyMatrix3(normalMatrix.getNormalMatrix(foot.matrixWorld)).normalize();
    assert.ok(normal.dot(up)>.99999,`${id} Mk${level}: ankle cancels hip tilt, including scaled bastion legs`);
    const height=new T.Box3().setFromObject(foot).min.y;
    assert.ok(height>=-.00001&&height<.072,`${id}: sole stays in the intended stance/swing band (${height})`);
    return height;
   });
   assert.ok(heights.some(height=>height<.002),`${id}: at least one foot supports the chassis`);
   if(!moving)assert.ok(heights.every(height=>Math.abs(height-.001)<.0001),`${id}: all feet settle onto the ground at rest`);
  };
  validate(false,0);
  for(let sample=0;sample<16;sample++)validate(true,sample*Math.PI/40);
  validate(false,2);
  packBattleModel(model);assert.equal(model.battleCost.draws,1);
  model.update(.43,true,.6);model.root.updateMatrixWorld(true);model.battlePacked.skeleton.update();
  assert.ok(model.battlePacked.skeleton.boneMatrices.every(Number.isFinite));
  for(const leg of legs){normal.copy(up).applyMatrix3(normalMatrix.getNormalMatrix(leg.militaryFootRig.foot.matrixWorld)).normalize();assert.ok(normal.dot(up)>.99999);}
  model.dispose();
 }
});

test('combat mech refits leave moving feet clear and mount the auxiliary flame projector on the chest',()=>{
 for(const detail of ['inspection','tactical']){
  for(const id of ['assault_mech','minigun_mech']){
   const model=withGeometryDetail(detail,()=>makeUnitModel(id,{level:3}));
   assert.equal(model.root.getObjectByName('DeployableStabilizer'),undefined,`${id}: no fixed support rods occupying the moving feet`);model.dispose();
  }
  const model=withGeometryDetail(detail,()=>makeUnitModel('flame_mech',{level:3}));
  const projector=model.root.getObjectByName('ChestFlameProjector'),torso=model.root.getObjectByName('MechTorso');
  assert.equal(projector.parent,torso);assert.equal(model.muzzles.length,3);
  model.root.updateMatrixWorld(true);
  const before=model.muzzles[2].getWorldPosition(new T.Vector3());
  assert.ok(new T.Box3().setFromObject(projector).min.y>1.4,'projector is above the waist and moving legs');
  assert.ok(new T.Box3().setFromObject(projector).intersectsBox(new T.Box3().setFromObject(torso.getObjectByName('MechLayeredArmour'))),'projector receiver connects to chest armour');
  model.update(.43,true,1);model.root.updateMatrixWorld(true);
  assert.ok(before.distanceTo(model.muzzles[2].getWorldPosition(new T.Vector3()))>.12,'chest mount keeps the actual recoil socket');model.dispose();
 }
});
