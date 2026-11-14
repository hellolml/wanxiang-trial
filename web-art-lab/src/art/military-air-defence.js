import * as T from 'three';
import archive from './military-utility-data.js';
import {palette,cylinder,pipe,mesh,consolidate} from '../geometry.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {ROSTER_ARMY_COLORS as army} from './army-roster-finish.js';
import {refineUtilityWheels,addUtilityBodyDetail} from './military-utility-detail.js';
import {addWheelSuspension} from './military-wheel-suspension.js';
const group=(parent,name,pos=[0,0,0])=>{const g=new T.Group();g.name=name;g.position.fromArray(pos);parent.add(g);return g;};
// Thin straps and grille slats are folded steel; reserve bevel tessellation for
// the armour housings where it visibly changes the silhouette.
const box=(parent,size,mat,pos=[0,0,0],radius=.02)=>mesh(parent,radius<.015?new T.BoxGeometry(...size):new RoundedBoxGeometry(...size,1,Math.min(radius,...size.map(v=>v*.45))),mat,pos);
const merge=g=>{for(const c of [...g.children])if(c.isGroup)merge(c);consolidate(g);};

// Licensed closed armoured cab and four articulated wheels; launcher, search
// radar and tier equipment are game-authored, separately moving assemblies.
export function makeMilitaryAirDefence(){
 const root=new T.Group(),p=palette(),wheels=[],muzzles=[];root.name='Wanxiang_antiair';
 p.army=p.teal.clone();p.army.name='neutral_grey_green_hull';p.army.color.set(army.hull);
 p.teal.name='faction_identification_panels';p.teal.color.set('#356f64');
 p.light.color.set('#607768');p.ceramic.color.set(army.armour);p.steel.color.set(army.steel);p.dark.color.set(army.dark);p.edge.color.set(army.hardware);p.rubber.color.set(army.rubber);
 for(const m of[p.army,p.light,p.ceramic]){m.roughness=.79;m.metalness=.18;m.clearcoat=.08;}
 p.steel.roughness=.54;p.steel.metalness=.45;p.rubber.roughness=.94;p.rubber.metalness=0;p.glass.color.set('#27444b');p.glass.emissive.set('#000000');p.glass.roughness=.23;
 const chassis=group(root,'Chassis',[0,.021,0]);
 for(const node of archive.nodes){
  const g=group(chassis,node.name,node.translation);if(node.rotation)g.quaternion.fromArray(node.rotation);if(node.scale)g.scale.fromArray(node.scale);
  for(const part of node.parts){const geom=new T.BufferGeometry();for(const [name,data] of Object.entries({position:part.positions,normal:part.normals,color:part.colors}))geom.setAttribute(name,new T.Float32BufferAttribute(data,3));const mat=p[part.material==='teal'?'army':part.material];mat.vertexColors=true;mesh(g,geom,mat);}
  if(node.name.startsWith('Wheel'))wheels.push(g);else g.name='ArmouredCab';
 }
 refineUtilityWheels(wheels,p);addUtilityBodyDetail(chassis,p,true);addWheelSuspension(chassis,wheels,p);
 const marking=group(chassis,'FactionIdentification');for(const s of[-1,1]){box(marking,[.022,.15,.32],p.teal,[s*.69,.70,.17],.01);box(chassis,[.14,.04,.022],p.glow,[s*.47,.61,1.40],.008);box(chassis,[.09,.10,.03],p.red,[s*.64,.59,-1.43],.008);}
 const platform=group(root,'AirDefencePlatform',[0,1.21,-.42]);cylinder(platform,.38,.11,p.dark);cylinder(platform,.30,.07,p.steel,[0,.08,0]);
 for(const s of[-1,1]){box(platform,[.12,.27,.38],p.army,[s*.32,.18,0]);cylinder(platform,.10,.12,p.steel,[s*.34,.29,0],'x',.10,16);}
 const elevation=group(platform,'MissileElevation',[0,.31,0]);elevation.rotation.x=-.38;
 const canister=(parent,x,y)=>{
  const g=group(parent,'LaunchCanister',[x,y,0]);
  cylinder(g,.133,1.16,p.army,[0,0,0],'z',.133,24);
  for(const z of[-.40,.34]){cylinder(g,.15,.055,p.steel,[0,0,z],'z',.15,24);box(g,[.20,.06,.10],p.dark,[0,-.15,z],.01);}
  // Sealed transport tube: a recessed metal cap and a small warning badge,
  // rather than exposing an oversized orange disc as a missile warhead.
  cylinder(g,.122,.018,p.dark,[0,0,.590],'z',.122,24);
  cylinder(g,.095,.022,p.light,[0,0,.602],'z',.095,24);
  cylinder(g,.031,.008,p.red,[0,0,.617],'z',.031,16);
  for(const side of[-1,1])box(g,[.042,.08,.028],p.steel,[side*.107,0,.590],.005);
  cylinder(g,.145,.065,p.dark,[0,0,-.61],'z',.145,24);box(g,[.10,.025,.72],p.light,[0,.133,-.02],.008);
  muzzles.push(group(g,'Muzzle',[0,0,.64]));
 };
 for(const x of[-.43,.43])for(const y of[0,.31])canister(elevation,x,y);
 for(const y of[-.18,.13])box(elevation,[1.15,.055,.68],p.dark,[0,y,-.05],.01);
 const cradle=group(elevation,'LauncherCradle');
 for(const side of[-1,1]){
  box(cradle,[.055,.23,.73],p.army,[side*.604,-.045,-.045],.018);
  box(cradle,[.065,.08,.26],p.light,[side*.611,-.065,-.19],.013);
  cylinder(platform,.075,.035,p.dark,[side*.408,.29,0],'x',.075,20);
  cylinder(platform,.042,.039,p.light,[side*.428,.29,0],'x',.042,16);
 }
 const radar=group(root,'RotatingRadar',[0,2.04,-1.07]);cylinder(chassis,.035,.62,p.steel,[0,1.65,-1.07],'y',.035,12);cylinder(radar,.13,.10,p.dark);
 box(radar,[.78,.29,.10],p.army,[0,.15,0],.035);box(radar,[.65,.19,.016],p.dark,[0,.15,.058],.012);
 for(const x of[-.24,-.12,0,.12,.24])box(radar,[.015,.17,.02],p.steel,[x,.15,.07],.006);
 const radarBack=group(radar,'RadarDriveAndHousing');
 box(radarBack,[.23,.18,.16],p.dark,[0,.12,-.11],.018);
 for(const side of[-1,1]){
  box(radarBack,[.035,.26,.15],p.light,[side*.15,.13,-.11],.010);
  cylinder(radarBack,.055,.035,p.steel,[side*.175,.15,-.06],'x',.055,16);
 }
 pipe(chassis,[[.09,1.15,-1.10],[.09,1.64,-1.10],[.04,1.92,-1.10]],.016,p.dark);
 const model={root,palette:p,wheels,muzzles,elevation,radar,
  update(t,moving,recoil=0){for(const w of wheels)if(moving)w.rotation.x=t*4.5;radar.rotation.y=t*.85;elevation.rotation.x=-.38-recoil*.025;},
  addAirDefenceRefit(level){
   const kit=group(root,`Mk${level}_ChassisEquipment`);kit.userData.upgradeComponent=true;
   const rack=group(elevation,`Mk${level}_Canisters`);rack.userData.upgradeComponent=true;
   for(const x of[-.76,.76])canister(rack,x,0);
   for(const s of[-1,1]){box(kit,[.08,.26,.57],p.light,[s*.73,.78,-.30]);box(kit,[.20,.21,.34],p.dark,[s*.57,1.24,-.97]);}
   if(level===3){for(const x of[-.76,.76])canister(rack,x,.31);const optics=group(kit,'TrackingOptics',[0,1.33,.50]);box(optics,[.40,.22,.25],p.army);for(const x of[-.10,.10]){cylinder(optics,.065,.05,p.dark,[x,.02,.15],'z',.065,16);cylinder(optics,.047,.015,p.glass,[x,.02,.184],'z',.047,16);}box(radar,[.12,.13,.16],p.light,[0,.39,0]);}
   merge(kit);merge(rack);consolidate(radar);return model;
  },
  dispose(){const geometries=new Set(),materials=new Set(Object.values(p));root.traverse(o=>{if(o.isMesh){geometries.add(o.geometry);materials.add(o.material);}});for(const g of geometries)g.dispose();for(const m of materials)m.dispose();}
 };
 root.userData={unit:'antiair',assetSource:archive.source,artRevision:38,preserveArmyPalette:true,utilityBody:'four-wheel-air-defence'};merge(root);return model;
}
