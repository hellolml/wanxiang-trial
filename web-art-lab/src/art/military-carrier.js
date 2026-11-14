import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {palette,mesh,cylinder,pipe,consolidate} from '../geometry.js';
import {navalLoft,navalDeck,navalBlock} from './military-naval-geometry.js';
import {ROSTER_ARMY_COLORS as army} from './army-roster-finish.js';
import {paintedSteelShades} from './military-tank-palette.js';
const group=(parent,name,pos=[0,0,0])=>{const node=new T.Group();node.name=name;node.position.fromArray(pos);parent.add(node);return node;};
const box=(parent,size,material,pos=[0,0,0],radius=.018,rotation=[0,0,0])=>mesh(parent,radius<.01?new T.BoxGeometry(...size):new RoundedBoxGeometry(...size,1,Math.min(radius,...size.map(value=>value*.4))),material,pos,rotation);
const merge=parent=>{for(const child of [...parent.children])if(child.isGroup)merge(child);consolidate(parent);};
const finish=parent=>parent.traverse(object=>{if(!object.isMesh||object.geometry.attributes.color)return;const attributes=object.geometry.attributes;object.geometry.setAttribute('color',new T.BufferAttribute(paintedSteelShades(attributes.position.array,attributes.normal.array),3));object.material.vertexColors=true;});
const deckTop=1.40,liftHeight=deckTop-.083;

export function makeMilitaryCarrier(){
 const root=new T.Group(),p=palette(),screws=[],lifts=[];root.name='Wanxiang_carrier';
 p.mark=p.light.clone();p.mark.color.set('#d4d7bd');p.mark.roughness=.92;p.mark.metalness=.05;p.mark.clearcoat=0;p.mark.name='painted_deck_safety_marks';
 p.army=p.teal.clone();p.army.name='neutral_army_painted_steel';p.army.color.set(army.hull);p.light.color.set(army.armour);p.dark.color.set(army.dark);p.steel.color.set(army.steel);p.edge.color.set(army.hardware);p.teal.color.set('#356f64');p.glass.color.set('#284d58');p.glass.emissiveIntensity=.05;
 for(const material of[p.army,p.light,p.dark]){material.roughness=.79;material.metalness=.18;material.clearcoat=.04;}
 const hull=group(root,'Hull');
 const contour=[[-1.07,-3.12],[1.07,-3.12],[1.40,-2.65],[1.48,-1.25],[1.47,1.0],[1.24,2.42],[.68,3.18],[0,3.52],[-.68,3.18],[-1.24,2.42],[-1.47,1.0],[-1.48,-1.25],[-1.40,-2.65]];
 mesh(group(hull,'FlaredAviationHull'),navalLoft(contour,[[.055,.36,.86],[.24,.69,.95],[.57,.90,.99],[.92,1,1],[1.00,1,1]]),p.army);
 const belt=group(hull,'CarrierArmouredWaterline');
 for(const side of[-1,1]){
  pipe(belt,[[side*1.17,.62,-2.84],[side*1.38,.62,-1.25],[side*1.36,.62,1.0],[side*1.12,.62,2.37],[side*.61,.62,3.07]],.042,p.dark);
  for(const z of[-2.1,-1.35,-.6,.15,.90])box(belt,[.025,.25,.52],p.light,[side*1.47,.96,z],.005);
  const screw=group(hull,'CarrierScrew',[side*.52,.24,-3.06]);cylinder(screw,.065,.26,p.steel,[0,0,0],'z',.065,12);
  for(let blade=0;blade<5;blade++)box(screw,[.30,.035,.035],p.edge,[0,0,-.14],.006,[0,0,blade*Math.PI*2/5]);screws.push(screw);
 }
 const hangar=group(hull,'OpenSideHangar');box(hangar,[2.60,.06,5.74],p.dark,[0,.97,-.20],.015);
 for(const side of[-1,1])for(const z of[-2.84,-.77,.75,2.48]){
  mesh(hangar,navalBlock(.24,.29,.28,.60),p.army,[side*1.40,.98,z]);
  pipe(hangar,[[side*1.22,.92,z],[side*1.67,1.28,z]],.035,p.steel);
 }
 const deck=group(hull,'ContinuousFlightDeck');
 const outline=[[-1.76,-3.33],[1.58,-3.33],[1.73,-2.96],[1.73,2.65],[1.23,3.57],[-.93,3.57],[-1.40,3.15],[-1.76,2.20]];
 const liftLayout=[{z:1.65,length:1.40},{z:-1.85,length:1.40}];
 mesh(deck,navalDeck(outline,.14,liftLayout.map(({z,length})=>[.66,1.64,z-length/2,z+length/2])),p.army,[0,deckTop,0]);
 const operations=group(deck,'FlightDeckOperations');
 for(const x of[-1.46,.24])box(operations,[.027,.010,5.90],p.mark,[x,deckTop+.008,-.12],.003);
 for(const z of[-2.85,-2.25,-1.65,-1.05,-.45,.15,.75,1.35,1.95,2.55])box(operations,[.045,.012,.25],p.mark,[.43,deckTop+.010,z],.003);
 for(const z of[-3.02,2.98])for(let stripe=0;stripe<9;stripe++)box(operations,[.055,.012,.28],p.mark,[-1.19+stripe*.16,deckTop+.012,z],.003,[0,-.35,0]);
 for(const side of[-1,1])for(const z of[-2.84,-2.05,-1.26,-.47,.32,1.11,1.90])box(deck,[.035,.016,.07],p.glow,[side>0?1.70:-1.72,deckTop+.01,z],.003);
 const catwalk=group(hull,'RecessedFlightDeckCatwalk');box(catwalk,[.20,.055,4.85],p.dark,[-1.72,1.20,-.38],.008);
 pipe(catwalk,[[-1.83,1.37,-2.78],[-1.83,1.37,2.02]],.013,p.steel);
 for(const z of[-2.78,-1.98,-1.18,-.38,.42,1.22,2.02])cylinder(catwalk,.012,.17,p.steel,[-1.83,1.29,z],'y',.012,8);
 const island=group(hull,'OffsetCarrierIsland',[1.12,deckTop,-.15]);
 mesh(island,navalBlock(.87,.62,1.55,.83),p.army,[0,0,0]);
 mesh(island,navalBlock(.83,.32,1.17,.94),p.light,[0,.62,.10]);box(island,[.96,.065,1.28],p.army,[0,.97,.10]);
 mesh(island,navalBlock(.64,.25,.78,.92),p.army,[0,1.0,.20]);box(island,[.74,.055,.87],p.light,[0,1.28,.20]);
 for(const x of[-.25,0,.25]){box(island,[.19,.13,.018],p.glass,[x,.80,.665],.004);box(island,[.16,.10,.018],p.glass,[x*.75,1.16,.575],.004);}
 for(const side of[-1,1]){
  box(island,[.018,.13,.76],p.glass,[side*.399,.80,.10],.004);box(island,[.018,.10,.48],p.glass,[side*.303,1.16,.20],.004);
  box(group(island,'FactionIdentification'),[.023,.18,.34],p.teal,[side*.39,.43,.25],.005);
  box(island,[.03,.34,.20],p.dark,[side*.41,.22,-.45],.004);
  for(let rung=0;rung<6;rung++)box(island,[.07,.018,.08],p.steel,[side*.44,.07+rung*.065,-.49],.004);
 }
 const funnel=group(island,'CarrierExhaustStack',[0,.98,-.48]);mesh(funnel,navalBlock(.46,.46,.43,.83),p.army);
 box(funnel,[.42,.045,.37],p.black,[0,.48,0]);for(const side of[-1,1])for(let slot=0;slot<3;slot++)box(funnel,[.018,.03,.27],p.dark,[side*.217,.16+slot*.075,0],.004);
 const mast=group(island,'AviationControlMast',[0,1.31,.16]);mesh(mast,navalBlock(.24,.52,.28,.48),p.army);
 for(const side of[-1,1])pipe(mast,[[side*.30,.03,-.06],[side*.23,.30,-.06],[0,.48,-.06]],.020,p.steel);
 const radar=group(mast,'CarrierTrackingRadar',[0,.57,0]);box(radar,[.83,.18,.09],p.army);box(radar,[.72,.12,.018],p.dark,[0,0,.056],.004);
 for(const side of[-1,1]){cylinder(mast,.009,.45,p.steel,[side*.30,.36,-.06],'y',.009,8);box(mast,[.07,.04,.07],p.light,[side*.30,.11,-.06],.004);}
 for(const {z,length}of liftLayout){
  const shaft=group(hangar,'AircraftLiftShaft',[1.15,0,z]);box(shaft,[.93,.035,length-.03],p.black,[0,.97,0],.005);
  for(const side of[-1,1]){box(shaft,[.035,.40,length],p.dark,[side*.49,1.14,0],.004);for(const end of[-1,1])cylinder(shaft,.015,.40,p.steel,[side*.46,1.18,end*(length/2-.09)],'y',.015,8);}
  const lift=group(hull,'AircraftElevator',[1.15,liftHeight,z]);lift.userData.deckHeight=liftHeight;
  box(lift,[.92,.12,length-.07],p.steel);box(lift,[.85,.022,length-.15],p.dark,[0,.072,0],.008);
  for(const side of[-1,1]){box(lift,[.021,.012,length-.23],p.mark,[side*.39,.09,0],.003);box(lift,[.70,.012,.021],p.mark,[0,.09,side*(length/2-.13)],.003);}
  lifts.push({node:lift,enabled:lifts.length===0,phase:lifts.length*Math.PI});
 }
 const fittings=group(hull,'MarineAviationFittings');
 for(const side of[-1,1])for(const z of[-2.05,-.8,.45,1.7]){box(fittings,[.025,.17,.30],p.dark,[side*1.47,.78,z],.004);for(let slot=0;slot<3;slot++)box(fittings,[.035,.018,.24],p.steel,[side*1.49,.73+slot*.045,z],.003);}
 for(const z of[-1.9,-.9]){const boat=group(fittings,'CarrierLifeboat',[-1.49,1.08,z]);mesh(boat,navalBlock(.27,.15,.70,.75),p.light);box(boat,[.18,.022,.51],p.dark,[0,.16,0],.005);for(const end of[-1,1])pipe(boat,[[.10,-.09,end*.21],[-.12,.20,end*.21],[.06,.20,end*.21]],.012,p.steel);}
 const bow=group(hull,'BowMooringWinch',[0,1.12,2.98]);for(const side of[-1,1]){cylinder(bow,.075,.13,p.steel,[side*.46,.04,0],'y',.075,12);box(bow,[.25,.035,.09],p.dark,[side*.46,.12,0],.005);}
 const stern=group(hull,'AviationSupportLockers',[0,1.17,-3.08]);for(const side of[-1,1])box(stern,[.48,.18,.25],p.army,[side*.66,0,0]);
 let pads;
 const installPads=count=>{
  if(pads){pads.traverse(object=>object.geometry?.dispose());deck.remove(pads);}pads=group(deck,'HelicopterServiceStations');
  for(let index=0;index<count;index++){
   const station=group(pads,'AircraftServiceStation',[-.63,deckTop+.016,2.45-index*(4.95/(count-1))]);mesh(station,new T.RingGeometry(.40,.424,32),p.mark,[0,0,0],[-Math.PI/2,0,0]);
   for(const x of[-.14,.14])box(station,[.038,.008,.30],p.mark,[x,.005,0],.003);box(station,[.25,.008,.038],p.mark,[0,.005,0],.003);
   for(const side of[-1,1])box(station,[.06,.009,.06],p.edge,[side*.53,.003,0],.003);
  }
  finish(pads);merge(pads);
 };
 installPads(3);
 const model={root,palette:p,muzzles:[],update(time,moving,recoil=0,state={}){
  radar.rotation.y=time*.55;for(const screw of screws)screw.rotation.z=time*(moving?10:1);
  const active=state.aviationPreview||state.queue?.length>0;for(const lift of lifts)lift.node.position.y=liftHeight-(active&&lift.enabled ? .13*(1-Math.cos(time*1.5+lift.phase)):0);
 },addCarrierRefit(level){
  installPads(level===2?4:5);for(const lift of lifts)lift.enabled=true;
  const kit=group(island,`Mk${level}_AviationControlKit`);kit.userData={upgradeComponent:true,level};
  for(const side of[-1,1]){box(kit,[.045,.33,.92],p.army,[side*.43,.32,-.02]);const radome=group(kit,'CarrierSatelliteRadome',[side*.31,1.03,-.28]);cylinder(radome,.10,.12,p.steel,[0,.05,0],'y',.10,12);mesh(radome,new T.SphereGeometry(.12,12,8),p.light,[0,.18,0]);}
  if(level===3){
   const array=group(kit,'CarrierPhasedArray',[0,1.54,-.47]);mesh(array,navalBlock(.57,.29,.23,.85),p.army);box(array,[.47,.20,.018],p.dark,[0,.16,.115],.004,[-.08,0,0]);
   const balcony=group(hull,'SplitLevelDefenceBalcony',[-1.53,1.24,-2.86]);mesh(balcony,navalBlock(.55,.15,.62,1.15),p.army);
   const defence=group(balcony,'CarrierProjectileInterceptor',[0,.22,0]);cylinder(defence,.15,.10,p.steel,[0,0,0],'y',.15,16);mesh(defence,navalBlock(.24,.22,.28,.78),p.army,[0,.05,0]);box(defence,[.13,.06,.025],p.glass,[0,.20,.146],.004);
  }
  finish(root);merge(root);return model;
 },dispose(){const geometries=new Set();root.traverse(object=>{if(object.isMesh)geometries.add(object.geometry);});for(const geometry of geometries)geometry.dispose();for(const material of new Set(Object.values(p)))material.dispose();}};
 root.userData={unit:'carrier',artRevision:111,preserveArmyPalette:true,navalHull:'flared-aviation-with-open-elevator-shafts'};finish(root);merge(root);return model;
}
