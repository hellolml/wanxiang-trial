import test from 'node:test';
import {drawStraits} from '../src/rts/strait-ui.js';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {MAPS,createMapWorld} from '../src/rts/maps.js';
import {MinimapRaster,updateMinimapPixels,minimapTerrain,paintMinimapPixels,minimapViewport,worldToMinimap} from '../src/rts/minimap-terrain.js';
import {BaseBattle} from '../src/rts/base-battle.js';
import {visibilityAt,isVisibleTo} from '../src/rts/visibility.js';
import {ENTITIES} from '../src/rts/definitions.js';
import {serializeBattle} from '../src/rts/serialization.js';

const imageFor=terrain=>({data:new Uint8ClampedArray(terrain.cells.length*4)});
function reference(terrain,visible,explored,allVisible=false){return paintMinimapPixels(imageFor(terrain),terrain,point=>{const key=`${Math.floor(point.x/4)},${Math.floor(point.z/4)}`;return allVisible||visible?.[key]?2:explored?.[key]?1:0;}).data;}

test('indexed minimap pixels match the old callback across every map and both small and32-seat layouts',()=>{
 for(const map of MAPS)for(const seats of [2,32]){
  const terrain=minimapTerrain(createMapWorld(map.id,seats)),image=imageFor(terrain),raster=new MinimapRaster(terrain,image.data),visible={},explored={};
  for(let index=0;index<terrain.cells.length;index++){const point=terrain.cells[index].point,key=`${Math.floor(point.x/4)},${Math.floor(point.z/4)}`;if(index%7<4)explored[key]=true;if(index%7===2)visible[key]=1;if(index%7===5)visible[key]=false;}
  assert.equal(raster.update(visible,explored),true);assert.deepEqual(image.data,reference(terrain,visible,explored),`${map.id}/${seats}`);assert.equal(raster.update(visible,explored),false);
  raster.update(undefined,undefined,true);assert.deepEqual(image.data,reference(terrain,{}, {},true));
 }
});

test('duplicate sample cells, negative coordinates and offset data retain every palette byte',()=>{
 const terrain={cells:[{point:{x:.01,z:.01},color:[0,17,255]},{point:{x:3.99,z:3.99},color:[255,0,2]},{point:{x:-.01,z:-.01},color:[8,9,10]},{point:{x:-3.99,z:-3.99},color:[255,255,255]},{point:{x:4,z:-4},color:[103,147,7]}]},buffer=new Uint8ClampedArray(terrain.cells.length*4+6),data=buffer.subarray(3,buffer.length-3),raster=new MinimapRaster(terrain,data);
 raster.update({'0,0':true},{'-1,-1':true,'1000,1000':true});assert.deepEqual(data,reference(terrain,{'0,0':true},{'-1,-1':true}));assert.equal(new Set(raster.keys).size,3);assert.equal(buffer[0],0);assert.equal(buffer.at(-1),0);
 const keys=raster.keys,colors=raster.colors;raster.update({'-1,-1':true},{'0,0':true});assert.deepEqual(data,reference(terrain,{'-1,-1':true},{'0,0':true}));assert.equal(raster.keys,keys);assert.equal(raster.colors,colors);
 data[3]=0;assert.equal(raster.update({'-1,-1':true},{'0,0':true}),true);assert.equal(data[3],255);
});

test('image caching skips resampling while team, visibility tables, palettes and data replacements remain fresh',()=>{
 let reads=0;const terrain={cells:[{point:{get x(){reads++;return 2;},z:2},color:[100,150,200]}]},image=imageFor(terrain),sim={map:'frontier',fogEnabled:true,visibility:{},visibilityCells:{0:{'0,0':true},1:{}},explored:{0:{},1:{'0,0':true}}};
 assert.equal(updateMinimapPixels(image,terrain,sim,0),true);assert.ok(reads>0);reads=0;assert.equal(updateMinimapPixels(image,terrain,sim,0),false);assert.equal(reads,0);
 assert.equal(updateMinimapPixels(image,terrain,sim,1),true);assert.deepEqual([...image.data],[48,72,96,255]);sim.visibilityCells={1:{'0,0':true}};assert.equal(updateMinimapPixels(image,terrain,sim,1),true);assert.deepEqual([...image.data],[100,150,200,255]);
 image.data=new Uint8ClampedArray(4);assert.equal(updateMinimapPixels(image,terrain,sim,1),true);assert.ok(reads>0);const replacement={cells:[{point:{x:2,z:2},color:[12,23,34]}]};assert.equal(updateMinimapPixels(image,replacement,sim,1),true);assert.deepEqual([...image.data],[12,23,34,255]);
});

test('snapshot wrapper preserves lazy visibility initialization, allies, no-fog and observer bytes',()=>{
 const sim=new BaseBattle({ai:false,allianceIds:[0,0]}),terrain=minimapTerrain(sim.world),image=imageFor(terrain);delete sim.visibility;updateMinimapPixels(image,terrain,sim,0);assert.ok(sim.visibility);assert.deepEqual(image.data,paintMinimapPixels(imageFor(terrain),terrain,point=>visibilityAt(sim,0,point)).data);
 const authority=serializeBattle(sim);updateMinimapPixels(image,terrain,sim,1);assert.deepEqual(image.data,paintMinimapPixels(imageFor(terrain),terrain,point=>visibilityAt(sim,1,point)).data);assert.deepEqual(serializeBattle(sim),authority);
 for(const rule of ['fogEnabled','fullInformation']){const full={...sim,visibility:undefined};if(rule==='fogEnabled')full.fogEnabled=false;else full.fullInformation=true;updateMinimapPixels(image,terrain,full,null);assert.equal(full.visibility,undefined);assert.deepEqual(image.data,reference(terrain,{}, {},true));}
 const empty={cells:[]},uninitialized={map:'frontier',fogEnabled:true};assert.equal(updateMinimapPixels(imageFor(empty),empty,uninitialized,0),false);assert.equal(uninitialized.visibility,undefined);
});

test('raster work stays bounded by sample count without enumerating accumulated exploration',()=>{
 const terrain={cells:[{point:{x:2,z:2},color:[100,150,200]},{point:{x:6,z:2},color:[200,150,100]}]},image=imageFor(terrain),raster=new MinimapRaster(terrain,image.data),inherited=Object.create({'0,0':true});Object.defineProperty(inherited,'1,0',{value:true});let reads=0;
 const explored=new Proxy(inherited,{get(target,key){reads++;return target[key];},ownKeys(){throw new Error('Exploration must not be enumerated');}});raster.update({},explored);assert.deepEqual([...image.data],[48,72,96,255,96,72,48,255]);assert.equal(reads,terrain.cells.length);
 reads=0;raster.update(undefined,explored,true);assert.equal(reads,0);assert.deepEqual(image.data,reference(terrain,{}, {},true));
});

function mapHarness(){
 const source=readFileSync(new URL('../src/rts/controller.js',import.meta.url),'utf8'),method=source.slice(source.indexOf('function drawMap(){'),source.indexOf(' function touchBattleActive()')),world={minX:-8,maxX:8,minZ:-8,maxZ:8,cellSize:4,cols:4,rows:4,terrain:Array(16).fill(0),roads:[],spawnLocations:[]},unit={id:1,kind:'tank',team:0,hp:100,x:0,z:0},factory={rally:{x:0,z:0},x:0,z:0},sim={map:'frontier',world,units:[unit],oil:[],frontlineSites:[],radarContacts:{},time:0,fogEnabled:true,visibility:{0:new Set([1])},visibilityCells:{0:{'0,0':true}},explored:{0:{'0,0':true}}},contexts=[],surfaces=[];
 const context=()=>({uploads:[],images:[],rectangles:[],createImageData(width,height){return{width,height,data:new Uint8ClampedArray(width*height*4)};},putImageData(image){this.uploads.push(new Uint8ClampedArray(image.data));},drawImage(...args){this.images.push(args);},fillRect(...args){this.rectangles.push(args);},strokeRect(){},beginPath(){},moveTo(){},lineTo(){},closePath(){},stroke(){}}),main=context(),rally=context(),rect={width:246,height:140},canvas={width:246,height:140,getBoundingClientRect:()=>rect,getContext:()=>main},sandbox={sim,localTeam:0,drawStraits,selected:new Set([1]),ENTITIES,window:{devicePixelRatio:1},world:()=>sim.world,minimapTerrain,paintMinimapPixels,updateMinimapPixels,minimapViewport,worldToMinimap,visibilityAt,isVisibleTo,teamColor:()=> '#abcdef',getSelected:()=>factory,groundFootprint:()=>[],camera:{},minimapSurface:null,minimapImage:null,$:selector=>selector==='#base-minimap'?canvas:{getContext:()=>rally},document:{createElement(){const drawing=context(),events={},surface={width:0,height:0,getContext:()=>drawing,addEventListener:(name,listener)=>{events[name]=listener;},restore:()=>events.contextrestored?.()};contexts.push(drawing);surfaces.push(surface);return surface;}}};
 const draw=vm.runInNewContext(`(${method.trim()})`,sandbox);return{draw,sandbox,sim,unit,factory,rect,main,rally,contexts,surfaces};
}

test('controller skips unchanged background uploads but still redraws moving markers and rally previews',()=>{
 const harness=mapHarness();harness.draw();assert.equal(harness.contexts[0].uploads.length,1);const before=harness.main.rectangles.at(-1);harness.unit.x=4;harness.factory.rally.x=4;harness.draw();assert.equal(harness.contexts[0].uploads.length,1);assert.equal(harness.main.images.length,2);assert.equal(harness.rally.images.length,2);assert.notDeepEqual(harness.main.rectangles.at(-1),before);
 harness.sim.visibilityCells={0:{'1,0':true}};harness.draw();assert.equal(harness.contexts[0].uploads.length,2);assert.deepEqual(harness.contexts[0].uploads.at(-1),paintMinimapPixels(imageFor(minimapTerrain(harness.sim.world)),minimapTerrain(harness.sim.world),point=>visibilityAt(harness.sim,0,point)).data);
});

test('canvas restoration, responsive sizing and map replacement never leave a stale blank background',()=>{
 const harness=mapHarness();harness.draw();harness.rect.width=320;harness.sandbox.window.devicePixelRatio=2;harness.draw();assert.equal(harness.contexts[0].uploads.length,1);assert.equal(harness.main.images.length,2);
 harness.surfaces[0].restore();harness.draw();assert.equal(harness.contexts[0].uploads.length,2);harness.sim.world={...harness.sim.world,maxX:12,cols:5,terrain:Array(20).fill(0)};harness.draw();assert.equal(harness.contexts[0].uploads.length,3);assert.equal(harness.sandbox.minimapImage.width,5);
});
