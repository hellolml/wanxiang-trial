import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {palette,mesh,cylinder,pipe,consolidate} from '../geometry.js';
import {escortHullGeometry,escortDeckGeometry} from './military-frigate.js';
import {ROSTER_ARMY_COLORS as army} from './army-roster-finish.js';
import {paintedSteelShades} from './military-tank-palette.js';
import {navalBlock,bridgeWing} from './military-naval-geometry.js';
const group=(parent,name,pos=[0,0,0])=>{const g=new T.Group();g.name=name;g.position.fromArray(pos);parent.add(g);return g;};
const box=(parent,size,mat,pos=[0,0,0],r=.025,rot=[0,0,0])=>mesh(parent,r<.012?new T.BoxGeometry(...size):new RoundedBoxGeometry(...size,1,Math.min(r,...size.map(v=>v*.4))),mat,pos,rot);
const merge=g=>{for(const c of [...g.children])if(c.isGroup)merge(c);consolidate(g);};
const finish=g=>g.traverse(o=>{if(!o.isMesh||o.geometry.attributes.color)return;const a=o.geometry.attributes;o.geometry.setAttribute('color',new T.BufferAttribute(paintedSteelShades(a.position.array,a.normal.array),3));o.material.vertexColors=true;});
export function makeMilitaryMissileShip(){
 const root=new T.Group(),p=palette(),muzzles=[],hatches=[],propellers=[];root.name='Wanxiang_missile_ship';
 p.army=p.teal.clone();p.army.name='neutral_army_painted_steel';p.army.color.set(army.hull);p.light.color.set(army.armour);p.dark.color.set(army.dark);p.steel.color.set(army.steel);p.edge.color.set(army.hardware);p.teal.color.set('#356f64');p.glass.color.set('#284d58');p.glass.emissiveIntensity=.05;
 for(const m of[p.army,p.light,p.dark]){m.roughness=.79;m.metalness=.18;m.clearcoat=.04;}
 const hull=group(root,'Hull');mesh(group(hull,'FlaredMissileEscortHull'),escortHullGeometry(),p.army);mesh(group(hull,'NonSlipMissileDeck'),escortDeckGeometry(),p.dark,[0,.775,0]);
 for(const s of[-1,1]){
  pipe(hull,[[s*.54,.55,-1.82],[s*.70,.55,-.93],[s*.71,.55,.35],[s*.50,.55,1.42],[s*.22,.55,1.91]],.025,p.rubber);
  pipe(hull,[[s*.50,.96,-1.78],[s*.64,.96,-.78],[s*.63,.96,.76]],.014,p.steel);
  for(const z of[-1.70,-.50,.74])cylinder(hull,.028,.19,p.steel,[s*(z< -1?.43:.63),.88,z],'y',.028,12);
  const screw=group(hull,'MissileShipScrew',[s*.29,.21,-1.90]);cylinder(screw,.052,.15,p.steel,[0,0,0],'z',.052,16);
  for(let i=0;i<5;i++)box(screw,[.17,.035,.025],p.edge,[0,0,-.09],.01,[0,0,i*Math.PI*2/5]);propellers.push(screw);
 }
 const bridge=group(hull,'MissileControlBridge',[0,.81,-.66]);
 mesh(bridge,navalBlock(1.09,.45,1.28,.80),p.army);
 bridgeWing(bridge,p,{width:1.35,y:.43,z:-.24,length:.67});
 box(bridge,[.83,.31,.88],p.light,[0,.57,-.06],.045);
 box(bridge,[.94,.07,.98],p.army,[0,.77,-.06],.025);
 for(const x of[-.26,0,.26])box(bridge,[.20,.10,.025],p.glass,[x,.62,.396],.012);
 for(const s of[-1,1]){
  box(bridge,[.024,.105,.56],p.glass,[s*.432,.62,-.06],.012);
  box(bridge,[.026,.25,.16],p.dark,[s*.517,.22,-.19],.016);
  for(let j=0;j<3;j++)box(bridge,[.065,.024,.10],p.steel,[s*.534,.09+j*.055,-.34],.007);
 }
 const identification=group(bridge,'FactionIdentification');box(identification,[.025,.13,.26],p.teal,[.532,.33,.19],.009);box(identification,[.24,.016,.16],p.teal,[0,.821,-.06],.008);
 const mast=group(bridge,'MissileFireControlMast',[0,.81,-.28]);cylinder(mast,.041,.61,p.dark,[0,.29,0],'y',.024,16);
 const tower=group(mast,'IntegratedMissileSensorTower');mesh(tower,navalBlock(.47,.43,.42,.55),p.army);for(const side of[-1,1])box(tower,[.025,.19,.22],p.dark,[side*.19,.20,0],.004);
 pipe(mast,[[-.19,0,0],[0,.45,0],[.19,0,0]],.022,p.steel);
 const radar=group(mast,'MissileTrackingRadar',[0,.64,0]);box(radar,[.63,.18,.075],p.army);box(radar,[.54,.12,.018],p.dark,[0,0,.048],.008);
 for(const s of[-1,1])cylinder(mast,.009,.33,p.steel,[s*.23,.22,-.13],'y',.009,10);
 const engine=group(hull,'MissileShipEngineRoom',[0,.82,-1.58]);box(engine,[.73,.065,.35],p.army);
 for(const x of[-.23,-.08,.08,.23])box(engine,[.06,.026,.22],p.dark,[x,.046,0],.008);
 for(const s of[-1,1]){cylinder(engine,.075,.22,p.dark,[s*.25,.18,-.10],'y',.062,20);cylinder(engine,.043,.015,p.black,[s*.25,.298,-.10],'y',.043,16);}
 let launcher;
 const installLauncher=count=>{
  if(launcher){launcher.traverse(o=>o.geometry?.dispose());hull.remove(launcher);}muzzles.length=0;hatches.length=0;
  launcher=group(hull,'VerticalLaunchBattery',[0,.82,1.12]);
  box(launcher,[1.10,.11,.91],p.steel,[0,.01,0],.04);
  const cols=count===4?2:3,rows=count===3?1:2;
  for(let i=0;i<count;i++){
   const x=(i%cols-(cols-1)/2)*.32,z=(Math.floor(i/cols)-(rows-1)/2)*.36;
   const cell=group(launcher,'IndependentLaunchCell',[x,.08,z]);
   box(cell,[.275,.09,.285],p.dark,[0,0,0],.022);
   box(cell,[.205,.018,.22],p.black,[0,.052,0],.009);
   const hatch=group(cell,'LaunchHatch',[0,.069,-.14]);box(hatch,[.24,.028,.25],p.army,[0,0,.13],.018);
   box(hatch,[.08,.009,.09],p.edge,[0,.020,.13],.005);
   cylinder(hatch,.019,.25,p.steel,[0,0,0],'x',.019,12);hatches.push(hatch);
   muzzles.push(group(cell,'Muzzle',[0,.26,0]));
  }
  finish(launcher);merge(launcher);
 };
 installLauncher(3);
 const coaming=group(hull,'RecessedLaunchDeckCoaming');for(const side of[-1,1])mesh(coaming,navalBlock(.075,.20,1.08,.72),p.army,[side*.60,.79,1.10]);
 const model={root,palette:p,muzzles,
  update(t,moving,recoil=0){radar.rotation.y=t*.67;for(const screw of propellers)screw.rotation.z=t*(moving?12:1);for(const hatch of hatches)hatch.rotation.x=-Math.min(1,Math.max(0,recoil))*1.15;hull.rotation.z=Math.sin(t*1.7)*(moving?.008:.002);},
  addMissileShipRefit(level){installLauncher(level===2?4:6);const kit=group(bridge,`Mk${level}_MissileControlEquipment`);kit.userData={upgradeComponent:true,level};
   for(const s of[-1,1])box(kit,[.05,.23,.80],p.army,[s*.555,.28,-.04],.025);
   if(level===3){const array=group(kit,'MissilePhasedArray',[0,.88,.30]);box(array,[.39,.20,.13],p.army);box(array,[.32,.14,.018],p.dark,[0,0,.076],.008);for(const x of[-.10,0,.10])box(array,[.013,.11,.02],p.steel,[x,0,.09],.004);}
   finish(kit);merge(kit);return model;
  },
  dispose(){const gs=new Set(),ms=new Set(Object.values(p));root.traverse(o=>{if(o.isMesh)gs.add(o.geometry);});for(const g of gs)g.dispose();for(const m of ms)m.dispose();}
 };
 root.userData={unit:'missile_ship',artRevision:111,preserveArmyPalette:true,navalHull:'flared-escort-with-vertical-launch-cells'};finish(root);merge(root);return model;
}
