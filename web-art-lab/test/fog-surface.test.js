import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {BattleView} from '../src/units/battle-view.js';
import {createMapWorld,TERRAIN} from '../src/rts/maps.js';
import {terrainSurfaceElevation,BRIDGE_HEIGHT} from '../src/rts/terrain-elevation.js';

function simulation(world){return{world,map:'frontier',time:0,fogEnabled:true,units:[],visibility:{0:new Set()},visibilityCells:{0:{}},explored:{0:{}}};}
function fogView(sim){const view=new BattleView(new T.Scene(),{localTeam:0,strategic:true});view.sim=sim;view.visibleEntities=[];view.resetFog(sim);return view;}

test('new-map fog follows every actual bridge/ramp vertex and overlays protruding unexplored rocks',()=>{
 const world=createMapWorld('river-crossing',2),view=fogView(simulation(world)),fog=view.fog,positions=fog.geometry.attributes.position;
 assert.ok(positions.count>1000);assert.equal(fog.material.depthTest,false);assert.equal(fog.material.depthWrite,false);assert.equal(fog.renderOrder,1000);fog.updateMatrixWorld(true);
 let deck=0,ramps=0;for(let i=0;i<positions.count;i++){
  const point=new T.Vector3().fromBufferAttribute(positions,i).applyMatrix4(fog.matrixWorld),expected=terrainSurfaceElevation(world,point)+.85;
  assert.ok(Math.abs(point.y-expected)<.00001,`fog vertex ${i} lies above shared terrain field`);
  if(Math.abs(point.y-.85-BRIDGE_HEIGHT)<.00001)deck++;else if(point.y>.86)ramps++;
 }
 assert.ok(deck>0,'fog reaches the 3.2m bridge deck');assert.ok(ramps>0,'fog follows the sloping approach');assert.ok([...fog.userData.data].filter((_,i)=>i%4===3).every(alpha=>alpha===249));view.dispose();
});

test('visible bridge units reveal their actual fog texel while unexplored cells retain opaque coverage',()=>{
 const world=createMapWorld('river-crossing',2),index=world.terrain.indexOf(TERRAIN.BRIDGE),x=world.minX+(index%world.cols+.5)*4,z=world.minZ+(Math.floor(index/world.cols)+.5)*4;
 const view=fogView(simulation(world));view.visibleEntities=[{id:7,x,z,kind:'tank',level:1,team:0}];view.updateFog(1);
 const {world:w,width,height,data}=view.fog.userData,col=Math.floor((x-w.minX)/4),row=Math.floor((w.maxZ-z)/4);assert.equal(data[(row*width+col)*4+3],0,'revealed contact is fully transparent, not dimmed');assert.ok(data.some((value,i)=>i%4===3&&value===249),'unknown tiles remain covered');
 view.visibleEntities=[];view.updateFog(1);assert.equal(data[(row*width+col)*4+3],249);view.dispose();
});

test('legacy maps keep their original flat fog and no-fog matches allocate no fog mesh',()=>{
 const world={minX:-39,maxX:39,minZ:-25,maxZ:26,coastZ:-11.5},sim=simulation(world),view=fogView(sim);assert.equal(view.fog.geometry.attributes.position.count,4);assert.equal(view.fog.material.depthTest,true);assert.equal(view.fog.renderOrder,2);sim.fogEnabled=false;view.resetFog(sim);assert.equal(view.fog,null);view.dispose();
});

test('tactical culling uses actual aircraft and bridge elevations rather than a ground-level placeholder',()=>{
 const world=createMapWorld('river-crossing',2),view=fogView(simulation(world));view.cameraReady=true;
 const camera=new T.PerspectiveCamera(34,1.6,.1,900);camera.position.set(0,Math.sin(56*Math.PI/180)*44,Math.cos(56*Math.PI/180)*44);camera.lookAt(0,0,0);camera.updateMatrixWorld();view.frustum.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
 const air={id:1,kind:'interceptor',level:1,team:0,x:0,z:16.5};assert.equal(view.onScreen({...air,y:.8},2.65),false);assert.equal(view.onScreen(air,2.65),true,'visible aircraft keeps its detailed model at lower screen edge');
 const index=world.terrain.indexOf(TERRAIN.BRIDGE),unit={id:2,kind:'tank',level:1,x:world.minX+(index%world.cols+.5)*4,z:world.minZ+(Math.floor(index/world.cols)+.5)*4};
 let inspected;view.frustum.intersectsSphere=sphere=>{inspected=sphere.center.y;return true;};view.onScreen(unit);assert.ok(Math.abs(inspected-BRIDGE_HEIGHT-.8)<.00001);view.dispose();
});

test('revealed aircraft stay clear where their elevated silhouette projects across neighbouring fog texels',()=>{
 const world=createMapWorld('river-crossing',2),view=fogView(simulation(world)),u={id:9,kind:'interceptor',level:1,team:0,x:-60,z:54};
 const camera=new T.PerspectiveCamera(34,1.6,.1,900);camera.position.set(-60,36.5,78);view.fogCamera=camera;view.visibleEntities=[u];view.updateFog(1);
 const y=view.rootHeight(u)+.8,t=(.85-camera.position.y)/(y-camera.position.y),projectedZ=camera.position.z+(u.z-camera.position.z)*t;
 const {world:w,width,data}=view.fog.userData,col=Math.floor((u.x-w.minX)/4),row=Math.floor((w.maxZ-projectedZ)/4);
 assert.equal(data[(row*width+col)*4+3],0,'visible airborne body is not obscured by a neighbouring unknown fog tile');view.dispose();
});

test('bridge shields, salvage, deposits and near/far residual flame stay on their actual surface',()=>{
 const world=createMapWorld('river-crossing',2),index=world.terrain.indexOf(TERRAIN.BRIDGE),x=world.minX+(index%world.cols+.5)*4,z=world.minZ+(Math.floor(index/world.cols)+.5)*4;
 const unit={id:1,kind:'bastion',level:1,team:0,hp:1800,shieldPool:520,x,z,heading:0,modules:[],queue:[]};
 const sim={...simulation(world),fogEnabled:false,units:[unit],nodes:[{id:'temporary-crystal',x:x+1,z,amount:200,initialAmount:200}],oil:[{id:'temporary-oil',x,z}],wrecks:[{id:'bridge-salvage',kind:'tank',x,z,amount:60}],projectiles:[],firePatches:[{id:'bridge-flame',x,z,radius:1.5,remaining:2,total:3}]};
 const view=new BattleView(new T.Scene(),{localTeam:0,strategic:true}),camera=new T.PerspectiveCamera(50,1.5,.1,1200);camera.position.set(x,38,z+28);camera.lookAt(x,0,z);view.reset(sim);view.update(sim,0,new Set([1]),camera);
 assert.ok(Math.abs(view.shields.get(1).position.y-BRIDGE_HEIGHT-.06)<.00001);
 const matrix=new T.Matrix4();view.wreckMesh.getMatrixAt(0,matrix);assert.ok(Math.abs(new T.Vector3().setFromMatrixPosition(matrix).y-BRIDGE_HEIGHT-.19)<.00001);
 assert.ok(view.crystals.get('temporary-crystal').root.position.y>3);assert.ok(view.oilPads[0].position.y>3);assert.ok(Math.abs(view.fx.patches.get('bridge-flame').root.position.y-BRIDGE_HEIGHT-.055)<.00001);
 assert.equal(sim.firePatches[0].y,undefined,'presentation elevation does not mutate authoritative patch state');
 camera.position.set(x,300,z+200);camera.lookAt(x,0,z);view.update(sim,0,new Set(),camera);view.strategicFX.rings.getMatrixAt(0,matrix);assert.ok(Math.abs(new T.Vector3().setFromMatrixPosition(matrix).y-BRIDGE_HEIGHT-.96)<.00001);view.dispose();
});
