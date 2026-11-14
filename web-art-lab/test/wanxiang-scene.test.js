import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {frameRTSHome,frameRTSOverview,clampRTSCamera,groundFootprint} from '../src/rts/camera-framing.js';
import {makeFrontier} from '../src/rts/terrain.js';
import {BaseBattle} from '../src/rts/base-battle.js';
import {disposeModel,makeUnitModel} from '../src/units/models.js';
import {makeBuildingModel} from '../src/rts/building-models.js';
import {ENTITIES} from '../src/rts/definitions.js';
import {StrategicView} from '../src/rts/strategic-view.js';

function setup(aspect=1.6){const camera=new T.PerspectiveCamera(34,aspect,.1,600),controls={target:new T.Vector3(),update(){camera.lookAt(this.target);camera.updateMatrixWorld();}};return{camera,controls};}
const world={minX:-39,maxX:39,minZ:-25,maxZ:26,coastZ:-11.5};

test('home is a readable north-facing RTS view showing headquarters, builders and factory',()=>{
 const {camera,controls}=setup(),sim=new BaseBattle({ai:false});frameRTSHome(camera,controls,sim.world,sim.spawnLocations[0]);
 assert.equal(controls.enableRotate,false);assert.equal(controls.screenSpacePanning,false);assert.ok(Math.abs(camera.position.x-controls.target.x)<1e-8);assert.ok(camera.position.y>camera.position.z-controls.target.z);
 for(const unit of sim.units.filter(u=>u.team===0)){
  const p=new T.Vector3(unit.x,1,unit.z).project(camera);assert.ok(Math.abs(p.x)<.95,`${unit.kind} horizontal framing`);assert.ok(p.y>-.7&&p.y<.9,`${unit.kind} visible above command deck`);
 }
});

test('panning cannot leave the battlefield empty, and clamping preserves zoom and pitch',()=>{
 for(const aspect of [1,1.6,2.4]){const {camera,controls}=setup(aspect);frameRTSHome(camera,controls,world,{x:-31,z:5});const relative=camera.position.clone().sub(controls.target);camera.position.add(new T.Vector3(500,0,500));controls.target.add(new T.Vector3(500,0,500));controls.update();assert.equal(clampRTSCamera(camera,controls,world),true);assert.ok(camera.position.clone().sub(controls.target).distanceTo(relative)<1e-8);const footprint=groundFootprint(camera);assert.ok(footprint.every(p=>p.x<=world.maxX+20.001&&p.x>=world.minX-20.001));assert.ok(footprint.every(p=>p.z<=world.maxZ+8.001&&p.z>=world.minZ-6.001));}
});

// Preserve the classic map and its former bottom-dock layout; valley-compound.test.js
// covers the default valley against the current side HUD on desktop and mobile.
test('actual opening model bounds clear top HUD and bottom dock at 960, 1280 and 1920 widths for every starting side',()=>{
 const models=new Map();
 const cornersOf=box=>{const points=[];for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z])points.push(new T.Vector3(x,y,z));return points;};
 const overlaps=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
 try{for(const [width,height,dock,rail,objectiveWidth,inspector]of [[960,600,154,66,225,274],[1280,780,184,76,267,310],[1920,1080,198,76,267,344]])for(const count of [2,4,32]){
  const sim=new BaseBattle({ai:false,playerCount:count,mapId:'jade-plains'});
  for(const team of [0,count-1]){
   const {camera,controls}=setup(width/height),base=sim.units.find(u=>u.kind==='hq'&&u.team===team);frameRTSHome(camera,controls,sim.world,base);
   for(const u of sim.units.filter(u=>u.team===team)){
    const structure=ENTITIES[u.kind].structure;let model=models.get(u.kind);if(!model){model=structure?makeBuildingModel(u.kind,{level:1}):makeUnitModel(u.kind,{battle:true,level:1});models.set(u.kind,model);}
    model.root.position.set(u.x,0,u.z);model.root.scale.setScalar(structure?1:.48);model.root.rotation.y=structure?0:u.heading;
    const points=cornersOf(new T.Box3().setFromObject(model.root)).map(p=>{p.project(camera);return{x:(p.x+1)*width/2,y:(1-p.y)*height/2};}),rect={left:Math.min(...points.map(p=>p.x)),right:Math.max(...points.map(p=>p.x)),top:Math.min(...points.map(p=>p.y)),bottom:Math.max(...points.map(p=>p.y))},label=`${width}×${height}, ${count} players, team ${team}, ${u.kind}`;
    assert.ok(rect.top>=rail+6,`${label}: roof clears rail (${rect.top})`);assert.ok(rect.bottom<=height-dock-(height<=640?9:width>=1500?18:14)-5,`${label}: base clears dock (${rect.bottom})`);
    if(u.kind==='hq')assert.ok(rect.bottom-rect.top>height*.2,`${label}: full headquarters remains large and readable`);
    assert.ok(!overlaps(rect,{left:0,right:objectiveWidth+20,top:0,bottom:166}),`${label}: clear of objective`);
    assert.ok(!overlaps(rect,{left:width-inspector-18,right:width,top:height-(width>=1500?306:width<=1150?231:270)-18,bottom:height}),`${label}: clear of commands`);
   }
  }
 }}finally{for(const model of models.values())model.dispose();}
});

test('strategic view stays inside small and 32-player maps without a clipped far plane',()=>{
 for(const count of [2,4,32]){const {camera,controls}=setup(1.6),sim=new BaseBattle({ai:false,playerCount:count});frameRTSOverview(camera,controls,sim.world);for(const p of groundFootprint(camera)){assert.ok(p.x>=sim.world.minX-1e-5&&p.x<=sim.world.maxX+1e-5&&p.z>=sim.world.minZ-1e-5&&p.z<=sim.world.maxZ+1e-5);}assert.ok(camera.far>camera.position.distanceTo(controls.target)*2);}
});

test('Wanxiang battlefield uses paved supply road, jade water and continuous scenic apron with bounded draw calls',()=>{
 for(const width of [78,1408]){const root=makeFrontier({...world,minX:-width/2,maxX:width/2});assert.equal(root.userData.surfaceStyle,'wanxiang-jade-courtyard');for(const name of ['PlayableLand','JadeWater','StoneSupplyRoad','ScenicApron','BaseCourtyards'])assert.ok(root.getObjectByName(name),name);const land=root.getObjectByName('PlayableLand'),road=root.getObjectByName('StoneSupplyRoad');assert.notEqual(land.material,road.material);assert.ok(road.material.map.isDataTexture);assert.ok(new Set(road.material.map.image.data).size>20);const size=new T.Box3().setFromObject(root.getObjectByName('ScenicApron')).getSize(new T.Vector3());assert.ok(size.x>=width+100);let draws=0,triangles=0;root.traverse(o=>{if(o.isMesh){draws++;triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;}});assert.ok(draws<=12,`bounded terrain draw calls: ${draws}`);assert.ok(triangles<50000,`bounded terrain triangles: ${triangles}`);let disposed=false;road.material.map.addEventListener('dispose',()=>disposed=true);disposeModel(root);assert.equal(disposed,true);}
});

test('strategic silhouettes keep neutral armour and gold trim while faction paint alone changes team color',()=>{
 const view=new StrategicView(new T.Group());view.update([{id:1,kind:'tank',level:3,team:0,x:0,z:0},{id:2,kind:'tank',level:3,team:1,x:4,z:0}],0);
 const mesh=view.batches.get('tank:3').mesh,mask=mesh.geometry.getAttribute('lodTeamMask'),color=mesh.geometry.getAttribute('color');assert.equal(mesh.count,2);assert.equal(view.root.children.length,1);assert.ok([...mask.array].includes(0));assert.ok([...mask.array].includes(1));assert.equal(color.count,mask.count);assert.equal(mesh.material.vertexColors,true);
 const shader={vertexShader:T.ShaderLib.standard.vertexShader};mesh.material.onBeforeCompile(shader);assert.ok(shader.vertexShader.includes('mix(color, instanceColor.rgb * lodTeamShade, lodTeamMask)'));assert.ok(shader.vertexShader.includes('#include <color_vertex>'),'Three owns vec3/vec4 color initialization');assert.ok(!shader.vertexShader.includes('vColor = vec4(color, 1.0)'),'RGB tinting does not replace engine-owned color/alpha initialization');const versions=[mesh.instanceMatrix.version,mesh.instanceColor.version];view.update([{id:1,kind:'tank',level:3,team:0,x:0,z:0},{id:2,kind:'tank',level:3,team:1,x:4,z:0}],0);assert.deepEqual([mesh.instanceMatrix.version,mesh.instanceColor.version],versions);view.clear();
});
