import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {makeMilitaryTank} from './military-tank.js';
import {armour,mesh,cylinder,consolidate} from '../geometry.js';

const group=(p,name,pos=[0,0,0])=>{const g=new T.Group();g.name=name;g.position.fromArray(pos);p.add(g);return g;};
const panel=(p,size,mat,pos,r=.025)=>mesh(p,new RoundedBoxGeometry(...size,1,Math.min(r,...size.map(v=>v*.4))),mat,pos);
const merge=g=>{for(const c of [...g.children])if(c.isGroup)merge(c);consolidate(g);};

// Tank_006 supplies the running gear. The fixed wedge-shaped gun compartment,
// ranging equipment and charged rail kit are project-authored engineering parts.
export function makeMilitaryDestroyer(){
 const model=makeMilitaryTank(),{root,palette:p,barrel}=model,hull=root.getObjectByName('Hull'),oldTurret=model.turret;
 root.name='Wanxiang_destroyer';oldTurret.remove(barrel);oldTurret.removeFromParent();
 const discarded=new Set();oldTurret.traverse(o=>{if(o.isMesh)discarded.add(o.geometry);});for(const g of discarded)g.dispose();
 const casemate=group(hull,'FixedCasemate',[0,.72,-.08]);
 armour(casemate,[[0,.74,1.03,.09],[.12,.74,1.0,.10],[.43,.58,.80,.10]],p.army);
 panel(casemate,[.72,.025,.45],p.light,[0,.445,-.36],.01);
 const hatch=group(casemate,'LowCommanderHatch',[-.27,.45,.30]);
 cylinder(hatch,.16,.025,p.dark);cylinder(hatch,.14,.028,p.light,[0,.027,0],'y',.14,24);
 panel(hatch,[.16,.025,.025],p.steel,[0,.067,0],.006);
 for(const x of [-.063,.063])panel(hatch,[.025,.035,.025],p.dark,[x,.052,0],.005);
 // Roof seams, exposed hinge lugs and rear tools describe accessible machinery.
 for(const x of [-.39,.39])panel(casemate,[.016,.016,.44],p.dark,[x,.453,-.36],.003);
 for(const x of [-.23,.23])panel(casemate,[.075,.034,.043],p.steel,[x,.473,-.60],.006);
 const mantlet=group(casemate,'ArmouredGunMantlet',[0,.19,.80]);
 panel(mantlet,[.52,.33,.25],p.light,[0,0,0],.05);
 cylinder(mantlet,.16,.20,p.dark,[0,0,.20],'z',.14,24);
 barrel.position.set(-.026,.19,.98);barrel.scale.z=1.50;casemate.add(barrel);
 const marks=group(casemate,'FactionIdentification');
 for(const side of [-1,1]){
  panel(marks,[.025,.12,.26],p.teal,[side*.716,.15,-.35],.005);
  panel(casemate,[.12,.22,.66],p.light,[side*.71,.11,-.43]);
  cylinder(casemate,.065,.30,p.dark,[side*.57,.33,.29],'z',.065,20);
  cylinder(casemate,.045,.014,p.glass,[side*.57,.33,.447],'z',.045,20);
  panel(hull,[.12,.24,1.68],p.army,[side*.95,.55,-.16]);
  const tools=group(hull,'RearRecoveryTools',[side*.47,.86,-1.49]);
  panel(tools,[.045,.055,.71],p.steel,[0,0,0],.008);
  panel(tools,[.14,.025,.18],p.dark,[0,.029,-.28],.012);
  for(const z of [-.18,.18])panel(tools,[.13,.032,.06],p.light,[0,.058,z],.008);
 }
 for(let i=0;i<5;i++)panel(casemate,[.43,.024,.038],p.dark,[0,.464,-.52+i*.075],.004);
 const home=barrel.position.z,oldUpdate=model.update;
 model.turret=casemate;model.platform=casemate;model.update=(t,moving,recoil=0)=>{
  oldUpdate(t,moving,recoil);barrel.position.z=home-Math.max(0,Math.min(1,recoil))*.23;
 };
 model.addDestroyerRefit=level=>{
  const kit=group(casemate,`Mk${level}_ChassisEquipment`);kit.userData={upgradeComponent:true,level};
  const sight=group(kit,'StereoRangefinder',[0,.54,.04]);
  panel(sight,[.77,.16,.19],p.army,[0,0,0]);
  for(const side of [-1,1]){cylinder(sight,.052,.08,p.dark,[side*.30,0,.12],'z',.052,20);cylinder(sight,.035,.01,p.glass,[side*.30,0,.165],'z',.035,20);panel(kit,[.12,.22,.60],p.light,[side*.76,.11,.28]);}
  if(level===3){
   const rails=group(barrel,'ChargedRailAssembly');rails.userData={upgradeComponent:true,level};
   for(const side of [-1,1]){
    panel(rails,[.065,.085,1.26],p.steel,[.026+side*.14,.035,1.02]);
    for(const z of [.51,.87,1.23,1.59])panel(rails,[.065,.12,.07],p.dark,[.026+side*.14,.035,z],.012);
    panel(kit,[.20,.24,.55],p.army,[side*.45,.16,-.87]);
    for(const z of [-1.03,-.86,-.69])panel(kit,[.22,.045,.075],p.steel,[side*.45,.285,z],.008);
   }
   cylinder(kit,.013,.54,p.steel,[-.52,.75,-.53],'y',.01,12);
   merge(rails);
  }
  merge(kit);return model;
 };
 root.userData={...root.userData,unit:'destroyer',artRevision:41,armourFamily:'fixed-casemate-destroyer'};
 merge(casemate);return model;
}
