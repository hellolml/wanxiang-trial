import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { makeTank,trackSample } from '../src/geometry.js';
import { makeCourtyard } from '../src/environment.js';

test('new tank has finite geometry and fits its courtyard',()=>{
  const tank=makeTank();let triangles=0;
  tank.root.traverse(o=>{if(!o.isMesh)return;const p=o.geometry.getAttribute('position');for(const n of p.array)assert.ok(Number.isFinite(n));triangles+=(o.geometry.index?.count??p.count)/3;});
  const b=new T.Box3().setFromObject(tank.root),size=b.getSize(new T.Vector3());
  assert.ok(b.min.y>=0);assert.ok(size.x>3&&size.x<4);assert.ok(size.y>2&&size.y<3.5);assert.ok(size.z>4&&size.z<6);
  assert.ok(triangles<400000,`triangle budget exceeded: ${triangles}`);
  const q=makeCourtyard();const court=new T.Box3().setFromObject(q.root);assert.ok(court.min.x<b.min.x && court.max.x>b.max.x && court.min.z<b.min.z && court.max.z>b.max.z);
});
test('track path closes with a continuous tangent and constant clearance',()=>{
  const a=trackSample(0),b=trackSample(1);assert.deepEqual(a,b);
  for(let i=0;i<300;i++){const p=trackSample(i/300);assert.ok(p.y>=.159&&p.y<=1.121);assert.ok(Math.abs(p.dy*p.dy+p.dz*p.dz-1)<1e-9);const n=trackSample((i+1)/300);assert.ok(Math.hypot(p.y-n.y,p.z-n.z)<.03);}
});
test('running loops and recoil move actual assemblies without changing heading',()=>{
  const t=makeTank();t.root.rotation.y=.7;const old=t.links[0].mesh.position.clone();t.update(.3,true,1);
  assert.ok(t.links[0].mesh.position.distanceTo(old)>.1);assert.equal(t.root.rotation.y,.7);assert.ok(Math.abs(t.barrel.position.z-.64)<1e-9);
  t.update(.3,false,0);assert.equal(t.root.position.y,0);assert.equal(t.barrel.position.z,.82);
});
