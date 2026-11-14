import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {MAPS,createMapWorld,TERRAIN,terrainAt} from '../src/rts/maps.js';
import {terrainSurfaceElevation} from '../src/rts/terrain-elevation.js';
import {startingCompound} from '../src/rts/valley-base-layout.js';
import {valleyRelief} from '../src/rts/valley-relief.js';
import {isValleyFord} from '../src/rts/jade-valley.js';
import {createEagerElevation} from './support/eager-elevation-reference.js';

test('lazy heights preserve eager Float32 interpolation, ramps, fords and foundations on every map',()=>{
 let seed=31275;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 for(const definition of MAPS){
  const world=createMapWorld(definition.id,2),reference=createEagerElevation(world),points=[...world.oil,...world.nodes,...world.spawnLocations,...world.harbors??[]];
  for(let sample=0;sample<192;sample++)points.push({x:world.minX-8+random()*(world.maxX-world.minX+16),z:world.minZ-8+random()*(world.maxZ-world.minZ+16)});
  for(let index=0;index<world.terrain.length;index++)if(world.terrain[index]===TERRAIN.BRIDGE){const point={x:world.minX+(index%world.cols+.5)*world.cellSize,z:world.minZ+(Math.floor(index/world.cols)+.5)*world.cellSize};points.push(point,{x:point.x+.137,z:point.z+11.219});}
  for(const point of points)assert.equal(terrainSurfaceElevation(world,point),reference(point),`${definition.id}/${point.x}/${point.z}`);
 }
 for(const seats of [8,32])for(const revision of [3,6,7,18]){
  const world=createMapWorld('jade-valley',seats);world.layoutRevision=revision;const reference=createEagerElevation(world);
  for(let sample=0;sample<96;sample++){const point={x:world.minX+random()*(world.maxX-world.minX),z:world.minZ+random()*(world.maxZ-world.minZ)};assert.equal(terrainSurfaceElevation(world,point),reference(point),`${seats}/${revision}/${sample}`);}
 }
});

test('the first surface query computes only four vertices and caches zero heights and shared corners',()=>{
 let computations=0;const source=fs.readFileSync(new URL('../src/rts/terrain-elevation.js',import.meta.url),'utf8').replace(/^import .*$/gm,'').replaceAll('export ',''),context={startingCompound,isValleyFord,TERRAIN,terrainAt,valleyRelief:(...args)=>{computations++;return valleyRelief(...args);}};vm.createContext(context);vm.runInContext(source+';this.surface=terrainSurfaceElevation;this.elevation=terrainElevation;',context);
 const world={mapId:'jade-plains',minX:-256,maxX:256,minZ:-256,maxZ:256,cols:128,rows:128,cellSize:4,terrain:Array(128*128).fill(TERRAIN.LAND)};
 assert.equal(context.elevation(world,{x:0,z:0},'air'),0);assert.equal(computations,0);assert.equal(context.surface(world,{x:0,z:0}),0);assert.equal(computations,4);
 context.surface(world,{x:1,z:1});assert.equal(computations,4);context.surface(world,{x:4,z:1});assert.equal(computations,6);context.surface(world,{x:80,z:80});assert.equal(computations,10);assert.ok(computations<(world.cols+1)*(world.rows+1)/100);
});

test('lazy snapshots retain the same initialized geometry when an old world object is edited',()=>{
 const world=createMapWorld('jade-valley',2),reference=createEagerElevation(world);terrainSurfaceElevation(world,{x:world.minX+1,z:world.minZ+1});
 world.terrain.fill(TERRAIN.BRIDGE);world.layoutRevision=3;world.roads.length=0;world.spawnLocations[0].x+=80;
 for(const point of [{x:0,z:-112},{x:0,z:112},{x:125.137,z:82.219},{x:world.maxX-2,z:world.maxZ-2}])assert.equal(terrainSurfaceElevation(world,point),reference(point));
});
