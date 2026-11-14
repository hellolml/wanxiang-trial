import test from 'node:test';
import assert from 'node:assert/strict';
import {createMapWorld,terrainAt} from '../src/rts/maps.js';
import {valleyFloatingLeaves,makeFloatingLeafGeometry} from '../src/rts/valley-floating-leaves.js';

test('floating foliage stays at water level, fully outside bridge cells and does not change navigation',()=>{
 for(const seats of [2,8,32]){
  const world=createMapWorld('jade-valley',seats),before=JSON.stringify(world),ps=valleyFloatingLeaves(world),g=makeFloatingLeafGeometry(world);
  assert.ok(ps.length>30&&ps.length<=160);assert.deepEqual(ps,valleyFloatingLeaves(world));
  const position=g.attributes.position;
  assert.ok(position.count/3<=1920);
  for(let i=0;i<position.count;i++){
   assert.equal(terrainAt(world,{x:position.getX(i),z:position.getZ(i)}),'water');
   assert.ok(position.getY(i)>-.19&&position.getY(i)<-.15);
  }
  assert.ok(position.array.every(Number.isFinite)&&g.attributes.normal.array.every(Number.isFinite));
  assert.equal(JSON.stringify(world),before);g.dispose();
 }
 const old={...createMapWorld('jade-valley',2),layoutRevision:15};assert.deepEqual(valleyFloatingLeaves(old),[]);
});
