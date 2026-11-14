import {makeMilitarySonarBoat,makeMilitaryAmphibiousBuilder} from '../art/military-naval-specialists.js';
import {makeMilitaryCryo,makeMilitaryBaseVehicle} from '../art/military-special-vehicles.js';
import {makeMilitaryFortress} from '../art/military-fortress.js';
import {makeMilitaryVTOL} from '../art/military-vtol.js';
import {makeMilitaryAirLogistics} from '../art/military-air-logistics.js';
import {makeMilitaryHeavyAircraft} from '../art/military-heavy-aircraft.js';
import {makeMilitaryCarrier} from '../art/military-carrier.js';
import {makeMilitaryLandingCraft} from '../art/military-landing-craft.js';
import {makeMilitaryBattleship} from '../art/military-battleship.js';
import {makeMilitarySubmarine} from '../art/military-submarine.js';
import {makeMilitaryFrigate} from '../art/military-frigate.js';
import {makeMilitaryPatrol} from '../art/military-patrol.js';
import {makeMilitaryTransport} from '../art/military-transport.js';
import {makeMilitaryRepairShip} from '../art/military-repair-ship.js';
import {makeMilitaryMissileShip} from '../art/military-missile-ship.js';
import {makeMilitaryHover} from '../art/military-hover.js';
import {makeMilitaryEnergyTank} from '../art/military-energy-tank.js';
import {makeMilitaryTesla} from '../art/military-tesla.js';
import {makeMilitaryDestroyer} from '../art/military-destroyer.js';
import {makeMilitaryInterceptor} from '../art/military-interceptor.js';
import {makeMilitaryHeavyTank} from '../art/military-heavy-tank.js';
import {makeMilitaryArtillery} from '../art/military-artillery.js';
import {makeMilitaryAirDefence} from '../art/military-air-defence.js';
import {makeMilitaryRocket} from '../art/military-rocket.js';
import {makeMilitaryUtility} from '../art/military-utility.js';
import {makeMilitaryHelicopter} from '../art/military-helicopter.js';
import {makeMilitaryTank} from '../art/military-tank.js';
import {makeMilitaryFlamer} from '../art/military-flamer.js';
import {makeMilitaryMiner} from '../art/military-miner.js';
import {makeMilitarySignals} from '../art/military-signals.js';
import {addAuthoredB} from '../art/tactical-b.js';
import * as T from 'three';
import { V,mesh,box,cylinder,pipe,armour,palette,styleMilitaryPalette,consolidate,makeTank } from '../geometry.js';
import { BY_ID } from './catalog.js';
import {makeContentModel,CONTENT_MODEL_IDS} from './content-models.js';
import {makeExpandedModel} from './expanded-models.js';
import {applyUnitUpgrade,modelLevel} from './upgrade-models.js';
import {finishArmyRosterModel} from '../art/army-roster-finish.js';

function group(parent,name,p=[0,0,0]){const g=new T.Group();g.name=name;g.position.set(...p);parent.add(g);return g;}
function fin(parent,points,y,thickness,mat){const shape=new T.Shape();shape.moveTo(...points[0]);points.slice(1).forEach(p=>shape.lineTo(...p));shape.closePath();const g=new T.ExtrudeGeometry(shape,{depth:thickness,bevelEnabled:true,bevelSegments:2,steps:1,bevelSize:.025,bevelThickness:.025});g.rotateX(Math.PI/2);return mesh(parent,g,mat,[0,y,0]);}
function torus(parent,r,tube,mat,pos,rot=[0,0,0]){return mesh(parent,new T.TorusGeometry(r,tube,8,32),mat,pos,rot);}
function muzzle(parent,pos){const m=group(parent,'Muzzle',pos);return m;}
function wheels(parent,p,{tracked=true,length=3.1,width=2.45}={}){
 const rotating=[];const half=length*.37;
 for(const side of [-1,1]){
  const x=side*width*.5;
  if(tracked){
   const belt=new T.Shape();belt.moveTo(-half,.14);belt.lineTo(half,.14);belt.absarc(half,.59,.45,-Math.PI/2,Math.PI/2,false);belt.lineTo(-half,1.04);belt.absarc(-half,.59,.45,Math.PI/2,3*Math.PI/2,false);
   const h=new T.Path();h.moveTo(-half,.27);h.absarc(-half,.59,.32,-Math.PI/2,Math.PI/2,true);h.lineTo(half,.91);h.absarc(half,.59,.32,Math.PI/2,-Math.PI/2,true);h.lineTo(-half,.27);belt.holes.push(h);
   const g=new T.ExtrudeGeometry(belt,{depth:.43,bevelEnabled:false,curveSegments:12});g.rotateY(Math.PI/2);mesh(parent,g,p.black,[x-.215,0,0]);
   for(let j=0;j<18;j++)for(const y of [.17,1.01])box(parent,[.45,.055,.085],p.steel,[x,y,-half+j*half*2/17],.01);
  }
  const count=tracked?5:(width<2.3?2:3);
  for(let i=0;i<count;i++){
   const w=group(parent,`Wheel_${side}_${i}`,[x,.59,-half+i*2*half/(count-1)]);rotating.push(w);
   cylinder(w,tracked?.37:.48,.37,p.rubber,[0,0,0],'x',tracked?.37:.48,20);
   cylinder(w,tracked?.27:.32,.395,p.teal,[0,0,0],'x',tracked?.27:.32,20);
   cylinder(w,.12,.42,p.edge,[0,0,0],'x',.12,8);
   for(let j=0;j<5;j++){const a=j*Math.PI*2/5;cylinder(w,.025,.425,p.dark,[0,Math.cos(a)*.21,Math.sin(a)*.21],'x',.025,6);}
   consolidate(w);
  }
 }
 return rotating;
}
function chassis(root,p,variant){
 const body=group(root,'Chassis');const tracked=!['scout','engineer','builder','miner','antiair'].includes(variant);
 const length=variant==='artillery'?3.6:variant==='scout'?2.8:3.15;
 const ws=wheels(body,p,{tracked,length,width:variant==='scout'?2.2:2.5});
 box(body,[1.8,.3,length-.3],p.dark,[0,.54,0],.08);
 armour(body,[[.78,.88,length*.44,.2],[.9,1.08,length*.51,.25],[1.23,.9,length*.39,.23]],p.teal);
 for(const s of [-1,1]){
  const wing=armour(body,[[1.06,.3,length*.52,.14],[1.2,.32,length*.49,.14],[1.29,.25,length*.45,.12]],p.light);wing.position.x=s*1.23;
  box(body,[.25,.1,.055],p.glow,[s*.75,1.17,length*.41],.02);
  box(body,[.3,.07,.28],p.red,[s*1.2,1.32,-length*.32],.02);
  pipe(body,[[s*.55,.87,length*.49],[s*.55,.69,length*.55],[s*.78,.69,length*.55],[s*.78,.87,length*.49]],.025,p.steel);
 }
 for(const side of [-1,1]){
  for(let j=0;j<4;j++)cylinder(body,.031,.014,p.edge,[side*.8,1.255,-.7+j*.45],'y',.031,6);
  box(body,[.18,.2,.64],p.dark,[side*.98,1.12,-.56],.035);
  for(let j=0;j<4;j++)box(body,[.024,.14,.035],p.steel,[side*1.081,1.13,-.8+j*.14],.005);
 }
 for(let j=0;j<6;j++)box(body,[.68,.025,.04],p.black,[0,1.245,-length*.24-j*.07],.01);
 for(const child of [...body.children])if(child.isMesh){child.geometry.dispose();body.remove(child);}
 addAuthoredB(body,p,`${variant}_hull`);
 consolidate(body);return {body,wheels:ws};
}
function cannon(parent,p,pos=[0,0,0],length=2,width=.15){
 const g=group(parent,'RecoilCannon',pos);
 cylinder(g,width*1.6,.35,p.dark,[0,0,.1],'z');cylinder(g,width,length,p.steel,[0,0,length/2],'z');
 for(let j=0;j<3;j++)cylinder(g,width*1.45,.07,j===1?p.glass:p.edge,[0,0,.24+j*.13],'z');
 const profile=[[width*1.5,0],[width*1.45,.24],[width,.26],[width*.85,.21],[width*.85,0]].map(a=>new T.Vector2(...a));
 mesh(g,new T.LatheGeometry(profile,32),p.dark,[0,0,length-.2],[Math.PI/2,0,0]);
 cylinder(g,width*.8,.012,p.black,[0,0,length-.19],'z');const m=muzzle(g,[0,0,length+.06]);consolidate(g);return {g,m,base:g.position.z};
}
function canopy(parent,p,pos=[0,0,0],scale=[1,1,1]){const m=mesh(parent,new T.SphereGeometry(1,32,18,0,Math.PI*2,0,Math.PI/2),p.dark,pos);m.scale.set(...scale);const glass=mesh(parent,new T.SphereGeometry(.94,32,18,0,Math.PI*2,0,Math.PI/2),p.glass,[pos[0],pos[1]+.12,pos[2]+.03]);glass.scale.set(scale[0]*.87,scale[1]*1.05,scale[2]*.86);}

export function makeUnitModel(id,{battle=false,level=1}={}) {
 const model=makeBaseUnitModel(id,{battle});
 if(!model.root.userData.preserveArmyPalette)styleMilitaryPalette(model.palette,BY_ID[id]);
 return finishArmyRosterModel(applyUnitUpgrade(model,id,modelLevel(level)),BY_ID[id]);
}
function makeBaseUnitModel(id,{battle=false}={}) {
 if(!BY_ID[id])throw new Error(`Unknown unit model: ${id}`);
 if(id==='sonar_boat')return makeMilitarySonarBoat();
 if(id==='amphibious_builder')return makeMilitaryAmphibiousBuilder();
 if(id==='cryo')return makeMilitaryCryo();
 if(id==='base_vehicle')return makeMilitaryBaseVehicle();
 if(id==='bastion'||id==='mobile_fortress')return makeMilitaryFortress(id);
 if(id==='gunship'||id==='beam_gunship')return makeMilitaryVTOL(id);
 if(['bomber','recon_drone','air_transport'].includes(id))return makeMilitaryAirLogistics(id);
 if(id==='heavy_interceptor'||id==='emp_bomber')return makeMilitaryHeavyAircraft(id);
 if(id==='carrier')return makeMilitaryCarrier();
 if(id==='landing_craft')return makeMilitaryLandingCraft();
 if(id==='battleship')return makeMilitaryBattleship();
 if(id==='submarine')return makeMilitarySubmarine();
 if(id==='frigate')return makeMilitaryFrigate();
 if(id==='patrol')return makeMilitaryPatrol();
 if(id==='transport')return makeMilitaryTransport();
 if(id==='missile_ship')return makeMilitaryMissileShip();
 if(id==='repair_ship')return makeMilitaryRepairShip();
 if(id==='hover')return makeMilitaryHover();
 if(id==='tesla')return makeMilitaryTesla();
 if(id==='laser'||id==='shield_tank')return makeMilitaryEnergyTank(id);
 if(id==='destroyer')return makeMilitaryDestroyer();
 if(id==='interceptor')return makeMilitaryInterceptor();
 if(id==='heavy_tank')return makeMilitaryHeavyTank();
 if(id==='artillery')return makeMilitaryArtillery();
 if(id==='rocket')return makeMilitaryRocket();
 if(id==='antiair')return makeMilitaryAirDefence();
 if(id==='tank')return makeMilitaryTank();
 if(id==='flamer')return makeMilitaryFlamer();
 if(id==='miner'||id==='heavy_miner')return makeMilitaryMiner(id);
 if(id==='command'||id==='jammer')return makeMilitarySignals(id);
 if(id==='light_gunship')return makeMilitaryHelicopter();
 if(['scout','builder','engineer'].includes(id))return makeMilitaryUtility(id);
 if(CONTENT_MODEL_IDS.has(id))return makeContentModel(id,{group,fin,torus,muzzle,chassis,cannon,canopy,disposeModel});
 if(BY_ID[id].expanded)return makeExpandedModel(id,{group,fin,torus,muzzle,chassis,cannon,canopy,disposeModel});

 const root=new T.Group();root.name=`Wanxiang_${id}`;const p=palette(),animated=[],guns=[],muzzles=[];let body=null,rotors=[],legPivots=[];
 if(['tank','scout','artillery','antiair','flamer','engineer','builder','miner'].includes(id)){
  const c=chassis(root,p,id);animated.push(...c.wheels.map(w=>[w,'wheel']));body=c.body;
  if(id==='scout'){
   canopy(body,p,[0,1.23,.4],[.67,.48,.63]);
   for(const s of [-1,1])pipe(body,[[s*.73,1.2,.7],[s*.73,1.83,.35],[s*.73,1.75,-.65],[s*.73,1.22,-.83]],.055,p.dark);
   box(body,[1.35,.07,1.03],p.light,[0,1.8,-.12],.05);
   const turret=group(root,'ScoutSensor',[0,1.85,-.17]);cylinder(turret,.32,.1,p.dark);const gun=cannon(turret,p,[0,.12,.1],.8,.06);guns.push(gun);muzzles.push(gun.m);
   for(const s of [-1,1]){cylinder(turret,.09,.19,p.dark,[s*.2,.23,-.15],'z');cylinder(turret,.068,.01,p.glass,[s*.2,.23,-.045],'z');}
   pipe(body,[[.7,1.3,-1], [.7,2.2,-1],[.65,2.55,-1.08]],.015,p.steel);
  } else if(id==='tank'){
   const turret=group(root,'Turret',[0,1.24,-.2]);addAuthoredB(turret,p,'tank_turret');
   cylinder(turret,.25,.06,p.light,[-.2,.54,-.15]);const gun=cannon(turret,p,[0,.2,.82],1.9,.13);guns.push(gun);muzzles.push(gun.m);
  } else if(id==='artillery'){
   const pivot=group(root,'ArtilleryPlatform',[0,1.27,-.45]);cylinder(pivot,.6,.18,p.dark);
   for(const s of [-1,1]){box(pivot,[.2,.65,.82],p.light,[s*.56,.25,0],.07);pipe(pivot,[[s*.42,.04,-.55],[s*.42,.45,.9]],.07,p.steel);box(body,[.18,.24,.85],p.dark,[s*.82,.65,-1.84],.03,[-.45,0,0]);}
   const carriage=group(pivot,'ElevatingGun',[0,.45,0]);carriage.rotation.x=-.16;const gun=cannon(carriage,p,[0,0,.2],3,.18);guns.push(gun);muzzles.push(gun.m);
   box(body,[1.28,.44,.55],p.light,[0,1.36,-1.45],.06);for(let i=0;i<4;i++)cylinder(body,.095,.48,p.edge,[-.45+i*.3,1.37,-1.78],'z');
  } else if(id==='antiair'){
   const base=group(root,'Launcher',[0,1.37,-.2]);cylinder(base,.58,.13,p.dark);const pod=group(base,'MissileElevation',[0,.35,0]);pod.rotation.x=-.38;
   for(const s of [-1,1])for(const y of [-.16,.2]){
    box(pod,[.47,.31,1.28],p.light,[s*.35,y,0],.045);box(pod,[.34,.21,.045],p.black,[s*.35,y,.66],.025);
    cylinder(pod,.077,.25,p.red,[s*.35,y,.61],'z',.012,12);muzzles.push(muzzle(pod,[s*.35,y,.79]));
   }
   const radar=group(root,'RotatingRadar',[0,2.24,-.93]);box(radar,[1,.37,.09],p.teal,[0,0,0],.04);for(let j=-2;j<=2;j++)box(radar,[.012,.29,.014],p.edge,[j*.17,0,.052],.002);rotors.push([radar,'y',1.4]);cylinder(body,.035,.7,p.steel,[0,1.92,-.93]);
  } else if(id==='flamer'){
   const turret=group(root,'FlameMount',[0,1.3,.17]);armour(turret,[[0,.66,.67,.2],[.38,.51,.51,.2]],p.teal);
   for(const s of [-1,1]){cylinder(body,.25,.75,p.red,[s*.57,1.59,-.69],'z');for(const z of [-.95,-.45])torus(body,.255,.035,p.dark,[s*.57,1.59,z]);pipe(turret,[[s*.55,.1,-.5],[s*.65,.4,-.32],[s*.4,.37,.44]],.05,p.edge);}
   const gun=cannon(turret,p,[0,.18,.4],.86,.21);guns.push(gun);muzzles.push(gun.m);box(body,[1.95,.4,.14],p.light,[0,.67,1.69],.04,[-.28,0,0]);
  } else if(id==='builder'){
   // A truck-mounted crane and open tool bed distinguish construction from repair.
   box(body,[1.38,.72,.86],p.light,[0,1.52,.64],.09);
   box(body,[1.13,.36,.06],p.glass,[0,1.65,1.09],.035);
   for(const s of [-1,1]){box(body,[.055,.33,.5],p.glass,[s*.704,1.65,.66],.025);box(body,[.2,.28,1.33],p.edge,[s*.89,1.41,-.62],.035);}
   box(body,[1.7,.12,1.42],p.dark,[0,1.24,-.65],.03);
   const crane=group(root,'ConstructionCrane',[0,1.43,-.6]);
   cylinder(crane,.4,.22,p.dark);cylinder(crane,.31,.25,p.edge,[0,.15,0]);
   box(crane,[.3,1.16,.31],p.teal,[0,.72,0],.055,[.14,0,0]);
   cylinder(crane,.18,.42,p.steel,[0,1.26,.08],'x');
   box(crane,[.27,.28,1.5],p.edge,[0,1.32,.67],.045,[-.15,0,0]);
   box(crane,[.17,.16,.88],p.steel,[0,1.46,1.35],.025,[-.15,0,0]);
   pipe(crane,[[.2,.3,-.2],[.2,1.23,-.12],[.2,1.43,1.54]],.037,p.dark);
   cylinder(crane,.024,.48,p.black,[0,1.18,1.81]);
   const tool=group(crane,'ConstructionTool',[0,.91,1.81]);
   box(tool,[.37,.2,.3],p.dark);for(const s of [-1,1])box(tool,[.08,.35,.12],p.edge,[s*.15,-.2,0],.016,[0,0,s*.18]);
   cylinder(tool,.07,.15,p.glow,[0,-.17,.17],'z');muzzles.push(muzzle(tool,[0,-.17,.3]));animated.push([crane,'arm']);
   for(const s of [-1,1]){box(body,[.18,.25,.82],p.dark,[s*1.15,.78,-.85],.025);box(body,[.42,.14,.38],p.steel,[s*1.34,.55,-1.15],.03);}
   box(body,[.63,.42,.61],p.teal,[-.48,1.52,-1.08],.05);cylinder(body,.17,.6,p.steel,[.54,1.53,-1.06],'z');
  } else if(id==='engineer'){
   canopy(body,p,[0,1.22,.55],[.64,.48,.57]);box(body,[1.3,.34,.77],p.light,[0,1.39,-.56],.05);
   const arm=group(root,'RepairArm',[.24,1.7,-.45]);cylinder(arm,.21,.3,p.dark,[0,0,0],'x');box(arm,[.24,.9,.24],p.teal,[0,.37,.1],.05,[-.35,0,0]);
   cylinder(arm,.16,.31,p.edge,[0,.78,.27],'x');box(arm,[.2,.2,.85],p.light,[0,.79,.62],.04);cylinder(arm,.095,.33,p.steel,[0,.73,1.13],'z');muzzles.push(muzzle(arm,[0,.73,1.35]));animated.push([arm,'arm']);
   for(const s of [-1,1])box(body,[.22,.31,.63],p.dark,[s*1.01,1.14,-.44],.035);
   cylinder(body,.33,.2,p.edge,[-.52,1.7,-.69],'x');torus(body,.25,.07,p.dark,[-.65,1.7,-.69],[0,Math.PI/2,0]);
  } else if(id==='miner'){
   canopy(body,p,[0,1.23,.6],[.64,.48,.53]);
   box(body,[1.62,.15,1.05],p.dark,[0,1.22,-.73],.035);
   for(const s of [-1,1])box(body,[.12,.49,1.13],p.light,[s*.8,1.4,-.75],.035);box(body,[1.6,.5,.12],p.light,[0,1.4,-1.29],.035);
   for(let j=0;j<7;j++){const a=j*2.39;const gem=mesh(body,new T.OctahedronGeometry(.2,0),p.glass,[Math.sin(a)*.47,1.48+(j%3)*.09,-.7+Math.cos(a)*.32]);gem.scale.y=1.65;}
   const drill=group(root,'MiningDrill',[0,.88,1.92]);mesh(drill,new T.ConeGeometry(.29,.68,20),p.steel,[0,0,0],[Math.PI/2,0,0]);for(let j=0;j<4;j++)torus(drill,.07+j*.052,.025,p.edge,[0,0,.28-j*.16]);animated.push([drill,'drill']);muzzles.push(muzzle(drill,[0,0,.38]));
   for(const s of [-1,1])pipe(body,[[s*.46,.92,1.3],[s*.36,.87,1.83]],.065,p.dark);
  }
 } else if(BY_ID[id].category==='air') {
  body=group(root,'Aircraft');
  armour(body,[[.2,.26,1.54,.22],[.4,.59,1.66,.35],[.75,.41,1.12,.3],[.82,.19,.66,.17]],p.teal);
  canopy(body,p,[0,.65,.53],[.33,.35,.64]);
  const bomber=id==='bomber',gunship=id==='gunship';
  if(!gunship){
   for(const s of [-1,1]){
    const w=group(body,'SweptWing');w.scale.x=s;
    fin(w,[[.32,-.6],[bomber?2.35:2.12,.1],[bomber?2.5:2.05,.9],[.43,.43]],.47,.1,p.light);
    fin(w,[[.15,-.97],[.93,-1.24],[1.03,-1.62],[.15,-1.35]],.61,.075,p.teal);
    box(w,[.1,.55,.6],p.light,[.31,.87,-1.25],.025,[.14,0,-.35]);
    cylinder(body,.23,1.31,p.dark,[s*.78,.41,-.39],'z');torus(body,.2,.045,p.edge,[s*.78,.41,-1.07]);cylinder(body,.14,.013,p.glow,[s*.78,.41,-1.09],'z');
    if(bomber){for(let j=0;j<3;j++){cylinder(body,.12,.65,p.dark,[s*(1.07+j*.28),.32,.12],'z');mesh(body,new T.ConeGeometry(.12,.21,12),p.red,[s*(1.07+j*.28),.32,.55],[Math.PI/2,0,0]);}muzzles.push(muzzle(body,[s*.78,.05,.12]));}
    else {const gun=cannon(body,p,[s*.48,.26,.94],.64,.055);guns.push(gun);muzzles.push(gun.m);}
   }
  }else{
   for(const s of [-1,1]){
    box(body,[1.36,.14,.49],p.light,[s*.89,.43,-.12],.05);
    torus(body,.56,.12,p.teal,[s*1.49,.47,-.11],[Math.PI/2,0,0]);torus(body,.56,.025,p.edge,[s*1.49,.585,-.11],[Math.PI/2,0,0]);
    const fan=group(body,'DuctedRotor',[s*1.49,.46,-.11]);cylinder(fan,.09,.09,p.edge);for(let j=0;j<5;j++){const g=group(fan,'Blade');g.rotation.y=j*Math.PI*2/5;box(g,[.18,.025,.48],p.dark,[0,0,.27],.01,[0,.26,0]);}rotors.push([fan,'y',18]);
    pipe(body,[[s*.53,.2,-.6],[s*.71,-.05,-.56],[s*.71,-.05,.65]],.045,p.dark);
    const gun=cannon(body,p,[s*.45,.17,.56],.98,.09);guns.push(gun);muzzles.push(gun.m);
   }
   fin(body,[[-.16,-.9],[-1,-1.23],[-.83,-1.61],[.83,-1.61],[1,-1.23],[.16,-.9]],.52,.07,p.light);
  }
  root.position.y=1.15;
 } else {
  const big=id==='bastion',n=big?6:4;body=group(root,'WalkingPlatform');
  cylinder(body,big?1.21:.81,.28,p.dark,[0,1.25,0],'y',big?1.1:.7,12);
  armour(body,[[1.3,big?1.22:.8,big?1.1:.74,.24],[1.67,big?1.03:.64,big?.9:.63,.24]],p.teal);
  for(let i=0;i<n;i++){
   const a=(i/n)*Math.PI*2+Math.PI/n;
   const leg=group(root,`Leg_${i}`,[Math.sin(a)*.65,1.25,Math.cos(a)*.65]);leg.rotation.y=a;
   cylinder(leg,.17,.3,p.edge,[0,0,0],'x');for(const side of [-1,1]){cylinder(leg,.092,.02,p.dark,[side*.165,0,0],'x',.092,8);cylinder(leg,.045,.025,p.steel,[side*.18,0,0],'x',.045,6);}box(leg,[.26,.29,.74],p.light,[0,-.16,.37],.07,[-.45,0,0]);
   cylinder(leg,.16,.31,p.dark,[0,-.34,.68],'x');box(leg,[.2,.65,.23],p.teal,[0,-.66,.79],.035,[-.27,0,0]);box(leg,[.43,.15,.54],p.dark,[0,-1.05,.89],.04);
   box(leg,[.28,.26,.15],p.light,[0,-.59,.94],.035,[-.27,0,0]);for(const side of [-1,1])box(leg,[.085,.055,.4],p.edge,[side*.145,-.96,.94],.012);
   pipe(leg,[[.13,-.17,.27],[.13,-.5,.72],[.13,-.88,.92]],.022,p.edge);legPivots.push({g:leg,phase:i%2*Math.PI});
  }
  if(big){
   for(let i=0;i<8;i++){const a=i*Math.PI/4;const plate=group(body,'HullPlate',[Math.sin(a)*1.02,1.46,Math.cos(a)*.94]);plate.rotation.y=a;box(plate,[.41,.18,.09],p.light,[0,0,0],.035);for(const x of [-.14,.14])cylinder(plate,.026,.014,p.edge,[x,0,.053],'z',.026,6);}
   for(const x of [-.25,.25]){cylinder(body,.092,.11,p.dark,[x,1.5,1.1],'z');cylinder(body,.061,.015,p.glow,[x,1.5,1.163],'z');}
   const dome=mesh(body,new T.SphereGeometry(.55,24,12,0,Math.PI*2,0,Math.PI/2),p.glass,[0,1.75,0]);cylinder(body,.63,.12,p.edge,[0,1.73,0]);
   for(const s of [-1,1]){const turret=group(root,'BastionTurret',[s*.81,1.67,.21]);cylinder(turret,.35,.16,p.dark);box(turret,[.55,.33,.65],p.light,[0,.18,0],.08);const gun=cannon(turret,p,[0,.18,.24],1.57,.14);guns.push(gun);muzzles.push(gun.m);}
   for(let j=0;j<5;j++)box(body,[1.1,.2,.06],p.light,[0,1.65,-.65-j*.09],.025);
  }else{
   cylinder(body,.4,.23,p.edge,[0,1.8,0]);cylinder(body,.23,.66,p.glass,[0,2.1,0]);
   for(let j=0;j<4;j++)torus(body,.38-j*.035,.065,p.dark,[0,1.87+j*.17,0],[Math.PI/2,0,0]);
   for(const s of [-1,1]){pipe(body,[[s*.45,1.65,0],[s*.61,2.15,0],[s*.4,2.64,0]],.065,p.edge);mesh(body,new T.OctahedronGeometry(.16),p.glow,[s*.38,2.67,0]);muzzles.push(muzzle(body,[s*.38,2.7,0]));}
  }
 }
 // Static surfaces share draws; wheels, arms, rotors, guns and legs stay articulated.
 const recurse=g=>{for(const c of [...g.children])if(c.isGroup)recurse(c);consolidate(g);};recurse(root);
 root.userData={type:'wanxiang-roster',unit:id,version:'0.2.0'};
 return {root,palette:p,muzzles,...(id==='tank'?{turret:root.getObjectByName('Turret'),barrel:guns[0].g}:{}),update(t,moving,recoil=0){
  root.position.y=BY_ID[id].category==='air'?1.15+Math.sin(t*2)*.06:(moving?Math.sin(t*7)*.012:0);
  for(const [g,kind]of animated){if(kind==='wheel'&&moving)g.rotation.x=t*3;if(kind==='arm')g.rotation.x=moving?Math.sin(t*2)*.17:0;if(kind==='drill'&&moving)g.rotation.z=t*9;}
  for(const [g,axis,speed]of rotors)g.rotation[axis]=t*speed;
  for(const l of legPivots){l.g.rotation.x=moving?Math.sin(t*5+l.phase)*.16:0;}
  for(const gun of guns)gun.g.position.z=gun.base-recoil*(id==='tank'?.18:.17);
 },dispose(){disposeModel(root);}};
}
export function disposeModel(root){const gs=new Set(),ms=new Set();root.traverse(o=>{if(o.isMesh){gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])ms.add(m);}});for(const g of gs)g.dispose();for(const m of ms)m.dispose();}
