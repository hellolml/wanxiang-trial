import * as T from 'three';
import {mesh,cylinder,pipe,palette,consolidate,currentGeometryDetail} from '../geometry.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {aircraftLoft,aircraftWing} from './military-interceptor.js';
import {addAircraftSurfaceDetail,addCompressorFace,finishAircraftSurface} from './military-airframe-detail.js';
import {ROSTER_ARMY_COLORS as army} from './army-roster-finish.js';
import {addOpenJetExhaust} from './military-jet-exhaust.js';
const node=(parent,name,pos=[0,0,0])=>{const g=new T.Group();g.name=name;g.position.set(...pos);parent.add(g);return g;};
const plate=(g,size,mat,pos,rotation=[0,0,0])=>mesh(g,new RoundedBoxGeometry(...size,1,Math.min(.025,...size.map(v=>v*.2))),mat,pos,rotation);
const merge=g=>{for(const c of [...g.children])if(c.isGroup)merge(c);consolidate(g);};
function ring(g,r,material,pos){
 const points=[[r-.035,0],[r,0],[r,.09],[r-.035,.09],[r-.035,0]].map(v=>new T.Vector2(...v));
 mesh(g,new T.LatheGeometry(points,currentGeometryDetail()==='tactical'?16:32),material,pos,[Math.PI/2,0,0]);
}
export function makeMilitaryAirLogistics(id){
 const drone=id==='recon_drone',cargo=id==='air_transport',root=new T.Group(),p=palette(),muzzles=[],rotors=[],covers=[];
 const body=node(root,'Aircraft');root.name=`Wanxiang_${id}`;
 p.army=p.teal.clone();p.army.color.set(army.hull);p.ceramic.color.set(army.armour);p.light.color.set('#607768');p.dark.color.set(army.dark);p.steel.color.set(army.steel);p.edge.color.set(army.hardware);p.rubber.color.set(army.rubber);
 for(const m of[p.army,p.ceramic,p.light]){m.roughness=.79;m.metalness=.18;m.clearcoat=.1;}
 p.glass.color.set('#203c49');p.glass.emissive.set('#08141b');p.glass.emissiveIntensity=.12;
 const hull=node(body,drone?'UnmannedFuselage':cargo?'WideCargoFuselage':'BomberFuselage');
 const sections=drone?[[-1.86,0,0,.49],[-1.55,.22,.18,.51],[-.40,.32,.26,.52],[.50,.27,.22,.51],[1.29,.18,.16,.47],[1.86,0,0,.43]]:cargo?[[-1.98,.55,.36,.55],[-1.82,.60,.42,.55],[-.88,.75,.44,.56],[.63,.70,.45,.57],[1.48,.46,.32,.53],[1.96,.22,.18,.49],[2.15,0,0,.46]]:[[-2.0,0,0,.43],[-1.62,.51,.25,.47],[-.48,.70,.34,.51],[.56,.56,.33,.52],[1.35,.36,.22,.49],[1.94,.13,.09,.44],[2.12,0,0,.42]];aircraftLoft(sections,p.army,hull,'ContinuousHullShell');
 if(!drone){
  const cockpit=node(body,'FramedFlightDeck',[0,cargo?.83:.78,1.0]);
  const frame=mesh(cockpit,new T.SphereGeometry(1,24,16),p.dark);frame.scale.set(cargo?.39:.32,.24,.59);
  const glass=mesh(cockpit,new T.SphereGeometry(1,24,16),p.glass,[0,.028,.015]);glass.scale.set(cargo?.35:.28,.22,.55);
  plate(cockpit,[.034,.035,.70],p.light,[0,.242,.01],[-.1,0,0]);
 }
 const identification=node(body,'FactionIdentification'),wingY=drone?.65:cargo?.92:.59,span=drone?2.82:cargo?2.63:2.56;
 const main=drone?[[.22,.16],[2.82,-.15],[2.73,-.57],[.24,-.57]]:cargo?[[.54,.51],[2.63,-.10],[2.52,-.81],[.58,-.81]]:[[.46,.65],[2.56,-.46],[2.43,-1.18],[.57,-.81]];
 const propeller=(parent,pos,r,name)=>{
  const rotor=node(parent,name,pos);cylinder(rotor,.082,.18,p.steel,[0,0,0],'z',.082,24);
  for(let j=0;j<4;j++){const blade=node(rotor,'AerofoilPropellerBlade');blade.rotation.z=j*Math.PI/2;plate(blade,[.12,r,.055],p.dark,[0,r*.53,0],[0,.12,0]);plate(blade,[.12,.09,.06],p.light,[0,r-.03,0]);}
  mesh(rotor,new T.ConeGeometry(.10,.18,24),p.ceramic,[0,0,.13],[Math.PI/2,0,0]);rotors.push(rotor);return rotor;
 };
 for(const side of[-1,1]){
  const reflect=points=>points.map(([x,z])=>[side*x,z]);aircraftWing(body,reflect(main),wingY,p.army,'LogisticsWing');
  const inset=drone?[[.72,.02],[2.54,-.24],[2.47,-.43],[.75,-.42]]:cargo?[[1.20,.13],[2.38,-.20],[2.34,-.61],[1.12,-.56]]:[[.94,.10],[2.24,-.59],[2.14,-.95],[.91,-.53]];
  aircraftWing(body,reflect(inset),wingY+.025,p.ceramic,'WingServicePanel');
  plate(identification,[.07,.018,.23],p.teal,[side*(drone?1.86:1.74),wingY+.05,drone?-.32:cargo?-.40:-.65]);
  plate(body,[.04,.025,.15],side<0?p.red:p.glass,[side*(span-.09),wingY+.015,drone?-.33:-.56]);
  aircraftWing(body,reflect([[.22,-1.18],[.99,-1.43],[.92,-1.84],[.24,-1.57]]),.74,p.light,'TailControlSurface');
  const fin=aircraftWing(body,[[0,-1.24],[.42,-1.48],[.40,-1.94],[0,-1.72 ]].map(([x,z])=>[side*x,z]),0,p.army,'TwinVerticalFin');fin.rotation.z=side*Math.PI/2;fin.position.set(side*(drone?.20:.40),.69,cargo?.18:0);
  if(!drone){
   const engine=node(body,cargo?'TurbopropNacelle':'BomberJetNacelle',[side*(cargo?1.18:.86),cargo?.64:.40,-.41]);
   aircraftLoft([...(cargo?[[-.98,0,0,0]]:[]),[-.87,.24,.25,0],[.27,cargo?.28:.31,.27,0],[.68,.18,.19,0]],p.army,engine,'LoftedNacelle');
   for(const z of[-.61,-.40,-.19])plate(engine,[.22,.02,.045],p.dark,[0,.258,z]);
   if(cargo){propeller(engine,[0,0,.76],.52,'CargoPropeller');ring(engine,.20,p.dark,[0,0,.60]);}
   else {ring(engine,.22,p.steel,[0,0,.63]);cylinder(engine,.177,.013,p.black,[0,0,.641],'z',.177,24);addCompressorFace(engine,p,[0,0,.653],.145);addOpenJetExhaust(engine,p,[0,0,-.98],.23);}
  }
 }
 let hatch=null,scanner=null;
 if(drone){
  const engine=node(body,'RearPusherEngine',[0,.50,-1.64]);cylinder(engine,.15,.32,p.dark,[0,0,0],'z',.15,24);propeller(engine,[0,0,-.47],.31,'DronePusherPropeller');
  const mount=node(body,'OpticalSuspension',[0,.20,.52]);cylinder(mount,.13,.20,p.steel);
  scanner=node(mount,'StabilisedObservationGimbal',[0,-.19,0]);mesh(scanner,new T.SphereGeometry(.215,24,16),p.dark);
  cylinder(scanner,.10,.09,p.steel,[0,-.045,.20],'z',.10,24);cylinder(scanner,.079,.02,p.glass,[0,-.045,.256],'z',.079,24);muzzles.push(node(scanner,'Muzzle',[0,-.045,.283]));
  for(const side of[-1,1])plate(mount,[.05,.27,.09],p.light,[side*.23,-.11,0]);
  const aerial=node(body,'SatelliteDataFairing',[0,.80,-.54]);mesh(aerial,new T.SphereGeometry(.18,24,16),p.ceramic,[0,0,0]);plate(body,[.045,.22,.11],p.dark,[0,.83,-1.13]);
 }else if(cargo){
  const cargoBay=node(body,'RearCargoPortal',[0,.53,-1.97]);plate(cargoBay,[1.08,.70,.07],p.dark,[0,0,0]);
  for(const side of[-1,1]){plate(body,[.16,.52,.25],p.light,[side*.63,.48,-1.73]);pipe(body,[[side*.50,.58,-1.53],[side*.55,.25,-1.96],[side*.54,.21,-2.09]],.035,p.steel);}
  hatch=node(body,'HydraulicCargoRamp',[0,.20,-1.96]);plate(hatch,[1.04,.095,.70],p.light,[0,0,-.35]);for(let j=0;j<5;j++)plate(hatch,[.95,.025,.04],p.dark,[0,.061,-.08-j*.13]);
  for(const side of[-1,1]){plate(body,[.18,.13,1.64],p.dark,[side*.60,.20,-.19]);plate(body,[.07,.33,.37],p.light,[side*.63,.25,.35]);}
 }else{
  const bay=node(body,'RecessedBombBay',[0,.22,-.06]);plate(bay,[.92,.14,1.53],p.dark,[0,0,0]);
  for(const side of[-1,1]){
   const flap=node(bay,'ArticulatedBombBayDoor',[side*.43,-.06,0]);plate(flap,[.36,.07,1.46],p.ceramic,[-side*.18,0,0]);covers.push({g:flap,side});
   for(const z of[-.47,.15]){const bomb=node(bay,'InternalOrdnance',[side*.25,-.12,z]);cylinder(bomb,.095,.37,p.steel,[0,0,0],'z',.095,20);mesh(bomb,new T.ConeGeometry(.095,.15,20),p.dark,[0,0,.255],[Math.PI/2,0,0]);plate(bomb,[.22,.025,.11],p.light,[0,0,-.15]);}
   muzzles.push(node(bay,'Muzzle',[side*.25,-.29,.18]));
  }
 }
 let refitted=0;
 const refit=level=>{
  if(refitted===level)return model;refitted=level;const kit=node(body,`AirLogisticsMk${level}Refit`);
  if(drone){
   for(const side of[-1,1]){plate(kit,[.09,.18,.62],p.dark,[side*.33,.44,-.48]);plate(kit,[.025,.15,.47],p.glass,[side*.386,.44,-.46]);}
   if(level===3){const optics=node(kit,'AuxiliarySurveyOptics',[0,.08,-.47]);cylinder(optics,.12,.11,p.dark,[0,0,0],'y',.12,24);cylinder(optics,.085,.016,p.glass,[0,-.065,0],'y',.085,24);plate(kit,[.047,.27,.15],p.ceramic,[0,.94,-.84]);}
  }else if(cargo){
   for(const side of[-1,1]){plate(kit,[.075,.24,1.20],p.ceramic,[side*.73,.52,-.45]);const dispenser=node(kit,'DecoyDispenser',[side*.61,.34,-1.21]);plate(dispenser,[.23,.19,.39],p.dark,[0,0,0]);for(const x of[-.065,.065])cylinder(dispenser,.03,.08,p.black,[x,0,-.23],'z',.03,12);}
   if(level===3){for(const side of[-1,1])plate(kit,[.08,.36,.67],p.light,[side*.69,.55,.47]);mesh(kit,new T.SphereGeometry(.16,24,16),p.ceramic,[0,1.0,-.55]);}
  }else{
   for(const side of[-1,1]){const pod=node(kit,'AuxiliaryBombRack',[side*.68,.23,.11]);plate(pod,[.23,.17,.78],p.dark,[0,0,0]);cylinder(pod,.09,.44,p.steel,[0,-.12,0],'z',.09,20);muzzles.push(node(pod,'Muzzle',[0,-.24,.19]));}
   if(level===3){for(const side of[-1,1]){plate(kit,[.32,.10,.61],p.ceramic,[side*.49,.83,-.70]);plate(kit,[.23,.035,.30],p.dark,[side*.48,.893,-.68]);}}
  }
  finishAircraftSurface(kit);merge(kit);return model;
 };
 addAircraftSurfaceDetail(body,p,{id,sections,wingY,flaperons:drone?[[.88,-.45],[2.61,-.45],[2.58,-.54],[.88,-.54]]:cargo?[[1.49,-.68],[2.44,-.70],[2.40,-.78],[1.49,-.78]]:[[1.12,-.83],[2.37,-1.08],[2.32,-1.15],[1.12,-.90]],cockpit:drone?null:{x:0,y:cargo?.858:.808,z:1.015,rx:cargo?.35:.28,ry:.22,rz:.55}});
 finishAircraftSurface(body);merge(body);root.position.y=1.15;root.userData={unit:id,artRevision:106,preserveArmyPalette:true,airframeStyle:drone?'olive-high-aspect-survey-drone':cargo?'olive-twin-turboprop-cargo':'olive-armoured-bay-bomber'};
 const model={root,palette:p,muzzles,update(t,moving,recoil=0,state={}){root.position.y=1.15+Math.sin(t*2)*.04;for(const rotor of rotors)rotor.rotation.z=t*(drone?22:18);if(scanner)scanner.rotation.y=Math.sin(t*.6)*.35;if(hatch)hatch.rotation.x=state.unloading?0:Math.PI/2;for(const c of covers)c.g.rotation.z=c.side*recoil*.65;},dispose(){const gs=new Set(),ms=new Set(Object.values(p));root.traverse(o=>{if(o.isMesh){gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])ms.add(m);}});gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());}};
 model.addAirLogisticsRefit=refit;return model;
}
