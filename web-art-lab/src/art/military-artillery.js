import * as T from 'three';
import {makeMilitarySixWheel} from './military-six-wheel.js';
import {cylinder,pipe,mesh,consolidate} from '../geometry.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
const group=(p,name,pos=[0,0,0])=>{const g=new T.Group();g.name=name;g.position.fromArray(pos);p.add(g);return g;};
const box=(p,size,mat,pos=[0,0,0],r=.025,rot=[0,0,0])=>mesh(p,r<.02?new T.BoxGeometry(...size):new RoundedBoxGeometry(...size,1,Math.min(r,...size.map(v=>v*.45))),mat,pos,rot);
const merge=g=>{for(const c of [...g.children])if(c.isGroup)merge(c);consolidate(g);};

// The common six-wheel frame carries a purpose-built howitzer, not a recoloured
// rocket rack. Only the barrel slides during recoil; the mounting stays grounded.
export function makeMilitaryArtillery(){
 const {root,palette:p,wheels,muzzles}=makeMilitarySixWheel('artillery');
 const chassis=root.getObjectByName('Chassis');root.getObjectByName('LauncherBed').name='GunDeck';
 const turret=group(root,'ArtilleryPlatform',[0,1.00,-1.10]);
 cylinder(turret,.47,.16,p.dark);cylinder(turret,.39,.09,p.steel,[0,.12,0]);
 for(const s of[-1,1]){
  box(turret,[.17,.52,.72],p.army,[s*.48,.34,-.05],.035);
  cylinder(turret,.14,.22,p.dark,[s*.48,.53,.10],'x',.14,24);
  cylinder(turret,.085,.235,p.steel,[s*.48,.53,.10],'x',.085,24);
  pipe(turret,[[s*.35,.08,-.46],[s*.35,.43,.50]],.045,p.steel);
  box(chassis,[.26,.25,.72],p.army,[s*.49,1.03,-1.92],.035);
  for(let j=0;j<3;j++)box(chassis,[.28,.025,.06],p.edge,[s*.49,1.16,-2.15+j*.19],.006);
  const spade=group(chassis,'FoldedStabilizer',[s*.53,.54,-2.02]);
  box(spade,[.10,.12,.55],p.dark,[0,-.02,-.10],.025,[-.28,0,0]);
  box(spade,[.40,.16,.11],p.steel,[0,-.10,-.36],.025);
  cylinder(spade,.075,.17,p.edge,[0,.02,.11],'x',.075,16);
 }
 const elevation=group(turret,'ElevatingGun',[0,.53,.10]);elevation.rotation.x=-.16;
 box(elevation,[.54,.28,.70],p.army,[0,0,-.09],.045);
 for(const s of[-1,1]){cylinder(elevation,.055,.91,p.steel,[s*.19,.16,.38],'z',.055,20);cylinder(elevation,.075,.28,p.dark,[s*.19,.16,-.02],'z',.075,20);}
 const barrel=group(elevation,'RecoilCannon',[0,0,.16]);
 cylinder(barrel,.19,.63,p.army,[0,0,.24],'z',.19,32);
 cylinder(barrel,.105,2.63,p.steel,[0,0,1.36],'z',.095,32);
 for(const z of[.53,.66,2.43])cylinder(barrel,.135,.065,p.dark,[0,0,z],'z',.135,24);
 // A real open bore and twin side plates leave daylight through the muzzle brake.
 const brake=group(barrel,'SlottedMuzzleBrake',[0,0,2.72]);
 for(const s of[-1,1])box(brake,[.045,.23,.29],p.dark,[s*.16,0,0],.012);
 for(const z of[-.12,.12]){box(brake,[.35,.045,.04],p.steel,[0,.13,z],.008);box(brake,[.35,.045,.04],p.steel,[0,-.13,z],.008);}
 const bore=new T.Shape();bore.absarc(0,0,.135,0,Math.PI*2,false);const hole=new T.Path();hole.absarc(0,0,.083,0,Math.PI*2,true);bore.holes.push(hole);
 mesh(brake,new T.ExtrudeGeometry(bore,{depth:.035,bevelEnabled:false,curveSegments:24}),p.dark,[0,0,-.14]);
 cylinder(brake,.080,.01,p.black,[0,0,-.20],'z',.080,24);
 muzzles.push(group(barrel,'Muzzle',[0,0,2.91]));
 const baseZ=barrel.position.z;
 const model={root,palette:p,wheels,muzzles,turret,platform:turret,elevation,barrel,
  update(t,moving,recoil=0){for(const w of wheels)if(moving)w.rotation.x=t*4.5;barrel.position.z=baseZ-Math.max(0,Math.min(1,recoil))*.24;},
  addArtilleryRefit(level){
   const kit=group(turret,`Mk${level}_ChassisEquipment`);kit.userData.upgradeComponent=true;
   for(const s of[-1,1]){
    box(kit,[.12,.38,.70],p.light,[s*.62,.29,-.06],.035);
    box(kit,[.25,.25,.43],p.army,[s*.45,.22,-.63],.035);
    pipe(kit,[[s*.58,.13,-.37],[s*.58,.45,.26]],.033,p.dark);
   }
   if(level===3){
    const sight=group(kit,'ArtilleryFireControl',[.40,.79,-.14]);
    box(sight,[.25,.22,.30],p.army,[0,0,0],.03);
    cylinder(sight,.068,.08,p.dark,[0,.035,.18],'z',.068,20);
    cylinder(sight,.048,.012,p.glass,[0,.035,.225],'z',.048,20);
    pipe(kit,[[-.41,.51,-.41],[-.41,1.10,-.41],[-.43,1.35,-.43]],.014,p.steel);
    const sleeve=group(barrel,'Mk3_ThermalSleeve');sleeve.userData.upgradeComponent=true;
    cylinder(sleeve,.13,1.42,p.light,[0,0,1.35],'z',.125,32);
    for(const z of[.68,1.05,1.68,2.03])cylinder(sleeve,.147,.055,p.dark,[0,0,z],'z',.147,24);
    merge(sleeve);
   }
   merge(kit);return model;
  },
  dispose(){const gs=new Set(),ms=new Set(Object.values(p));root.traverse(o=>{if(o.isMesh){gs.add(o.geometry);ms.add(o.material);}});for(const g of gs)g.dispose();for(const m of ms)m.dispose();}
 };
 root.userData={...root.userData,artRevision:37,utilityBody:'six-wheel-self-propelled-gun'};merge(root);return model;
}
