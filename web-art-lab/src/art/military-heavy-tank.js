import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {makeMilitaryTank} from './military-tank.js';
import {mesh,cylinder,consolidate} from '../geometry.js';

const group=(parent,name,pos=[0,0,0])=>{const g=new T.Group();g.name=name;g.position.fromArray(pos);parent.add(g);return g;};
const panel=(parent,size,material,pos,r=.025)=>mesh(parent,new RoundedBoxGeometry(...size,1,Math.min(r,...size.map(v=>v*.4))),material,pos);
const merge=g=>{for(const child of [...g.children])if(child.isGroup)merge(child);consolidate(g);};

// Reuse the licensed running gear and cast turret, with a separate articulated
// second cannon. No asynchronous asset load or whole-roster palette replacement.
export function makeMilitaryHeavyTank(){
 const model=makeMilitaryTank(),{root,palette:p,turret,barrel}=model,hull=root.getObjectByName('Hull');
 root.name='Wanxiang_heavy_tank';hull.scale.x=1.16;
 const second=barrel.clone(true);second.name='SecondRecoilCannon';turret.add(second);
 barrel.position.x=-.24;second.position.x=.24;
 const secondMuzzle=second.getObjectByName('Muzzle');model.muzzles.push(secondMuzzle);
 const skirts=group(hull,'HeavySegmentedSkirts');
 for(const side of [-1,1])for(let i=0;i<4;i++){
  panel(skirts,[.10,.32,.67],p.army,[side*.93,.53,-1.29+i*.81]);
  panel(skirts,[.022,.045,.48],p.steel,[side*.991,.42,-1.29+i*.81],.006);
 }
 const cheeks=group(turret,'TwinGunMantlet');
 for(const side of [-1,1]){
  panel(cheeks,[.30,.31,.24],p.light,[side*.25,.24,.59]);
  cylinder(cheeks,.078,.32,p.dark,[side*.25,.24,.75],'z',.078,20);
 }
 // The second tube retains the original mesh-local mouth socket and pivot.
 const home=second.position.z,update=model.update;
 model.barrels=[barrel,second];model.update=(t,moving,recoil=0)=>{
  update(t,moving,recoil);second.position.z=home-Math.max(0,Math.min(1,recoil))*.18;
 };
 model.addHeavyTankRefit=level=>{
  const kit=group(turret,`Mk${level}_HeavyArmour`);kit.userData={upgradeComponent:true,level};
  for(const side of [-1,1]){
   for(let i=0;i<3;i++)panel(kit,[.12,.24,.34],p.light,[side*.80,.31,-.65+i*.40]);
   panel(kit,[.26,.27,.44],p.army,[side*.51,.30,-1.0]);
  }
  if(level===3){
   const optics=group(kit,'HeavyCommanderOptics',[.36,.78,-.35]);
   panel(optics,[.26,.23,.29],p.army,[0,0,0]);
   panel(optics,[.19,.10,.025],p.glass,[0,.02,.155],.005);
   cylinder(kit,.013,.73,p.steel,[-.45,.89,-.60],'y',.009,12);
   for(const gun of model.barrels){
    const sleeve=group(gun,'HeavyThermalSleeve');sleeve.userData={upgradeComponent:true,level};
    cylinder(sleeve,.092,.65,p.light,[.026,0,.93],'z',.09,24);
    merge(sleeve);
   }
  }
  merge(kit);return model;
 };
 root.userData={...root.userData,unit:'heavy_tank',artRevision:40,armourFamily:'twin-cannon-heavy'};
 merge(skirts);merge(cheeks);return model;
}
