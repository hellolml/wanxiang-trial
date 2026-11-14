import * as T from 'three';
import {makeMilitarySixWheel} from './military-six-wheel.js';
import {mesh,cylinder,pipe,consolidate} from '../geometry.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {paintedSteelShades} from './military-tank-palette.js';
const group=(parent,name,pos=[0,0,0])=>{const g=new T.Group();g.name=name;g.position.fromArray(pos);parent.add(g);return g;};
const box=(parent,size,mat,pos=[0,0,0],radius=.025,rot=[0,0,0])=>mesh(parent,radius<.02?new T.BoxGeometry(...size):new RoundedBoxGeometry(...size,1,Math.min(radius,...size.map(v=>v*.45))),mat,pos,rot);
const merge=g=>{for(const c of [...g.children])if(c.isGroup)merge(c);consolidate(g);};
const finish=g=>g.traverse(o=>{if(!o.isMesh||o.geometry.attributes.color)return;const a=o.geometry.attributes;o.geometry.setAttribute('color',new T.BufferAttribute(paintedSteelShades(a.position.array,a.normal.array),3));o.material.vertexColors=true;});
// Six-wheel military carrier: cab and tyres share the licensed fleet chassis;
// the enclosed payload compartment and rear loading mechanism are independent.
export function makeMilitaryTransport(){
 const {root,palette:p,wheels,muzzles}=makeMilitarySixWheel('transport');
 const hull=group(root,'ArmouredPayloadCompartment',[0,.90,-1.15]);
 box(hull,[1.31,.09,2.05],p.dark);
 for(const side of[-1,1]){
  box(hull,[.09,.65,2.08],p.army,[side*.62,.36,0],.035);
  box(hull,[.24,.16,2.10],p.light,[side*.53,.74,0],.028,[0,0,side*.48]);
  box(hull,[.08,.11,2.12],p.dark,[side*.66,.12,0],.018);
  for(const z of[-.70,0,.70]){
   box(hull,[.014,.24,.33],p.dark,[side*.674,.48,z],.006);
   box(hull,[.017,.19,.27],p.light,[side*.685,.48,z],.009);
   box(hull,[.021,.035,.18],p.black,[side*.699,.51,z],.003);
  }
  box(hull,[.018,.12,.27],p.teal,[side*.704,.28,.63],.009);
  pipe(hull,[[side*.70,.19,.76],[side*.70,.19,.48]],.018,p.steel);
 }
 box(hull,[1.07,.10,2.13],p.army,[0,.85,0],.035);
 box(hull,[1.25,.70,.09],p.army,[0,.36,1.02],.03);
 box(hull,[1.02,.16,.034],p.dark,[0,.38,1.076],.015);
 for(const x of[-.35,0,.35])box(hull,[.022,.12,.018],p.steel,[x,.38,1.099],.005);
 box(hull,[.31,.05,.018],p.edge,[0,.68,1.085],.006);
 const roof=group(hull,'PayloadRoofHatches');
 for(const z of[-.48,.34]){
  box(roof,[.81,.032,.59],p.dark,[0,.915,z],.018);
  box(roof,[.74,.036,.52],p.light,[0,.944,z],.022);
  for(const x of[-.28,.28])cylinder(roof,.022,.13,p.steel,[x,.970,z+.18],'x',.022,10);
  pipe(roof,[[-.12,.972,z],[0,.996,z],[.12,.972,z]],.015,p.steel);
 }
 const frame=group(hull,'RearLoadingPortal',[0,.02,-1.04]);
 for(const s of[-1,1])box(frame,[.105,.76,.13],p.dark,[s*.585,.39,0],.018);
 box(frame,[1.26,.13,.15],p.dark,[0,.80,0],.02);
 const ramp=group(frame,'TransportRearRamp',[0,.06,-.035]);
 box(ramp,[1.04,.69,.08],p.army,[0,.36,0],.025);
 for(const s of[-1,1])box(ramp,[.065,.59,.025],p.light,[s*.44,.36,-.056],.01);
 for(const y of[.13,.28,.43,.58])box(ramp,[.85,.033,.024],p.steel,[0,y,-.059],.005);
 cylinder(ramp,.041,1.11,p.steel,[0,0,0],'x',.041,16);
 for(const s of[-1,1]){
  box(frame,[.11,.15,.05],p.red,[s*.69,.19,-.10],.018);
  cylinder(frame,.045,.46,p.steel,[s*.61,.40,-.05]);
 }
 const model={root,palette:p,wheels,muzzles,
  update(t,moving,recoil=0,state={}){for(const wheel of wheels)if(moving)wheel.rotation.x=t*4.5;ramp.rotation.x=state.unloading?-1.12:0;},
  addTransportRefit(level){
   const kit=group(hull,`Mk${level}_TransportProtection`);kit.userData.upgradeComponent=true;
   for(const s of[-1,1])for(const z of[-.65,.02,.69]){
    box(kit,[.06,.28,.48],p.dark,[s*.728,.40,z],.02);
    box(kit,[.038,.22,.42],p.light,[s*.777,.42,z],.022);
   }
   if(level===3){
    const sensor=group(kit,'TransportSurveillanceOptics',[0,1.03,.73]);
    cylinder(sensor,.13,.08,p.dark);box(sensor,[.22,.14,.23],p.army,[0,.11,0],.024);
    box(sensor,[.14,.08,.025],p.glass,[0,.12,.13],.01);
    pipe(kit,[[.45,.90,-.76],[.45,1.26,-.76],[.42,1.42,-.79]],.012,p.steel);
    box(kit,[.88,.075,.29],p.army,[0,.97,-.91],.025);
   }
   finish(kit);merge(kit);return model;
  },
  dispose(){const geometries=new Set(),materials=new Set(Object.values(p));root.traverse(o=>{if(o.isMesh){geometries.add(o.geometry);materials.add(o.material);}});for(const g of geometries)g.dispose();for(const m of materials)m.dispose();}
 };
 root.userData={...root.userData,artRevision:70,utilityBody:'six-wheel-armoured-carrier'};finish(hull);merge(root);return model;
}
