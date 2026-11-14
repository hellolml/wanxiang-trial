import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {palette,mesh,cylinder,pipe,consolidate} from '../geometry.js';
import {ROSTER_ARMY_COLORS as army} from './army-roster-finish.js';
import {paintedSteelShades} from './military-tank-palette.js';
import {navalBlock,bridgeWing} from './military-naval-geometry.js';
const group=(p,name,pos=[0,0,0])=>{const g=new T.Group();g.name=name;g.position.fromArray(pos);p.add(g);return g;};
const panel=(p,size,mat,pos=[0,0,0],r=.02,rotation=[0,0,0])=>mesh(p,new RoundedBoxGeometry(...size,1,Math.min(r,...size.map(v=>v*.4))),mat,pos,rotation);
const merge=g=>{for(const c of [...g.children])if(c.isGroup)merge(c);consolidate(g);};
const finish=g=>g.traverse(o=>{if(!o.isMesh)return;const a=o.geometry.attributes;o.geometry.setAttribute('color',new T.BufferAttribute(paintedSteelShades(a.position.array,a.normal.array),3));o.material.vertexColors=true;});
// An actual flared hull: shared bow sections narrow below the waterline, while
// the transom and flat sheer deck remain readable from the tactical camera.
function hullGeometry(){
 const contour=[[-.54,-1.95],[.54,-1.95],[.68,-1.56],[.73,-.83],[.73,.22],[.64,.96],[.44,1.64],[.20,1.98],[0,2.12],[-.20,1.98],[-.44,1.64],[-.64,.96],[-.73,.22],[-.73,-.83],[-.68,-1.56]];
 const rings=[[.06,.37,.86],[.18,.68,.95],[.37,.90,.99],[.62,1,1],[.74,1.015,1.005]],positions=[],indices=[],n=contour.length;
 for(const [y,sx,sz] of rings)for(const [x,z] of contour)positions.push(x*sx,y,z*sz);
 for(let k=0;k<rings.length-1;k++)for(let i=0;i<n;i++){const a=k*n+i,b=k*n+(i+1)%n,c=a+n,d=b+n;indices.push(a,d,b,a,c,d);}
 for(let i=1;i<n-1;i++)indices.push(0,i,i+1);
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setIndex(indices);g.computeVertexNormals();return g;
}
function deckGeometry(){
 const shape=new T.Shape();shape.moveTo(-.52,-1.91);shape.lineTo(.52,-1.91);shape.bezierCurveTo(.74,-1.60,.75,-.8,.71,.38);shape.bezierCurveTo(.65,1.28,.3,1.90,0,2.085);shape.bezierCurveTo(-.3,1.90,-.65,1.28,-.71,.38);shape.bezierCurveTo(-.75,-.8,-.74,-1.60,-.52,-1.91);shape.closePath();
 const g=new T.ExtrudeGeometry(shape,{depth:.065,bevelEnabled:true,bevelSize:.012,bevelThickness:.009,bevelSegments:1,curveSegments:8});g.rotateX(Math.PI/2);return g;
}
export {hullGeometry as escortHullGeometry,deckGeometry as escortDeckGeometry};
export function makeMilitaryFrigate(){
 const root=new T.Group(),p=palette(),muzzles=[];root.name='Wanxiang_frigate';
 p.army=p.teal.clone();p.army.color.set(army.hull);p.army.name='neutral_army_painted_steel';p.light.color.set(army.armour);p.dark.color.set(army.dark);p.steel.color.set(army.steel);p.edge.color.set(army.hardware);p.teal.color.set('#356f64');p.glass.color.set('#284d58');p.glass.emissive.set('#153541');p.glass.emissiveIntensity=.10;
 for(const mat of [p.army,p.light,p.dark]){mat.roughness=.79;mat.metalness=.18;mat.clearcoat=.04;}
 const hull=group(root,'Hull'),shell=group(hull,'FlaredEscortHull');mesh(shell,hullGeometry(),p.army);mesh(hull,deckGeometry(),p.dark,[0,.775,0]);
 // A dark waterline and separate rubbing strips do not turn the entire ship into
 // faction colour. Small identification paint lives against physical armour.
 for(const side of [-1,1]){
  pipe(hull,[[side*.55,.56,-1.80],[side*.70,.57,-.92],[side*.72,.57,.24],[side*.59,.57,1.05],[side*.27,.57,1.84]],.025,p.dark);
  for(const z of [-1.47,-.94,.88,1.38]){cylinder(hull,.029,.22,p.steel,[side*(z>1?.42:.63),.89,z],'y',.029,12);}
  pipe(hull,[[side*.51,1.0,-1.77],[side*.65,1.0,-1.15],[side*.64,1.0,.89],[side*.40,1.0,1.48]],.015,p.steel);
  for(const z of [-.83,.23])cylinder(hull,.072,.16,p.rubber,[side*.77,.59,z],'y',.072,16);
  const bollard=group(hull,'MooringBollard',[side*.30,.80,1.56]);for(const dx of [-.05,.05])cylinder(bollard,.035,.075,p.steel,[dx,0,0],'y',.035,12);panel(bollard,[.16,.025,.06],p.steel,[0,.055,0],.007);
 }
 const bridge=group(hull,'EnclosedEscortBridge',[0,.79,-.20]);
 mesh(bridge,navalBlock(1.02,.42,1.16,.78),p.army);panel(bridge,[.77,.36,.75],p.light,[0,.58,-.02],.045);panel(bridge,[.89,.075,.88],p.army,[0,.81,-.025],.022);
 bridgeWing(bridge,p,{width:1.34,y:.40,z:-.10,length:.57});
 for(const x of [-.24,0,.24])panel(bridge,[.19,.105,.018],p.glass,[x,.66,.366],.012);
 for(const side of [-1,1]){panel(bridge,[.02,.115,.44],p.glass,[side*.397,.65,-.02],.01);panel(bridge,[.023,.29,.15],p.dark,[side*.474,.23,-.17],.014);panel(bridge,[.04,.065,.12],p.steel,[side*.49,.12,-.17],.012);for(let i=0;i<4;i++)panel(bridge,[.07,.025,.04],p.steel,[side*.49,.18+i*.055,-.41],.005);}
 const mast=group(hull,'EscortRadarMast',[0,1.62,-.26]);
 const tower=group(mast,'IntegratedEscortSensorTower');mesh(tower,navalBlock(.34,.48,.38,.52),p.army);for(const side of[-1,1])panel(tower,[.025,.17,.15],p.dark,[side*.14,.21,0],.004);
 cylinder(mast,.046,.75,p.dark,[0,.37,0],'y',.025,16);pipe(mast,[[-.22,0,0],[0,.58,0],[.22,0,0]],.023,p.steel);
 const radar=group(mast,'RotatingEscortRadar',[0,.76,0]);panel(radar,[.64,.16,.07],p.army,[0,0,0],.02);panel(radar,[.56,.105,.018],p.dark,[0,0,.046],.008);for(const x of [-.21,-.07,.07,.21])panel(radar,[.008,.08,.022],p.steel,[x,0,.054],.003);
 for(const side of [-1,1]){pipe(mast,[[0,.30,0],[side*.23,.30,-.18]],.018,p.steel);cylinder(mast,.012,.39,p.steel,[side*.23,.52,-.18],'y',.012,10);panel(mast,[.025,.028,.025],side>0?p.red:p.glow,[side*.25,.33,.10],.006);}
 const funnel=group(hull,'VentilatedEscortFunnel',[0,.80,-.97]);panel(funnel,[.43,.45,.43],p.army,[0,.22,0],.035);panel(funnel,[.47,.06,.46],p.dark,[0,.46,0],.02);for(const side of [-1,1])for(let i=0;i<4;i++)panel(funnel,[.025,.035,.25],p.dark,[side*.227,.14+i*.072,0],.004);
 const turret=group(hull,'EscortDeckGun',[0,.83,1.06]);cylinder(turret,.24,.07,p.steel,[0,0,0],'y',.24,24);panel(turret,[.40,.27,.44],p.army,[0,.17,-.04],.04);
 const barrel=group(turret,'EscortGunRecoil',[0,.17,.13]);cylinder(barrel,.048,.71,p.steel,[0,0,.35],'z',.048,20);cylinder(barrel,.074,.09,p.dark,[0,0,.63],'z',.074,20);cylinder(barrel,.035,.012,p.black,[0,0,.688],'z',.035,16);
 const torpedo=group(hull,'EscortAntiSubmarineTubes');for(const side of [-1,1]){cylinder(torpedo,.083,.54,p.dark,[side*.53,.88,.41],'z',.083,20);cylinder(torpedo,.062,.012,p.black,[side*.53,.88,.69],'z',.062,16);}muzzles.push(group(torpedo,'Muzzle',[.53,.88,.71]));
 const launchers=[];for(const side of [-1,1]){const rack=group(hull,'EscortAirDefenceRack',[side*.58,.89,-.96]);rack.rotation.x=-.28;panel(rack,[.26,.08,.59],p.steel,[0,0,0],.015);for(const x of [-.065,.065]){panel(rack,[.10,.125,.49],p.army,[x,.10,0],.018);panel(rack,[.085,.085,.013],p.black,[x,.10,.252],.006);}launchers.push(rack);}muzzles.push(group(launchers[0],'Muzzle',[0,.10,.28]));
 const sonar=group(hull,'EscortSternSonar',[0,.80,-1.72]);cylinder(sonar,.13,.32,p.dark,[0,.03,0],'z',.13,20);cylinder(sonar,.096,.015,p.steel,[0,.03,-.17],'z',.096,20);pipe(sonar,[[0,.06,-.16],[0,.05,-.26],[0,-.03,-.31]],.018,p.steel);
 const marks=group(bridge,'FactionIdentification');panel(marks,[.30,.018,.18],p.teal,[0,.858,.04],.007);
 const rest=barrel.position.z;
 const model={root,palette:p,muzzles,turret,barrel,update(t,moving,recoil=0){radar.rotation.y=t*.55;barrel.position.z=rest-Math.max(0,Math.min(1,recoil))*.065;hull.rotation.z=Math.sin(t*1.7)*(moving?.009:.004);},addFrigateRefit(level){
  const kit=group(hull,`Mk${level}_EscortEquipment`);kit.userData={upgradeComponent:true,level};
  const tow=group(kit,'TowedSonarWinch',[0,.83,-1.80]);panel(tow,[.37,.12,.24],p.army,[0,0,0],.02);cylinder(tow,.095,.26,p.steel,[0,.14,0],'x',.095,20);for(const side of [-1,1])panel(tow,[.035,.21,.19],p.dark,[side*.15,.1,0],.008);
  const array=group(kit,'EscortTrackingArray',[0,1.69,.23]);panel(array,[.31,.16,.17],p.army,[0,0,0],.02);cylinder(array,.062,.018,p.glass,[0,0,.096],'z',.062,20);
  if(level===3){for(const side of [-1,1]){const rail=group(kit,'IndependentDepthChargeRail',[side*.38,.79,-1.65]);panel(rail,[.25,.045,.58],p.steel,[0,0,0],.012);for(const z of [-.18,0,.18]){cylinder(rail,.086,.19,p.dark,[0,.13,z],'x',.086,20);for(const x of [-.095,.095])cylinder(rail,.090,.012,p.army,[x,.13,z],'x',.090,16);}}panel(kit,[.61,.08,.28],p.light,[0,1.75,-.20],.02);}
  finish(kit);merge(kit);return model;
 },dispose(){const gs=new Set(),ms=new Set(Object.values(p));root.traverse(o=>{if(o.isMesh)gs.add(o.geometry);});for(const g of gs)g.dispose();for(const m of ms)m.dispose();}};
 root.userData={unit:'frigate',artRevision:111,preserveArmyPalette:true,navalHull:'flared-escort-with-sonar-and-air-defence'};finish(root);merge(root);return model;
}
