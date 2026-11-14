import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {palette,mesh,cylinder,pipe,consolidate} from '../geometry.js';
import {escortHullGeometry,escortDeckGeometry} from './military-frigate.js';
import {ROSTER_ARMY_COLORS as army} from './army-roster-finish.js';
import {paintedSteelShades} from './military-tank-palette.js';
import {navalBlock,bridgeWing} from './military-naval-geometry.js';
const group=(p,name,pos=[0,0,0])=>{const g=new T.Group();g.name=name;g.position.fromArray(pos);p.add(g);return g;};
const box=(p,size,mat,pos=[0,0,0],r=.025,rot=[0,0,0])=>mesh(p,new RoundedBoxGeometry(...size,1,Math.min(r,...size.map(v=>v*.4))),mat,pos,rot);
const merge=g=>{for(const c of [...g.children])if(c.isGroup)merge(c);consolidate(g);};
const finish=g=>g.traverse(o=>{if(!o.isMesh||o.geometry.attributes.color)return;const a=o.geometry.attributes;o.geometry.setAttribute('color',new T.BufferAttribute(paintedSteelShades(a.position.array,a.normal.array),3));o.material.vertexColors=true;});
export function makeMilitaryBattleship(){
 const root=new T.Group(),p=palette(),muzzles=[],turrets=[],guns=[],screws=[];root.name='Wanxiang_battleship';
 p.army=p.teal.clone();p.army.name='neutral_army_painted_steel';p.army.color.set(army.hull);p.light.color.set(army.armour);p.dark.color.set(army.dark);p.steel.color.set(army.steel);p.edge.color.set(army.hardware);p.teal.color.set('#356f64');p.glass.color.set('#284d58');p.glass.emissiveIntensity=.05;
 for(const m of[p.army,p.light,p.dark]){m.roughness=.79;m.metalness=.18;m.clearcoat=.04;}
 const hull=group(root,'Hull');mesh(group(hull,'FlaredHeavyHull'),escortHullGeometry().scale(1.23,1,1.34),p.army);mesh(group(hull,'NonSlipHeavyDeck'),escortDeckGeometry().scale(1.23,1,1.34),p.dark,[0,.775,0]);
 for(const s of[-1,1]){
  pipe(hull,[[s*.66,.54,-2.43],[s*.86,.54,-1.2],[s*.87,.54,.45],[s*.61,.54,1.9],[s*.26,.54,2.56]],.033,p.rubber);
  pipe(hull,[[s*.62,1.0,-2.38],[s*.81,1.0,-1.0],[s*.79,1.0,.9],[s*.55,1.0,1.85]],.017,p.steel);
  for(const z of[-2.24,-1.4,-.45,.52,1.5])cylinder(hull,.025,.20,p.steel,[s*(z>1?.63:.81),.89,z],'y',.025,12);
  const screw=group(hull,'BattleshipScrew',[s*.38,.20,-2.54]);cylinder(screw,.055,.19,p.steel,[0,0,0],'z',.055,16);for(let i=0;i<5;i++)box(screw,[.21,.035,.027],p.edge,[0,0,-.10],.007,[0,0,i*Math.PI*2/5]);screws.push(screw);
  const boat=group(hull,'Lifeboat',[s*.70,1.02,-1.35]);box(boat,[.22,.15,.70],p.light,[0,0,0],.055);box(boat,[.14,.055,.48],p.dark,[0,.09,0],.02);pipe(boat,[[s*.10,-.04,-.24],[s*.10,.2,-.24],[0,.2,-.24]],.014,p.steel);
  for(const z of[-2.12,2.12]){const cleat=group(hull,'MooringCleat',[s*.28,.82,z]);for(const dx of[-.055,.055])cylinder(cleat,.033,.075,p.steel,[dx,0,0],'y',.033,12);box(cleat,[.18,.027,.07],p.steel,[0,.056,0],.008);}
 }
 const citadel=group(hull,'SuperfiringArmouredCitadel');mesh(citadel,navalBlock(.95,.28,1.09,.78),p.army,[0,.78,.30]);
 const armour=group(hull,'HeavyWaterlineArmour');for(const side of[-1,1]){mesh(armour,navalBlock(.10,.24,2.95,.84),p.army,[side*.85,.45,-.25]);for(const z of[-1.38,-.78,-.18,.42,.99])box(armour,[.024,.023,.42],p.steel,[side*.903,.69,z],.004);}
 const bridge=group(hull,'ArmouredCommandBridge',[0,.82,-1.64]);mesh(bridge,navalBlock(1.14,.53,1.0,.80),p.army);box(bridge,[.88,.34,.69],p.light,[0,.69,-.04],.04);box(bridge,[1.0,.075,.79],p.army,[0,.90,-.04],.025);
 bridgeWing(bridge,p,{width:1.40,y:.49,z:-.02,length:.70});
 for(const x of[-.28,0,.28])box(bridge,[.21,.105,.022],p.glass,[x,.73,.316],.01);
 for(const s of[-1,1]){box(bridge,[.022,.11,.40],p.glass,[s*.452,.73,-.04],.01);box(bridge,[.025,.29,.16],p.dark,[s*.55,.24,-.12],.01);for(let i=0;i<5;i++)box(bridge,[.062,.022,.06],p.steel,[s*.56,.15+i*.054,-.32],.005);box(group(bridge,'FactionIdentification'),[.025,.16,.27],p.teal,[s*.552,.35,.22],.008);}
 const mast=group(bridge,'HeavyFireControlMast',[0,.94,-.10]);cylinder(mast,.055,.68,p.dark,[0,.32,0],'y',.035,16);pipe(mast,[[-.27,0,0],[0,.57,0],[.27,0,0]],.025,p.steel);
 const radar=group(mast,'HeavyTrackingRadar',[0,.71,0]);box(radar,[.72,.20,.075],p.army);box(radar,[.62,.14,.018],p.dark,[0,0,.05],.008);for(const x of[-.24,-.08,.08,.24])box(radar,[.009,.105,.02],p.steel,[x,0,.064],.003);
 for(const s of[-1,1]){cylinder(mast,.009,.40,p.steel,[s*.30,.24,-.14],'y',.009,10);box(mast,[.038,.04,.036],s>0?p.red:p.glow,[s*.30,.10,0],.007);}
 const engine=group(hull,'VentilatedEngineHouse',[0,.82,-2.30]);box(engine,[.72,.16,.31],p.army,[0,.08,0],.025);for(const x of[-.24,-.08,.08,.24])box(engine,[.055,.018,.19],p.dark,[x,.17,0],.006);
 const funnel=group(hull,'ArmouredFunnel',[0,.83,-2.30]);box(funnel,[.53,.62,.36],p.army,[0,.30,0],.035);box(funnel,[.57,.065,.39],p.dark,[0,.64,0],.02);for(const s of[-1,1])for(let i=0;i<5;i++)box(funnel,[.025,.04,.23],p.black,[s*.276,.16+i*.08,0],.006);
 const addGun=(z,y)=>{
  const mount=group(hull,'HeavyGunPedestal',[0,y-.045,z]);cylinder(mount,.36,.12,p.dark,[0,0,0],'y',.36,32);
  const turret=group(hull,'IndependentHeavyTurret',[0,y,z]);turrets.push(turret);cylinder(turret,.32,.065,p.steel,[0,0,0],'y',.32,32);mesh(turret,navalBlock(.79,.34,.80,.72),p.army,[0,.03,-.07]);box(turret,[.46,.032,.43],p.light,[0,.385,-.06],.016);
  for(const s of[-1,1]){box(turret,[.03,.17,.42],p.light,[s*.36,.19,-.07],.015);box(turret,[.08,.10,.14],p.glass,[s*.22,.28,.305],.012);}
  const recoil=group(turret,'HeavyGunRecoil',[0,.22,.24]);cylinder(recoil,.115,.30,p.dark,[0,0,.09],'z',.10,24);cylinder(recoil,.072,.96,p.steel,[0,0,.52],'z',.055,28);for(const z of[.21,.36,.82])cylinder(recoil,.095,.055,p.dark,[0,0,z],'z',.095,24);cylinder(recoil,.10,.14,p.army,[0,0,.97],'z',.10,24);cylinder(recoil,.049,.012,p.black,[0,0,1.047],'z',.049,20);muzzles.push(group(recoil,'Muzzle',[0,0,1.06]));guns.push(recoil);return turret;
 };
 addGun(1.47,.88);addGun(.30,1.13);
 const model={root,palette:p,muzzles,turret:turrets[0],
  update(t,moving,recoil=0){for(const turret of turrets.slice(1))turret.rotation.y=model.turret.rotation.y;for(const gun of guns)gun.position.z=.24-Math.min(1,Math.max(0,recoil))*.15;radar.rotation.y=t*.52;for(const screw of screws)screw.rotation.z=t*(moving?10:1);},
  addBattleshipRefit(level){const kit=group(hull,`Mk${level}_HeavyFireControlKit`);kit.userData={upgradeComponent:true,level};for(const s of[-1,1]){box(kit,[.05,.25,.85],p.army,[s*.57,1.17,-1.60],.02);box(kit,[.20,.12,.46],p.steel,[s*.57,.89,.21],.02);}const rangefinder=group(kit,'OpticalRangefinder',[0,1.80,-1.51]);box(rangefinder,[.76,.09,.11],p.dark);for(const s of[-1,1])cylinder(rangefinder,.062,.16,p.glass,[s*.39,0,0],'x',.062,20);
   if(level===3){mesh(citadel,navalBlock(.96,.70,.79,.73),p.army,[0,.78,-.68]);addGun(-.68,1.55);const array=group(kit,'HeavyPhasedArray',[0,2.02,-1.69]);box(array,[.42,.23,.13],p.army);box(array,[.34,.16,.02],p.dark,[0,0,.078],.01);}
   finish(root);merge(root);return model;
  },
  dispose(){const gs=new Set();root.traverse(o=>{if(o.isMesh)gs.add(o.geometry);});for(const g of gs)g.dispose();for(const m of new Set(Object.values(p)))m.dispose();}
 };
 hull.scale.set(1.08,1.12,1.10);root.userData={unit:'battleship',artRevision:111,preserveArmyPalette:true,navalHull:'flared-heavy-with-superfiring-guns'};finish(root);merge(root);return model;
}
