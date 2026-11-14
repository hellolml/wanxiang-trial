import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createMapWorld,terrainAt} from '../src/rts/maps.js';
import {naturePlacements,crownFootprint,addNatureEnvironment} from '../src/rts/nature-environment.js';
import {BaseBattle} from '../src/rts/base-battle.js';
import {armyCamouflageColors} from '../src/art/military-tank.js';

const tree=p=>p.kind.includes('Tree')||p.kind.startsWith('Pine');
test('full-height woodland reserves complete rotated crowns and reaches every bridgehead',()=>{
 for(const n of [2,4,8]){
  const w=createMapWorld('jade-valley',n),before=JSON.stringify(w),ps=naturePlacements(w).filter(tree);
  assert.ok(ps.filter(p=>p.width>=5.4).length>70);
  for(const b of w.spawnLocations)assert.ok(ps.filter(p=>Math.hypot(p.x-b.x,p.z-b.z)<45).length>=12);
  for(const p of ps){assert.ok(crownFootprint(w,p).length>4);for(const q of crownFootprint(w,p))assert.equal(terrainAt(w,q),'rock');}
  // Verify actual transformed geometry, independently of placement metadata.
  const root=new T.Group(),env=addNatureEnvironment(root,w),v=new T.Vector3(),matrix=new T.Matrix4();
  env.traverse(o=>{if(!o.isMesh||!(/Nature_(Pine|CommonTree)/.test(o.name)))return;
   const positions=o.geometry.attributes.position;
   for(let i=0;i<o.count;i++){o.getMatrixAt(i,matrix);for(let k=0;k<positions.count;k++){
    v.fromBufferAttribute(positions,k).applyMatrix4(matrix);assert.equal(terrainAt(w,{x:v.x,z:v.z}),'rock');
   }}
  });
  env.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});assert.equal(JSON.stringify(w),before);
 }
});

test('new factory produces a paid tank at its front garage, facing its departure direction',()=>{
 for(const n of [2,8]){
  const sim=new BaseBattle({mapId:'jade-valley',playerCount:n,ai:false}),f=sim.units.find(u=>u.kind==='factory'&&u.team===0),id=sim.nextId;
  const before=sim.wallet[0];assert.equal(sim.enqueue(f.id,'tank').ok,true);assert.ok(sim.wallet[0]<before);
  for(let i=0;i<100&&!sim.units.some(u=>u.id>=id);i++)sim.tick(.1);
  const tank=sim.units.find(u=>u.id>=id&&u.kind==='tank');assert.ok(tank);
  assert.ok(Math.abs(tank.x-f.x)<.001);assert.ok(tank.z>=f.z+4);assert.ok(Math.abs(tank.heading)<.001);assert.equal(sim.isAccessible('tank',tank),true);
  assert.equal(sim.population(0),5);assert.equal(f.queue.length,0);
  const old={...sim.world,layoutRevision:12};sim.world=old;
  // The generic legacy ring remains valid for old maps and buildings.
  assert.ok(sim.spawnPoint(f,'tank'));
 }
});

test('army paint replaces sandy red/yellow bands with green shades without changing source pixels',()=>{
 const source=[.474,.231,.127,.799,.479,.25,1,.784,.565],before=[...source],colors=armyCamouflageColors(source);
 assert.deepEqual(source,before);assert.ok(colors instanceof Float32Array);
 for(let i=0;i<colors.length;i+=3){assert.ok(colors[i+1]>colors[i]&&colors[i+1]>colors[i+2]);assert.ok(colors[i+2]>colors[i]);}
 const brightness=i=>colors[i]+colors[i+1]+colors[i+2];assert.ok(brightness(0)<brightness(3)&&brightness(3)<brightness(6));
});
