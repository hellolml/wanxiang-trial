import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {FogRaster} from '../src/rts/fog-raster.js';
import {BattleView} from '../src/units/battle-view.js';
import {BaseBattle} from '../src/rts/base-battle.js';

function reference(world,width,height,visible,explored,contacts=[],allVisible=false){
 const pixels=new Uint8Array(width*height*4),keys=new Set(contacts.map(point=>`${Math.floor(point.x/4)},${Math.floor(point.z/4)}`));
 for(let row=0;row<height;row++)for(let column=0;column<width;column++){
  const point={x:world.minX+(column+.5)*(world.maxX-world.minX)/width,z:world.maxZ-(row+.5)*(world.maxZ-world.minZ)/height},key=`${Math.floor(point.x/4)},${Math.floor(point.z/4)}`,value=allVisible||keys.has(key)||visible?.[key]?2:explored?.[key]?1:0,offset=(row*width+column)*4;
  pixels.set(value===2?[19,35,48,0]:value===1?[39,60,65,145]:[19,35,48,249],offset);
 }
 return pixels;
}
function rasterFor(world){const width=(world.maxX-world.minX)/4,height=(world.maxZ-world.minZ)/4,data=new Uint8Array(width*height*4);return new FogRaster(world,width,height,data);}
function viewFor(sim){const view=new BattleView(new T.Scene(),{localTeam:0,strategic:true});view.sim=sim;view.resetFog(sim);return view;}
const legacyWorld={minX:-40,maxX:40,minZ:-28,maxZ:28,coastZ:-11.5};
const legacySim=()=>({map:'frontier',world:legacyWorld,time:0,units:[],fogEnabled:true,visibility:{0:new Set()},visibilityCells:{0:{}},explored:{0:{}}});

test('cached cell keys preserve all RGBA bytes across negative, positive and offset fog bounds',()=>{
 for(const world of [legacyWorld,{minX:0,maxX:768,minZ:0,maxZ:640},{minX:-384,maxX:384,minZ:-320,maxZ:320},{minX:4000,maxX:4052,minZ:-8048,maxZ:-8000}]){
  const raster=rasterFor(world),visible={},explored={},contacts=[];
  for(let row=0;row<raster.height;row++)for(let column=0;column<raster.width;column++){
   const cellX=world.minX/4+column,cellZ=world.minZ/4+row,key=`${cellX},${cellZ}`,seed=(column*17+row*31)%13;
   if(seed<4)explored[key]=true;if(seed===2)visible[key]=1;if(seed===5)visible[key]=false;
   if(seed===8){const point={x:cellX*4+.125,z:cellZ*4+3.875};contacts.push(point);raster.markPoint(point.x,point.z);}
  }
  assert.equal(raster.update(visible,explored),true);assert.deepEqual(raster.data,reference(world,raster.width,raster.height,visible,explored,contacts));assert.equal(raster.update(visible,explored),false);
 }
});

test('contact mask follows floor boundaries, ignores outside cells and clears without retaining old contacts',()=>{
 const raster=rasterFor(legacyWorld),contacts=[];
 for(const x of [-40.001,-40,-36.001,-36,-.001,0,39.999,40])for(const z of [-28.001,-28,-24.001,-24,-.001,0,27.999,28]){contacts.push({x,z});raster.markPoint(x,z);}
 raster.markPoint(NaN,Infinity);raster.update({},{});assert.deepEqual(raster.data,reference(legacyWorld,raster.width,raster.height,{}, {},contacts));
 const mask=raster.contacts,indices=raster.indices,visibility=raster.visibility;raster.clearContacts();raster.update({},{});assert.equal(raster.contacts,mask);assert.equal(raster.indices,indices);assert.equal(raster.visibility,visibility);assert.deepEqual(raster.data,reference(legacyWorld,raster.width,raster.height,{},{}));
 raster.markCell(-1,-1);raster.update({},{});assert.deepEqual(raster.data,reference(legacyWorld,raster.width,raster.height,{},{},[{x:-2,z:-2}]));
});

test('visibility precedence and table replacement preserve unseen, explored and current colours',()=>{
 const raster=rasterFor(legacyWorld),key='-1,-1',offset=((legacyWorld.maxZ/4)*raster.width+legacyWorld.maxX/4-1)*4;
 raster.update({[key]:true},{[key]:true});assert.deepEqual([...raster.data.slice(offset,offset+4)],[19,35,48,0]);
 raster.update({}, {[key]:true});assert.deepEqual([...raster.data.slice(offset,offset+4)],[39,60,65,145]);
 raster.markPoint(-2,-2);raster.update({}, {[key]:true});assert.equal(raster.data[offset+3],0);raster.clearContacts();raster.update(undefined,undefined);assert.equal(raster.data[offset+3],249);
 raster.update(undefined,undefined,true);assert.deepEqual(raster.data,reference(legacyWorld,raster.width,raster.height,undefined,undefined,[],true));assert.equal(raster.update({}, {},true),false);
 raster.data[1]=0;assert.equal(raster.update({}, {},true),true);assert.equal(raster.data[1],35);
});

test('unchanged fog skips texture uploads while revealing, losing contacts and switching team still upload',()=>{
 const sim=legacySim(),view=viewFor(sim),texture=view.fog.material.map,initial=texture.version;
 view.updateFog(1);assert.equal(texture.version,initial);view.visibleEntities=[{x:-2,z:-2,kind:'tank',id:1,level:1}];view.updateFog(1);assert.equal(texture.version,initial+1);
 view.updateFog(1);assert.equal(texture.version,initial+1);view.visibleEntities=[];view.updateFog(1);assert.equal(texture.version,initial+2);
 sim.visibilityCells={1:{'-1,-1':true}};sim.explored={1:{'-1,-1':true}};view.localTeam=1;view.updateFog(1);assert.equal(texture.version,initial+3);
 const pixels=view.fog.userData.data;assert.deepEqual(pixels,reference(view.fog.userData.world,view.fog.userData.width,view.fog.userData.height,sim.visibilityCells[1],sim.explored[1]));view.dispose();
});

test('fog cadence and full-information changes retain their existing presentation rules',()=>{
 const sim=legacySim(),view=viewFor(sim),texture=view.fog.material.map,initial=texture.version;sim.visibilityCells[0]['-1,-1']=true;
 view.updateFog(.1);assert.equal(texture.version,initial);view.updateFog(.051);assert.equal(texture.version,initial+1);
 delete sim.visibility;sim.fullInformation=true;view.updateFog(1);assert.equal(sim.visibility,undefined);assert.ok(view.fog.userData.data.every((value,index)=>index%4!==3||value===0));
 sim.fullInformation=false;sim.visibility={0:new Set()};view.updateFog(1);assert.ok(view.fog.userData.data.some((value,index)=>index%4===3&&value===249));view.dispose();
});

test('fog lazily initializes authority visibility only when an uncovered texture cell requires it',()=>{
 const sim=new BaseBattle({ai:false}),view=viewFor(sim);assert.ok(sim.visibility);assert.ok(Object.keys(sim.visibilityCells[0]).length);view.dispose();
 const covered={...legacySim(),world:{minX:0,maxX:4,minZ:0,maxZ:4}};delete covered.visibility;
 const tiny=new BattleView(new T.Scene(),{localTeam:0,strategic:true});tiny.sim=covered;tiny.visibleEntities=[{id:1,kind:'tank',level:1,x:2,z:2}];tiny.resetFog(covered);assert.equal(covered.visibility,undefined);tiny.dispose();
});

test('fog reset replaces cached bounds and disposal releases its texture and geometry',()=>{
 const sim=legacySim(),view=viewFor(sim),first=view.fog,firstRaster=first.userData.raster;let textures=0,geometries=0;first.material.map.addEventListener('dispose',()=>textures++);first.geometry.addEventListener('dispose',()=>geometries++);
 sim.world={minX:4,maxX:20,minZ:-16,maxZ:8};view.resetFog(sim);assert.notEqual(view.fog.userData.raster,firstRaster);assert.equal(textures,1);assert.equal(geometries,1);assert.equal(view.fog.userData.width,4);assert.equal(view.fog.userData.height,6);assert.equal(view.fog.userData.raster.data,view.fog.userData.data);
 view.fog.material.map.addEventListener('dispose',()=>textures++);view.dispose();assert.equal(textures,2);
});
