import * as T from 'three';
import {mesh,cylinder,pipe,currentGeometryDetail} from '../geometry.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
const plate=(g,size,mat,pos,rot=[0,0,0])=>mesh(g,new RoundedBoxGeometry(...size,1,Math.min(.025,...size.map(v=>v*.2))),mat,pos,rot);
const group=(parent,name,pos=[0,0,0])=>{const g=new T.Group();g.name=name;g.position.set(...pos);parent.add(g);return g;};
function mouth(g,p,z,r,length=.13){
 const profile=[[r*.85,0],[r,length*.2],[r,length],[r*.58,length],[r*.58,length*.25],[r*.75,0]].map(v=>new T.Vector2(...v));
 mesh(g,new T.LatheGeometry(profile,currentGeometryDetail()==='tactical'?16:32),p.dark,[0,0,z],[Math.PI/2,0,0]);
 cylinder(g,r*.57,.012,p.black,[0,0,z+.025],'z',r*.57,16);
 return group(g,'Muzzle',[0,0,z+length+.015]);
}
// Each weapon keeps a rigid recoil assembly and a real muzzle anchor for effects.
export function makeMilitaryMechWeapon(parent,p,pos,kind){
 const g=group(parent,kind==='flame_mech'?'MechFlameProjector':kind==='plasma_mech'?'MechPlasmaAccelerator':'MechSiegeGun',pos);
 if(kind==='flame_mech'){
  plate(g,[.36,.32,.46],p.dark,[0,0,.15]);plate(g,[.38,.13,.40],p.light,[0,.17,.14]);
  cylinder(g,.10,.65,p.steel,[0,0,.55],'z',.10,24);
  cylinder(g,.16,.36,p.ceramic,[0,0,.50],'z',.16,24);
  for(const z of[.34,.64])cylinder(g,.18,.045,p.dark,[0,0,z],'z',.18,24);
  for(const side of[-1,1]){
   pipe(g,[[side*.16,-.09,.05],[side*.22,-.13,.35],[side*.17,-.10,.67]],.028,p.rubber);
   plate(g,[.04,.13,.25],p.dark,[side*.165,0,.50]);
  }
  // Pilot ignition pipe below the main nozzle, not another oversized barrel.
  cylinder(g,.025,.40,p.steel,[0,-.16,.68],'z',.025,16);
  cylinder(g,.04,.055,p.red,[0,-.16,.88],'z',.04,16);
  return {g,m:mouth(g,p,.77,.175),base:g.position.z};
 }
 if(kind==='plasma_mech'){
  plate(g,[.43,.36,.45],p.dark,[0,0,.12]);plate(g,[.40,.13,.38],p.light,[0,.19,.12]);
  cylinder(g,.088,.94,p.glass,[0,0,.67],'z',.088,24);
  // Four exposed energy coils are protected by two parallel armour rails.
  for(let i=0;i<4;i++){
   const z=.35+i*.19;cylinder(g,.19,.065,p.dark,[0,0,z],'z',.19,24);
   cylinder(g,.158,.075,p.edge,[0,0,z],'z',.158,24);
   cylinder(g,.117,.078,p.glass,[0,0,z],'z',.117,24);
  }
  for(const side of[-1,1]){
   plate(g,[.085,.22,.98],p.ceramic,[side*.205,0,.65]);
   plate(g,[.025,.08,.65],p.dark,[side*.251,0,.62]);
   pipe(g,[[side*.16,-.15,.09],[side*.24,-.23,.26],[side*.21,-.15,.84]],.025,p.rubber);
  }
  return {g,m:mouth(g,p,1.08,.15),base:g.position.z};
 }
 // Siege gun: compact breech, tapered barrel, recoil cylinders and slotted brake.
 plate(g,[.58,.43,.65],p.dark,[0,0,.16]);plate(g,[.56,.18,.57],p.ceramic,[0,.23,.13]);
 cylinder(g,.19,.65,p.light,[0,0,.66],'z',.155,32);
 cylinder(g,.13,1.42,p.steel,[0,0,1.56],'z',.095,32);
 for(const side of[-1,1]){
  cylinder(g,.06,.74,p.dark,[side*.30,-.10,.51],'z',.06,20);
  cylinder(g,.034,.64,p.steel,[side*.30,-.10,.88],'z',.034,20);
  plate(g,[.11,.18,.38],p.light,[side*.30,-.10,.18]);
 }
 for(const z of[.99,1.56,2.10])cylinder(g,.14,.045,p.dark,[0,0,z],'z',.14,24);
 const brake=group(g,'SiegeMuzzleBrake',[0,0,2.24]);
 plate(brake,[.34,.25,.32],p.dark,[0,0,.13]);
 // Deep dark side slots read as machined brake vents at battlefield scale.
 for(const side of[-1,1])for(const z of[.06,.17,.27])plate(brake,[.016,.14,.048],p.black,[side*.176,0,z]);
 mouth(brake,p,.27,.12,.06);
 return {g,m:group(g,'Muzzle',[0,0,2.59]),base:g.position.z};
}

export function makeMechAirDefencePod(parent,p,pos,count=4){
 const g=group(parent,'MechAirDefenceRack',pos);g.rotation.x=-.23;
 plate(g,[.62,.61,.84],p.dark,[0,0,0]);
 for(const side of[-1,1])plate(g,[.075,.67,.94],p.ceramic,[side*.345,.015,.025]);
 plate(g,[.61,.085,.92],p.light,[0,.35,.025]);
 const muzzles=[];
 const cells=count===2?[[0,-.145],[0,.145]]:[[-.145,-.145],[-.145,.145],[.145,-.145],[.145,.145]];
 for(const [x,y]of cells){
  cylinder(g,.113,.83,p.ceramic,[x,y,.01],'z',.113,24);
  cylinder(g,.117,.07,p.dark,[x,y,.46],'z',.117,24);
  cylinder(g,.084,.055,p.black,[x,y,.50],'z',.084,24);
  mesh(g,new T.ConeGeometry(.066,.12,currentGeometryDetail()==='tactical'?16:24),p.red,[x,y,.55],[Math.PI/2,0,0]);
  muzzles.push(group(g,'Muzzle',[x,y,.63]));
 }
 cylinder(g,.16,.25,p.steel,[0,-.39,-.17],'x',.16,24);
 pipe(g,[[0,-.34,-.35],[0,-.49,-.38],[0,-.49,.07]],.028,p.rubber);
 return {g,muzzles};
}

export function addMechFuelTank(parent,p,pos,r=.24,height=.8){
 const g=group(parent,'MechFuelReservoir',pos),h=height/2;
 const profile=[[0,-h],[r*.72,-h],[r,-h+.07],[r,h-.08],[r*.70,h],[0,h]].map(v=>new T.Vector2(...v));
 mesh(g,new T.LatheGeometry(profile,currentGeometryDetail()==='tactical'?16:32),p.ceramic);
 for(const y of[-height*.27,height*.27])cylinder(g,r+.016,.065,p.dark,[0,y,0],'y',r+.016,24);
 cylinder(g,r+.008,.095,p.red,[0,0,0],'y',r+.008,24);
 cylinder(g,.060,.09,p.steel,[0,h+.035,0],'y',.06,16);
 plate(g,[.19,.05,.05],p.dark,[0,h+.10,0]);
 plate(g,[r*1.4,height*.65,.065],p.dark,[0,0,-r*.94]);
 pipe(g,[[0,h+.08,0],[r*.7,h+.10,.08],[r*.9,height*.18,.16]],.025,p.rubber);
 return g;
}
