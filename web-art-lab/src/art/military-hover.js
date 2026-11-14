import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {palette,mesh,cylinder,pipe,consolidate} from '../geometry.js';
import {ROSTER_ARMY_COLORS as army} from './army-roster-finish.js';
import {paintedSteelShades} from './military-tank-palette.js';
const group=(parent,name,pos=[0,0,0])=>{const g=new T.Group();g.name=name;g.position.fromArray(pos);parent.add(g);return g;};
const panel=(parent,size,mat,pos=[0,0,0],radius=.025,rotation=[0,0,0])=>mesh(parent,radius<.012?new T.BoxGeometry(...size):new RoundedBoxGeometry(...size,1,Math.min(radius,...size.map(v=>v*.4))),mat,pos,rotation);
const merge=g=>{for(const c of [...g.children])if(c.isGroup)merge(c);consolidate(g);};
const finish=g=>g.traverse(o=>{if(!o.isMesh)return;const a=o.geometry.attributes;o.geometry.setAttribute('color',new T.BufferAttribute(paintedSteelShades(a.position.array,a.normal.array),3));o.material.vertexColors=true;});
const ring=(parent,radius,tube,mat,pos)=>mesh(parent,new T.TorusGeometry(radius,tube,6,28),mat,pos);
function deck(parent,width,length,height,mat,y,z=0){
 const w=width/2,l=length/2,c=Math.min(width,length)*.18,shape=new T.Shape();
 const outline=[[-w+c,-l],[w-c,-l],[w,-l+c],[w,l-c],[w-c,l],[-w+c,l],[-w,l-c],[-w,-l+c]];
 shape.moveTo(...outline[0]);for(const point of outline.slice(1))shape.lineTo(...point);shape.closePath();
 const geometry=new T.ExtrudeGeometry(shape,{depth:height,steps:1,bevelEnabled:true,bevelSize:.035,bevelThickness:.025,bevelSegments:1});
 geometry.rotateX(Math.PI/2);return mesh(parent,geometry,mat,[0,y+height/2,z]);
}

// Armoured air-cushion vehicle: a flexible skirt carries the hull while the rear
// ducted propellers provide thrust. No wheels, luminous hull or oversized jets.
export function makeMilitaryHover(){
 const root=new T.Group(),p=palette(),muzzles=[],rotors=[];root.name='Wanxiang_hover';
 p.army=p.teal.clone();p.army.color.set(army.hull);p.army.name='neutral_army_painted_steel';
 p.light.color.set(army.armour);p.dark.color.set(army.dark);p.steel.color.set(army.steel);p.edge.color.set(army.hardware);p.teal.color.set('#356f64');
 p.glass.color.set('#3f9ba1');p.glass.emissive.set('#184b51');p.glass.emissiveIntensity=.12;
 for(const material of [p.army,p.light,p.dark]){material.roughness=.79;material.metalness=.18;material.clearcoat=.06;}
 const body=group(root,'HoverChassis');
 const skirt=group(body,'HoverSegmentedAirCushion');
 deck(skirt,2.48,3.20,.27,p.rubber,.31);
 for(const side of [-1,1]){
  for(let i=0;i<9;i++){
   const z=-1.23+i*.307;
   panel(skirt,[.20,.29,.27],p.rubber,[side*1.22,.29,z],.055,[0,0,side*.12]);
   panel(skirt,[.016,.17,.026],p.black,[side*1.326,.27,z+.12],.004);
  }
  for(let i=0;i<5;i++)panel(skirt,[.29,.27,.18],p.rubber,[-.62+i*.31,.28,side*1.55],.055);
 }
 deck(body,2.39,3.12,.18,p.dark,.52);
 deck(body,2.18,2.85,.29,p.army,.76);
 deck(body,1.78,2.33,.13,p.light,.95,.05);
 // Stepped front glacis, towing eyes and deck access hardware.
 panel(body,[1.18,.19,.57],p.army,[0,.98,1.12],.04,[-.19,0,0]);
 for(const side of [-1,1]){
  panel(body,[.16,.11,.15],p.steel,[side*.65,.69,1.55],.025);
  cylinder(body,.055,.045,p.dark,[side*.65,.69,1.64],'z',.055,16);
  panel(body,[.15,.075,.028],p.glow,[side*.85,.92,1.35],.009);
  panel(body,[.24,.06,.95],p.army,[side*.98,1.015,.15],.025);
  for(let i=0;i<5;i++)panel(body,[.17,.019,.034],p.dark,[side*.98,1.055,-.23+i*.16],.004);
  pipe(body,[[side*.86,1.07,.82],[side*.86,1.16,.66],[side*.86,1.16,.40],[side*.86,1.07,.23]],.021,p.steel);
 }
 const fanDeck=group(body,'HoverRearPropulsion');
 for(const side of [-1,1]){
  const x=side*.65;
  panel(fanDeck,[.42,.19,.68],p.dark,[x,.97,-1.05],.035);
  const housing=group(fanDeck,'HoverDuctedFanHousing',[x,1.22,-1.24]);
  ring(housing,.34,.066,p.army,[0,0,0]);ring(housing,.34,.032,p.steel,[0,0,-.15]);
  for(const a of [0,Math.PI/2,Math.PI,Math.PI*1.5])panel(housing,[.038,.11,.18],p.dark,[Math.sin(a)*.36,Math.cos(a)*.36,-.075],.006,[0,0,-a]);
  const rotor=group(housing,'HoverThrustRotor',[0,0,-.07]);
  cylinder(rotor,.085,.12,p.dark,[0,0,0],'z',.085,20);
  for(let i=0;i<5;i++){
   const a=i*Math.PI*2/5,blade=panel(rotor,[.085,.26,.035],p.steel,[Math.sin(a)*.16,Math.cos(a)*.16,0],.009,[0,0,-a]);blade.rotation.y=.22;
  }
  // Rear grille sits behind the spinning blades, not through their geometry.
  for(const a of [0,Math.PI/3,Math.PI*2/3])panel(housing,[.014,.59,.017],p.dark,[0,0,-.19],.003,[0,0,a]);
  rotors.push(rotor);
 }
 const turret=group(body,'HoverPulseTurret',[0,1.05,.20]);
 cylinder(turret,.43,.11,p.dark,[0,0,0],'y',.43,24);
 deck(turret,1.03,1.21,.28,p.army,.23,-.12);
 deck(turret,.77,.75,.10,p.light,.40,-.18);
 const barrel=group(turret,'HoverRecoilEmitter',[0,.24,.45]);
 panel(barrel,[.30,.24,.46],p.dark,[0,0,.16],.04);
 cylinder(barrel,.11,.94,p.steel,[0,0,.56],'z',.11,24);
 for(const z of [.34,.62,.90])cylinder(barrel,.145,.05,p.army,[0,0,z],'z',.145,24);
 cylinder(barrel,.17,.22,p.dark,[0,0,1.10],'z',.17,24);
 cylinder(barrel,.10,.018,p.glass,[0,0,1.224],'z',.10,24);
 for(const side of [-1,1])panel(barrel,[.035,.035,.10],p.edge,[side*.13,0,1.23],.006);
 muzzles.push(group(barrel,'Muzzle',[0,0,1.255]));
 const sight=group(turret,'HoverTrackingOptics',[-.31,.45,.03]);
 panel(sight,[.20,.17,.24],p.dark,[0,0,0],.025);panel(sight,[.12,.066,.014],p.glass,[0,0,.13],.006);
 cylinder(turret,.18,.038,p.dark,[.18,.495,-.23],'y',.18,24);
 panel(turret,[.11,.026,.018],p.steel,[.18,.523,-.23],.006);
 const identification=group(body,'FactionIdentification');panel(identification,[.37,.018,.20],p.teal,[0,1.106,1.04],.008);
 const rest=barrel.position.z;
 const model={root,palette:p,muzzles,turret,barrel,update(t,moving,recoil=0){
  body.position.y=.035+Math.sin(t*3)*.016;
  for(const rotor of rotors)rotor.rotation.z=t*(moving?19:5);
  barrel.position.z=rest-Math.max(0,Math.min(1,recoil))*.09;
 },addHoverRefit(level){
  const kit=group(body,`Mk${level}_HoverEquipment`);kit.userData={upgradeComponent:true,level};
  for(const side of [-1,1]){
   for(const z of [-.50,.19,.88])panel(kit,[.095,.23,.56],p.army,[side*1.14,.85,z],.03);
   panel(kit,[.38,.19,.42],p.light,[side*.57,1.09,-.56],.035);
   for(let i=0;i<4;i++)panel(kit,[.28,.018,.035],p.dark,[side*.57,1.198,-.69+i*.085],.003);
  }
  if(level===3){
   const array=group(kit,'HoverNavigationArray',[.45,1.07,-.32]);
   cylinder(array,.035,.44,p.steel,[0,.22,0],'y',.035,12);
   panel(array,[.32,.13,.055],p.army,[0,.47,0],.015);panel(array,[.24,.065,.012],p.dark,[0,.47,.035],.004);
   pipe(kit,[[-.63,1.07,-.83],[-.63,1.39,-.83],[.63,1.39,-.83],[.63,1.07,-.83]],.025,p.steel);
   for(const side of [-1,1])panel(kit,[.18,.13,.33],p.light,[side*.40,1.12,.78],.025);
   panel(turret,[.24,.12,.48],p.army,[0,.58,-.15],.025);
   finish(turret);merge(turret);
  }
  finish(kit);merge(kit);return model;
 },dispose(){const geometries=new Set(),materials=new Set(Object.values(p));root.traverse(o=>{if(o.isMesh)geometries.add(o.geometry);});for(const g of geometries)g.dispose();for(const material of materials)material.dispose();}};
 root.userData={unit:'hover',artRevision:52,preserveArmyPalette:true,hoverBody:'armoured-air-cushion-with-ducted-propellers'};
 finish(root);merge(root);return model;
}
