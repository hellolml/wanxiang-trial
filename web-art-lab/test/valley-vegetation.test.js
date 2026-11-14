import test from 'node:test';
import assert from 'node:assert/strict';
import {createMapWorld,terrainAt} from '../src/rts/maps.js';
import {valleyShoulderPlants,roadDistance} from '../src/rts/valley-vegetation.js';
test('shoulder vegetation follows revised roads without covering crossings or resource pads',()=>{
 for(const count of [2,8,32]){
  const world=createMapWorld('jade-valley',count),plants=valleyShoulderPlants(world);
  assert.ok(plants.length>80);
  assert.deepEqual(plants,valleyShoulderPlants(world));
  for(const p of plants){
   assert.equal(terrainAt(world,p),'land');
   assert.ok(world.roads.some(r=>roadDistance(p,r)<r.width/2+5.2));
   assert.ok(world.roads.every(r=>roadDistance(p,r)>=r.width/2+1));
   assert.ok(world.spawnLocations.every(q=>Math.hypot(p.x-q.x,p.z-q.z)>=26));
   assert.ok(world.oil.every(q=>Math.hypot(p.x-q.x,p.z-q.z)>=5));
  }
 }
});
