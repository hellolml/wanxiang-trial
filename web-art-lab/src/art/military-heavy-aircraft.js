import * as T from 'three';
import {mesh,cylinder,pipe,palette,consolidate,currentGeometryDetail} from '../geometry.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {aircraftLoft,aircraftWing} from './military-interceptor.js';
import {addAircraftSurfaceDetail,addCompressorFace,finishAircraftSurface,mergeAircraftSurface} from './military-airframe-detail.js';
import {ROSTER_ARMY_COLORS as army} from './army-roster-finish.js';
import {addOpenJetExhaust} from './military-jet-exhaust.js';
const node=(parent,name,pos=[0,0,0])=>{const g=new T.Group();g.name=name;g.position.set(...pos);parent.add(g);return g;};
const plate=(g,size,mat,pos,rotation=[0,0,0])=>mesh(g,new RoundedBoxGeometry(...size,1,Math.min(.025,...size.map(v=>v*.2))),mat,pos,rotation);
function annulus(g,material,r,thickness,length,pos,axis='z'){
 const points=[[r-thickness,0],[r,0],[r,length],[r-thickness,length],[r-thickness,0]].map(v=>new T.Vector2(...v));
 return mesh(g,new T.LatheGeometry(points,currentGeometryDetail()==='tactical'?16:32),material,pos,axis==='z'?[Math.PI/2,0,0]:[0,0,0]);
}
export function makeMilitaryHeavyAircraft(id){
 const emp=id==='emp_bomber',root=new T.Group(),p=palette(),muzzles=[],guns=[],coils=[],flaps=[];
 root.name=`Wanxiang_${id}`;const body=node(root,'Aircraft');
 p.army=p.teal.clone();p.army.color.set(army.hull);p.ceramic.color.set(army.armour);p.light.color.set('#64795f');p.dark.color.set(army.dark);p.steel.color.set(army.steel);p.edge.color.set(army.hardware);p.rubber.color.set(army.rubber);
 for(const m of[p.army,p.light,p.ceramic]){m.roughness=.79;m.metalness=.18;m.clearcoat=.1;}
 p.glass.color.set(emp?'#4976a7':'#203c49');p.glass.emissive.set(emp?'#123462':'#08141b');p.glass.emissiveIntensity=emp?.25:.12;
 const shape=emp?[[-1.96,0,0,.47],[-1.50,.55,.19,.50],[-.65,.80,.24,.51],[.10,.73,.27,.53],[.84,.48,.23,.51],[1.54,.19,.11,.45],[1.97,0,0,.40]]:[[-1.91,0,0,.45],[-1.54,.50,.25,.48],[-.68,.70,.31,.51],[.14,.64,.34,.53],[.93,.43,.27,.51],[1.59,.20,.15,.45],[2.05,0,0,.40]];
 aircraftLoft(shape,p.army,node(body,'HeavySculptedFuselage'),'LoftShell');
 const shell=mesh(body,new T.SphereGeometry(1,24,16),p.dark,[0,.80,.62]);shell.scale.set(emp?.36:.32,.24,emp?.67:.62);
 const glass=mesh(body,new T.SphereGeometry(1,24,16),p.glass,[0,.825,.64]);glass.scale.set(emp?.32:.28,.22,emp?.62:.57);
 pipe(body,Array.from({length:9},(_,i)=>{const a=i*Math.PI/8;return [Math.cos(a)*(emp?.33:.29),.83+Math.sin(a)*.224,.36];}),.017,p.light);
 const identification=node(body,'FactionIdentification');
 const wingPoints=emp?[[.54,.58],[2.78,-.42],[2.70,-1.23],[.73,-1.39]]:[[.43,.67],[2.43,-.48],[2.30,-1.26],[.56,-.72]];
 for(const side of[-1,1]){
  plate(identification,[.085,.018,.30],p.teal,[side*1.65,.600,-.67]);
  const reflected=points=>points.map(([x,z])=>[side*x,z]);
  aircraftWing(body,reflected(wingPoints),.55,p.army,'HeavySweptWing');
  aircraftWing(body,reflected(emp?[[.99,.07],[2.39,-.59],[2.33,-.91],[1.04,-.88]]:[[.95,.12],[2.16,-.56],[2.04,-.93],[.85,-.51]]),.575,p.ceramic,'WingCompositePanel');
  aircraftWing(body,reflected([[.48,-1.20],[1.18,-1.54],[1.11,-1.89],[.29,-1.63]]),.67,p.light,'HeavyTailplane');
  const rudder=aircraftWing(body,[[0,-1.13],[.40,-1.45],[.42,-1.84],[0,-1.72 ]].map(([x,z])=>[side*x,z]),0,p.army,'ArmouredTailFin');rudder.rotation.z=side*Math.PI/2;rudder.position.set(side*.45,.66,0);
  plate(body,[.055,.025,.22],side<0?p.red:p.glass,[side*(emp?2.70:2.31),.58,-.87]);
  const engine=node(body,'HeavyEngineNacelle',[side*.79,.43,-.92]);
  aircraftLoft([[-.75,.255,.255,0],[.39,.31,.28,0],[.62,.25,.22,0]],p.army,engine,'TaperedEngineHousing');
  // Recessed forward intake and an actual open exhaust lip.
  cylinder(engine,.206,.014,p.black,[0,0,.636],'z',.206,24);annulus(engine,p.steel,.25,.043,.09,[0,0,.59]);addCompressorFace(engine,p,[0,0,.646],.166);
  addOpenJetExhaust(engine,p,[0,0,-.82],.256);
  for(const z of[-.52,-.29,-.06])plate(engine,[.28,.02,.06],p.dark,[0,.263,z]);
  plate(body,[.18,.08,.40],p.dark,[side*.70,.35,.15]);
  if(!emp){
   const gun=node(body,'HeavyAirRecoilCannon',[side*.49,.30,.86]);plate(gun,[.20,.17,.35],p.dark,[0,0,.07]);cylinder(gun,.067,.53,p.steel,[0,0,.39],'z',.067,24);annulus(gun,p.dark,.093,.035,.085,[0,0,.64]);muzzles.push(node(gun,'Muzzle',[0,0,.743]));guns.push({g:gun,z:gun.position.z});
   plate(body,[.32,.17,.51],p.ceramic,[side*.57,.88,-.21],[-.10,0,side*.14]);
  }
 }
 const addCoil=(parent,pos,r)=>{
  const g=node(parent,'VentralEMPInductor',pos);cylinder(g,r,.13,p.dark,[0,0,0],'y',r,32);
  annulus(g,p.glass,r*.80,.045,.035,[0,-.083,0],'y');
  for(let j=0;j<8;j++){const a=j*Math.PI/4;plate(g,[.075,.20,.19],p.steel,[Math.sin(a)*r*.87,-.05,Math.cos(a)*r*.87],[0,a,0]);}
  cylinder(g,r*.45,.10,p.glass,[0,-.10,0],'y',r*.45,24);coils.push(g);return g;
 };
 if(emp){
  const bay=node(body,'ArmouredPulseBay',[0,.22,-.11]);plate(bay,[.96,.18,1.43],p.dark,[0,0,0]);
  addCoil(bay,[0,-.11,-.21],.44);muzzles.push(node(bay,'Muzzle',[0,-.30,-.21]));
  for(const side of[-1,1]){const flap=node(bay,'PulseBayCover',[side*.48,-.04,0]);plate(flap,[.19,.11,1.35],p.ceramic,[side*.08,0,0]);flaps.push({g:flap,side});}
 }else{
  const shield=node(body,'DorsalShieldGenerator',[0,.79,-.51]);cylinder(shield,.29,.13,p.dark);cylinder(shield,.21,.12,p.glass,[0,.09,0],'y',.21,24);
  for(const side of[-1,1])plate(shield,[.09,.19,.35],p.ceramic,[side*.25,.09,0]);
 }
 let refitted=0;
 const refit=level=>{
  if(refitted===level)return model;refitted=level;const kit=node(body,`HeavyAirMk${level}Refit`);
  if(emp){
   for(const side of[-1,1]){plate(kit,[.24,.16,.59],p.dark,[side*.56,.40,-.50]);cylinder(kit,.085,.53,p.glass,[side*.56,.41,-.49],'z',.085,20);}
   if(level===3){addCoil(kit,[0,.16,.77],.29);muzzles.push(node(kit,'Muzzle',[0,-.02,.77]));for(let j=0;j<4;j++)plate(kit,[.41,.12,.035],p.dark,[0,.78,-.91+j*.11]);}
  }else{
   for(const side of[-1,1]){const pod=node(kit,'ProtectedShieldCell',[side*.65,.83,-.55]);cylinder(pod,.13,.35,p.glass);for(const y of[-.20,.20])cylinder(pod,.16,.06,p.dark,[0,y,0],'y',.16,24);plate(pod,[.10,.34,.30],p.ceramic,[side*.16,0,0]);}
   if(level===3){for(const side of[-1,1]){aircraftWing(kit,[[side*.53,-.16],[side*1.03,-.33],[side*.96,-.57],[side*.54,-.48]],.86,p.light,'ShieldEmitterFairing');plate(kit,[.37,.075,.40],p.ceramic,[side*.45,.84,-.84]);}}
  }
  finishAircraftSurface(kit);mergeAircraftSurface(kit);return model;
 };
 addAircraftSurfaceDetail(body,p,{id,sections:shape,wingY:.55,flaperons:emp?[[1.05,-1.20],[2.63,-1.10],[2.59,-1.19],[1.07,-1.30]]:[[1.02,-.76],[2.23,-1.12],[2.18,-1.20],[1.02,-.83]],cockpit:{x:0,y:.825,z:.64,rx:emp?.32:.28,ry:.22,rz:emp?.62:.57}});
 finishAircraftSurface(body);mergeAircraftSurface(body);
 root.position.y=1.15;root.userData={unit:id,artRevision:106,preserveArmyPalette:true,airframeStyle:emp?'olive-pulse-bomber':'olive-armoured-shield-interceptor'};
 const model={root,palette:p,muzzles,update(t,moving,recoil=0){root.position.y=1.15+Math.sin(t*2)*.04;for(const c of guns)c.g.position.z=c.z-recoil*.08;for(const f of flaps)f.g.rotation.z=f.side*recoil*.4;},dispose(){const gs=new Set(),ms=new Set(Object.values(p));root.traverse(o=>{if(o.isMesh){gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])ms.add(m);}});gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());}};
 if(emp)model.addEmpBomberRefit=refit;else model.addHeavyInterceptorRefit=refit;return model;
}
