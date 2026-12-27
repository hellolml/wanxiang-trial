import * as T from 'three';
import {areAllied} from './alliances.js';
import {SHIELD_SITE,shieldOutcrop} from './strait-relic.js';
import {reefLight} from './strait-lights.js';
import {swellHeight} from './four-continents-waves.js';
import {CROSSINGS,ROCK_PASSES,closedSpan} from './strait-works.js';
import {REEF_HARBORS,SALVAGE_GROUNDS} from './reef-harbors.js';
import {harborModel,wreckModel} from './strait-harbor-art.js';
import {spanModel,rockModel} from './strait-works-art.js';
import {ROUTES,animateWildlife,wildlifeModel,wildlifePose} from './strait-wildlife.js';
import {freeScenery} from './strait-mesh.js';

// Lazily build only the scenery that has entered a player's view. This group
// never participates in simulation, selection, sensing or collision.
export class StraitView{
 constructor(parent){
  this.root=new T.Group();this.root.name='StraitScenery';
  this.entries=new Map();parent.add(this.root);
 }
 show(p,enabled,make){
  let entry=this.entries.get(p);
  if(enabled&&!entry){
   entry=make(p);this.root.add(entry.root);this.entries.set(p,entry);
  }
  if(entry)entry.root.visible=!!enabled;
  return enabled?entry:null;
 }
 update(sim,{height=0,team=null,onScreen=()=>true,visible=()=>true,surface}={}){
  const t=sim.time;
  this.root.visible=height<570;
  if(!this.root.visible)return;
  this.show(SHIELD_SITE,height<148&&onScreen(SHIELD_SITE,5)&&visible(SHIELD_SITE,true),p=>shieldOutcrop(p,surface));
  for(const p of ROUTES){
   const pose=height<p.limit&&wildlifePose(p,t);
   const used=pose&&onScreen(pose,p.r)&&visible(pose)&&
    (p.animal==='bear'||(p.animal==='whale'?pose.y>-3.82:pose.phase<2.48||pose.phase>6.96));
   const entry=this.show(p,used,wildlifeModel);
   if(entry)animateWildlife(entry,p,pose,t,surface);
  }
  for(const p of REEF_HARBORS){
   const dock=this.show(p,height<430&&onScreen(p,25)&&visible(p,true),harborModel);
   if(!dock)continue;
   surface?.reflectHarbor?.(dock.root);
   const site=sim.frontlineSites?.find(s=>s.id===p.station);
   const friendly=site?.owner!=null&&(team===null||areAllied(sim,team,site.owner));
   const known=site&&site.known!==false&&(friendly||visible(site));
   const active=known&&!site.contested&&site.owner!==null;
   const color=active?(friendly?'#80ffcf':'#ff7051'):known&&site.contested?'#ff9e43':'#ffde94';
   dock.lamp.material.color.set(color).multiplyScalar(reefLight(t,p.z<0)?1:.49);
   dock.boundary.visible=!!active&&friendly&&height<170;
  }
  for(const p of SALVAGE_GROUNDS){
   const present=height<300&&onScreen(p,8)&&visible(p)&&sim.wrecks?.some(w=>w.id===p.id&&w.salvage&&w.amount>0);
   const wreck=this.show(p,present,wreckModel);
   if(!wreck)continue;
   surface?.reflectHarbor?.(wreck.root);
   wreck.submerge(surface);
   // A floating warning buoy at water level, then a chart symbol once
   // the actual buoy would be too small to distinguish at this scale.
   const {buoy,mark}=wreck;
   buoy.visible=height<52;
   if(buoy.visible){
    buoy.position.y=.72+(surface?swellHeight(surface,wreck.buoyX,wreck.buoyZ,20):0);
    buoy.rotation.set(.08*Math.cos(t*1.4),0,.11*Math.sin(t*1.6));
   }
   mark.visible=height>=37;
   mark.rotation.y=-wreck.root.rotation.y;
   mark.position.set(Math.sin(wreck.root.rotation.y)*1.65,6.9+Math.sin(t*2)*.18,-Math.cos(wreck.root.rotation.y)*1.65);
   mark.scale.setScalar(Math.max(.74,height/60));
  }
  for(const p of CROSSINGS){
   const state=sim.crossings?.find(c=>c.id===p.id);
   const span=this.show(p,state&&state.phase!=='open'&&onScreen(p,35)&&visible(p,true),spanModel);
   if(!span)continue;
   span.damage.visible=closedSpan(state);
   span.beacons.material.color.set(state.phase==='repairing'?'#50ffbc':state.phase==='warning'?'#ffd05c':'#ff5633')
    .multiplyScalar(Math.sin(8*t)>0?1:.38);
  }
  for(const p of ROCK_PASSES){
   const state=sim.rockPasses?.find(c=>c.id===p.id);
   const pile=this.show(p,state&&state.phase!=='open'&&onScreen(p,54)&&p.blocks.some(c=>visible(c,true)),p=>rockModel(p,surface));
   if(!pile)continue;
   pile.beacons.material.color.set(state.phase==='clearing'?'#ff5738':'#f1b755')
    .multiplyScalar(state.phase!=='clearing'||Math.sin(t*10)>0?1:.4);
  }
 }
 dispose(){freeScenery(this.root);this.entries.clear();}
}
