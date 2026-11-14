import * as T from 'three';
import {mesh,cylinder,pipe,palette,consolidate,currentGeometryDetail} from '../geometry.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {aircraftLoft,aircraftWing} from './military-interceptor.js';
import {ROSTER_ARMY_COLORS as army} from './army-roster-finish.js';
const node=(parent,name,pos=[0,0,0])=>{const g=new T.Group();g.name=name;g.position.set(...pos);parent.add(g);return g;};
const plate=(g,size,mat,pos,rotation=[0,0,0])=>mesh(g,new RoundedBoxGeometry(...size,1,Math.min(.025,...size.map(v=>v*.2))),mat,pos,rotation);
const merge=g=>{for(const child of [...g.children])if(child.isGroup)merge(child);consolidate(g);};
function annulus(g,material,r,thickness,length,pos,axis='y'){
 const points=[[r-thickness,0],[r,0],[r,length],[r-thickness,length],[r-thickness,0]].map(v=>new T.Vector2(...v));
 mesh(g,new T.LatheGeometry(points,currentGeometryDetail()==='tactical'?16:32),material,pos,axis==='z'?[Math.PI/2,0,0]:[0,0,0]);
}
export function makeMilitaryVTOL(id){
 const beam=id==='beam_gunship',root=new T.Group(),p=palette(),muzzles=[],rotors=[],weapons=[];root.name=`Wanxiang_${id}`;const body=node(root,'Airframe');
 p.army=p.teal.clone();p.army.color.set(army.hull);p.ceramic.color.set(army.armour);p.light.color.set('#607768');p.dark.color.set(army.dark);p.steel.color.set(army.steel);p.edge.color.set(army.hardware);p.rubber.color.set(army.rubber);
 for(const m of[p.army,p.light,p.ceramic]){m.roughness=.79;m.metalness=.18;m.clearcoat=.1;}
 p.glass.color.set('#283f49');p.glass.emissive.set('#08141b');p.glass.emissiveIntensity=.12;
 const energy=p.glow.clone();energy.color.set('#62b6dc');energy.emissive.set('#127195');energy.emissiveIntensity=.32;
 const hull=node(body,'ArmouredVTOLFuselage');aircraftLoft([[-1.53,0,0,.42],[-1.25,.34,.22,.46],[-.57,.52,.31,.47],[.33,.50,.33,.49],[1.0,.33,.28,.46],[1.53,.08,.09,.39],[1.65,0,0,.36]],p.army,hull,'HullShell');
 const frame=mesh(body,new T.SphereGeometry(1,24,16),p.dark,[0,.73,.68]);frame.scale.set(.34,.29,.56);
 const glass=mesh(body,new T.SphereGeometry(1,24,16),p.glass,[0,.76,.69]);glass.scale.set(.30,.27,.52);
 pipe(body,Array.from({length:9},(_,i)=>{const a=i*Math.PI/8;return [Math.cos(a)*.31,.76+Math.sin(a)*.273,.45];}),.017,p.light);
 plate(body,[.035,.04,.59],p.light,[0,1.025,.65],[-.10,0,0]);
 const identification=node(body,'FactionIdentification');
 for(const side of[-1,1]){
  const fan=node(body,'ArmouredFanDuct',[side*1.44,.48,-.08]);
  // True open duct with an inner wall; the fan stays inside its stationary housing.
  const profile=[[.49,-.13],[.59,-.13],[.64,-.04],[.62,.12],[.56,.18],[.49,.14],[.49,-.13]].map(v=>new T.Vector2(...v));
  mesh(fan,new T.LatheGeometry(profile,currentGeometryDetail()==='tactical'?24:48),p.army);
  annulus(fan,p.steel,.55,.034,.028,[0,.151,0]);
  const rotor=node(fan,'DuctedRotor',[0,.015,0]);cylinder(rotor,.105,.16,p.dark,[0,0,0],'y',.105,24);
  for(let j=0;j<5;j++){const blade=node(rotor,'VTOLRotorBlade');blade.rotation.y=j*Math.PI*2/5;plate(blade,[.11,.035,.38],p.dark,[.035,.0,.26],[0,.2,0]);plate(blade,[.10,.02,.065],p.steel,[.035,.025,.416],[0,.2,0]);}
  rotors.push(rotor);for(const z of[-.30,.30])plate(fan,[1.01,.038,.04],p.steel,[0,-.075,z]);
  const wing=aircraftWing(body,[[side*.40,.22],[side*.92,.18],[side*.92,-.47],[side*.39,-.47]],.54,p.ceramic,'FanPylon');
  plate(identification,[.08,.018,.28],p.teal,[side*.76,.567,-.15]);
  for(let j=0;j<3;j++)plate(body,[.23,.027,.045],p.dark,[side*.43,.70,-.70-j*.12]);
  pipe(body,[[side*.40,.24,-.43],[side*.61,-.045,-.56],[side*.61,-.045,.59],[side*.42,.23,.68]],.040,p.dark);
  plate(body,[.18,.10,.46],p.ceramic,[side*.53,.29,.45]);
  const weapon=node(body,beam?'GimballedBeamProjector':'VTOLRecoilCannon',[side*.46,.18,.71]);weapon.rotation.x=beam?-.12:0;
  plate(weapon,[.29,.24,.38],p.dark,[0,0,.12]);plate(weapon,[.28,.10,.32],p.ceramic,[0,.17,.12]);
  if(beam){
   cylinder(weapon,.07,1.04,energy,[0,0,.67],'z',.07,24);
   for(const z of[.35,.62,.89]){annulus(weapon,p.dark,.13,.035,.055,[0,0,z],'z');}
   for(const sign of[-1,1]){plate(weapon,[.065,.17,.98],p.light,[sign*.16,0,.65]);pipe(weapon,[[sign*.11,-.10,.12],[sign*.18,-.19,.37],[sign*.15,-.13,.88]],.024,p.rubber);}
   annulus(weapon,p.steel,.12,.035,.08,[0,0,1.14],'z');muzzles.push(node(weapon,'Muzzle',[0,0,1.235]));
  }else{
   cylinder(weapon,.072,.77,p.steel,[0,0,.54],'z',.072,24);cylinder(weapon,.12,.29,p.dark,[0,0,.39],'z',.12,24);
   for(const z of[.28,.55])annulus(weapon,p.light,.137,.022,.04,[0,0,z],'z');annulus(weapon,p.dark,.104,.034,.12,[0,0,.90],'z');muzzles.push(node(weapon,'Muzzle',[0,0,1.035]));
   plate(body,[.22,.23,.46],p.dark,[side*.52,.29,-.15]);pipe(body,[[side*.52,.28,-.28],[side*.67,.15,.19],[side*.53,.15,.53]],.034,p.rubber);
  }
  weapons.push({g:weapon,z:weapon.position.z});
 }
 const tail=aircraftWing(body,[[-.23,-.98],[-.96,-1.34],[-.83,-1.56],[.83,-1.56],[.96,-1.34],[.23,-.98]],.62,p.light,'VTOLStabilisingTail');
 for(const side of[-1,1]){const fin=aircraftWing(body,[[0,-1.10],[.27,-1.23],[.30,-1.52],[0,-1.41 ]].map(([x,z])=>[side*x,z]),0,p.army,'VTOLTailFin');fin.rotation.z=side*Math.PI/2;fin.position.set(side*.33,.64,0);}
 const optics=node(body,'ChinTargetingGimbal',[0,.17,1.16]);mesh(optics,new T.SphereGeometry(.13,24,16),p.dark);cylinder(optics,.073,.047,beam?energy:p.glass,[0,0,.12],'z',.073,24);
 if(beam){const cell=node(body,'BeamPowerPack',[0,.72,-.50]);plate(cell,[.46,.18,.60],p.dark,[0,0,0]);for(const side of[-1,1]){cylinder(cell,.087,.50,energy,[side*.15,.08,0],'z',.087,24);plate(cell,[.065,.18,.57],p.light,[side*.25,0,0]);}}
 let refitted=0;
 const refit=level=>{
  if(refitted===level)return model;refitted=level;const kit=node(body,`VTOLMk${level}Refit`);
  for(const side of[-1,1]){
   plate(kit,[.07,.24,.56],p.ceramic,[side*.53,.47,-.29]);
   if(beam){const cell=node(kit,'AuxiliaryBeamCapacitor',[side*.48,.55,-.74]);cylinder(cell,.09,.34,energy,[0,0,0],'z',.09,20);annulus(cell,p.dark,.12,.03,.05,[0,0,-.19],'z');annulus(cell,p.dark,.12,.03,.05,[0,0,.15],'z');}
   else{const feed=node(kit,'ArmouredAmmunitionFeed',[side*.59,.27,-.35]);plate(feed,[.20,.23,.37],p.dark,[0,0,0]);plate(feed,[.22,.09,.31],p.light,[0,.16,0]);}
  }
  if(level===3){
   for(const side of[-1,1]){aircraftWing(kit,[[side*.60,-.77],[side*.99,-.89],[side*.93,-1.12],[side*.56,-.98]],.66,p.ceramic,'VTOLRefitStabiliser');for(let j=0;j<3;j++)plate(kit,[.18,.08,.028],p.dark,[side*.35,.78,-.75-j*.08]);}
   const targeting=node(kit,'RefitTargetingOptics',[0,.29,1.15]);plate(targeting,[.22,.16,.19],p.dark,[0,0,0]);cylinder(targeting,.07,.055,p.glass,[0,0,.12],'z',.07,20);
  }
  merge(kit);return model;
 };
 merge(body);root.position.y=1.15;root.userData={unit:id,artRevision:102,preserveArmyPalette:true,airframeStyle:beam?'olive-ducted-air-defence-beam':'olive-armoured-ducted-gunship'};
 const model={root,palette:p,muzzles,update(t,moving,recoil=0){root.position.y=1.15+Math.sin(t*2)*.045;for(let i=0;i<rotors.length;i++)rotors[i].rotation.y=t*20*(i?1:-1);for(const gun of weapons)gun.g.position.z=gun.z-(beam?0:recoil*.08);optics.rotation.y=Math.sin(t*.8)*.15;},dispose(){const gs=new Set(),ms=new Set([...Object.values(p),energy]);root.traverse(o=>{if(o.isMesh){gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])ms.add(m);}});gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());}};
 model.addVTOLRefit=refit;return model;
}
