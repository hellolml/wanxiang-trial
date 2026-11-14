import * as T from 'three';
import {makeMilitaryTank} from './military-tank.js';
import {box,cylinder,mesh,pipe,consolidate} from '../geometry.js';

// Reuse the authored tracked chassis, its baked camouflage and wheel pivots.
// The weapon is a pressure projector with a real recessed mouth, not the main
// tank's long gun painted orange. Refit assemblies remain attached to its turret.
export function makeMilitaryFlamer(){
 const model=makeMilitaryTank(),{root,palette:p,turret}=model,hull=root.getObjectByName('Hull');
 const old=model.barrel;old.traverse(o=>o.geometry?.dispose());old.removeFromParent();
 turret.name='FlameMount';root.name='Wanxiang_flamer';
 p.red.color.set('#ad6537');p.red.roughness=.8;p.red.metalness=.12;p.red.clearcoat=.05;
 p.light.color.set('#657b63');
 p.glass.color.set('#b38238');p.glass.emissive.set('#714319');p.glass.emissiveIntensity=.12;
 p.glow.color.set('#e6b268');p.glow.emissive.set('#8b461e');p.glow.emissiveIntensity=.18;
 const guns=[],muzzles=[];
 const group=(parent,name,pos=[0,0,0])=>{const g=new T.Group();g.name=name;g.position.set(...pos);parent.add(g);return g;};
 const projector=(x=0,y=.243,z=.63)=>{
  const gun=group(turret,'RecoilCannon',[x,y,z]);
  box(gun,[.47,.35,.42],p.dark,[0,0,.08],.07);
  cylinder(gun,.12,.66,p.steel,[0,0,.42],'z',.14,24);
  for(const at of[.24,.44])cylinder(gun,.18,.055,p.army,[0,0,at],'z',.18,24);
  const profile=[[.19,0],[.23,.12],[.20,.36],[.125,.36],[.125,.12],[.13,0]].map(v=>new T.Vector2(...v));
  mesh(gun,new T.LatheGeometry(profile,24),p.dark,[0,0,.65],[Math.PI/2,0,0]);
  cylinder(gun,.12,.025,p.black,[0,0,.78],'z',.12,20);
  for(const side of[-1,1]){
   box(gun,[.055,.24,.30],p.army,[side*.215,0,.81],.012);
   pipe(gun,[[side*.2,-.10,-.1],[side*.25,-.14,.25],[side*.15,-.13,.58]],.033,p.edge);
  }
  const socket=group(gun,'Muzzle',[0,0,1.035]);muzzles.push(socket);guns.push({gun,z});consolidate(gun);return gun;
 };
 const barrel=projector(-.03);
 const storage=group(hull,'ArmoredFuelStorage');
 for(const side of[-1,1]){
  const x=side*.49;
  cylinder(storage,.24,1.15,p.army,[x,1.05,-1.42],'z',.24,24);
  cylinder(storage,.21,.07,p.red,[x,1.05,-.81],'z',.21,24);
  for(const z of[-1.82,-1.03]){
   cylinder(storage,.26,.075,p.dark,[x,1.05,z],'z',.26,24);
   box(storage,[.52,.17,.19],p.dark,[x,.80,z],.035);
  }
  box(storage,[.045,.48,1.30],p.army,[x+side*.25,1.05,-1.42],.025);
  pipe(storage,[[x,1.07,-.78],[x,1.16,-.6],[side*.38,1.14,-.44]],.045,p.steel);
 }
 box(storage,[.41,.21,.48],p.dark,[0,1.02,-1.46],.035);
 cylinder(storage,.115,.06,p.edge,[0,1.16,-1.46],'y',.115,20);
 consolidate(storage);
 const baseUpdate=model.update;let refitted=1;
 model.muzzles=muzzles;model.barrel=barrel;
 model.update=(t,moving,recoil=0)=>{baseUpdate(t,moving,0);for(const {gun,z}of guns)gun.position.z=z-recoil*.055;};
 model.addFlamerRefit=level=>{
  if(level<=refitted)return model;
  const kit=group(hull,`Mk${level}_ChassisEquipment`);kit.userData={upgradeComponent:true,level};
  if(refitted<2){barrel.position.x=-.25;projector(.25);for(const side of[-1,1])box(kit,[.06,.08,1.24],p.edge,[side*.75,1.3,-1.42],.015);}
  if(level===3){
   projector(0,.51,.63);
   const manifold=group(turret,'HighPressureCoolingManifold',[0,.48,-.66]);manifold.userData={upgradeComponent:true,level};
   box(manifold,[.82,.25,.42],p.army,[0,0,0],.065);
   for(let n=0;n<5;n++)box(manifold,[.55,.035,.035],p.dark,[0,.14,-.13+n*.065],.008);
   for(const side of[-1,1])pipe(manifold,[[side*.34,-.08,0],[side*.41,-.17,.42],[side*.34,-.23,.64]],.045,p.steel);
   consolidate(manifold);
  }
  consolidate(kit);refitted=level;root.userData.flamerRefit=level;return model;
 };
 root.userData={...root.userData,unit:'flamer',artRevision:43,weaponAssembly:'pressure-projector',preserveArmyPalette:true};
 return model;
}
