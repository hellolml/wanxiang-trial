import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {BattleView} from '../src/units/battle-view.js';
import {StrategicView} from '../src/rts/strategic-view.js';
import {statsFor} from '../src/rts/definitions.js';
import {makeBuildingModel} from '../src/rts/building-models.js';
import {makeUnitModel} from '../src/units/models.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';
import {makeTacticalGeometry} from '../src/units/tactical-model.js';
import {BattleModelCache} from '../src/units/battle-model-cache.js';
import {UTILITY_ARMY_COLORS} from '../src/art/military-utility-palette.js';

const maskedArea=(geometry,channel,component=0)=>{
 const p=geometry.attributes.position,mask=geometry.attributes[channel],a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();let total=0,faction=0;
 for(let i=0;i<p.count;i+=3){a.fromBufferAttribute(p,i);b.fromBufferAttribute(p,i+1).sub(a);c.fromBufferAttribute(p,i+2).sub(a);const area=b.cross(c).length()*.5;total+=area;if(mask.getComponent(i,component)>.5)faction+=area;}
 return faction/total;
};

test('both sides of each recessed wheel rim face outward and curved tyres retain their shading',()=>{
 for(const kind of ['scout','builder','engineer']){
  const m=makeUnitModel(kind);m.root.updateMatrixWorld(true);let rims=0,tyres=0;
  m.root.traverse(o=>{
   if(o.name==='RecessedMilitaryWheelRim'){
    const center=new T.Box3().setFromObject(o).getCenter(new T.Vector3()),side=Math.sign(center.x);
    const hit=new T.Raycaster(new T.Vector3(center.x+side,center.y+.07,center.z),new T.Vector3(-side,0,0)).intersectObject(o)[0];
    assert.ok(hit,'the outside of each rim is visible, including mirrored wheels');
    assert.ok(hit.face.normal.x*side>.9);rims++;
   }
   if(o.name==='CurvedAllTerrainTyre'){
    const n=o.geometry.attributes.normal;assert.ok(n.array.every(Number.isFinite));
    for(let i=0;i<n.count;i++)assert.ok(Math.abs(Math.hypot(n.getX(i),n.getY(i),n.getZ(i))-1)<1e-5);
    assert.ok(o.geometry.attributes.color.array.every(v=>v>.5&&v<=1));tyres++;
   }
  });
  assert.equal(rims,4);assert.equal(tyres,4);m.dispose();
 }
});

test('utility vehicles retain four actual wheel pivots, grounded tyres and readable role silhouettes',()=>{
 for(const kind of ['scout','builder','engineer'])for(const level of [1,2,3]){
  const m=makeUnitModel(kind,{level});assert.equal(m.root.userData.assetSource,'ITHappy Military Free / Hummer_003');m.root.updateMatrixWorld(true);
  const bounds=new T.Box3().setFromObject(m.root);assert.ok(Math.abs(bounds.min.y)<1e-4);assert.ok(bounds.max.x<1.1&&bounds.min.x> -1.1);assert.ok(bounds.max.z<1.6&&bounds.min.z> -1.6);
  const wheels=[];m.root.traverse(o=>{if(o.isGroup&&o.name.startsWith('Wheel_001'))wheels.push(o);});assert.equal(wheels.length,4);const old=wheels.map(o=>o.quaternion.clone());m.update(1,true,.5);for(let i=0;i<4;i++)assert.ok(wheels[i].quaternion.angleTo(old[i])>.1);const stopped=wheels.map(o=>o.quaternion.clone());m.update(2,false,0);for(let i=0;i<4;i++)assert.ok(wheels[i].quaternion.angleTo(stopped[i])<1e-6);
  assert.ok(m.root.getObjectByName(kind==='scout'?'ScoutSensor':kind==='builder'?'ConstructionCrane':'RepairArm'));assert.ok(m.muzzles.length);assert.ok(m.muzzles.every(o=>o.getWorldPosition(new T.Vector3()).toArray().every(Number.isFinite)));m.dispose();
 }
});

test('service bed is truly open while recon roof stays closed, and muzzle follows gun recoil',()=>{
 const height=m=>{m.root.updateMatrixWorld(true);return new T.Raycaster(new T.Vector3(0,3,-.45),new T.Vector3(0,-1,0)).intersectObject(m.root,true)[0]?.point.y;};
 const scout=makeUnitModel('scout'),builder=makeUnitModel('builder');assert.ok(height(scout)>1.05);assert.ok(height(builder)<1.02);
 scout.root.updateMatrixWorld(true);const before=scout.muzzles[0].getWorldPosition(new T.Vector3());scout.update(0,false,1);scout.root.updateMatrixWorld(true);const after=scout.muzzles[0].getWorldPosition(new T.Vector3());assert.ok(Math.abs(before.z-after.z-.1)<1e-6);assert.ok(before.y>1.4&&before.z>.9);scout.dispose();builder.dispose();
});

test('vehicle atlas shading survives one-draw battle packing and bounded tactical geometry',()=>{
 for(const kind of ['scout','builder','engineer'])for(const level of [1,2,3]){
  const m=makeUnitModel(kind,{level});let darkestHull=Infinity;m.root.traverse(o=>{if(o.isMesh&&o.material===m.palette.army){const shade=o.geometry.attributes.color;for(let i=0;i<shade.count;i++)darkestHull=Math.min(darkestHull,shade.getX(i)*m.palette.army.color.r);}});
  packBattleModel(m);let released=false;m.battlePacked.mesh.material.addEventListener('dispose',()=>released=true);assert.equal(m.battleCost.draws,1);assert.ok(m.battlePacked.mesh.geometry.attributes.battleShade.array.some(v=>v<245));
  m.update(1,true,1);m.root.updateMatrixWorld(true);m.battlePacked.skeleton.update();assert.ok(m.battlePacked.skeleton.boneMatrices.every(Number.isFinite));
  const g=makeTacticalGeometry(kind,level);assert.ok(g.attributes.position.count/3<8000);assert.ok(g.attributes.color.array.some(v=>v<.1));assert.ok(g.attributes.color.array.some((v,i)=>i%3===0&&Math.abs(v-darkestHull)<1e-6&&g.attributes.lodTeamMask.getX(i/3)===0),'authored atlas shade is baked into the neutral hull colour');g.dispose();m.dispose();assert.equal(released,true);
 }
});

test('shared vertex-shaded palettes give every plain attachment a white tint instead of rendering black',()=>{
 for(const kind of ['scout','builder','engineer','hq','factory'])for(const level of [1,2,3]){
  const model=['hq','factory'].includes(kind)?makeBuildingModel(kind,{level}):makeUnitModel(kind,{level});
  model.root.traverse(o=>{if(!o.isMesh||!o.material.vertexColors)return;const color=o.geometry.attributes.color;assert.ok(color,`${kind} Mk${level}: ${o.name} lacks a vertex tint`);assert.equal(color.count,o.geometry.attributes.position.count);assert.ok(color.array.every(Number.isFinite));});
  model.dispose();
 }
});

test('near and tactical vehicles keep the same visible footprint through a detail transition',()=>{
 for(const kind of ['scout','builder','engineer']){
  const unit={id:1,kind,team:0,x:0,z:0,hp:statsFor({kind}).hp,level:1,heading:0,shield:0,queue:[],buildRemaining:0,modules:[]},sim={units:[unit],map:'frontier',world:{minX:-39,maxX:39,minZ:-25,maxZ:26,coastZ:-11.5},oil:[],nodes:[],time:0,fogEnabled:false,projectiles:[],firePatches:[],wrecks:[]};
  const camera=new T.PerspectiveCamera(50,1.5,.1,500);camera.position.set(0,18,15);camera.lookAt(0,0,0);camera.updateMatrixWorld();
  const view=new BattleView(new T.Scene());view.reset(sim);view.update(sim,0,new Set([1]),camera);assert.equal(view.actors.get(1).model.palette.army.color.getHexString(),UTILITY_ARMY_COLORS.hull.slice(1));const near=view.actors.get(1).model.root;near.updateMatrixWorld(true);const a=new T.Box3().setFromObject(near).getSize(new T.Vector3());
  const medium=new StrategicView(new T.Group());medium.update([unit],0,{cameraHeight:44});const batch=medium.batches.get(`${kind}:1`).mesh,matrix=new T.Matrix4();batch.getMatrixAt(0,matrix);const b=new T.Box3().setFromBufferAttribute(batch.geometry.attributes.position).applyMatrix4(matrix).getSize(new T.Vector3());
  assert.ok(a.x>=1&&a.x<1.3);assert.ok(Math.abs(a.x-b.x)<.04);assert.ok(Math.abs(a.z-b.z)<.04);view.dispose();medium.clear();
 }
});

test('authored grey-green utility hulls retain their paint at every upgrade and tint only small team identification panels',()=>{
 for(const kind of ['scout','builder','engineer'])for(const level of [1,2,3]){
  const model=makeUnitModel(kind,{level});assert.equal(model.palette.army.color.getHexString(),UTILITY_ARMY_COLORS.hull.slice(1));assert.equal(model.palette.ceramic.color.getHexString(),UTILITY_ARMY_COLORS.armour.slice(1));assert.equal(model.palette.light.color.getHexString(),UTILITY_ARMY_COLORS.equipment.slice(1));
  assert.ok(model.root.getObjectByName('FactionIdentification'));assert.notEqual(model.palette.army,model.palette.teal);const originalHull=model.palette.army.color.clone();model.palette.teal.color.set('#e95436');assert.ok(model.palette.army.color.equals(originalHull));
  model.root.updateMatrixWorld(true);const door=new T.Raycaster(new T.Vector3(2,.72,.17),new T.Vector3(-1,0,0)).intersectObject(model.root,true)[0];assert.equal(door.object.material,model.palette.teal,'team plate lies on the door exterior instead of inside the cab');
  const roofHits=new T.Raycaster(new T.Vector3(0,3,.17),new T.Vector3(0,-1,0)).intersectObject(model.root,true),roofMark=roofHits.find(h=>h.object.material===model.palette.teal),roof=roofHits.find(h=>h.object.material===model.palette.ceramic&&h.point.y<1.3);assert.ok(roofMark.point.y-roof.point.y>0&&roofMark.point.y-roof.point.y<.025,'roof identification lies against the actual cab surface');
  packBattleModel(model);for(const range of model.battlePacked.ranges.filter(r=>r.source.material===model.palette.army)){const surface=model.battlePacked.mesh.geometry.attributes.battleSurface;for(let i=range.start;i<range.start+range.count;i++)assert.equal(surface.getZ(i),0,'authored hull cannot be overwritten by the team uniform');}
  assert.ok(maskedArea(model.battlePacked.mesh.geometry,'battleSurface',2)>0);assert.ok(maskedArea(model.battlePacked.mesh.geometry,'battleSurface',2)<.12,`${kind} Mk${level}: faction paint stays on identification equipment`);
  const tactical=makeTacticalGeometry(kind,level);assert.ok(maskedArea(tactical,'lodTeamMask')>0);assert.ok(maskedArea(tactical,'lodTeamMask')<.12);model.dispose();tactical.dispose();
 }
});

test('pooled teams and overview LOD preserve neutral utility bodies while carrying independent identification colours',()=>{
 const cache=new BattleModelCache(),factory=()=>packBattleModel(makeUnitModel('scout',{battle:true})),a=cache.acquire('scout',factory),b=cache.acquire('scout',factory);
 a.palette.teal.color.set('#e95436');b.palette.teal.color.set('#298be0');assert.equal(a.palette.army.color.getHexString(),UTILITY_ARMY_COLORS.hull.slice(1));assert.equal(b.palette.army.color.getHexString(),UTILITY_ARMY_COLORS.hull.slice(1));assert.notEqual(a.palette.teal.color.getHex(),b.palette.teal.color.getHex());cache.dispose();
 for(const kind of ['scout','builder','engineer']){
  const view=new StrategicView(new T.Group());view.update([{id:1,kind,team:0,x:0,z:0,level:1},{id:2,kind,team:1,x:3,z:0,level:1}],0,{cameraHeight:200});const mesh=view.batches.get(`${kind}:1:overview`).mesh,mask=mesh.geometry.attributes.lodTeamMask,colors=mesh.geometry.attributes.color,hull=new T.Color(UTILITY_ARMY_COLORS.hull);let neutralHull=0;
  for(let i=0;i<colors.count;i++)if(mask.getX(i)===0&&Math.abs(colors.getX(i)-hull.r)<1e-6&&Math.abs(colors.getY(i)-hull.g)<1e-6&&Math.abs(colors.getZ(i)-hull.b)<1e-6)neutralHull++;
  assert.ok(neutralHull>100);assert.ok(maskedArea(mesh.geometry,'lodTeamMask')>0&&maskedArea(mesh.geometry,'lodTeamMask')<.08);const own=new T.Color(),enemy=new T.Color();mesh.getColorAt(0,own);mesh.getColorAt(1,enemy);assert.ok(!own.equals(enemy));view.clear();
 }
});
