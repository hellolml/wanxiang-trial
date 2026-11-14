import test from 'node:test';
import assert from 'node:assert/strict';
import {createMapWorld,buildableGround,terrainLineClear,terrainAt} from '../src/rts/maps.js';
import {makeFrontier} from '../src/rts/terrain.js';
import {BaseBattle} from '../src/rts/base-battle.js';
test('valley seats and oil pads remain valid for 2–32 participants',()=>{
 for(let n=2;n<=32;n++){const w=createMapWorld('jade-valley',n);assert.equal(w.spawnLocations.length,n);for(const o of w.oil)assert.ok(buildableGround(w,o,3));for(let i=0;i<n;i++)for(let j=0;j<i;j++)assert.ok(Math.hypot(w.spawnLocations[i].x-w.spawnLocations[j].x,w.spawnLocations[i].z-w.spawnLocations[j].z)>=48);for(let i=0;i<n;i++){assert.equal(w.oil[i].homeTeam,i);assert.equal(w.oil[n+i].homeTeam,i);}}
});
test('three bridges cross river with tank clearance, water outside them stays blocked',()=>{const w=createMapWorld('jade-valley',2);for(const z of [-112,0,112])assert.ok(terrainLineClear(w,{x:-160,z},{x:160,z},'ground',1.5));assert.equal(terrainAt(w,{x:0,z:48}),'water');assert.equal(terrainLineClear(w,{x:-48,z:48},{x:48,z:48},'ground',1),false);});
test('scene merges valid finite geometry and simulation accepts sample',()=>{const s=new BaseBattle({mapId:'jade-valley',playerCount:2,ai:false});const g=makeFrontier(s.world);assert.ok(g.getObjectByName('ValleyBridgeJade'));assert.ok(g.children.length<45);for(const child of g.children){const a=child.geometry?.attributes.position.array;if(a)assert.ok(a.every(Number.isFinite));}g.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});});
test('tank actually traverses each valley bridge without leaving legal terrain',()=>{for(const z of [-112,0,112]){const s=new BaseBattle({mapId:'jade-valley',ai:false});s.units=[];const u=s.spawn('tank',0,{x:-42,z}),goal={x:42,z};for(let i=0;i<2000&&Math.hypot(u.x-goal.x,u.z-goal.z)>.3;i++){s.time+=.05;s.move(u,goal,.05);assert.ok(s.isAccessible('tank',u));}assert.ok(Math.hypot(u.x-goal.x,u.z-goal.z)<.3);}});
test('revised natural terrain connects every seat and mainland resource to all three crossings, but requires transport to island oil',()=>{for(const n of [2,8,32]){const w=createMapWorld('jade-valley',n),index=p=>Math.floor((p.z-w.minZ)/4)*w.cols+Math.floor((p.x-w.minX)/4),seen=new Set([index(w.spawnLocations[0])]),queue=[...seen];for(let i=0;i<queue.length;i++){const p=queue[i],c=p%w.cols,r=Math.floor(p/w.cols);for(const [dc,dr]of [[1,0],[-1,0],[0,1],[0,-1]]){const nc=c+dc,nr=r+dr,j=nr*w.cols+nc;if(nc<0||nc>=w.cols||nr<0||nr>=w.rows||seen.has(j)||![0,3].includes(w.terrain[j]))continue;seen.add(j);queue.push(j);}}for(const p of [...w.spawnLocations,...w.oil.filter(o=>o.islandId===undefined),...[-112,0,112].map(z=>({x:0,z}))])assert.ok(seen.has(index(p)),`${n} players: disconnected ${JSON.stringify(p)}`);for(const p of w.oil.filter(o=>o.islandId!==undefined))assert.ok(!seen.has(index(p)),`${n} players: island connected to mainland ${JSON.stringify(p)}`);}});
test('save roundtrip retains stored terrain rather than regenerating current layout',async()=>{const {serializeBattle,deserializeBattle}=await import('../src/rts/serialization.js');const s=new BaseBattle({mapId:'jade-valley',ai:false});s.world.layoutRevision=1;s.world.terrain[0]=0;const loaded=deserializeBattle(serializeBattle(s));assert.equal(loaded.world.layoutRevision,1);assert.deepEqual(loaded.world.terrain,s.world.terrain);assert.deepEqual(loaded.world.roads,s.world.roads);});
test('rock prop grounding matches rendered interior triangles on raised ridges',async()=>{const T=await import('three');const {valleyCliffs,valleyRockSurfaceHeight}=await import('../src/rts/valley-surfaces.js');const w=createMapWorld('jade-valley',2),g=valleyCliffs(w),mesh=new T.Mesh(g,new T.MeshBasicMaterial({side:T.DoubleSide}));mesh.updateMatrixWorld();for(const [x,z]of [[100,64],[97,62],[-99,-66],[105,70]]){const ray=new T.Raycaster(new T.Vector3(x,40,z),new T.Vector3(0,-1,0)),hit=ray.intersectObject(mesh)[0];assert.ok(hit);assert.ok(Math.abs(hit.point.y-valleyRockSurfaceHeight(w,x,z))<.001);assert.ok(hit.point.y>2.8&&hit.point.y<6);}g.dispose();mesh.material.dispose();});
test('new southern ford stays at ground level while old saves retain raised bridge height',async()=>{
 const {terrainElevation}=await import('../src/rts/terrain-elevation.js');
 const fresh=createMapWorld('jade-valley',2),old=createMapWorld('jade-valley',2);old.layoutRevision=3;
 assert.equal(terrainElevation(fresh,{x:0,z:112}),0);
 assert.ok(terrainElevation(old,{x:0,z:112})>3);
 for(const z of [-112,0])assert.ok(terrainElevation(fresh,{x:0,z})>3);
 const scene=makeFrontier(fresh);assert.ok(scene.getObjectByName('ValleyFordBed'));assert.ok(scene.getObjectByName('ValleyFordStones'));
 scene.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
});
test('ford blocks ships in both occupancy and swept movement but preserves old naval passages',async()=>{
 const {terrainPassable}=await import('../src/rts/maps.js');
 const w=createMapWorld('jade-valley',2),old=createMapWorld('jade-valley',2);old.layoutRevision=3;
 assert.equal(terrainPassable(w,{x:0,z:112},'naval',1),false);
 assert.equal(terrainLineClear(w,{x:0,z:96},{x:0,z:128},'naval',1),false);
 assert.equal(terrainLineClear(old,{x:0,z:96},{x:0,z:128},'naval',1),true);
 assert.equal(terrainLineClear(w,{x:0,z:-16},{x:0,z:16},'naval',1),true);
 for(const mobility of ['ground','hover','air'])assert.equal(terrainLineClear(w,{x:-40,z:112},{x:40,z:112},mobility,1),true);
});
