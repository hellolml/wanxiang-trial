import test from 'node:test';
import assert from 'node:assert/strict';
import {createMapWorld} from '../src/rts/maps.js';
import {valleyCliffs} from '../src/rts/valley-surfaces.js';
import {terrainSurfaceElevation} from '../src/rts/terrain-elevation.js';
import {woodlandRockHeight} from '../src/rts/valley-surfaces.js';
test('ridge beside level woodland and open land grades through a broad shoulder without changing navigation',()=>{
 const world={layoutRevision:16,cellSize:4,cols:12,rows:12,minX:80,minZ:0,terrain:new Array(144).fill(2),baseGroves:[{x:90,z:22}]};
 // A land cell seeds the same graded transition as a planted woodland cell.
 world.terrain[8*12+2]=0;const before=JSON.stringify(world);
 const heights=[92,96,100,104].map(x=>woodlandRockHeight(world,x,20,4));
 assert.ok(Math.abs(heights[0]+.08)<1e-6);assert.ok(heights[1]>heights[0]&&heights[1]<1.2);assert.ok(heights[2]>heights[1]&&heights[2]<3.1);assert.equal(heights[3],4);
 assert.ok(Math.abs(woodlandRockHeight(world,92,32,4)+.08)<1e-6);
 assert.equal(JSON.stringify(world),before);
 assert.equal(woodlandRockHeight({...world,layoutRevision:15},96,20,4),4,'saved legacy terrain keeps its height profile');
});
test('cliff walls and tops have no open seams above the ground plane',()=>{
 const world=createMapWorld('jade-valley',2),g=valleyCliffs(world),p=g.attributes.position,edges=new Map();
 const key=i=>[p.getX(i),p.getY(i),p.getZ(i)].map(v=>v.toFixed(4)).join(',');
 for(let i=0;i<p.count;i+=3)for(const [a,b]of [[i,i+1],[i+1,i+2],[i+2,i]]){
  if([a,b].every(i=>p.getY(i)<=terrainSurfaceElevation(world,{x:p.getX(i),z:p.getZ(i)})-.08+.02))continue;
  const k=[key(a),key(b)].sort().join('|');edges.set(k,(edges.get(k)??0)+1);
 }
 const open=[...edges].filter(([,count])=>count===1);
 assert.equal(open.length,0,`open cliff seams: ${open.slice(0,3).map(([k])=>k).join('; ')}`);
 g.dispose();
});
test('bevelled perimeter cells keep prop heights on the actual top triangles',async()=>{
 const T=await import('three'),{valleyRockSurfaceHeight}=await import('../src/rts/valley-surfaces.js');
 const {makeFrontier}=await import('../src/rts/terrain.js');
 const w=createMapWorld('jade-valley',2),root=makeFrontier(w),land=root.getObjectByName('PlayableLand'),g=valleyCliffs(w),material=new T.MeshBasicMaterial({side:T.DoubleSide}),mesh=new T.Mesh(g,material);mesh.updateMatrixWorld();root.updateMatrixWorld(true);
 let checked=0;
 for(let r=1;r<w.rows-1;r++)for(let c=1;c<w.cols-1;c++){
  const i=r*w.cols+c;if(w.terrain[i]!==2||[i-1,i+1,i-w.cols,i+w.cols].every(j=>w.terrain[j]===2))continue;
  const x=w.minX+(c+.5)*w.cellSize,z=w.minZ+(r+.5)*w.cellSize;
  const ray=new T.Raycaster(new T.Vector3(x,40,z),new T.Vector3(0,-1,0));
  const cliffHit=ray.intersectObject(mesh)[0],hit=cliffHit??ray.intersectObject(land)[0];
  assert.ok(hit);assert.ok(Math.abs(hit.point.y-valleyRockSurfaceHeight(w,x,z))<(cliffHit?.001:.02));checked++;
 }
 assert.ok(checked>100);g.dispose();material.dispose();root.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
});
test('bank rock clusters remain inside blocked terrain after scale and rotation',async()=>{
 const {makeFrontier}=await import('../src/rts/terrain.js'),{terrainAt}=await import('../src/rts/maps.js');
 for(const count of [2,32]){
  const w=createMapWorld('jade-valley',count),root=makeFrontier(w),mesh=root.getObjectByName('ValleyStrata');
  assert.ok(mesh);const p=mesh.geometry.attributes.position;
  let bankHeight=0;
  for(let i=0;i<p.count;i++){assert.equal(terrainAt(w,{x:p.getX(i),z:p.getZ(i)}),'rock');if(Math.abs(p.getX(i))<60)bankHeight=Math.max(bankHeight,p.getY(i));}
  assert.ok(bankHeight>1.5&&bankHeight<3.3,`${count}: river boulders retain readable height without becoming stretched ridge pillars (${bankHeight})`);
  root.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
 }
});

test('graded river shoulders ground props on off-centre top triangles with continuous bank normals',async()=>{
 const T=await import('three'),{valleyRockSurfaceHeight}=await import('../src/rts/valley-surfaces.js');
 const world=createMapWorld('jade-valley',2),geometry=valleyCliffs(world),material=new T.MeshBasicMaterial({side:T.DoubleSide}),mesh=new T.Mesh(geometry,material);
 mesh.updateMatrixWorld();const p=geometry.attributes.position,n=geometry.attributes.normal,byPosition=new Map();let checked=0;
 for(const bank of world.bridgeheadBanks.filter((_,i)=>i%7===0))for(const [dx,dz] of [[-.7,.4],[.8,-.6],[.3,.7]]){
  const x=bank.x+dx,z=bank.z+dz,hit=new T.Raycaster(new T.Vector3(x,40,z),new T.Vector3(0,-1,0)).intersectObject(mesh)[0];
  if(!hit)continue;assert.ok(Math.abs(hit.point.y-valleyRockSurfaceHeight(world,x,z))<.001,'off-centre prop follows the curved rendered surface');checked++;
 }
 assert.ok(checked>30);
 for(let i=0;i<p.count;i++)if(Math.abs(p.getX(i))<60&&n.getY(i)>.25){
  const k=[p.getX(i),p.getY(i),p.getZ(i)].map(v=>v.toFixed(5)).join(','),normal=new T.Vector3().fromBufferAttribute(n,i);
  assert.ok(normal.toArray().every(Number.isFinite));assert.ok(Math.abs(normal.length()-1)<1e-5);
  if(byPosition.has(k))assert.ok(normal.distanceTo(byPosition.get(k))<1e-6,'duplicated UV vertices receive the same lighting');else byPosition.set(k,normal);
 }
 geometry.dispose();material.dispose();
});

test('modern bank shelf vertices never sink beneath the curved bridge approach',async()=>{
 const {terrainSurfaceElevation}=await import('../src/rts/terrain-elevation.js');
 for(const count of [2,32]){
  const w=createMapWorld('jade-valley',count),g=valleyCliffs(w),p=g.attributes.position,mask=g.attributes.rockShelfMask;let checked=0;
  assert.equal(mask.count,p.count);
  for(let i=0;i<p.count;i++)if(mask.getX(i)===1&&Math.abs(p.getX(i))<60){
   const ground=terrainSurfaceElevation(w,{x:p.getX(i),z:p.getZ(i)})-.08;
   assert.ok(p.getY(i)>=ground-.00001,`bank shelf below approach: ${p.getY(i)} < ${ground}`);checked++;
  }
  assert.ok(checked>100);g.dispose();
 }
});

test('bevelled western bridgehead contacts meet the ramp instead of forming a raised knife-edge',async()=>{
 const T=await import('three'),{valleyRockSurfaceHeight}=await import('../src/rts/valley-surfaces.js');
 // Points along the formerly visible blade above the central bridge's north
 // approach. Previously these stood 20–54 cm above the actual meadow slope.
 const contacts=[[-20,-13.4493418],[-24,-13.0369253],[-22,-13.2431335],[-21,-13.3462372]];
 for(const seats of [2,32]){
  const world=createMapWorld('jade-valley',seats),before=JSON.stringify(world),geometry=valleyCliffs(world),material=new T.MeshBasicMaterial({side:T.DoubleSide}),mesh=new T.Mesh(geometry,material);
  mesh.updateMatrixWorld();
  for(const [x,edgeZ] of contacts){
   // Sample 1 mm inside the bank, rather than on a Float32 edge shared by
   // two surfaces, where exact-boundary ray tests can miss both triangles.
   const z=edgeZ-.001;
   const ground=terrainSurfaceElevation(world,{x,z})-.08,hit=new T.Raycaster(new T.Vector3(x,30,z),new T.Vector3(0,-1,0)).intersectObject(mesh)[0];
   assert.ok(hit,'the graded contact still has a complete rendered surface');
   assert.ok(Math.abs(hit.point.y-ground)<.001,'the rock contact meets the ramp after bevel displacement');
   assert.ok(Math.abs(valleyRockSurfaceHeight(world,x,z)-hit.point.y)<.001,'scenery grounding agrees with the corrected mesh');
  }
  assert.equal(JSON.stringify(world),before,'rendering must not modify navigation terrain');geometry.dispose();material.dispose();
 }
});
