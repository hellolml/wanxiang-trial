import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {makeMilitaryTank} from './military-tank.js';
import {mesh,cylinder,pipe,consolidate} from '../geometry.js';
const group=(parent,name,pos=[0,0,0])=>{const g=new T.Group();g.name=name;g.position.fromArray(pos);parent.add(g);return g;};
const panel=(parent,size,mat,pos,r=.025)=>mesh(parent,r<.012?new T.BoxGeometry(...size):new RoundedBoxGeometry(...size,1,Math.min(r,...size.map(v=>v*.4))),mat,pos);
const merge=g=>{for(const c of [...g.children])if(c.isGroup)merge(c);consolidate(g);};
// Cast military hull and running gear are shared with the standard tank. Energy
// hardware has its own optics, cooling banks and pivots rather than luminous armour.
export function makeMilitaryEnergyTank(kind){
 const laser=kind==='laser',model=makeMilitaryTank(),{root,palette:p,turret,barrel}=model;
 root.name=`Wanxiang_${kind}`;const update=model.update;
 const equipment=group(turret,laser?'LaserOpticalBench':'ShieldFieldGenerator');
 const banks=[];
 const radiator=(parent,pos,width=.44)=>{
  const g=group(parent,'CoolingRadiator',pos);panel(g,[width,.35,.53],p.army,[0,0,0],.035);
  for(let j=0;j<6;j++)panel(g,[width-.06,.023,.43],p.dark,[0,-.13+j*.052,.055],.004);
  return g;
 };
 const capacitor=(parent,pos,height=.43)=>{
  const g=group(parent,'ArmouredCapacitor',pos);cylinder(g,.13,height,p.dark,[0,height*.5,0],'y',.13,20);
  for(const y of [.045,height-.045])cylinder(g,.158,.07,p.light,[0,y,0],'y',.158,20);
  for(const side of[-1,1])panel(g,[.035,height-.11,.15],p.army,[side*.133,height*.5,0],.01);
  panel(g,[.055,height*.52,.025],p.glass,[0,height*.52,.139],.008);banks.push(g);return g;
 };
 if(laser){
  // Release the detached barrel geometry; materials remain owned by the hull.
  turret.remove(barrel);barrel.traverse(o=>o.geometry?.dispose());model.muzzles.length=0;
  const head=group(equipment,'LaserEmitter',[0,.27,.55]);
  panel(head,[.51,.35,1.26],p.army,[0,0,.57],.055);
  panel(head,[.40,.25,.80],p.dark,[0,0,.75],.03);
  for(const side of[-1,1]){
   panel(head,[.10,.29,1.05],p.light,[side*.24,0,.74],.025);
   for(let j=0;j<5;j++)panel(head,[.025,.33,.055],p.dark,[side*.30,0,.34+j*.17],.008);
   pipe(equipment,[[side*.32,.39,-.54],[side*.39,.39,.08],[side*.28,.27,.68]],.031,p.dark);
  }
  cylinder(head,.19,.17,p.dark,[0,0,1.27],'z',.19,24);
  cylinder(head,.135,.025,p.glass,[0,0,1.36],'z',.135,24);
  for(const side of[-1,1])panel(head,[.032,.038,.07],p.edge,[side*.12,0,1.39],.008);
  const tip=group(head,'Muzzle',[0,0,1.405]);model.muzzles.push(tip);
  for(const side of[-1,1])radiator(equipment,[side*.56,.31,-.49]);
  capacitor(equipment,[-.34,.58,-.62]);capacitor(equipment,[.34,.58,-.62]);
  const home=head.position.z;
  model.update=(t,moving,recoil=0)=>{update(t,moving,0);head.position.z=home-Math.max(0,Math.min(1,recoil))*.055;};
 }else{
  const generator=group(equipment,'ShieldInductionArray',[0,.78,-.51]);
  cylinder(generator,.32,.12,p.dark);cylinder(generator,.23,.12,p.army,[0,.10,0]);
  for(let i=0;i<4;i++){
   const angle=i*Math.PI/2,g=group(generator,'ShieldFieldPole',[Math.sin(angle)*.29,.13,Math.cos(angle)*.29]);g.rotation.y=angle;
   panel(g,[.18,.35,.14],p.light,[0,.16,0],.027);panel(g,[.085,.22,.025],p.glass,[0,.17,.08],.009);
  }
  cylinder(generator,.16,.035,p.glass,[0,.18,0],'y',.16,24);
  for(const side of[-1,1]){capacitor(equipment,[side*.63,.54,-.56],.52);radiator(equipment,[side*.63,.28,-.04],.34);}
 }
 model.addEnergyTankRefit=level=>{
  const kit=group(turret,`Mk${level}_EnergyEquipment`);kit.userData={upgradeComponent:true,level};
  for(const side of[-1,1]){
   panel(kit,[.095,.29,.64],p.army,[side*.79,.28,-.50],.025);
   capacitor(kit,[side*.58,.56,.12],level===3?.55:.37);
  }
  if(level===3){
   const optics=group(kit,'EnergyTrackingOptics',[.40,.77,-.14]);panel(optics,[.25,.23,.29],p.light,[0,0,0],.03);panel(optics,[.16,.07,.02],p.glass,[0,.04,.156],.006);
   radiator(kit,[0,.32,-1.02],.59);
   if(laser){const head=root.getObjectByName('LaserEmitter');for(const side of[-1,1])panel(head,[.13,.17,.57],p.army,[side*.33,0,.79],.025);merge(head);}
   else{for(const side of[-1,1])pipe(kit,[[side*.73,.43,-.74],[side*.73,.96,-.74],[side*.40,1.08,-.58]],.025,p.steel);}
  }
  merge(kit);return model;
 };
 root.userData={...root.userData,unit:kind,artRevision:46,energyEquipment:laser?'cooled-optical-emitter':'armoured-induction-generator'};
 merge(equipment);return model;
}
