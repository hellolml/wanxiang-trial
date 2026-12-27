import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {OFFSHORE_PLATFORMS} from '../src/rts/four-continents.js';
import {buildOcean} from '../src/rts/four-continents-ocean.js';
import {createSeaReflection} from '../src/rts/four-continents-reflection.js';
import {rideSwell, swellHeight} from '../src/rts/four-continents-waves.js';

function cameraAt(x,h,z) {
 const camera=new T.PerspectiveCamera(45,1.6,.3,16000);
 camera.position.set(x,h,z+h*.6);
 camera.lookAt(x,0,z);
 camera.updateMatrixWorld();
 return camera;
}

test('water detail follows the view and skips inland, overhead and low-budget work',()=>{
 const world={minX:-160,maxX:160,minZ:-160,maxZ:160,cellSize:8,cols:40,rows:40,terrain:new Uint8Array(1600)};
 const textures={depthTex:new T.Texture(),albedoTex:new T.Texture()};
 const {mesh,updateCamera}=buildOcean(world,textures,null,new T.Group(),new T.Group());
 const near=cameraAt(6,30,-12);
 const budget=()=>mesh.geometry.index.count/3;
 updateCamera(near);
 assert.equal(budget(),2);
 world.terrain[18*40+20]=1;
 updateCamera(near);
 const full=budget();
 assert.ok(full>10000 && full<50000);
 assert.ok(mesh.material.uniforms.origin.value.distanceTo(new T.Vector2(6,-12))<.001);
 assert.ok(mesh.material.transparent && !mesh.material.depthWrite);
 assert.ok(mesh.renderOrder<0,'ship selection rings must be drawn over the sea');
 updateCamera(near,null,true);
 assert.ok(budget()>2 && budget()<full);
 updateCamera(cameraAt(0,210,0),null,true);
 assert.equal(budget(),2);
 updateCamera(cameraAt(0,210,0));
 assert.ok(budget()>2 && budget()<full);
 updateCamera(cameraAt(0,1000,0));
 assert.equal(budget(),2);
 assert.equal(mesh.material.uniforms.detail.value,0);
 const released=[];
 for(const key of ['contact','contactIndex','atlas','bathymetry']){
  mesh.material.uniforms[key].value.addEventListener('dispose',()=>released.push(key));
 }
 mesh.material.dispose();
 mesh.geometry.dispose();
 assert.equal(released.length,4);
});

function fakeRenderer() {
 return {
  counts:[], instances:[], target:'main', alpha:.42, color:new T.Color('#425173'),
  autoClear:true, xr:{isPresenting:false},info:{autoReset:true},
  state:{buffers:{depth:{setMask(){}}}},
  getRenderTarget(){return this.target;},
  setRenderTarget(t){this.target=t;},
  getClearAlpha(){return this.alpha;},
  getClearColor(out){return out.copy(this.color);},
  setClearColor(c,a){this.color.set(c);this.alpha=a;},
  render(scene){
   const drawn=scene.children.filter(o=>o.visible);
   this.counts.push(drawn.length);
   this.instances.push(drawn.map(o=>o.count??1));
  },
 };
}

test('reflections reuse a stationary rig but never retain a ship after losing sight',()=>{
 const {x,z}=OFFSHORE_PLATFORMS[0], focus=new T.Vector3(x,0,z);
 const camera=cameraAt(x,35,z), renderer=fakeRenderer();
 const rig=new T.Mesh(new T.BoxGeometry());
 rig.position.copy(focus);
 rig.updateMatrixWorld();
 const reflection=createSeaReflection(new T.Group(),rig);
 const actors=new Map();
 const draw=(low=false)=>reflection.update(renderer,camera,focus,actors,low);
 assert.equal(draw(true),null);
 const initial=draw();
 assert.ok(initial.isTexture);
 assert.equal(draw(),initial);
 assert.deepEqual(renderer.counts,[1]);
 const root=new T.Mesh(new T.BoxGeometry());
 root.position.copy(focus);
 root.updateMatrixWorld();
 actors.set(1,{kind:'submarine',model:{root}});
 draw();
 assert.deepEqual(renderer.counts,[1]);
 actors.set(1,{kind:'patrol',model:{root}});
 assert.equal(draw(),initial);
 assert.ok(reflection.shipTexture.isTexture);
 draw();
 actors.clear();
 draw();
 assert.equal(reflection.shipTexture,null);
 draw();
 assert.deepEqual(renderer.counts,[1,1,1]);
 assert.equal(renderer.target,'main');
 assert.equal(renderer.alpha,.42);
 assert.equal(renderer.color.getHex(),0x425173);
 assert.equal(renderer.info.autoReset,true);
 camera.position.y=300;
 assert.equal(draw(),null);
 reflection.dispose();
});

test('a reflected rig keeps its source instances intact and culls all other platforms',()=>{
 const renderer=fakeRenderer(), rigs=new T.InstancedMesh(new T.BoxGeometry(12,8,12),new T.MeshBasicMaterial(),OFFSHORE_PLATFORMS.length);
 OFFSHORE_PLATFORMS.forEach(({x,z},i)=>rigs.setMatrixAt(i,new T.Matrix4().makeTranslation(x,4,z)));
 const reflection=createSeaReflection(new T.Group(),rigs);
 for(const {x,z} of OFFSHORE_PLATFORMS){
  const camera=cameraAt(x,38,z);
  const focus=new T.Vector3(x,0,z);
  assert.ok(reflection.update(renderer,camera,focus,null,false));
  assert.deepEqual(renderer.instances.at(-1),[1]);
  assert.equal(rigs.count,OFFSHORE_PLATFORMS.length);
 }
 assert.equal(renderer.counts.length,OFFSHORE_PLATFORMS.length);
 reflection.dispose();
});

test('sub-texel pans reproject the cached architecture, while rotation and accumulated motion refresh it',()=>{
 const renderer=fakeRenderer(), rig=new T.Mesh(new T.BoxGeometry(12,7,12));
 const {x,z}=OFFSHORE_PLATFORMS[0];
 rig.position.set(x,3,z);
 rig.updateMatrixWorld();
 const mirror=createSeaReflection(new T.Group(),rig);
 const draw=(dx,h=62)=>{
  const eye=cameraAt(x+dx,h,z);
  const point=new T.Vector3(x+dx,0,z);
  mirror.update(renderer,eye,point,null,false);
  return eye;
 };
 const initial=draw(0),moved=draw(.02);
 assert.equal(renderer.counts.length,1);
 const project=c=>new T.Vector4(x,0,z,1).applyMatrix4(c.matrixWorldInverse).applyMatrix4(c.projectionMatrix);
 const a=project(initial),b=project(moved),s=mirror.staticShift;
 assert.ok(Math.abs((b.x+s.x)/(b.w+s.z)-a.x/a.w)<1e-7);
 assert.ok(Math.abs((b.y+s.y)/(b.w+s.z)-a.y/a.w)<1e-7);
 for(let i=2;i<=48;i++)draw(i*.02);
 assert.ok(renderer.counts.length>1 && renderer.counts.length<12);
 const before=renderer.counts.length;
 const camera=draw(.96,61);
 assert.equal(mirror.staticShift.length(),0);
 camera.lookAt(x+3,0,z);
 camera.updateMatrixWorld();
 mirror.update(renderer,camera,new T.Vector3(x+3,0,z),null,false);
 assert.equal(renderer.counts.length,before+2);
 mirror.dispose();
});

test('the tactical mirror uses only visible surface contacts and caps its draw',()=>{
 const renderer=fakeRenderer(), focus=new T.Vector3(), camera=cameraAt(0,35,0);
 const mirror=createSeaReflection(new T.Group(),new T.Group());
 const tracks=new Map(Array.from({length:80},(_,id)=>[id,{kind:'patrol',x:id%8,z:Math.floor(id/8),heading:0}]));
 const draw=(low=false)=>mirror.update(renderer,camera,focus,new Map(),low,tracks);
 assert.equal(draw(),null);
 assert.deepEqual(renderer.instances,[[64]]);
 assert.ok(mirror.shipTexture);
 draw(true);
 assert.equal(mirror.shipTexture,null);
 tracks.clear();
 tracks.set(1,{kind:'frigate',x:150,z:830,heading:1});
 draw();
 assert.equal(mirror.shipTexture,null);
 assert.deepEqual(renderer.instances,[[64]]);
 mirror.dispose();
});

test('a hull follows the shared swell while land, submerged units and distant poses stay level',()=>{
 const surface={origin:{value:new T.Vector2()},detail:{value:1},clock:{value:0},sampleHeight:()=>-8};
 const hull=new T.Object3D();
 hull.position.set(4,-.08,1);
 const heading=Math.PI*.25;
 let peak=0;
 for(let i=0;i<=300;i++){
  surface.clock.value=i*.05;
  rideSwell(hull,surface,'frigate',heading);
  const y=swellHeight(surface,4,1,8);
  assert.ok(Math.abs(hull.position.y+.08-y)<.025);
  assert.equal(hull.rotation.y,heading);
  peak=Math.max(peak,Math.abs(hull.rotation.x),Math.abs(hull.rotation.z));
 }
 assert.ok(peak>.01 && peak<.06);
 const dry=new T.Object3D();
 rideSwell(dry,surface,'submarine',0);
 surface.detail.value=0;
 rideSwell(dry,surface,'patrol',0);
 surface.detail.value=1;
 surface.sampleHeight=()=>1;
 rideSwell(dry,surface,'amphibious_builder',1);
 assert.equal(dry.position.y,0);
 assert.equal(dry.rotation.y,0);
});

test('no mirror pass on open sea without visible hulls',()=>{
 const renderer=fakeRenderer(), focus=new T.Vector3();
 const reflection=createSeaReflection(new T.Group(),new T.Group());
 const camera=cameraAt(0,28,0);
 assert.equal(reflection.update(renderer,camera,focus,null,false),null);
 assert.deepEqual(renderer.counts,[]);
 reflection.dispose();
});
