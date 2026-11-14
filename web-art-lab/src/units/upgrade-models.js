import {makeMechRotaryAssembly,makeMechTrackingOptics,addMechProtectedCapacitor} from '../art/military-mech-specialists.js';
import {addMechFuelTank,makeMilitaryMechWeapon,makeMechAirDefencePod} from '../art/military-mech-weapons.js';
import * as T from 'three';
import {BY_ID} from './catalog.js';
import {box,cylinder,pipe,mesh,consolidate} from '../geometry.js';

export const modelLevel=value=>Math.max(1,Math.min(3,Math.floor(Number(value)||1)));
const group=(parent,name,pos=[0,0,0])=>{const g=new T.Group();g.name=name;g.position.set(...pos);parent.add(g);return g;};
const ring=(parent,radius,material,pos,axis='y')=>mesh(parent,new T.TorusGeometry(radius,.045,8,24),material,pos,axis==='y'?[Math.PI/2,0,0]:[0,0,0]);
const merge=g=>{for(const c of [...g.children])if(c.isGroup)merge(c);consolidate(g);};

// Upgrade kits add exportable equipment to the existing articulated assemblies.
// No shared material or whole-model scale is changed, so separate levels can coexist.
export function applyUnitUpgrade(model,id,level){
 const {root,palette:p,muzzles}=model;
 root.userData={...root.userData,unit:id,level,mark:['I','II','III'][level-1]};
 if(level===1)return model;
 if(model.addInterceptorRefit)return model.addInterceptorRefit(level);
 if(model.addNavalSpecialistRefit)return model.addNavalSpecialistRefit(level);
 if(model.addSpecialVehicleRefit)return model.addSpecialVehicleRefit(level);
 if(model.addFortressRefit)return model.addFortressRefit(level);
 if(model.addVTOLRefit)return model.addVTOLRefit(level);
 if(model.addAirLogisticsRefit)return model.addAirLogisticsRefit(level);
 if(id==='heavy_interceptor'&&model.addHeavyInterceptorRefit)return model.addHeavyInterceptorRefit(level);
 if(id==='emp_bomber'&&model.addEmpBomberRefit)return model.addEmpBomberRefit(level);
 if(id==='carrier'&&model.addCarrierRefit)return model.addCarrierRefit(level);
 if(id==='landing_craft'&&model.addLandingCraftRefit)return model.addLandingCraftRefit(level);
 if(id==='battleship'&&model.addBattleshipRefit)return model.addBattleshipRefit(level);
 if(id==='submarine'&&model.addSubmarineRefit)return model.addSubmarineRefit(level);
 if(id==='frigate'&&model.addFrigateRefit)return model.addFrigateRefit(level);
 if(id==='patrol'&&model.addPatrolRefit)return model.addPatrolRefit(level);
 if(id==='transport'&&model.addTransportRefit)return model.addTransportRefit(level);
 if(id==='missile_ship'&&model.addMissileShipRefit)return model.addMissileShipRefit(level);
 if(id==='repair_ship'&&model.addRepairShipRefit)return model.addRepairShipRefit(level);
 if(id==='hover'&&model.addHoverRefit)return model.addHoverRefit(level);
 if(id==='tesla'&&model.addTeslaRefit)return model.addTeslaRefit(level);
 if((id==='laser'||id==='shield_tank')&&model.addEnergyTankRefit)return model.addEnergyTankRefit(level);
 if((id==='command'||id==='jammer')&&model.addSignalsRefit)return model.addSignalsRefit(level);
 if(id==='flamer'&&model.addFlamerRefit)return model.addFlamerRefit(level);
 if((id==='miner'||id==='heavy_miner')&&model.addMinerRefit)return model.addMinerRefit(level);
 if(id==='destroyer'&&model.addDestroyerRefit)return model.addDestroyerRefit(level);
 if(id==='heavy_tank'&&model.addHeavyTankRefit)return model.addHeavyTankRefit(level);
 if(id==='antiair'&&model.addAirDefenceRefit)return model.addAirDefenceRefit(level);
 if(id==='artillery'&&model.addArtilleryRefit)return model.addArtilleryRefit(level);
 if(id==='rocket'&&model.addRocketRefit)return model.addRocketRefit(level);
 const supported=['tank','destroyer','flamer','tesla','antiair','rocket','engineer','miner','builder'];
 if(!supported.includes(id))return applySpecialistUpgrade(model,id,level);
 const kit=group(root,`Mk${level}_ChassisEquipment`),motors=[],guns=[];
 const mount=(name,fallback=root)=>root.getObjectByName(name)||fallback;
 const part=(parent,name,pos)=>{const g=group(parent,name,pos);g.userData={upgradeComponent:true,level};return g;};
 const tip=(parent,pos)=>{const m=group(parent,'Muzzle',pos);muzzles.push(m);return m;};
 const gun=(parent,pos,length=1,r=.1)=>{
  const g=part(parent,'UpgradeRecoilCannon',pos);cylinder(g,r*1.7,.26,p.dark,[0,0,.05],'z');cylinder(g,r,length,p.steel,[0,0,length/2],'z');
  for(const z of [.17,.31])cylinder(g,r*1.5,.07,p.edge,[0,0,z],'z');
  cylinder(g,r*1.5,.18,p.dark,[0,0,length-.05],'z');cylinder(g,r*.83,.012,p.black,[0,0,length+.047],'z');
  tip(g,[0,0,length+.08]);guns.push({g,z:g.position.z});return g;
 };
 const pod=(parent,pos,count=2)=>{
  const g=part(parent,'AdditionalMissileRack',pos);box(g,[.4,.32*count,1.09],p.light,[0,0,0],.045);
  box(g,[.3,.27*count,.05],p.black,[0,0,.57],.02);
  for(let i=0;i<count;i++){const y=(i-(count-1)/2)*.28;cylinder(g,.08,.2,p.red,[0,y,.6],'z',.02,12);tip(g,[0,y,.76]);}
  return g;
 };
 const radar=(parent,pos,width=.68)=>{
  const g=part(parent,'UpgradeTrackingArray',pos);cylinder(g,.045,.36,p.steel,[0,-.18,0]);box(g,[width,.29,.1],p.teal,[0,.06,0],.025);
  for(let i=-2;i<=2;i++)box(g,[.025,.2,.018],p.edge,[i*width/6,.06,.065],.005);motors.push([g,'y',.85]);return g;
 };
 const capacitor=(parent,pos,r=.17,height=.55)=>{
  const g=part(parent,'CapacitorStack',pos);cylinder(g,r,height,p.glass,[0,height/2,0]);
  for(let i=0;i<4;i++)ring(g,r+.03,p.dark,[0,.07+i*(height-.14)/3,0]);cylinder(g,r+.04,.08,p.edge,[0,height,0]);return g;
 };
 const plates=(sideX=1.4)=>{for(const side of [-1,1])for(let i=0;i<3;i++){
  const imported=root.userData.assetSource==='ITHappy Military Free / Tank_006';
  const g=part(kit,'SegmentedReactiveArmour',[side*sideX,imported?.57:1.02,imported?-1.02+i*1.02:-.87+i*.78]);box(g,[.14,imported?.32:.46,imported?.85:.66],p.light,[0,0,0],.035,[0,0,side*.12]);box(g,[.032,.07,.47],p.edge,[side*.082,-.08,0],.01);
 }};
 if(id==='tank'){
  const armyPaint=p.army??p.teal;
  plates(root.userData.assetSource==='ITHappy Military Free / Tank_006'?.94:root.getObjectByName('Hull')?1.84:1.5);
  const turret=mount('Turret'),top=part(turret,'CommanderOptics',[.35,.67,-.28]);
  cylinder(top,.23,.12,p.dark);box(top,[.38,.3,.32],p.light,[0,.16,0],.04);box(top,[.28,.13,.04],p.glass,[0,.2,.18],.02);
  for(const side of [-1,1])for(let i=0;i<3;i++)cylinder(top,.055,.24,p.dark,[side*.37,.02,-.15+i*.14],'z',.055,10);
  if(level===3){
   const main=mount('RecoilCannon',null)||mount('Cannon_recoil',null);if(main)main.position.x=-.22;
   gun(turret,[.25,.23,.65],root.getObjectByName('Hull')?2.16:1.91,.13);
   radar(turret,[-.5,1.05,-.56],.65);
   for(const side of [-1,1])box(kit,[.32,.38,.65],armyPaint,[side*.78,1.53,-1.2],.06);
  }
 }else if(id==='destroyer'){
  const top=mount('WeaponPlatform'),collar=part(top,'RailCoolingJacket',[0,.25,1.6]);
  for(const side of [-1,1]){box(collar,[.12,.28,1.32],p.edge,[side*.23,0,0],.025);for(let j=0;j<5;j++)box(collar,[.18,.4,.08],p.dark,[side*.23,0,-.5+j*.23],.015);}
  for(const side of [-1,1]){box(kit,[.22,.3,.85],p.dark,[side*1.02,.7,-1.56],.035,[-.35,0,0]);box(kit,[.36,.12,.43],p.steel,[side*1.02,.37,-1.77],.035);}
  radar(top,[-.52,.94,-.54],.5);
  if(level===3){plates();gun(top,[.43,.3,.65],2.7,.105);capacitor(kit,[-.6,1.3,-1.12],.22,.66);capacitor(kit,[.6,1.3,-1.12],.22,.66);}
 }else if(id==='flamer'){
  const top=mount('FlameMount'),main=mount('RecoilCannon',null);if(main)main.position.x=-.24;
  gun(top,[.25,.18,.4],.9,.18);
  for(const side of [-1,1]){const cage=part(kit,'FuelTankSafetyCage',[side*.58,1.61,-.7]);for(const x of [-.3,.3])box(cage,[.045,.58,.92],p.edge,[x,0,0],.02);pipe(cage,[[side*.12,.17,-.32],[side*.42,.17,-.3],[side*.42,-.18,.7]],.06,p.dark);}
  if(level===3){plates();gun(top,[0,.46,.52],1.05,.14);cylinder(kit,.28,.69,p.red,[0,1.69,-1.02]);cylinder(kit,.31,.09,p.dark,[0,2.07,-1.02]);box(kit,[2.23,.43,.2],p.dark,[0,.85,1.8],.035,[-.25,0,0]);}
 }else if(id==='tesla'){
  const top=mount('WalkingPlatform'),crown=part(top,'InductionCrown',[0,2.37,0]);
  ring(crown,.64,p.edge,[0,0,0]);for(const side of [-1,1]){capacitor(top,[side*.62,1.54,-.43],.17,.86);pipe(top,[[side*.62,2.4,-.43],[side*.65,2.65,0],[side*.4,2.72,0]],.045,p.steel);}
  if(level===3){
   for(const side of [-1,1]){const coil=capacitor(top,[side*.75,1.64,.3],.21,1.15);mesh(coil,new T.OctahedronGeometry(.18),p.glow,[0,1.34,0]);tip(coil,[0,1.4,0]);}
   const halo=part(top,'StabilizerHalo',[0,2.94,0]);ring(halo,.49,p.dark,[0,0,0]);for(let i=0;i<4;i++){const a=i*Math.PI/2;box(halo,[.11,.28,.11],p.edge,[Math.sin(a)*.49,0,Math.cos(a)*.49],.025);}motors.push([halo,'y',.6]);
  }
 }else if(id==='antiair'){
  const rack=mount('MissileElevation');for(const side of [-1,1])pod(rack,[side*.89,.02,0],1);
  for(const side of [-1,1])box(kit,[.36,.37,.65],p.dark,[side*.82,1.41,-1.09],.035);
  if(level===3){for(const side of [-1,1])pod(rack,[side*.89,.4,0],1);radar(kit,[0,2.88,-.94],1.05);cylinder(kit,.065,.55,p.steel,[0,2.52,-.94]);plates();}
 }else if(id==='rocket'){
  const platform=mount('RocketPlatform');for(const side of [-1,1])pod(platform,[side*1.06,.57,0],2);
  for(const side of [-1,1]){box(kit,[.22,.38,.77],p.dark,[side*1.09,.7,-1.56],.03,[-.3,0,0]);box(kit,[.38,.12,.38],p.steel,[side*1.09,.38,-1.78],.025);}
  if(level===3){for(const side of [-1,1])pod(platform,[side*.43,1.23,0],2);radar(kit,[0,2.16,-1.2],.8);box(kit,[1.69,.29,.49],p.dark,[0,1.44,-1.36],.04);}
 }else if(id==='engineer'||id==='builder'){
  const utility=root.userData.assetSource==='ITHappy Military Free / Hummer_003';
  const arm=part(kit,'AuxiliaryServiceArm',utility?[-.53,.85,-.76]:[-.72,1.63,-.64]);
  cylinder(arm,.13,.24,p.dark,[0,0,0],'x');box(arm,[.15,.57,.17],p.light,[0,.25,.1],.025,[-.35,0,0]);box(arm,[.15,.15,.73],p.edge,[0,.52,.43],.025);cylinder(arm,.075,.2,p.glass,[0,.5,.86],'z');tip(arm,[0,.5,1]);motors.push([arm,'swing',.1]);
  for(const side of [-1,1])box(kit,utility?[.16,.27,.50]:[.26,.35,.55],p.light,utility?[side*.67,.82,-.73]:[side*1.05,1.49,-.68],.035);
  if(level===3){
   if(utility){
    const frame=part(kit,'ServiceGantry',[0,.85,-1.06]);
    for(const side of [-1,1]){box(frame,[.12,.92,.14],p.light,[side*.54,.46,0],.025);box(frame,[.17,.08,.20],p.dark,[side*.54,.045,0],.02);}
    box(frame,[1.21,.13,.16],p.ceramic,[0,.92,0],.03);box(frame,[.24,.13,.22],p.steel,[0,.91,0],.025);
    cylinder(frame,.018,.40,p.dark,[0,.66,0]);const head=part(frame,'SuspendedRepairHead',[0,.43,0]);cylinder(head,.095,.22,p.glass);cylinder(head,.12,.04,p.edge,[0,.13,0]);tip(head,[0,-.14,0]);
   }else{
    const mast=part(kit,'ServiceGantry',[.74,1.32,-.83]);box(mast,[.16,1.38,.16],p.teal,[0,.6,0],.025);box(mast,[1.37,.16,.16],p.edge,[-.53,1.26,0],.03);cylinder(mast,.025,.52,p.dark,[-1.08,.94,0]);const head=part(mast,'SuspendedRepairHead',[-1.08,.65,0]);cylinder(head,.12,.29,p.glass,[0,0,0]);tip(head,[0,-.19,0]);
   }
   capacitor(kit,utility?[.23,.77,-1.1]:[.36,1.5,-1.13],utility?.14:.2,utility?.49:.6);
  }
 }else if(id==='miner'){
  const drill=pos=>{const g=part(kit,'AuxiliaryMiningDrill',pos);mesh(g,new T.ConeGeometry(.23,.65,16),p.steel,[0,0,0],[Math.PI/2,0,0]);for(let j=0;j<3;j++)ring(g,.07+j*.057,p.edge,[0,0,.2-j*.17],'z');tip(g,[0,0,.37]);motors.push([g,'z',9]);return g;};
  drill([-.5,.9,1.92]);for(const side of [-1,1]){box(kit,[.13,.36,1.14],p.teal,[side*.8,1.8,-.75],.025);pipe(kit,[[side*.84,1.25,-1.2],[side*.84,2,-1.2],[side*.84,2,-.3]],.035,p.edge);}
  if(level===3){drill([.5,.9,1.92]);box(kit,[1.49,.4,.12],p.teal,[0,1.86,-1.3],.035);for(let j=0;j<4;j++)mesh(kit,new T.OctahedronGeometry(.22),p.glass,[Math.sin(j*2.3)*.43,1.88,-.75+Math.cos(j*2.3)*.3]);const conveyor=part(kit,'OreSeparator',[0,2.15,-.89]);box(conveyor,[.54,.38,.61],p.light,[0,0,0],.05);for(let j=0;j<4;j++)cylinder(conveyor,.07,.57,p.steel,[0,.22,-.22+j*.14],'x',.07,12);}
 }
 // Consolidate only new named kits; leave existing animation and export nodes intact.
 merge(kit);root.traverse(o=>{if(o.userData.upgradeComponent)consolidate(o);});
 const update=model.update;model.update=(t,moving,recoil=0,...rest)=>{
  update(t,moving,recoil,...rest);for(const [g,axis,speed]of motors){if(axis==='swing')g.rotation.x=moving?Math.sin(t*2)*speed:0;else if(axis==='z'){if(moving)g.rotation.z=t*speed;}else g.rotation[axis]=t*speed;}for(const gun of guns)gun.g.position.z=gun.z-recoil*.17;
 };return model;
}

// Role-specific modular kits cover every non-pilot platform. These are separate
// articulated equipment, never a scale/material substitution for a new mark.
function applySpecialistUpgrade(model,id,level){
 const {root,palette:p,muzzles}=model,d=BY_ID[id],kit=group(root,`Mk${level}_ChassisEquipment`),moving=[];
 const part=(name,pos=[0,0,0],parent=kit)=>{const g=group(parent,name,pos);g.userData={upgradeComponent:true,level};return g;};
 const slot=(parent,pos)=>{const m=group(parent,'Muzzle',pos);muzzles.push(m);return m;};
 const mount=(name,fallback=kit)=>root.getObjectByName(name)??fallback;
 const plate=(name,pos,size=[.18,.48,.73])=>{const g=part(name,pos);box(g,size,p.light,[0,0,0],.035);box(g,[size[0]+.025,.055,size[2]*.7],p.edge,[0,-size[1]*.2,0],.008);return g;};
 const radar=(pos,w=.8,parent=kit)=>{const g=part('RefitPhasedArray',pos,parent);cylinder(g,.045,.4,p.steel,[0,-.13,0]);box(g,[w,.36,.11],p.teal,[0,.18,0],.035);for(let i=-2;i<=2;i++)box(g,[.028,.26,.025],p.glass,[i*w/6,.18,.072],.004);moving.push([g,'y',.7]);return g;};
 const cap=(pos,r=.19,h=.65,parent=kit)=>{const g=part('ExternalPowerCell',pos,parent);cylinder(g,r,h,p.glass,[0,h/2,0]);for(let i=0;i<4;i++)ring(g,r+.03,p.dark,[0,.07+i*(h-.14)/3,0]);cylinder(g,r+.05,.08,p.edge,[0,h,0]);return g;};
 const arm=(pos,parent=kit)=>{const g=part('ArticulatedServiceArm',pos,parent);cylinder(g,.14,.24,p.dark,[0,0,0],'x');box(g,[.17,.69,.18],p.light,[0,.27,.12],.03,[-.3,0,0]);box(g,[.15,.16,.83],p.edge,[0,.58,.53],.025);cylinder(g,.085,.23,p.glass,[0,.55,1.04],'z');slot(g,[0,.55,1.2]);moving.push([g,'swing',.1]);return g;};
 const gun=(pos,len=1,r=.08,parent=kit)=>{if(id==='flame_mech'){const c=makeMilitaryMechWeapon(parent,p,pos,id);c.g.userData={upgradeComponent:true,level};muzzles.push(c.m);moving.push([c.g,'recoil',c.base]);return c.g;}const g=part('RefitRecoilBarrel',pos,parent);box(g,[r*4,r*3,.32],p.light,[0,0,0],.025);cylinder(g,r,len,p.steel,[0,0,len/2+.12],'z');cylinder(g,r*1.4,.13,p.dark,[0,0,len+.12],'z');slot(g,[0,0,len+.21]);moving.push([g,'recoil',g.position.z]);return g;};
 const pod=(pos,count=2,parent=kit)=>{if(id==='aa_mech'){const rack=makeMechAirDefencePod(parent,p,pos,count);rack.g.userData={upgradeComponent:true,level};muzzles.push(...rack.muzzles);return rack.g;}const g=part('IndependentAmmunitionPod',pos,parent);box(g,[.45,.28*count+.08,.92],p.light,[0,0,0],.045);for(let j=0;j<count;j++){const y=(j-(count-1)/2)*.26;cylinder(g,.08,.13,p.black,[0,y,.5],'z');cylinder(g,.05,.09,p.red,[0,y,.57],'z',.015,10);slot(g,[0,y,.65]);}return g;};
 const mirror=(pos,parent=kit)=>{const g=part('FastReactionOptics',pos,parent);cylinder(g,.21,.13,p.dark);box(g,[.4,.38,.35],p.light,[0,.26,0],.04);cylinder(g,.14,.12,p.glass,[0,.27,.23],'z');slot(g,[0,.27,.31]);moving.push([g,'scan',.25]);return g;};
 const stabilizers=(x=1.12,y=.58,z=-1.1)=>{for(const side of [-1,1]){const g=part('DeployableStabilizer',[side*x,y,z]);box(g,[.18,.48,.25],p.steel,[0,0,0],.025,[0,0,side*.23]);box(g,[.48,.13,.5],p.dark,[side*.06,-.22,.02],.03);}};
 const fins=(pos,count=5)=>{const g=part('CoolingFinBank',pos);for(let j=0;j<count;j++)box(g,[.42,.29,.055],p.dark,[0,0,-.24+j*.12],.012);return g;};
 const wings=(x,y,z,w=.6)=>{for(const side of [-1,1]){const g=part('RefitStabilizerWing',[side*x,y,z]);box(g,[w,.075,.52],p.light,[side*w*.25,0,0],.025,[0,side*.18,side*.12]);box(g,[.07,.26,.49],p.teal,[side*w*.52,.1,-.02],.02);}};
 if(id==='scout'){
  const utility=root.userData.assetSource==='ITHappy Military Free / Hummer_003';
  radar(utility?[.39,1.33,-.91]:[0,2.13,-.91],.61);plate('MachineGunStabilizer',utility?[.3,1.40,-.12]:[.38,2.02,-.12],[.13,.24,.62]);
  if(level===3){if(utility){for(const side of [-1,1])plate('ReconCompositeDoor',[side*.67,.9,-.3],[.065,.28,.7]);mirror([-.38,1.22,.15]);}else{wings(.78,1.93,-.68,.51);mirror([-.49,1.9,.24]);}}
 }else if(['artillery','heavy_tank','siege_mech','battleship'].includes(id)){
  const sea=id==='battleship',siege=id==='siege_mech',top=sea?mount('Hull'):siege?mount('MechTorso'):mount(id==='heavy_tank'?'WeaponPlatform':'ArtilleryPlatform');
  for(const side of [-1,1]){const pos=sea?[side*.72,.95,-.83]:siege?[side*.95,.55,-.63]:[side*.74,.35,-.48];const g=part('AutoloadingMagazine',pos,top);cylinder(g,.25,.47,p.dark,[0,0,0],'x');cylinder(g,.19,.49,p.edge,[0,0,0],'x');box(g,[.28,.37,.48],p.light,[0,-.15,-.16],.03);}
  if(!sea)stabilizers(siege?1.12:1.34,.6,siege?-.8:-1.51);else radar([0,2.11,-.55],.85);
  if(level===3){if(sea){gun([0,.96,1.37],1.5,.12,top);radar([0,2.56,-.55],1.15);}else{radar([-.5,siege?2.91:2.16,-.92],.74);for(const side of [-1,1])plate('CompositeArmourPlate',[side*(siege?1.1:1.4),siege?1.62:1.13,0]);}fins([0,sea?1.72:siege?2.26:1.39,sea?-1.15:-1.42]);}
 }else if(['laser','beam_gunship'].includes(id)){
  const air=id==='beam_gunship',y=air?.41:1.72;for(const side of [-1,1]){const g=part('FocusingOpticalChamber',[side*(air?.64:.38),y,.82]);cylinder(g,.17,.94,p.dark,[0,0,.13],'z');ring(g,.21,p.edge,[0,0,.6],'z');cylinder(g,.135,.045,p.glass,[0,0,.64],'z');fins([side*(air?.78:.69),y,-.47]);}
  if(level===3){for(const side of [-1,1]){mirror([side*(air?.68:.63),air?.88:1.95,.27]);cap([side*.55,air?.52:1.33,-1.06],.2,.65);}wings(air?1.67:1.22,air?.59:1.17,-.72,.44);}
 }else if(id==='hover'){
  for(const side of [-1,1]){plate('HoverSkirtStabilizer',[side*1.32,.78,-.07],[.25,.44,2.39]);cylinder(kit,.19,.41,p.dark,[side*1.13,.58,-1.47],'z');}
  if(level===3){ring(kit,1.03,p.edge,[0,.55,0]);wings(1.38,.7,.7,.36);radar([0,2.04,-.58],.59);}
 }else if(['shield_tank','heavy_interceptor','bastion'].includes(id)){
  const air=id==='heavy_interceptor',big=id==='bastion',y=air?.72:big?1.87:1.65,x=air?.74:big?.83:.79;
  for(const side of [-1,1])cap([side*x,y,-.48],big?.23:.18,big?.82:.58);
  if(level===3){const shield=part('SegmentedShieldEmitterRing',[0,y+.31,-.43]);ring(shield,big?.98:air?.7:.63,p.edge,[0,0,0]);for(let j=0;j<6;j++){const a=j*Math.PI/3;box(shield,[.12,.35,.15],p.glass,[Math.sin(a)*(big?.98:.65),0,Math.cos(a)*(big?.98:.65)],.025);}if(big)for(const side of [-1,1])gun([side*.89,1.88,-.59],.66,.07);else wings(x+.16,y+.12,-.65,.46);}
 }else if(id==='light_gunship'&&root.userData.assetSource==='ITHappy Military Free / Helicopter_001'){
  // Refit the real short airframe; generic aircraft kits intersect its rotor.
  for(const side of [-1,1])gun([side*.91,.40,.65],.55,.045);
  const sensor=part('ReinforcedChinSensor',[0,.19,1.66]);
  cylinder(sensor,.115,.12,p.dark,[0,0,0],'z',.115,16);cylinder(sensor,.077,.02,p.glass,[0,0,.072],'z',.077,16);
  if(level===3){
   for(const side of [-1,1]){plate('AirframeCompositePlate',[side*.43,.62,.51],[.065,.18,.51]);fins([side*.37,.69,-.22],3);}
   const avionics=part('TailAvionics',[0,.61,-.89]);box(avionics,[.19,.17,.34],p.light,[0,0,0],.025);cylinder(avionics,.014,.25,p.steel,[0,.20,0],'y',.014,8);
  }
 }else if(['interceptor','gunship','light_gunship','bomber','emp_bomber'].includes(id)){
  const bomber=id==='bomber',emp=id==='emp_bomber',light=id==='light_gunship',fighter=id==='interceptor';
  if(emp){const g=part('VentralPulseRing',[0,.08,0]);ring(g,.7,p.edge,[0,0,0]);for(const side of [-1,1])cap([side*.6,.37,-.4],.17,.47);}
  else if(bomber){for(const side of [-1,1]){const g=part('IndependentBombBay',[side*.73,.05,.05]);box(g,[.5,.22,1.17],p.dark,[0,0,0],.03);for(const z of [-.28,.25])cylinder(g,.14,.43,p.edge,[0,-.09,z],'z');slot(g,[0,-.23,.37]);}}
  else{for(const side of [-1,1])gun([side*(light?.24:fighter?.72:.56),light?.11:.28,.82],light?.57:.82,light?.055:.075);}
  if(level===3){if(emp){ring(kit,.58,p.light,[0,.07,.76]);fins([0,.94,-.61]);slot(kit,[0,-.03,.86]);}else if(bomber){const drum=part('RotaryBombMagazine',[0,.14,-.53]);cylinder(drum,.36,.69,p.steel,[0,0,0],'x');for(const side of [-1,1])cylinder(drum,.39,.07,p.dark,[side*.38,0,0],'x');slot(drum,[0,-.4,.1]);}else{wings(light?.66:fighter?1.57:1.36,.61,-.86,light?.36:.53);mirror([0,light?.64:.92,-.27]);}if(!emp)fins([0,.84,-.75],4);}
 }else if(['assault_mech','flame_mech','aa_mech','plasma_mech','minigun_mech','interceptor_mech'].includes(id)){
  const torso=mount('MechTorso');
  if(id==='flame_mech'){for(const side of [-1,1]){plate('InsulatedShoulder',[side*.83,1.98,-.02],[.28,.57,.88]);pipe(torso,[[side*.56,.69,-.7],[side*.96,.57,-.48],[side*.96,.4,.41]],.07,p.dark);}if(level===3){for(const side of [-1,1])addMechFuelTank(torso,p,[side*.43,.58,-.91],.28,1.03);const projector=gun([0,.40,.55],.83,.18,torso);projector.name="ChestFlameProjector";projector.scale.setScalar(.80);}}
  else if(id==='interceptor_mech'){
   const tracking=mount('FastTrackingGimbal',torso),optic=side=>{
    box(tracking,[.48,.075,.15],p.dark,[side*.24,.06,0],.018);
    const c=makeMechTrackingOptics(tracking,p,[side*.46,.05,0]);c.g.scale.setScalar(.65);c.g.userData={upgradeComponent:true,level};muzzles.push(c.m);moving.push([c.g,'scan',.25]);
   };
   optic(-1);addMechProtectedCapacitor(kit,p,[.44,2.16,-.68]);
   if(level===3){optic(1);for(const side of[-1,1])fins([side*.63,2.02,-.77]);}
  }
  else if(id==='aa_mech'){for(const side of [-1,1])pod([side*.91,1.22,.03],2,torso);if(level===3){radar([0,3.06,-.47],1.01);for(const side of [-1,1])gun([side*1.05,.45,.43],1.21,.11,torso);}}
  else if(id==='plasma_mech'){for(const side of [-1,1])cap([side*.72,.42,-.49],.2,.72,torso);if(level===3){ring(torso,.66,p.edge,[0,1.33,-.08]);for(const side of [-1,1])fins([side*.82,2.02,-.6]);}}
  else{for(const side of [-1,1]){const g=part('ArmouredFeedDrum',[side*.9,1.89,-.39]);cylinder(g,.3,.4,p.dark,[0,0,0],'x');cylinder(g,.23,.44,p.edge,[0,0,0],'x');}if(level===3){for(const side of [-1,1]){if(['assault_mech','minigun_mech'].includes(id)){box(kit,[.43,.09,.60],p.light,[side*.78,2.12,-.08],.02);fins([side*.78,2.30,-.08]);}else fins([side*.78,2.45,-.28]);}if(id==='minigun_mech'){const c=makeMechRotaryAssembly(kit,p,[-.92,1.73,.45]);c.g.userData={upgradeComponent:true,level};muzzles.push(c.m);moving.push([c.rotor,'z',14]);}else{const rotary=part('UpgradedRotaryCannon',[1.04,1.73,.45]);for(let j=0;j<5;j++){const a=j*Math.PI*2/5;cylinder(rotary,.052,.9,p.steel,[Math.sin(a)*.15,Math.cos(a)*.15,.4],'z');}ring(rotary,.21,p.edge,[0,0,.79],'z');slot(rotary,[0,0,.96]);moving.push([rotary,'z',14]);}}}
 }else if(['repair_mech','repair_ship','amphibious_builder','mobile_fortress'].includes(id)){
  const fort=id==='mobile_fortress',mech=id==='repair_mech',sea=id==='repair_ship'||id==='amphibious_builder',y=fort?2.56:mech?2.02:.85,x=fort?1.22:mech?.9:.62;
  arm([-x,y,sea?-.39:-.74]);for(const side of [-1,1])plate('ServiceMaterialLocker',[side*x,y-.17,sea?.64:-.67],[.36,.42,.59]);
  if(level===3){arm([x,y,sea?-.37:-.74]);const rail=part('ServiceToolRail',[0,y+.84,sea?-.39:-.68]);box(rail,[x*2+.3,.13,.21],p.edge,[0,0,0],.02);for(const side of [-1,1])box(rail,[.12,.71,.17],p.steel,[side*x,-.39,0],.02);if(fort){stabilizers(1.7,.59,1.35);ring(kit,.68,p.edge,[0,2.8,-.23]);}else cap([0,y+.1,-.74],.2,.58);}
 }else if(id==='heavy_miner'){
  for(const side of [-1,1]){plate('ExtendedOreSidewall',[side*.85,1.96,-.75],[.17,.39,1.5]);const disk=part('SecondaryCuttingDisk',[side*.69,.84,1.93]);cylinder(disk,.34,.15,p.steel,[0,0,0],'x',.34,16);moving.push([disk,'x',9]);}
  if(level===3){const g=part('ArmouredOreSeparator',[0,2.2,-.93]);box(g,[1.42,.38,.94],p.light,[0,0,0],.05);for(let j=0;j<4;j++)cylinder(g,.075,1.22,p.steel,[0,.24,-.29+j*.19],'x');arm([-.75,1.56,-1.3]);}
 }else if(['command','jammer','recon_drone','sonar_boat'].includes(id)){
  const air=id==='recon_drone',sea=id==='sonar_boat',y=air?1.12:sea?1.45:2.2;radar([-.43,y,-.64],air?.67:.89);
  if(id==='recon_drone'){const optic=part('LargeObservationSphere',[0,.04,.47]);mesh(optic,new T.SphereGeometry(.36,16,12),p.dark);cylinder(optic,.21,.05,p.glass,[0,-.05,.32],'z');}
  else if(sea){const sonar=part('ExtendedSonarFrame',[0,.91,-1.26]);box(sonar,[.9,.13,.22],p.edge,[0,.78,0],.02);for(const side of [-1,1])box(sonar,[.12,.82,.16],p.steel,[side*.4,.35,0],.02);cylinder(sonar,.24,.39,p.glass,[0,.04,0]);}
  else for(const side of [-1,1])plate(id==='jammer'?'DirectionalJammerWing':'DataLinkPanel',[side*.9,1.83,-.68],[.12,.8,.77]);
  if(level===3){radar([.47,y+.23,-.62],air?.7:.98);if(air)wings(1.55,.91,-.38,.61);else if(sea){for(const side of [-1,1]){const boxy=part('SonarBuoyMagazine',[side*.48,.87,.91]);box(boxy,[.35,.27,.53],p.dark,[0,0,0],.03);for(const z of [-.15,.15])cylinder(boxy,.09,.33,p.edge,[0,.24,z]);}}else mirror([0,2.25,.13]);}
 }else if(['cryo','base_vehicle','transport','air_transport','landing_craft','carrier'].includes(id)){
  if(id==='cryo'){for(const side of [-1,1])cap([side*.83,1.3,-.9],.23,.91);const top=mount('CryogenicTurret');gun([-.28,.28,.72],.68,.12,top);if(level===3){gun([.28,.28,.72],.8,.12,top);for(const side of [-1,1])fins([side*.65,2.08,-.78]);}}
  else if(id==='base_vehicle'){radar([0,2.59,-.92],1.36);plate('ReinforcedCommandCase',[0,1.81,-1.49],[1.39,.7,.18]);if(level===3){arm([-.91,2.1,-.8]);arm([.91,2.1,-.8]);stabilizers(1.36,.52,.87);}}
  else if(id==='carrier'){for(const side of [-1,1]){const elevator=part('AdditionalAircraftLift',[side*.72,1.02,1.78]);box(elevator,[.88,.13,1.22],p.edge,[0,0,0],.035);box(elevator,[.71,.025,1.03],p.teal,[0,.08,0],.02);}arm([.85,1.13,-1.6]);if(level===3){for(const side of [-1,1])mirror([side*.97,1.22,-2.39]);radar([-.81,2.96,-.65],.94);plate('SplitLevelFlightDeck',[.38,1.18,-1.75],[1.43,.19,1.26]);}}
  else{const air=id==='air_transport',sea=id==='landing_craft',y=air?.66:sea?1.19:1.66,x=air?.89:sea?.98:1.02;
   for(const side of [-1,1]){plate('ExpandedCargoCompartment',[side*x,y,-.34],[.26,.7,air?1.96:sea?2.23:1.69]);if(air){cylinder(kit,.24,1.08,p.dark,[side*1.76,.5,-.51],'z');cylinder(kit,.16,.014,p.glow,[side*1.76,.5,-1.08],'z');}}
   if(level===3){for(const side of [-1,1]){const ramp=part('SideUnloadingRamp',[side*x,y-.38,.57]);box(ramp,[.63,.13,.91],p.light,[side*.29,0,0],.025);for(let j=0;j<4;j++)box(ramp,[.58,.03,.05],p.edge,[side*.29,.083,-.3+j*.2],.005);cylinder(kit,.09,.39,p.dark,[side*x,y+.47,.59],'z');}if(!sea)wings(x+.17,y+.29,-.88,.32);else radar([0,1.93,-1.45],.7);}
  }
 }else if(['patrol','missile_ship','frigate','submarine'].includes(id)){
  if(id==='patrol'){gun([-.28,.95,.88],.99,.07);plate('ExpandedWheelhouse',[0,1.62,-.56],[.92,.34,.77]);if(level===3){radar([0,2.07,-.54],.73);gun([.28,.95,.88],1.14,.08);}}
  else if(id==='missile_ship'){for(const side of [-1,1])pod([side*.54,1.19,.65],2);if(level===3){for(const side of [-1,1])pod([side*.56,1.68,.19],2);radar([0,2.31,-.61],.93);}}
  else if(id==='frigate'){radar([-.42,1.85,-.46],.63);const tow=part('TowedSonarArray',[0,.69,-1.76]);cylinder(tow,.15,.66,p.dark,[0,0,0],'z');ring(tow,.18,p.glass,[0,0,-.35],'z');if(level===3){for(const side of [-1,1]){const rail=part('IndependentDepthChargeRail',[side*.62,.75,-1.2]);box(rail,[.28,.11,1.09],p.steel,[0,0,0],.02);for(const z of [-.34,0,.34])cylinder(rail,.11,.2,p.edge,[0,.13,z],'x');slot(rail,[0,0,-.64]);}radar([.43,2.14,-.47],.72);}}
  else{for(const side of [-1,1]){const g=part('AuxiliaryTorpedoTube',[side*.48,.52,.94]);cylinder(g,.16,.83,p.dark,[0,0,0],'z');ring(g,.19,p.edge,[0,0,.45],'z');slot(g,[0,0,.5]);}if(level===3){for(const side of [-1,1])plate('AnechoicTorpedoFairing',[side*.55,.53,-.65],[.2,.47,1.61]);radar([0,1.68,-.24],.48);}}
 }else throw new Error(`Missing Mk equipment profile: ${id}`);
 merge(kit);root.traverse(o=>{if(o.userData.upgradeComponent&&o.parent!==kit)consolidate(o);});
 const original=model.update;model.update=(t,movingNow,recoil=0,...rest)=>{original(t,movingNow,recoil,...rest);for(const [g,axis,rate]of moving){if(axis==='recoil')g.position.z=rate-recoil*.13;else if(axis==='swing')g.rotation.x=Math.sin(t*2)*rate;else if(axis==='scan')g.rotation.y=Math.sin(t)*rate;else g.rotation[axis]=t*rate;}};
 return model;
}
