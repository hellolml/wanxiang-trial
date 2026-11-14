import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {makeMilitarySixWheel} from './military-six-wheel.js';
import {mesh,cylinder,pipe,consolidate} from '../geometry.js';
const group=(p,name,pos=[0,0,0])=>{const g=new T.Group();g.name=name;g.position.fromArray(pos);p.add(g);return g;};
const box=(p,size,mat,pos=[0,0,0],r=.025,rot=[0,0,0])=>mesh(p,r<.02?new T.BoxGeometry(...size):new RoundedBoxGeometry(...size,1,Math.min(r,...size.map(v=>v*.45))),mat,pos,rot);
const merge=g=>{for(const c of [...g.children])if(c.isGroup)merge(c);consolidate(g);};

// Signal vehicles share an armoured radio shelter, not a tank turret. Equipment
// pivots and firing sockets remain independent in both inspection and battle.
export function makeMilitarySignals(kind){
 const jammer=kind==='jammer',model=makeMilitarySixWheel(kind),{root,palette:p,wheels,muzzles}=model;
 const chassis=root.getObjectByName('Chassis'),bed=root.getObjectByName('LauncherBed');bed.name='SignalShelter';
 p.light.color.set(jammer?'#5c6b60':'#71785a');p.glass.color.set('#35545a');p.glass.emissive.set('#000000');
 box(bed,[1.20,.88,2.08],p.army,[0,.54,0],.07);
 box(bed,[1.31,.10,2.17],p.light,[0,1.02,0],.035);
 for(const side of[-1,1]){
  for(const z of[-.67,.67])box(bed,[.035,.82,.075],p.dark,[side*.619,.54,z],.01);
  box(bed,[.035,.45,.51],p.light,[side*.621,.58,-.05],.02);
  for(let n=0;n<5;n++)box(bed,[.04,.025,.39],p.dark,[side*.644,.43+n*.067,-.05],.006);
  pipe(bed,[[side*.64,.33,.77],[side*.64,.74,.77],[side*.64,.74,.53]],.022,p.steel);
  box(chassis,[.15,.30,.68],p.dark,[side*.68,.49,-1.48],.025);
 }
 const door=group(bed,'RearServiceDoor',[0,.54,-1.064]);box(door,[.73,.70,.045],p.light,[0,0,0],.025);
 box(door,[.63,.025,.024],p.dark,[0,.24,-.025],.008);box(door,[.045,.15,.024],p.edge,[.25,0,-.03],.008);
 for(const z of[-1.95,-2.10,-2.25])box(chassis,[.73,.055,.13],p.steel,[0,.30,z],.012);
 const arrays=[];
 const panel=(parent,name,pos,width=.66,height=.45)=>{
  const g=group(parent,name,pos);box(g,[width,height,.10],p.light,[0,0,0],.03);
  box(g,[width-.09,height-.09,.028],p.dark,[0,0,.066],.017);
  for(let n=0;n<5;n++)box(g,[width-.17,.018,.018],p.steel,[0,-height*.30+n*height*.15,.086],.004);
  cylinder(g,.035,.017,p.edge,[-width*.35,-height*.34,.096],'z',.035,12);return g;
 };
 const aerial=(parent,x,z,h=1)=>{pipe(parent,[[x,1.07,z],[x,1.07+h*.62,z],[x+.035,1.07+h,z]],.014,p.steel);cylinder(parent,.055,.15,p.dark,[x,1.12,z],'y',.055,12);};
 const roof=group(bed,jammer?'DirectionalJammer':'CommandCommunications',[0,1.09,-.14]);
 cylinder(roof,.27,.12,p.dark);cylinder(roof,.17,.23,p.steel,[0,.15,0]);
 if(jammer){
  for(const side of[-1,1]){const g=panel(roof,'JammerPanel',[side*.42,.53,0],.70,.66);g.rotation.y=side*.35;g.userData.scanRest=side*.35;arrays.push(g);}
  box(roof,[.20,.59,.27],p.army,[0,.40,0],.03);aerial(bed,.47,-.84,.86);
  muzzles.push(group(roof,'Muzzle',[0,.53,.20]));
 }else{
  // Shallow physical reflector with a dark recessed face and offset feed arm.
  const dish=group(roof,'CommandDish',[0,.48,0]);dish.rotation.x=-.34;
  mesh(dish,new T.SphereGeometry(.42,20,10,0,Math.PI*2,0,.70),p.light,[0,0,0],[Math.PI/2,0,0]);
  mesh(dish,new T.SphereGeometry(.403,20,10,0,Math.PI*2,0,.66),p.dark,[0,0,.017],[Math.PI/2,0,0]);
  pipe(dish,[[.31,0,.13],[.16,0,.40],[0,0,.40]],.020,p.steel);box(dish,[.12,.12,.16],p.light,[0,0,.40],.025);arrays.push(roof);
  aerial(bed,-.47,-.84,1.05);aerial(bed,.47,.73,.77);
  const gun=group(chassis,'CommandDefenceGun',[0,1.24,.51]);cylinder(gun,.14,.08,p.dark);
  box(gun,[.15,.15,.32],p.army,[0,.12,.12],.02);cylinder(gun,.027,.45,p.steel,[0,.12,.47],'z',.027,12);
  muzzles.push(group(gun,'Muzzle',[0,.12,.72]));
 }
 model.addSignalsRefit=level=>{
  const kit=group(bed,`Mk${level}_ChassisEquipment`);kit.userData={upgradeComponent:true,level};
  for(const side of[-1,1]){box(kit,[.075,.44,.60],p.light,[side*.66,.59,-.67],.025);box(kit,[.10,.12,.56],p.dark,[side*.69,.82,-.67],.02);}
  if(jammer){for(const side of[-1,1]){const g=panel(kit,'AuxiliaryJammerArray',[side*.53,1.41,-.69],.34,.43);g.rotation.y=side*.65;}}
  else{panel(kit,'CommandDataLink',[0,1.26,.66],.71,.30);aerial(kit,.49,-.32,.62);}
  if(level===3){
   const tower=group(kit,'SignalObservationMast',[0,1.10,-.83]);cylinder(tower,.046,.68,p.steel,[0,.34,0],'y',.046,16);
   const g=panel(tower,'RotatingSignalArray',[0,.79,0],jammer?.82:.55,.30);arrays.push(g);
   box(kit,[.84,.18,.31],p.dark,[0,1.12,.31],.03);for(let n=0;n<6;n++)box(kit,[.04,.035,.25],p.steel,[-.30+n*.12,1.23,.31],.004);
  }
  merge(root);return model;
 };
 model.update=(t,moving)=>{for(const w of wheels)if(moving)w.rotation.x=t*4.5;for(const a of arrays)a.rotation.y=(a.userData.scanRest??0)+Math.sin(t*.43)*.22;};
 model.dispose=()=>{const gs=new Set(),ms=new Set(Object.values(p));root.traverse(o=>{if(o.isMesh){gs.add(o.geometry);ms.add(o.material);}});for(const g of gs)g.dispose();for(const m of ms)m.dispose();};
 root.userData={...root.userData,artRevision:45,utilityBody:jammer?'six-wheel-directional-jammer':'six-wheel-radio-command',preserveArmyPalette:true};merge(root);return model;
}
