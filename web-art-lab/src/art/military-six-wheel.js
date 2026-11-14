import * as T from 'three';
import archive from './military-utility-data.js';
import {palette,pipe,mesh} from '../geometry.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {ROSTER_ARMY_COLORS as army} from './army-roster-finish.js';
import {refineUtilityWheels,addUtilityBodyDetail} from './military-utility-detail.js';
import {addWheelSuspension} from './military-wheel-suspension.js';
// Tiny fins and rails need sharp manufactured edges, while larger paint panels
// keep a single curved bevel. Repeated small parts do not need 300-face cubes.
const box=(parent,size,mat,pos=[0,0,0],radius=.04,rot=[0,0,0])=>mesh(parent,radius<.02?new T.BoxGeometry(...size):new RoundedBoxGeometry(...size,1,Math.min(radius,...size.map(v=>v*.45))),mat,pos,rot);
const group=(parent,name,pos=[0,0,0])=>{const g=new T.Group();g.name=name;g.position.fromArray(pos);parent.add(g);return g;};
// Shared licensed cab and six articulated tyres; each weapon owns its upper assembly.
export function makeMilitarySixWheel(unit){
 const root=new T.Group(),p=palette(),wheels=[],muzzles=[];root.name=`Wanxiang_${unit}`;
 p.army=p.teal.clone();p.army.name='neutral_grey_green_hull';p.army.color.set(army.hull);
 p.teal.name='faction_identification_panels';p.teal.color.set('#356f64');p.light.color.set('#607768');p.ceramic.color.set(army.armour);p.steel.color.set(army.steel);p.dark.color.set(army.dark);p.edge.color.set(army.hardware);p.rubber.color.set(army.rubber);
 for(const m of[p.army,p.light,p.ceramic]){m.roughness=.79;m.metalness=.18;m.clearcoat=.08;}
 p.steel.roughness=.54;p.steel.metalness=.45;p.rubber.roughness=.94;p.rubber.metalness=0;p.glass.color.set('#27444b');p.glass.emissive.set('#000000');p.glass.roughness=.23;
 const chassis=group(root,'Chassis',[0,.021,0]);
 const extend=z=>z<-.07?-.07+(z+.07)*1.65:z;
 const source=(node,parent,stretch=false)=>{
  const g=group(parent,node.name,node.translation);
  if(node.rotation)g.quaternion.fromArray(node.rotation);if(node.scale)g.scale.fromArray(node.scale);
  for(const part of node.pickupParts??node.parts){
   const geom=new T.BufferGeometry(),positions=[...part.positions],normals=[...part.normals];
   if(stretch)for(let i=0;i<positions.length;i+=3){if(positions[i+2]<-.07){positions[i+2]=extend(positions[i+2]);const n=new T.Vector3(normals[i],normals[i+1],normals[i+2]/1.65).normalize();normals.splice(i,3,...n.toArray());}}
   geom.setAttribute('position',new T.Float32BufferAttribute(positions,3));geom.setAttribute('normal',new T.Float32BufferAttribute(normals,3));geom.setAttribute('color',new T.Float32BufferAttribute(part.colors,3));
   const material=p[part.material==='teal'?'army':part.material];material.vertexColors=true;mesh(g,geom,material);
  }
  return g;
 };
 source(archive.nodes.find(n=>n.name==='Hummer_003'),chassis,true).name='ArmouredCab';
 for(const n of archive.nodes.filter(n=>n.name.startsWith('Wheel'))){
  const wheel=source(n,chassis);if(n.translation[2]<0)wheel.position.z=-1.72;wheels.push(wheel);
  if(n.translation[2]<0){const mid=source(n,chassis);mid.name='MiddleAxleWheel';mid.position.z=-.81;wheels.push(mid);}
 }
 // The fleet shares the refined armoured cab and real rolling wheel surfaces.
 // Six tyres use a 24-segment inspection ring; the same 16-segment tactical
 // silhouette is kept on every utility derivative.
 refineUtilityWheels(wheels,p,{radialSegments:24,treadRows:16});
 addWheelSuspension(chassis,wheels,p);
 addUtilityBodyDetail(chassis,p,true);
 const bed=group(chassis,'LauncherBed',[0,.79,-1.04]);box(bed,[1.38,.14,2.45],p.dark,[0,0,0],.04);
 for(const s of[-1,1]){
  box(bed,[.13,.20,2.50],p.army,[s*.68,.08,0],.035);
  for(const z of[-.89,.02]){box(chassis,[.37,.08,.68],p.army,[s*.66,.64,z-.81],.025);box(chassis,[.035,.21,.35],p.dark,[s*.70,.39,z-.98],.012);}
  box(chassis,[.10,.26,.53],p.light,[s*.61,.51,-.17],.025);
  box(chassis,[.17,.045,.025],p.glow,[s*.47,.64,1.40],.01);box(chassis,[.10,.10,.045],p.red,[s*.57,.57,-2.30],.013);
  pipe(chassis,[[s*.58,.9,-.23],[s*.58,1.25,-.23],[s*.38,1.25,-.23]],.025,p.steel);
 }
 box(chassis,[1.27,.14,.11],p.dark,[0,.37,-2.31],.035);
 const marking=group(chassis,'FactionIdentification');for(const s of[-1,1])box(marking,[.02,.14,.31],p.teal,[s*.689,.72,.18],.012);box(marking,[.39,.012,.15],p.teal,[0,1.114,.23],.01);
 root.userData={unit,assetSource:archive.source,preserveArmyPalette:true,fleetChassisRevision:2};
 return {root,palette:p,wheels,muzzles};
}
