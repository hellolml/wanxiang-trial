import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {palette,mesh,cylinder,pipe,consolidate} from '../geometry.js';
import {ROSTER_ARMY_COLORS as army} from './army-roster-finish.js';
import {paintedSteelShades} from './military-tank-palette.js';
import {navalLoft} from './military-naval-geometry.js';
const group=(p,name,pos=[0,0,0])=>{const g=new T.Group();g.name=name;g.position.fromArray(pos);p.add(g);return g;};
const panel=(p,size,mat,pos=[0,0,0],r=.02,rotation=[0,0,0])=>mesh(p,new RoundedBoxGeometry(...size,1,Math.min(r,...size.map(v=>v*.4))),mat,pos,rotation);
const merge=g=>{for(const c of [...g.children])if(c.isGroup)merge(c);consolidate(g);};
const finish=g=>g.traverse(o=>{if(!o.isMesh)return;const a=o.geometry.attributes;o.geometry.setAttribute('color',new T.BufferAttribute(paintedSteelShades(a.position.array,a.normal.array),3));o.material.vertexColors=true;});
function foil(parent,name,points,thickness,material,pos,rotation=[0,0,0]){
 const shape=new T.Shape();shape.moveTo(...points[0]);for(const p of points.slice(1))shape.lineTo(...p);shape.closePath();
 const g=new T.ExtrudeGeometry(shape,{depth:thickness,bevelEnabled:true,bevelSize:.014,bevelThickness:.009,bevelSegments:1});g.translate(0,0,-thickness/2);g.rotateX(Math.PI/2);const host=group(parent,name,pos);host.rotation.fromArray(rotation);mesh(host,g,material);return host;
}
export function makeMilitarySubmarine(){
 const root=new T.Group(),p=palette(),muzzles=[];root.name='Wanxiang_submarine';
 p.army=p.teal.clone();p.army.color.set(army.hull);p.army.name='neutral_army_painted_steel';p.light.color.set('#677664');p.dark.color.set('#25382f');p.steel.color.set(army.steel);p.edge.color.set(army.hardware);p.teal.color.set('#356f64');p.glass.color.set('#294851');p.glass.emissive.set('#123039');p.glass.emissiveIntensity=.08;
 for(const material of [p.army,p.light,p.dark]){material.roughness=.79;material.metalness=.20;material.clearcoat=.05;}
 const hull=group(root,'Hull');
 // Smooth pressure hull with a full forward sonar nose and a long tapered stern.
 // The keel stays above the gallery sea plane; battle placement remains owned
 // by the water-domain renderer, rather than an animation resetting root height.
 const profile=[[-1.97,.045],[-1.83,.12],[-1.59,.27],[-1.22,.39],[-.71,.48],[0,.51],[.59,.50],[1.10,.46],[1.48,.37],[1.76,.23],[1.94,.09],[1.98,0]].map(([z,r])=>new T.Vector2(r,z));
 const pressure=group(hull,'TeardropPressureHull');mesh(pressure,new T.LatheGeometry(profile,40),p.army,[0,.58,0],[Math.PI/2,0,0]);
 const deck=group(hull,'FlushSubmarineDeck');panel(deck,[.42,.075,2.03],p.dark,[0,1.055,-.11],.032);panel(deck,[.33,.03,.69],p.army,[0,1.104,.61],.014);
 for(const z of [-.87,-.69,.61,.79]){panel(deck,[.24,.014,.015],p.steel,[0,1.117,z],.004);for(const x of [-.1,.1])panel(deck,[.013,.013,.013],p.edge,[x,1.13,z],.003);}
 const seams=group(hull,'PressureHullPlateSeams');
 for(const z of [-1.16,-.43,.35,1.05]){
  let radius=0;for(let i=0;i<profile.length-1;i++)if(z>=profile[i].y&&z<=profile[i+1].y){const t=(z-profile[i].y)/(profile[i+1].y-profile[i].y);radius=profile[i].x+(profile[i+1].x-profile[i].x)*t;break;}
  mesh(seams,new T.TorusGeometry(radius+.002,.0045,5,40),p.steel,[0,.58,z]);
 }
 for(const side of [-1,1]){
  const dive=foil(hull,'ForwardDivePlane',[[.28,1.13],[.72,1.02],[.64,1.34],[.25,1.44]],.045,p.army,[0,.58,0]);dive.scale.x=side;
  for(let i=0;i<5;i++)panel(hull,[.016,.022,.068],p.dark,[side*.30,.995,-.89+i*.125],.004,[0,0,side*.27]);
 }
 const sail=group(hull,'StreamlinedConningTower',[0,1.06,-.24]);
 const sailContour=[[-.07,-.55],[.07,-.55],[.21,-.31],[.23,.16],[.12,.43],[0,.54],[-.12,.43],[-.23,.16],[-.21,-.31]];
 mesh(sail,navalLoft(sailContour,[[-.03,1.15,1.20],[.08,1,1],[.44,.82,.86]]),p.army);panel(sail,[.31,.045,.78],p.light,[0,.452,0],.02);
 for(const side of [-1,1]){panel(sail,[.014,.105,.25],p.dark,[side*.205,.19,.13],.008);for(let i=0;i<3;i++)panel(sail,[.018,.015,.11],p.steel,[side*.216,.12+i*.054,-.24],.004);}
 const casing=group(hull,'ConformalSonarShoulders');for(const side of[-1,1]){panel(casing,[.055,.16,1.19],p.dark,[side*.477,.65,-.18],.024);for(const z of[-.64,-.38,-.12,.14])panel(casing,[.012,.12,.016],p.army,[side*.509,.65,z],.003);}
 const hatches=group(deck,'SubmarineEscapeHatches');for(const z of[-.87,.74]){cylinder(hatches,.115,.025,p.army,[0,1.12,z],'y',.115,16);panel(hatches,[.12,.018,.02],p.steel,[0,1.143,z],.003);}
 const optics=group(sail,'RetractablePeriscopes');
 for(const [i,z]of [-.17,.10].entries()){
  const y=i===0?.79:.64;cylinder(optics,.029,y-.43,p.steel,[0,(y+.43)/2,z],'y',.029,16);cylinder(optics,.043,.075,p.dark,[0,.48,z],'y',.043,16);
  panel(optics,[.075,.075,.15],p.dark,[0,y,z+.04],.018);cylinder(optics,.020,.009,p.glass,[0,y,z+.121],'z',.020,16);
 }
 cylinder(optics,.012,.43,p.steel,[.09,.67,-.30],'y',.012,12);
 // Tailplanes have swept physical planforms instead of four rectangular fins.
 const tail=group(hull,'SweptSubmarineTail',[0,.58,-1.45]);
 for(const side of [-1,1]){const g=foil(tail,'HorizontalDivePlane',[[.12,-.39],[.81,-.48],[.74,-.06],[.15,.20]],.055,p.dark,[0,0,0]);g.scale.x=side;}
 for(const side of [-1,1])foil(tail,'VerticalDivePlane',[[-.1,-.31],[.54,-.41],[.46,-.03],[-.1,.19]],.065,p.dark,[0,0,0],[0,0,side*Math.PI/2]);
 // A duct shields the screw, which rotates independently inside the ring.
 const pump=group(hull,'ShroudedSternPropulsor',[0,.58,-1.94]);
 mesh(pump,new T.TorusGeometry(.165,.035,8,32),p.dark,[0,0,-.045]);mesh(pump,new T.TorusGeometry(.164,.012,6,32),p.steel,[0,0,-.095]);
 const rotor=group(pump,'SubmarinePropeller',[0,0,-.046]);cylinder(rotor,.035,.12,p.steel,[0,0,0],'z',.035,16);
 for(let i=0;i<7;i++){const a=i*Math.PI*2/7;panel(rotor,[.037,.124,.018],p.steel,[Math.sin(a)*.077,Math.cos(a)*.077,0],.008,[0,.20,-a]);}
 const bow=group(hull,'FlushBowTorpedoPorts');
 for(const side of [-1,1]){cylinder(bow,.083,.34,p.dark,[side*.19,.57,1.59],'z',.083,24);cylinder(bow,.061,.012,p.black,[side*.19,.57,1.767],'z',.061,20);muzzles.push(group(bow,'Muzzle',[side*.19,.57,1.80]));}
 const sonar=group(hull,'ForwardSonarSkin');
 mesh(sonar,new T.SphereGeometry(.165,24,12,0,Math.PI*2,0,Math.PI/2),p.dark,[0,.59,1.89],[Math.PI/2,0,0]);
 const marks=group(sail,'FactionIdentification');panel(marks,[.16,.013,.10],p.teal,[0,.484,.18],.005);
 const model={root,palette:p,muzzles,update(t,moving){rotor.rotation.z=t*(moving?11:1.5);},addSubmarineRefit(level){
  const kit=group(hull,`Mk${level}_SubmarineEquipment`);kit.userData={upgradeComponent:true,level};
  for(const side of [-1,1]){const tube=group(kit,'AuxiliaryTorpedoTube',[side*.43,.59,.74]);cylinder(tube,.095,.75,p.dark,[0,0,0],'z',.095,24);cylinder(tube,.11,.026,p.steel,[0,0,.39],'z',.11,24);cylinder(tube,.071,.013,p.black,[0,0,.409],'z',.071,20);muzzles.push(group(tube,'Muzzle',[0,0,.429]));}
  const array=group(kit,'SideLookingSonar');for(const side of [-1,1])for(let i=0;i<4;i++)panel(array,[.018,.06,.11],p.dark,[side*.495,.57,-.60+i*.16],.008);
  if(level===3){
   const fairing=group(kit,'AnechoicTorpedoFairing');for(const side of [-1,1]){
    panel(fairing,[.12,.31,1.19],p.army,[side*.47,.61,-.34],.05);
    // Narrow recessed panels carry acoustic tile seams without a chunky cage.
    for(let i=0;i<6;i++){panel(fairing,[.013,.22,.009],p.dark,[side*.536,.61,-.83+i*.19],.003);panel(fairing,[.017,.022,.11],p.steel,[side*.534,.78,-.82+i*.19],.004);}
   }
   const passive=group(kit,'PassiveDetectionMast',[0,1.48,-.48]);cylinder(passive,.024,.50,p.steel,[0,.22,0],'y',.024,16);panel(passive,[.17,.10,.13],p.army,[0,.48,0],.02);panel(passive,[.13,.055,.016],p.dark,[0,.48,.078],.006);
  }
  finish(kit);merge(kit);return model;
 },dispose(){const gs=new Set(),ms=new Set(Object.values(p));root.traverse(o=>{if(o.isMesh)gs.add(o.geometry);});for(const g of gs)g.dispose();for(const m of ms)m.dispose();}};
 root.userData={unit:'submarine',artRevision:111,preserveArmyPalette:true,navalHull:'teardrop-pressure-hull-with-shrouded-screw'};finish(root);merge(root);return model;
}
