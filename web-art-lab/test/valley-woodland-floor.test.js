import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createMapWorld} from '../src/rts/maps.js';
import {naturePlacements} from '../src/rts/nature-environment.js';
import {applyValleyGroundArt} from '../src/rts/valley-ground.js';
import {weatherValleyRock} from '../src/rts/valley-rock-material.js';
test('forest soil follows real natural trees and planted groves without altering stored terrain',()=>{
 for(const seats of [2,32]){
  const world=createMapWorld('jade-valley',seats),before=JSON.stringify(world),ground=new T.MeshStandardMaterial(),approach=new T.MeshStandardMaterial();
  applyValleyGroundArt(ground,approach,world);const paint=ground.userData.valleyPaint,data=paint.floor.value.image.data;
  const trees=naturePlacements(world).filter(p=>p.kind.includes('Tree')||p.kind.startsWith('Pine'));
  let natural=0;
  for(const tree of trees){
   const c=Math.floor((tree.x-world.minX)/world.cellSize),r=Math.floor((tree.z-world.minZ)/world.cellSize);
   assert.equal(data[(r*world.cols+c)*4],255,'actual trunk has a soil/litter habitat');
   if(!world.baseGroves.some(g=>g.x===tree.x&&g.z===tree.z))natural++;
  }
  assert.ok(natural>20,'check existing natural woodland as well as added base groves');
  const rock=new T.MeshStandardMaterial();weatherValleyRock(rock,paint,{shelfMask:true});
  for(const mat of [ground,rock]){const shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};mat.onBeforeCompile(shader);assert.match(shader.fragmentShader,/valleyWoodlandGroundColor/);assert.match(shader.fragmentShader,/float leafAA=max\(fwidth\(leafDistance\)/);}
  assert.equal(JSON.stringify(world),before);ground.dispose();approach.dispose();rock.dispose();
 }
});

test('flat woodland has one meadow surface while raised rocky shoulders retain their geometry',async()=>{
 const {makeFrontier}=await import('../src/rts/terrain.js');
 const {terrainSurfaceElevation}=await import('../src/rts/terrain-elevation.js');
 const {valleyRockSurfaceHeight}=await import('../src/rts/valley-surfaces.js');
 const {disposeModel}=await import('../src/units/models.js');
 for(const seats of [2,32]){
  const world=createMapWorld('jade-valley',seats),before=JSON.stringify(world),root=makeFrontier(world);
  root.updateMatrixWorld(true);
  const land=root.getObjectByName('PlayableLand'),cliffs=root.getObjectByName('ValleyContinuousCliffs');
  const p=cliffs.geometry.attributes.position,mask=cliffs.geometry.attributes.rockShelfMask;
  let raised=0;
  for(let i=0;i<p.count;i+=3){
   if(mask.getX(i)<.5)continue;
   const level=[i,i+1,i+2].every(j=>Math.abs(p.getX(j))>=60&&Math.abs(p.getY(j)-(terrainSurfaceElevation(world,{x:p.getX(j),z:p.getZ(j)})-.08))<.02);
   assert.equal(level,false,'a ground-level rock top must not overlap the meadow');raised++;
  }
  assert.ok(raised>100,'keep the actual raised slopes and river shoulders');
  let samples=0;
  for(let r=0;r<world.rows;r++)for(let c=0;c<world.cols;c++){
   if(world.terrain[r*world.cols+c]!==2)continue;
   const x=world.minX+(c+.5)*world.cellSize+.137,z=world.minZ+(r+.5)*world.cellSize+.219,ground=terrainSurfaceElevation(world,{x,z})-.08;
   if(Math.abs(x)<62||Math.abs(valleyRockSurfaceHeight(world,x,z)-ground)>.015)continue;
   const ray=new T.Raycaster(new T.Vector3(x,30,z),new T.Vector3(0,-1,0));
   const hits=ray.intersectObject(land);
   assert.ok(hits.some(h=>Math.abs(h.point.y-ground)<.02),'underlying meadow covers the planted grove');
   for(const hit of ray.intersectObject(cliffs).filter(h=>Math.abs(h.point.y-ground)<.02)){
    assert.ok([hit.face.a,hit.face.b,hit.face.c].some(j=>Math.abs(p.getY(j)-(terrainSurfaceElevation(world,{x:p.getX(j),z:p.getZ(j)})-.08))>=.02||Math.abs(p.getX(j))<60),'only a raised or river-bank triangle may remain near the meadow');
   }
   samples++;
  }
  assert.ok(samples>20,'verify actual flat woodland cells across the whole map');
  assert.equal(JSON.stringify(world),before);disposeModel(root);
 }
});
