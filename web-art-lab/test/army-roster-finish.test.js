import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {UNITS} from '../src/units/catalog.js';
import {makeUnitModel} from '../src/units/models.js';
import {applyModuleModels} from '../src/units/module-models.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';
import {makeTacticalGeometry} from '../src/units/tactical-model.js';
import {StrategicView} from '../src/rts/strategic-view.js';
import {ROSTER_ARMY_COLORS,armySecondaryColor} from '../src/art/army-roster-finish.js';

// Custom authored models supply their own panels and identification geometry.
const authored=new Set(['carrier','landing_craft','battleship','repair_ship','missile_ship','transport','patrol','submarine','frigate','hover','tesla','laser','shield_tank','tank','flamer','miner','heavy_miner','command','jammer','scout','builder','engineer','light_gunship','rocket','antiair','artillery','heavy_tank','destroyer','interceptor','heavy_interceptor','emp_bomber','bomber','recon_drone','air_transport','gunship','beam_gunship','bastion','mobile_fortress','cryo','base_vehicle','sonar_boat','amphibious_builder']);
function area(geometry,mask,component=0){
 const p=geometry.attributes.position;let total=0,marked=0;
 for(let i=0;i<p.count;i+=3){const a=new T.Vector3().fromBufferAttribute(p,i),b=new T.Vector3().fromBufferAttribute(p,i+1).sub(a),c=new T.Vector3().fromBufferAttribute(p,i+2).sub(a),value=b.cross(c).length()*.5;total+=value;if(mask.getComponent(i,component)>.5)marked+=value;}
 return marked/total;
}

test('every one of the 50 units and three marks has neutral army steel and isolated identification paint',()=>{
 assert.equal(UNITS.length,50);
 for(const d of UNITS)for(const level of [1,2,3]){
  const m=makeUnitModel(d.id,{level}),p=m.palette;
  assert.equal(m.root.userData.armyFinishVersion,1,`${d.id} Mk${level}: no unconverted roster branch`);
  assert.equal(p.army.color.getHexString(),ROSTER_ARMY_COLORS.hull.slice(1),d.id);assert.notEqual(p.army,p.teal);
  const neutral=p.army.color.clone(),equipment=p.light.color.clone(),weapon=p.steel.color.clone();p.teal.color.set('#e54f37');
  assert.ok(p.army.color.equals(neutral)&&p.light.color.equals(equipment)&&p.steel.color.equals(weapon),`${d.id}: team changes leave the body and equipment green`);
  assert.ok(p.army.roughness>=.75&&p.rubber.roughness>p.steel.roughness&&p.rubber.metalness<p.steel.metalness,d.id);
  if(!authored.has(d.id)){assert.equal(p.light.color.getHexString(),armySecondaryColor(d).slice(1));assert.equal(p.steel.color.getHexString(),ROSTER_ARMY_COLORS.steel.slice(1));}
  assert.ok(m.root.getObjectByName('FactionIdentification'));packBattleModel(m);const g=m.battlePacked.mesh.geometry;
  const ratio=area(g,g.attributes.battleSurface,2);assert.ok(ratio>0&&ratio<.12,`${d.id} Mk${level}: only sparse identification is recoloured (${ratio})`);
  assert.equal(m.battleCost.draws,1,d.id);m.update(.8,true,.7,{unloading:true});for(const muzzle of m.muzzles)assert.ok(muzzle.getWorldPosition(new T.Vector3()).toArray().every(Number.isFinite));m.dispose();
 }
});

test('new identification paint lies against exposed physical armour and follows its original assembly',()=>{
 for(const d of UNITS.filter(d=>!authored.has(d.id)))for(const level of [1,2,3]){
  const m=makeUnitModel(d.id,{level});m.root.updateMatrixWorld(true);const mark=m.root.getObjectByName('SurfaceIdentification'),p=mark.geometry.attributes.position,sources=[];
  assert.ok(mark&&mark.parent.userData.surfacePaint,d.id);m.root.traverse(o=>{if(o.isMesh&&o!==mark)sources.push(o);});
  for(let i=0;i<p.count;i+=3){
   const center=new T.Vector3();for(let j=0;j<3;j++)center.add(new T.Vector3().fromBufferAttribute(p,i+j).applyMatrix4(mark.matrixWorld));center.multiplyScalar(1/3);
   const hit=new T.Raycaster(center.clone().add(new T.Vector3(0,20,0)),new T.Vector3(0,-1,0)).intersectObjects(sources,false)[0];
   assert.ok(hit&&Math.abs(center.y-hit.point.y-.004)<.002,`${d.id} Mk${level}: identification is visible on the armour, not hovering or hidden underneath equipment`);
  }
  const host=mark.parent.parent,local=mark.getWorldPosition(new T.Vector3());host.rotation.y+=.7;m.root.updateMatrixWorld(true);
  assert.ok(mark.matrixWorld.elements.every(Number.isFinite));assert.equal(mark.parent.parent,host);assert.ok(local.toArray().every(Number.isFinite));m.dispose();
 }
});

test('all generic procedural branches have real manufacturing equipment within the original movement envelope at all marks',()=>{
 for(const d of UNITS.filter(d=>!authored.has(d.id)))for(const level of [1,2,3]){
  const m=makeUnitModel(d.id,{level}),data=m.root.userData;
  assert.ok(data.manufacturingParts.length>0,`${d.id} Mk${level}: geometry was upgraded along with the paint`);
  const envelope=new T.Box3(new T.Vector3().fromArray(data.manufacturingEnvelope.min),new T.Vector3().fromArray(data.manufacturingEnvelope.max));
  assert.ok(envelope.expandByScalar(.045).containsBox(new T.Box3().setFromObject(m.root)),`${d.id}: equipment does not overhang the original bridge/traffic envelope`);
  let triangles=0;m.root.traverse(o=>{if(!o.userData.manufacturingPart)return;o.traverse(part=>{if(part.isMesh)triangles+=(part.geometry.index?.count??part.geometry.attributes.position.count)/3;});});
  assert.ok(triangles>=64&&triangles<2200,`${d.id}: visible manufactured mesh with a bounded phone budget (${triangles})`);
  for(const name of data.manufacturingParts){const part=m.root.getObjectByName(name);assert.ok(part&&part.parent!==m.root||part?.userData.surfaceAttachment,`${d.id}: equipment belongs to the original physical assembly`);}
  m.dispose();
 }
});

test('every tactical and overview profile keeps a green hull with sparse independent team marks',()=>{
 for(const d of UNITS)for(const level of [1,2,3]){
  const g=makeTacticalGeometry(d.id,level),ratio=area(g,g.attributes.lodTeamMask);
  assert.ok(ratio>0&&ratio<.12,`${d.id} Mk${level}: tactical body is not team paint`);assert.ok(g.attributes.position.count/3<18000);assert.ok(g.attributes.lodSurface.array.some((v,i)=>i%2===0&&Math.abs(v-.79)<.001),`${d.id}: painted steel roughness reaches the tactical shader`);g.dispose();
 }
 const view=new StrategicView(new T.Group());
 for(const d of UNITS)for(const level of [1,2,3]){
  view.update([{id:1,kind:d.id,level,team:0,x:0,z:0},{id:2,kind:d.id,level,team:1,x:3,z:0}],0,{cameraHeight:200});
  const mesh=view.batches.get(`${d.id}:${level}:overview`).mesh,g=mesh.geometry,mask=g.attributes.lodTeamMask,color=g.attributes.color,hull=new T.Color(ROSTER_ARMY_COLORS.hull);let hullVertices=0;
  assert.ok(g.attributes.lodTeamShade&&g.attributes.lodTeamShade.count===color.count&&g.attributes.lodTeamShade.array.every(value=>value===1),`${d.id}: overview shader has an explicit identification shade rather than a black default attribute`);
  for(let i=0;i<color.count;i++)if(mask.getX(i)===0&&Math.abs(color.getX(i)-hull.r)<1e-6&&Math.abs(color.getY(i)-hull.g)<1e-6&&Math.abs(color.getZ(i)-hull.b)<1e-6)hullVertices++;
  assert.ok(hullVertices>40,`${d.id} Mk${level}: actual neutral army hull in overview`);assert.ok(area(g,mask)>0&&area(g,mask)<.12,d.id);
  const own=new T.Color(),enemy=new T.Color();mesh.getColorAt(0,own);mesh.getColorAt(1,enemy);assert.ok(!own.equals(enemy));
 }
 view.clear();
});

test('weapon optics keep distinct technology colours while installed armour and radars use army steel',()=>{
 const profiles=['flamer','tesla','cryo','laser','minigun_mech'],colours=new Map();
 for(const id of profiles){const m=makeUnitModel(id,{level:3});colours.set(id,m.palette.glass.color.getHex());applyModuleModels(m,UNITS.find(d=>d.id===id),['radar','heat_armor']);const kit=m.root.getObjectByName('InstalledModules');
  kit.traverse(o=>{if(o.isMesh)assert.notEqual(o.material,m.palette.teal,'module shells do not become giant team-coloured panels');});assert.equal(m.palette.army.color.getHexString(),ROSTER_ARMY_COLORS.hull.slice(1));m.dispose();
 }
 assert.notEqual(colours.get('flamer'),colours.get('tesla'));assert.notEqual(colours.get('cryo'),colours.get('tesla'));assert.notEqual(colours.get('laser'),colours.get('minigun_mech'));
});
