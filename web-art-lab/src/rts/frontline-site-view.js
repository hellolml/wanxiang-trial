import * as T from 'three';
import {assembly} from './strait-mesh.js';
import {FRONTLINE_RULES} from './frontline-sites.js';
import {areAllied} from './alliances.js';
import {unitSurfaceHeight} from './unit-surface.js';
import {makeFrontlineRelay} from '../art/military-frontline-relay.js';

export function frontlineSummary(sim,team){
 const sites=sim.frontlineSites??[];if(!sites.length)return'';
 return sites.map(site=>{
  const state=site.known===false?'待侦察':site.contested?'争夺中':site.claimant!==null?`${site.owner===null?'占领':'中立化'} ${Math.floor(site.progress/FRONTLINE_RULES.captureSeconds*100)}%`:site.owner===null?'中立':areAllied(sim,team,site.owner)?'己方支援':'敌方控制';
  return`${site.name.replace('中继站','')}：${state}`;
 }).join(' · ');
}

export class FrontlineSiteView {
 constructor(parent){this.parent=parent;this.entries=new Map();}
 create(site){
  const {root,signal,radar}=makeFrontlineRelay();root.name=`FrontlineSite_${site.id}`;
  const ring=new T.Mesh(new T.RingGeometry(FRONTLINE_RULES.radius-.09,FRONTLINE_RULES.radius,64).rotateX(-Math.PI/2),signal.clone());ring.name='CaptureBoundary';ring.material.transparent=true;ring.material.opacity=.35;ring.material.depthWrite=false;
  const progress=new T.Mesh(new T.RingGeometry(2.9,3.15,64).rotateX(-Math.PI/2),signal.clone());progress.name='CaptureProgress';root.add(ring,progress);
  this.parent.add(root);const entry={root,signal,radar,ring,progress};this.entries.set(site.id,entry);return entry;
 }
 distant(){
  const symbol=assembly();
  symbol.add(new T.RingGeometry(.865,1,32).rotateX(-Math.PI/2),'#ffffff');
  symbol.drum('#455154',[0,.02,0],.54,.07,.54,8);
  symbol.drum('#ffffff',[0,.114,0],.416,.16,.36,4);
  const {geometry,material}=symbol.finish('StationMarker',false);
  const batch=new T.InstancedMesh(geometry,material,8);
  batch.name='DistantStraitStations';batch.count=0;batch.frustumCulled=false;
  this.parent.add(batch);
  return batch;
 }
 update(sim,team,visible=()=>true,height=0){
  const distant=sim.mapId==='four-continents'&&height>225&&sim.frontlineSites?.length;
  if(distant)this.markers??=this.distant();
  if(this.markers){this.markers.count=0;this.markers.visible=false;}
  const live=new Set();
  for(const site of sim.frontlineSites??[]){
   live.add(site.id);const entry=this.entries.get(site.id)??this.create(site),known=site.known!==false;
   if(entry.world!==sim.world||entry.x!==site.x||entry.z!==site.z){
    entry.world=sim.world;entry.x=site.x;entry.z=site.z;
    const height=unitSurfaceHeight(sim.world,site);entry.root.position.set(site.x,height,site.z);
    for(const mesh of[entry.ring,entry.progress]){const positions=mesh.geometry.attributes.position;for(let index=0;index<positions.count;index++)positions.setY(index,unitSurfaceHeight(sim.world,{x:site.x+positions.getX(index),z:site.z+positions.getZ(index)})-height+.035);positions.needsUpdate=true;mesh.geometry.computeBoundingSphere();}
   }
   const seen=visible(site);
   entry.root.visible=!!seen&&!distant;
   const color=!known?'#8b938c':site.contested?'#e6bd66':site.owner===null?'#b9ae92':team===null||areAllied(sim,team,site.owner)?'#50bba1':'#ce765e';
   entry.signal.color.set(color);entry.ring.material.color.set(color);entry.progress.material.color.set(color);
   if(distant&&seen){
    const size=Math.max(FRONTLINE_RULES.radius,Math.min(31,height*.0075));
    const i=this.markers.count++;
    this.markerMatrix??=new T.Matrix4();
    this.markers.setMatrixAt(i,this.markerMatrix.makeScale(size,4,size).setPosition(site.x,entry.root.position.y+.52,site.z));
    this.markers.setColorAt(i,entry.signal.color);
   }
   entry.radar.rotation.y=known&&!site.contested?(sim.time??0)*.28:0;
   entry.progress.visible=known&&site.progress>0;entry.progress.geometry.setDrawRange(0,Math.floor(site.progress/FRONTLINE_RULES.captureSeconds*64)*6);
   entry.root.userData={owner:known?site.owner:null,contested:known&&site.contested,progress:known?site.progress:0};
  }
  if(this.markers?.count){
   this.markers.visible=true;this.markers.instanceMatrix.needsUpdate=true;this.markers.instanceColor.needsUpdate=true;
  }
  for(const [id,entry]of this.entries)if(!live.has(id)){this.release(entry);this.entries.delete(id);}
 }
 release(entry){const materials=new Set(),geometries=new Set();entry.root.removeFromParent();entry.root.traverse(part=>{if(part.isMesh){geometries.add(part.geometry);materials.add(part.material);}});for(const geometry of geometries)geometry.dispose();for(const material of materials)material.dispose();}
 dispose(){
  if(this.markers){this.markers.removeFromParent();this.markers.dispose();this.markers.geometry.dispose();this.markers.material.dispose();this.markers=null;}
  for(const entry of this.entries.values())this.release(entry);this.entries.clear();
 }
}
