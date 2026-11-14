import test from 'node:test';
import assert from 'node:assert/strict';
import {MAPS,createMapWorld} from '../src/rts/maps.js';
import {minimapTerrain,paintMinimapPixels,minimapViewport,worldToMinimap,minimapToWorld} from '../src/rts/minimap-terrain.js';

test('minimap retains distinct biome colors and caches each immutable world',()=>{
 const palettes=new Set();
 for(const map of MAPS){
  const world=createMapWorld(map.id,32),terrain=minimapTerrain(world);
  assert.equal(minimapTerrain(world),terrain);
  assert.ok(terrain.width<=160&&terrain.height<=128);
  assert.equal(terrain.cells.length,terrain.width*terrain.height);
  const colors=[...new Set(terrain.cells.map(cell=>cell.color.join(',')))].sort();
  assert.ok(colors.length>=3,`${map.id} has distinguishable terrain`);
  palettes.add(colors.join(';'));
 }
 assert.equal(palettes.size,MAPS.length);
});

test('no fog paints all terrain at full color; explored and unknown terrain remain distinct',()=>{
 const terrain=minimapTerrain(createMapWorld('azure-islands',2));
 const paint=value=>paintMinimapPixels({data:new Uint8ClampedArray(terrain.cells.length*4)},terrain,()=>value).data;
 const full=paint(2),explored=paint(1),unknown=paint(0);
 for(let i=0;i<terrain.cells.length;i++){
  assert.deepEqual([...full.slice(i*4,i*4+3)],terrain.cells[i].color);
  for(let c=0;c<3;c++){assert.ok(full[i*4+c]>explored[i*4+c]);assert.ok(explored[i*4+c]>unknown[i*4+c]);}
  assert.equal(full[i*4+3],255);
 }
});

test('wide and tall world maps retain aspect ratio and reversible touch coordinates in letterboxed minimaps',()=>{
 for(const mapId of ['world-frontiers','china-horizons'])for(const [width,height]of [[246,140],[420,260],[120,300]]){
  const world=createMapWorld(mapId,32),viewport=minimapViewport(world,width,height);
  assert.ok(viewport.x>=0&&viewport.y>=0);assert.ok(viewport.width<=width+.001&&viewport.height<=height+.001);
  assert.ok(Math.abs(viewport.width/viewport.height-(world.maxX-world.minX)/(world.maxZ-world.minZ))<1e-12);
  for(const point of world.spawnLocations){const shown=worldToMinimap(world,point,viewport),restored=minimapToWorld(world,shown,width,height);assert.ok(Math.hypot(restored.x-point.x,restored.z-point.z)<1e-9);}
  assert.deepEqual(minimapToWorld(world,{x:-10,y:-10},width,height),{x:world.minX,z:world.minZ});
  assert.deepEqual(minimapToWorld(world,{x:width+10,y:height+10},width,height),{x:world.maxX,z:world.maxZ});
 }
});
