import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {makeFrontlineRelay} from '../src/art/military-frontline-relay.js';
import {FrontlineSiteView} from '../src/rts/frontline-site-view.js';
import {BaseBattle} from '../src/rts/base-battle.js';
import {FRONTLINE_RULES} from '../src/rts/frontline-sites.js';
import {unitSurfaceHeight} from '../src/rts/unit-surface.js';

const fixture=()=>{const sim=new BaseBattle({ai:false}),parent=new T.Group(),view=new FrontlineSiteView(parent);return{sim,parent,view,site:sim.frontlineSites[0]};};

test('manufactured relay fits the existing navigation foundation throughout its antenna rotation',()=>{
 const {root,radar}=makeFrontlineRelay();let triangles=0,draws=0;
 root.traverse(part=>{if(part.isMesh){draws++;triangles+=(part.geometry.index?.count??part.geometry.attributes.position.count)/3;assert.ok(part.geometry.attributes.normal);}});
 assert.equal(draws,11);assert.ok(triangles>3000&&triangles<4000);
 for(let step=0;step<32;step++){
  radar.rotation.y=step*Math.PI/16;root.updateMatrixWorld(true);
  root.traverse(part=>{if(!part.isMesh)return;const positions=part.geometry.attributes.position;for(let index=0;index<positions.count;index++){const point=new T.Vector3().fromBufferAttribute(positions,index).applyMatrix4(part.matrixWorld);assert.ok(Math.hypot(point.x,point.z)<=2.7,part.name);assert.ok(Number.isFinite(point.y));}});
 }
 const bounds=new T.Box3().setFromObject(root);assert.ok(bounds.max.y>5&&bounds.max.y<6);assert.ok(bounds.min.y<0);
 const view=new FrontlineSiteView(new T.Group());view.release({root});
});

test('all capture states keep one restrained signal palette and hide unknown ownership and motion',()=>{
 const {sim,view,site}=fixture();sim.time=12;site.progress=6;site.claimant=0;view.update(sim,0);const entry=view.entries.get(site.id);
 for(const [owner,contested,known,color]of[[null,false,true,'b9ae92'],[0,false,true,'50bba1'],[1,false,true,'ce765e'],[1,true,true,'e6bd66'],[1,true,false,'8b938c']]){
  Object.assign(site,{owner,contested,known});view.update(sim,0);
  assert.equal(entry.signal.color.getHexString(),color);assert.equal(entry.ring.material.color.getHexString(),color);assert.equal(entry.progress.material.color.getHexString(),color);
  assert.equal(entry.progress.visible,known);assert.equal(entry.progress.geometry.drawRange.count,192);assert.equal(entry.root.userData.owner,known?owner:null);
  assert.equal(entry.root.userData.contested,known&&contested);if(!known||contested)assert.equal(entry.radar.rotation.y,0);
 }
 site.known=true;site.contested=false;sim.allianceIds=[0,0];view.update(sim,0);assert.equal(entry.signal.color.getHexString(),'50bba1');
 view.update(sim,null);assert.equal(entry.signal.color.getHexString(),'50bba1');view.dispose();
});

test('radar follows simulation time, freezes during pause and never changes the simulation',()=>{
 const {sim,view,site}=fixture();sim.time=5;const before=JSON.stringify(sim.frontlineSites);view.update(sim,0);const entry=view.entries.get(site.id),angle=entry.radar.rotation.y;
 view.update(sim,0);assert.equal(entry.radar.rotation.y,angle);sim.time=10;view.update(sim,0);assert.equal(entry.radar.rotation.y,angle*2);
 site.known=false;view.update(sim,0);assert.equal(entry.radar.rotation.y,0);sim.time=100;view.update(sim,0);assert.equal(entry.radar.rotation.y,0);
 site.known=undefined;assert.equal(JSON.stringify(sim.frontlineSites),before);view.dispose();
});

test('capture and progress rings conform to visible terrain and retain their authoritative radii',()=>{
 const {sim,view,site}=fixture();view.update(sim,0);const entry=view.entries.get(site.id);
 for(const [mesh,inner,outer]of[[entry.ring,FRONTLINE_RULES.radius-.09,FRONTLINE_RULES.radius],[entry.progress,2.9,3.15]]){
  const positions=mesh.geometry.attributes.position;for(let index=0;index<positions.count;index++){
   const x=positions.getX(index),z=positions.getZ(index),radius=Math.hypot(x,z);assert.ok(Math.abs(radius-inner)<1e-5||Math.abs(radius-outer)<1e-5);
   assert.ok(Math.abs(entry.root.position.y+positions.getY(index)-unitSurfaceHeight(sim.world,{x:site.x+x,z:site.z+z})-.035)<1e-5);
  }
 }
 const geometry=entry.ring.geometry,positions=geometry.attributes.position,version=positions.version;sim.time++;view.update(sim,0);assert.equal(positions.version,version);
 site.x+=4;view.update(sim,0);assert.ok(positions.version>version);view.update(sim,0,()=>false);assert.equal(entry.root.visible,false);view.dispose();
});

test('removed, recreated and disposed relays release every unique geometry and shared material once',()=>{
 const {sim,parent,view,site}=fixture();view.update(sim,0);const entry=view.entries.get(site.id),counts=new Map();
 entry.root.traverse(part=>{if(!part.isMesh)return;for(const resource of[part.geometry,part.material])if(!counts.has(resource)){counts.set(resource,0);resource.addEventListener('dispose',()=>counts.set(resource,counts.get(resource)+1));}});
 sim.frontlineSites=sim.frontlineSites.slice(1);view.update(sim,0);for(const count of counts.values())assert.equal(count,1);assert.equal(view.entries.size,1);
 sim.frontlineSites.push(site);view.update(sim,0);assert.notEqual(view.entries.get(site.id),entry);assert.equal(parent.children.length,2);
 view.dispose();view.dispose();assert.equal(parent.children.length,0);for(const count of counts.values())assert.equal(count,1);
});
