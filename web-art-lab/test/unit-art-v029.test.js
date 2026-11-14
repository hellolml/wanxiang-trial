import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createHash} from 'node:crypto';
import {ENTITIES} from '../src/rts/definitions.js';
import {makeUnitModel} from '../src/units/models.js';
import {makeBuildingModel} from '../src/rts/building-models.js';
import {makeTacticalGeometry,tacticalMaterial} from '../src/units/tactical-model.js';
import {StrategicView} from '../src/rts/strategic-view.js';
import {BattleView} from '../src/units/battle-view.js';
import {createMapWorld,TERRAIN} from '../src/rts/maps.js';
import {BRIDGE_HEIGHT} from '../src/rts/terrain-elevation.js';

const make=(kind,level)=>ENTITIES[kind].structure?makeBuildingModel(kind,{level}):makeUnitModel(kind,{battle:true,level});
const triangles=root=>{let count=0;root.traverse(o=>{if(o.isMesh)count+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;});return count;};

test('all 71 platforms and all three upgrade marks carry saturated armour, gunmetal and copper rather than ivory',()=>{
 assert.equal(Object.keys(ENTITIES).length,71);
 const representative=new Map();
 for(const [kind,d] of Object.entries(ENTITIES))for(const level of [1,2,3]){
  const model=make(kind,level),p=model.palette,hsl=p.light.color.getHSL({});
  assert.ok(hsl.s>(p.army?.15:.25),`${kind} Mk${level}: secondary armour has deliberate pigment`);
  assert.ok(hsl.l<.3,`${kind} Mk${level}: armour is not near-white under neutral lighting`);
  assert.notEqual(p.steel.color.getHex(),p.light.color.getHex(),`${kind}: weapon metal differs from armour`);
  assert.ok(p.rubber.roughness>p.steel.roughness);assert.ok(p.edge.metalness>.5);
  if(level===1)representative.set(kind,p.light.color.getHex());model.dispose();
 }
 assert.notEqual(representative.get('tank'),representative.get('flamer'));
 assert.notEqual(representative.get('flamer'),representative.get('tesla'));
 assert.notEqual(representative.get('builder'),representative.get('tank'));
 assert.notEqual(representative.get('interceptor'),representative.get('battleship'));
});

test('tactical LOD retains every platform and upgrade silhouette as one finite palette mesh',()=>{
 for(const [kind,d]of Object.entries(ENTITIES)){
  let previous='';
  for(const level of [1,2,3]){
   const g=makeTacticalGeometry(kind,level),p=g.attributes.position,colors=g.attributes.color,mask=g.attributes.lodTeamMask;
   assert.ok(p.count/3>500,`${kind}: true machinery instead of a handful of boxes`);
   assert.ok(p.count/3<18000,`${kind}: bounded mid-distance tessellation (${p.count/3})`);
   assert.equal(colors.count,p.count);assert.equal(mask.count,p.count);assert.equal(g.attributes.lodSurface.count,p.count);
   assert.ok([...mask.array].includes(0)&&[...mask.array].includes(1),`${kind}: independent faction and neutral panels`);
   assert.ok(p.array.every(Number.isFinite));assert.ok(g.attributes.normal.array.every(Number.isFinite));
   const hash=createHash('sha1').update(Buffer.from(p.array.buffer)).digest('hex');assert.notEqual(hash,previous,`${kind}: Mk${level} has real upgrade equipment`);previous=hash;
   assert.ok(g.userData.sourceMeshes>=4);if(d.damage>0)assert.ok(g.userData.muzzleCount>0,`${kind}: retained weapon mounts`);g.dispose();
  }
 }
});

test('tank tracks, round cannons, aircraft wings, deck turrets and factory equipment survive mid-distance reduction',()=>{
 for(const [kind,expected]of [['tank',['Chassis','Wheel_','RecoilCannon','Turret']],['battleship',['Hull','DeckTurret','RecoilCannon']],['interceptor',['Aircraft','SweptWing']],['factory',['Hull','AssemblyGantry']],['extractor',['Hull','SecondaryPump']]]){
  const model=make(kind,3),g=makeTacticalGeometry(kind,3);model.root.position.set(0,0,0);const b=new T.Box3().setFromObject(model.root),c=g.boundingBox;
  assert.ok(b.min.distanceTo(c.min)<.12&&b.max.distanceTo(c.max)<.12,`${kind}: matching silhouette bounds`);
  for(const name of expected)assert.ok(g.userData.components.some(c=>c.includes(name)),`${kind}: ${name}`);
  assert.ok(g.attributes.position.count/3<triangles(model.root)*.75,`${kind}: less than 75% of inspection geometry`);
  const normals=g.attributes.normal.array;assert.ok(normals.some(n=>Math.abs(n)>.1&&Math.abs(n)<.9),`${kind}: curved surface normals survive`);model.dispose();g.dispose();
 }
});

test('tactical GLSL preserves Three color initialization and role colour, metal and emissive channels',()=>{
 assert.match(T.ShaderChunk.color_pars_vertex,/varying vec[34] vColor/);
 const m=tacticalMaterial(),shader={vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};m.onBeforeCompile(shader);
 assert.match(shader.vertexShader,/#include <color_vertex>/);assert.doesNotMatch(shader.vertexShader,/vColor\s*=\s*vec4/);
 assert.match(shader.vertexShader,/vColor\.rgb = mix\(color, instanceColor.rgb \* lodTeamShade, lodTeamMask\)/);
 assert.match(shader.fragmentShader,/roughnessFactor \*= vLodSurface.x/);assert.match(shader.fragmentShader,/totalEmissiveRadiance \+= vLodEmission/);m.dispose();
});

test('default camera keeps a 100-tank army detailed in a single batch and zoom hysteresis avoids boundary flicker',()=>{
 const units=Array.from({length:100},(_,i)=>({id:i+1,kind:'tank',level:1,team:i%2,x:i%10*2,z:Math.floor(i/10)*2})),view=new StrategicView(new T.Group());
 view.update(units,0,{cameraHeight:44});assert.equal(view.detailKeys.size,100);assert.equal(view.batches.size,1);assert.ok(view.tacticalTriangles<900000);
 const mesh=view.batches.get('tank:1').mesh;assert.equal(mesh.geometry.userData.detail,'tactical');const version=mesh.instanceMatrix.version;view.update(units,0,{cameraHeight:98});assert.equal(view.detailKeys.size,100);assert.equal(mesh.instanceMatrix.version,version);
 view.update(units,0,{cameraHeight:106});assert.equal(view.detailKeys.size,0);assert.equal([...view.batches.values()].filter(b=>b.mesh.visible).length,1);
 view.update(units,0,{cameraHeight:95});assert.equal(view.detailKeys.size,0);view.update(units,0,{cameraHeight:86});assert.equal(view.detailKeys.size,100);
 assert.equal(view.batches.get('tank:1').mesh,mesh,'returning to base reuses the original palette mesh');view.clear();
});


test('land armour and UI climb real bridge decks while naval and air instances retain safe clearance',()=>{
 const world=createMapWorld('river-crossing',2),index=world.terrain.indexOf(TERRAIN.BRIDGE);assert.ok(index>=0);
 const x=world.minX+(index%world.cols+.5)*world.cellSize,z=world.minZ+(Math.floor(index/world.cols)+.5)*world.cellSize;
 const units=['tank','carrier','interceptor'].map((kind,i)=>({id:i+1,kind,team:0,level:3,hp:ENTITIES[kind].hp,x,z,heading:0,queue:[],modules:[],buildRemaining:0}));
 const sim={world,units,map:'frontier',time:0,fogEnabled:false,projectiles:[],firePatches:[],wrecks:[],nodes:[],oil:[]};
 const view=new BattleView(new T.Scene());view.reset(sim);view.update(sim,0,new Set([1]),new T.PerspectiveCamera(50,1.5,.1,1000));
 assert.ok(Math.abs(view.actors.get(1).model.root.position.y-BRIDGE_HEIGHT)<.01);assert.ok(Math.abs(view.actors.get(1).ring.position.y-BRIDGE_HEIGHT-.19)<.01);assert.ok(Math.abs(view.actors.get(1).health.position.y-BRIDGE_HEIGHT-2.2)<.01);
 assert.ok(new T.Box3().setFromObject(view.actors.get(2).model.root).max.y<BRIDGE_HEIGHT-.5,'highest Mk3 carrier fits under the bridge');assert.ok(view.actors.get(3).model.root.position.y>5,'aircraft pass over bridge traffic');view.dispose();
 const lod=new StrategicView(new T.Group());for(let frame=0;frame<2;frame++)lod.update(units,0,{world,focus:{x,z}});
 for(const [kind,y]of [['tank',BRIDGE_HEIGHT],['carrier',-.05],['interceptor',5.2]]){const matrix=new T.Matrix4();lod.batches.get(`${kind}:3`).mesh.getMatrixAt(0,matrix);assert.ok(Math.abs(new T.Vector3().setFromMatrixPosition(matrix).y-y)<.001,kind);}
 lod.clear();
});
