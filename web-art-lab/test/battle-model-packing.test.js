import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeUnitModel,disposeModel} from '../src/units/models.js';
import {makeBuildingModel} from '../src/rts/building-models.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';
import {applyModuleModels} from '../src/units/module-models.js';
import {BY_ID,UNITS} from '../src/units/catalog.js';

function samples(model){
 const result=[];
 model.root.traverseVisible(source=>{if(!source.isMesh)return;const g=source.geometry,p=g.attributes.position,n=g.index?.count??p.count,points=[];for(const i of [0,Math.floor(n/6)*3,n-3])points.push({index:i,position:new T.Vector3().fromBufferAttribute(p,g.index?g.index.getX(i):i)});result.push({source,points});});
 return result;
}

test('rigid battle batching preserves all triangles, animations and world-space muzzle positions',()=>{
 for(const [kind,building]of [...UNITS.map(unit=>[unit.id,false]),...['factory','extractor','strategic_missile','lab'].map(id=>[id,true])])for(const level of[1,2,3]){
  const m=building?makeBuildingModel(kind,{level}):makeUnitModel(kind,{battle:true,level}),before=samples(m),muzzles=[...m.muzzles];
  const triangles=before.reduce((n,{source})=>n+(source.geometry.index?.count??source.geometry.attributes.position.count)/3,0);
  assert.equal(packBattleModel(m),m);assert.equal(m.battleCost.draws,1,kind);assert.equal(m.battleCost.triangles,triangles,kind);assert.ok(m.battleCost.beforeDrawCalls>10,kind);assert.deepEqual(m.muzzles,muzzles);
  const {mesh,ranges}=m.battlePacked;
  for(const t of [0,.43,2.1]){
   m.update(t,true,.7,{heading:t,unloading:true,launchProgress:.7,queue:[{kind:'tank'}]});m.root.position.set(8,2,-5);m.root.rotation.y=t+.23;m.root.scale.set(.48,.7,.48);
   // BattleView aims independent turrets after update; direct leaf animation is
   // also retained (the extractor's reciprocating rod is itself a Mesh).
   const turret=m.root.getObjectByName('DeckTurret');if(turret)turret.rotation.y=.9-t;
   m.root.updateMatrixWorld(true);
   for(let i=0;i<before.length;i++)for(const sample of before[i].points){
    const index=ranges[i].start+sample.index,actual=new T.Vector3().fromBufferAttribute(mesh.geometry.attributes.position,index);mesh.applyBoneTransform(index,actual).applyMatrix4(mesh.matrixWorld);
    const expected=sample.position.clone().applyMatrix4(before[i].source.matrixWorld);
    assert.ok(actual.distanceTo(expected)<.00001,`${kind}: ${before[i].source.parent.name} ${actual.distanceTo(expected)}`);
   }
   for(const muzzle of muzzles)assert.ok(muzzle.getWorldPosition(new T.Vector3()).toArray().every(Number.isFinite),kind);
  }
  m.dispose();
 }
});

test('packed palette retains colors, emissive metal/rubber differences and live pooled-team tint',()=>{
 const m=makeUnitModel('tank',{battle:true,level:3});applyModuleModels(m,BY_ID.tank,['radar','heat_armor']);packBattleModel(m);
 const {mesh}=m.battlePacked,g=mesh.geometry,shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};
 mesh.material.onBeforeCompile(shader);assert.ok(shader.vertexShader.includes('vBattleEmission = battleEmission'));assert.ok(shader.fragmentShader.includes('totalEmissiveRadiance += vBattleEmission * 4.0'));assert.ok(shader.fragmentShader.includes('metalnessFactor *= vBattleSurface.y'));assert.ok(shader.fragmentShader.includes('roughnessFactor *= vBattleSurface.x'));
 assert.equal(shader.uniforms.battleTeamColor.value,m.palette.teal.color);m.palette.teal.color.set('#cc3300');assert.equal(shader.uniforms.battleTeamColor.value.getHex(),0xcc3300);
 assert.ok(g.attributes.battleEmission.array.some(x=>x>0));assert.ok(g.attributes.battleSurface.array.some((x,i)=>i%3===2&&x===255));assert.ok(g.attributes.battleSurface.array.some((x,i)=>i%3===2&&x===0));assert.ok(m.root.getObjectByName('InstalledModules'));
 const packed=m.battlePacked;assert.equal(packBattleModel(m).battlePacked,packed);let geometryDisposed=0,skeletonDisposed=0;mesh.geometry.addEventListener('dispose',()=>geometryDisposed++);const originalDispose=packed.skeleton.dispose.bind(packed.skeleton);packed.skeleton.dispose=()=>{skeletonDisposed++;originalDispose();};m.dispose();m.dispose();assert.equal(geometryDisposed,1);assert.equal(skeletonDisposed,1);
});

test('mirrored source meshes retain outward winding and unsupported transparent surfaces remain separate',()=>{
 const root=new T.Group(),mirror=new T.Group();mirror.scale.x=-1;root.add(mirror);const a=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial({color:'red'}));mirror.add(a);const glass=new T.Mesh(new T.SphereGeometry(.2,8,6),new T.MeshStandardMaterial({transparent:true,opacity:.5}));root.add(glass);
 const m={root,muzzles:[],dispose(){disposeModel(root);}};packBattleModel(m);assert.equal(m.battleCost.draws,2);assert.equal(glass.visible,true);const g=m.battlePacked.mesh.geometry,p=g.attributes.position,n=g.attributes.normal;
 for(let i=0;i<p.count;i+=3){const a=new T.Vector3().fromBufferAttribute(p,i),b=new T.Vector3().fromBufferAttribute(p,i+1),c=new T.Vector3().fromBufferAttribute(p,i+2),normal=new T.Vector3().fromBufferAttribute(n,i);assert.ok(b.sub(a).cross(c.sub(a)).dot(normal)>0);}
 m.dispose();
});

test('inspection models and newly made detailed instances remain unmodified',()=>{
 const inspection=makeUnitModel('tank'),battle=makeUnitModel('tank',{battle:true}),control=makeUnitModel('tank',{battle:true});const originalCount=samples(control).length;packBattleModel(battle);assert.equal(samples(control).length,originalCount);assert.equal(control.battlePacked,undefined);assert.equal(inspection.battlePacked,undefined);assert.ok(samples(inspection).length>1);inspection.dispose();battle.dispose();control.dispose();
});
