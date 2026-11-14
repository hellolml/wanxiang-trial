import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeUnitModel} from '../src/units/models.js';
import {packBattleModel} from '../src/units/battle-model-packing.js';
import {makeTacticalGeometry} from '../src/units/tactical-model.js';
import {StrategicView} from '../src/rts/strategic-view.js';
import {TANK_ARMY_COLORS} from '../src/art/military-tank-palette.js';
import {armyCamouflageColors} from '../src/art/military-tank.js';
import archive from '../src/art/military-tank-data.js';

function factionArea(g,channel,component=0){
 const vertices=g.attributes.position,mask=g.attributes[channel];let total=0,faction=0;
 for(let i=0;i<vertices.count;i+=3){
  const a=new T.Vector3().fromBufferAttribute(vertices,i),b=new T.Vector3().fromBufferAttribute(vertices,i+1).sub(a),c=new T.Vector3().fromBufferAttribute(vertices,i+2).sub(a),area=b.cross(c).length()*.5;
  total+=area;if(mask.getComponent(i,component)>.5)faction+=area;
 }
 return faction/total;
}

test('tank hull and wheel paint remain neutral when team changes at all three marks',()=>{
 for(const level of [1,2,3]){
  const model=makeUnitModel('tank',{level}),hull=model.palette.army.color.clone(),armour=model.palette.ceramic.color.clone();
  model.palette.teal.color.set('#e95436');assert.ok(model.palette.army.color.equals(hull));assert.ok(model.palette.ceramic.color.equals(armour));
  const painted=[];model.root.traverse(o=>{if(o.isMesh&&o.name.endsWith('_teal'))painted.push(o);});
  assert.ok(painted.length>=18);assert.ok(painted.every(o=>o.material===model.palette.army),'wheel hubs and original armour are independent painted steel');
  packBattleModel(model);const packed=model.battlePacked.mesh.geometry;
  for(const range of model.battlePacked.ranges.filter(r=>r.source.material===model.palette.army))for(let i=range.start;i<range.start+range.count;i++)assert.equal(packed.attributes.battleSurface.getZ(i),0);
  assert.ok(factionArea(packed,'battleSurface',2)>.007&&factionArea(packed,'battleSurface',2)<.03,'identification stays sparse even on the upgraded tank');
  assert.equal(model.battleCost.draws,1);model.dispose();
 }
});

test('identification paint follows the actual cast turret surfaces and moves with the turret',()=>{
 const model=makeUnitModel('tank');model.root.updateMatrixWorld(true);
 const markings=model.root.getObjectByName('FactionIdentification'),sources=[];
 model.turret.traverse(o=>{if(o.isMesh&&!markings.children.includes(o)&&o.parent!==model.barrel)sources.push(o);});
 let count=0;
 for(const patch of markings.children){
  const vertices=patch.geometry.attributes.position,side=patch.name.endsWith('_-1')?-1:1,roof=patch.name.startsWith('Roof');
  for(let i=0;i<vertices.count;i+=3){
   const centre=new T.Vector3();for(let j=0;j<3;j++)centre.add(new T.Vector3().fromBufferAttribute(vertices,i+j).applyMatrix4(patch.matrixWorld));centre.multiplyScalar(1/3);
   const origin=centre.clone(),direction=new T.Vector3();if(roof){origin.y=3;direction.y=-1;}else{origin.x=side*3;direction.x=-side;}
   const hit=new T.Raycaster(origin,direction).intersectObjects(sources,false)[0];
   assert.ok(hit&&hit.point.distanceTo(centre)<.017,`${patch.name}: paint lies against an exposed armour face`);count++;
  }
 }
 assert.ok(count>30&&count<400,'surface conformance is baked without a dense decal mesh');
 const mark=markings.children.find(o=>o.name==='RoofIdentification'),before=mark.getWorldPosition(new T.Vector3());model.turret.rotation.y=Math.PI/2;model.root.updateMatrixWorld(true);
 const after=mark.getWorldPosition(new T.Vector3());assert.ok(after.distanceTo(before)<1e-5,'paint uses the original turret pivot');
 const localPoint=new T.Vector3().fromBufferAttribute(mark.geometry.attributes.position,0),rotated=localPoint.clone().applyMatrix4(mark.matrixWorld);assert.ok(rotated.distanceTo(localPoint.clone().add(before))>.1,'paint geometry rotates with cast armour');model.dispose();
});

test('original camouflage shading and broad manufactured panel shade survive mobile packing',()=>{
 const model=makeUnitModel('tank');
 archive.nodes.forEach(node=>node.parts.filter(part=>part.material==='camouflage').forEach(part=>{
  const source=model.root.getObjectByName(`${node.name}_camouflage`);assert.deepEqual(source.geometry.attributes.color.array,armyCamouflageColors(part.colors));
 }));
 const plain=model.root.getObjectByName('Tank_006_teal'),shade=plain.geometry.attributes.color.array;assert.ok(Math.min(...shade)<.85);assert.ok(Math.max(...shade)>.97,'the roof and underside have readable material depth');
 const g=makeTacticalGeometry('tank',3);assert.ok(g.attributes.position.count/3<9000);assert.ok(factionArea(g,'lodTeamMask')>.007&&factionArea(g,'lodTeamMask')<.03);
 const surfaces=g.attributes.lodSurface.array;assert.ok(surfaces.some((v,i)=>i%2===0&&Math.abs(v-.79)<.001));assert.ok(surfaces.some((v,i)=>i%2===0&&Math.abs(v-.47)<.001),'paint and gunmetal retain distinct roughness in tactical rendering');g.dispose();model.dispose();
});

test('powered tank optics retain restrained emission through the packed mobile material',()=>{
 const model=makeUnitModel('tank');packBattleModel(model);const {ranges,mesh}=model.battlePacked,emission=mesh.geometry.attributes.battleEmission;
 const optics=ranges.filter(range=>range.source.material===model.palette.glass),paint=ranges.filter(range=>range.source.material===model.palette.army);
 assert.equal(optics.length,2,'original driver and gunner optics remain separate from painted armour');
 for(const range of optics){
  const radiance=model.palette.glass.emissive.toArray().map(value=>value*model.palette.glass.emissiveIntensity);
  assert.ok(radiance.every(value=>value<.025),'powered optics stay subdued in daylight');
  for(let i=range.start;i<range.start+range.count;i++){
   assert.ok(emission.getZ(i)>0,'blue optical indicators survive packed material quantization');
   for(let channel=0;channel<3;channel++)assert.ok(Math.abs(emission.getComponent(i,channel)*4-radiance[channel])<=2/255+1e-6,'packed radiance matches source optics within quantization precision');
  }
 }
 for(const range of paint)for(let i=range.start;i<range.start+range.count;i++)assert.equal(emission.getX(i)+emission.getY(i)+emission.getZ(i),0,'army paint does not become emissive');model.dispose();
});

test('tank overview preserves army-green body for opposing teams while identification stays independent',()=>{
 for(const level of [1,2,3]){
  const view=new StrategicView(new T.Group()),units=[0,1].map(team=>({id:team+1,kind:'tank',team,x:team*3,z:0,level}));view.update(units,0,{cameraHeight:200});
  const batch=view.batches.get(`tank:${level}:overview`).mesh,g=batch.geometry,mask=g.attributes.lodTeamMask,colors=g.attributes.color,hull=new T.Color(TANK_ARMY_COLORS.hull);let neutral=0;
  for(let i=0;i<colors.count;i++)if(mask.getX(i)===0&&Math.abs(colors.getX(i)-hull.r)<1e-6&&Math.abs(colors.getY(i)-hull.g)<1e-6&&Math.abs(colors.getZ(i)-hull.b)<1e-6)neutral++;
  assert.ok(neutral>100);assert.ok(factionArea(g,'lodTeamMask')>.007&&factionArea(g,'lodTeamMask')<.03);
  const own=new T.Color(),enemy=new T.Color();batch.getColorAt(0,own);batch.getColorAt(1,enemy);assert.ok(!own.equals(enemy));view.clear();
 }
});
