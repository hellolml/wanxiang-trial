import * as T from 'three';
import {palette,cylinder,pipe,mesh,consolidate} from '../geometry.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {ROSTER_ARMY_COLORS as army} from './army-roster-finish.js';
import {paintedSteelShades} from './military-tank-palette.js';
import {installMilitaryFootRig,updateMilitaryFootRig} from './military-foot-rig.js';
const group=(parent,name,pos=[0,0,0])=>{const g=new T.Group();g.name=name;g.position.fromArray(pos);parent.add(g);return g;};
const box=(parent,size,mat,pos=[0,0,0],radius=.025,rot=[0,0,0])=>mesh(parent,radius<.02?new T.BoxGeometry(...size):new RoundedBoxGeometry(...size,1,Math.min(radius,...size.map(v=>v*.4))),mat,pos,rot);
const merge=g=>{for(const c of [...g.children])if(c.isGroup)merge(c);consolidate(g);};
const beam=(p,a,b,w,mat)=>{const from=new T.Vector3(...a),to=new T.Vector3(...b),m=box(p,[w,from.distanceTo(to),w],mat,from.clone().add(to).multiplyScalar(.5).toArray(),.025);m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),to.sub(from).normalize());};
const finish=g=>g.traverse(o=>{if(!o.isMesh)return;const a=o.geometry.attributes;o.geometry.setAttribute('color',new T.BufferAttribute(paintedSteelShades(a.position.array,a.normal.array),3));o.material.vertexColors=true;});

// Four articulated legs carry armoured power electronics. Only small insulated
// windows are luminous; the hull and cooling structure remain military paint.
export function makeMilitaryTesla(){
 const root=new T.Group(),p=palette(),legs=[],muzzles=[];root.name='Wanxiang_tesla';
 p.army=p.teal.clone();p.army.color.set(army.hull);p.army.name='neutral_army_painted_steel';
 p.light.color.set(army.armour);p.dark.color.set(army.dark);p.steel.color.set(army.steel);p.edge.color.set(army.hardware);p.teal.color.set('#356f64');
 p.ceramic.color.set('#b0b09a');p.glass.color.set('#6563b3');p.glass.emissive.set('#343377');p.glass.emissiveIntensity=.25;
 for(const mat of [p.army,p.light,p.dark]){mat.roughness=.79;mat.metalness=.18;mat.clearcoat=.06;}
 const body=group(root,'WalkingPlatform');
 box(body,[1.63,.36,1.43],p.dark,[0,1.15,0],.12);
 box(body,[1.53,.37,1.33],p.army,[0,1.42,0],.11);
 box(body,[1.19,.14,1.15],p.light,[0,1.66,-.04],.065);
 const service=group(body,'TeslaArmouredPowerCabinet');
 box(service,[.69,.37,.67],p.army,[0,1.82,-.22],.07);
 box(service,[.40,.025,.39],p.dark,[0,2.025,-.22],.025);
 for(const s of [-1,1]){
  box(body,[.14,.30,.83],p.army,[s*.82,1.40,.04],.035);
  for(let i=0;i<5;i++)box(body,[.024,.037,.62],p.dark,[s*.901,1.29+i*.05,.04],.004);
  pipe(body,[[s*.43,1.45,-.62],[s*.43,1.85,-.62],[s*.32,1.90,-.36]],.025,p.steel);
 }
 const optics=group(body,'TeslaForwardOptics',[0,1.48,.70]);
 box(optics,[.68,.18,.11],p.dark,[0,0,0],.03);
 for(const x of [-.20,.20]){cylinder(optics,.065,.043,p.steel,[x,0,.07],'z',.065,16);cylinder(optics,.045,.01,p.glass,[x,0,.098],'z',.045,16);}
 const identification=group(body,'FactionIdentification');
 box(identification,[.30,.022,.19],p.teal,[0,1.742,.36],.009);
 for(let i=0;i<4;i++){
  const angle=(i+.5)*Math.PI/2,leg=group(root,`Leg_${i}`,[Math.sin(angle)*.60,1.23,Math.cos(angle)*.53]);leg.rotation.y=angle;
  cylinder(leg,.175,.34,p.dark,[0,0,0],'x',.175,20);
  for(const s of [-1,1]){cylinder(leg,.125,.022,p.steel,[s*.18,0,0],'x',.125,20);cylinder(leg,.052,.025,p.edge,[s*.20,0,0],'x',.052,12);}
  beam(leg,[0,-.05,.08],[0,-.31,.62],.24,p.army);
  box(leg,[.30,.12,.54],p.light,[0,-.12,.37],.035,[-.40,0,0]);
  cylinder(leg,.14,.33,p.dark,[0,-.36,.65],'x',.14,20);
  beam(leg,[0,-.38,.65],[0,-1.02,.85],.16,p.steel);
  box(leg,[.27,.40,.17],p.army,[0,-.66,.80],.04,[-.24,0,0]);
  pipe(leg,[[.15,-.04,.17],[.18,-.31,.61],[.14,-.79,.85]],.022,p.dark);
  const foot=group(leg,'TeslaSegmentedFoot',[0,-1.12,.85]);
  box(foot,[.42,.12,.51],p.dark,[0,0,.04],.035);
  for(const x of [-.14,0,.14]){box(foot,[.10,.075,.28],p.steel,[x,-.01,.31],.02);box(foot,[.08,.02,.06],p.edge,[x,.033,.37],.003);}
  installMilitaryFootRig(leg,foot,p);
  updateMilitaryFootRig(leg,0,false);
  legs.push({g:leg,phase:i%2*Math.PI});
 }
 const coil=(parent,x,height,name,z=.12)=>{
  const g=group(parent,name,[x,1.74,z]);
  cylinder(g,.21,.12,p.dark);cylinder(g,.105,height,p.ceramic,[0,height/2+.09,0],'y',.105,20);
  for(let i=0;i<5;i++)cylinder(g,.20-i*.012,.045,p.steel,[0,.18+i*(height-.12)/4,0],'y',.20-i*.012,20);
  cylinder(g,.11,.08,p.dark,[0,height+.12,0],'y',.11,20);
  mesh(g,new T.SphereGeometry(.12,20,12),p.steel,[0,height+.22,0]);
  box(g,[.045,height*.50,.022],p.glass,[0,height*.5,.115],.006);
  const tip=group(g,'Muzzle',[0,height+.24,0]);muzzles.push(tip);return g;
 };
 coil(body,-.50,.57,'TeslaLeftDischargeCoil');coil(body,.50,.57,'TeslaRightDischargeCoil');
 const model={root,palette:p,muzzles,update(t,moving){
  root.position.y=0;body.position.y=moving?Math.sin(t*7)*.008:0;
  for(const leg of legs)updateMilitaryFootRig(leg.g,Math.sin(t*5+leg.phase),moving,.12);
 },addTeslaRefit(level){
  const kit=group(body,`Mk${level}_ChassisEquipment`);kit.userData={upgradeComponent:true,level};
  for(const s of [-1,1]){
   box(kit,[.16,.28,.65],p.army,[s*.77,1.70,-.20],.04);
   cylinder(kit,.105,.42,p.dark,[s*.51,1.89,-.51],'y',.105,20);
   for(const y of [1.71,2.06])cylinder(kit,.125,.055,p.steel,[s*.51,y,-.51],'y',.125,20);
   pipe(kit,[[s*.66,1.70,-.49],[s*.66,1.91,-.19],[s*.50,2.05,.12]],.025,p.dark);
  }
  if(level===3){
   for(const s of [-1,1])coil(kit,s*.23,.80,`TeslaMk3AuxiliaryCoil_${s}`,-.43);
   for(const s of [-1,1]){box(kit,[.27,.16,.58],p.light,[s*.63,1.81,-.29],.04);for(let i=0;i<5;i++)box(kit,[.24,.024,.042],p.dark,[s*.63,1.902,-.50+i*.10],.003);}
  }
  finish(kit);merge(kit);return model;
 },dispose(){const gs=new Set(),ms=new Set(Object.values(p));root.traverse(o=>{if(o.isMesh)gs.add(o.geometry);});for(const g of gs)g.dispose();for(const m of ms)m.dispose();}};
 root.userData={unit:'tesla',artRevision:49,preserveArmyPalette:true,mechBody:'armoured-four-legged-induction-platform'};
 finish(root);merge(root);return model;
}
