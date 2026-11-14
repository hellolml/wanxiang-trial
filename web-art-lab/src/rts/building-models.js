import {replaceBuildingCore} from '../art/tactical-b.js';
import {makePumpjack} from '../art/pumpjack.js';
import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {buildCommandArchitecture} from './tactical-architecture.js';
import {mesh,box,cylinder,pipe,palette,styleMilitaryPalette,consolidate,V} from '../geometry.js';
import {disposeModel} from '../units/models.js';
import {BUILDING_BY_ID} from './definitions.js';
import {modelLevel} from '../units/upgrade-models.js';
const specialistBuildings=new Set(['forward_command','fabricator','radar','flame_tower','tesla_tower','laser_interceptor','shield_generator','strategic_missile','strategic_interceptor']);
export function makeBuildingModel(kind,options={}){
 const level=modelLevel(typeof options==='number'?options:options.level);
 if(!BUILDING_BY_ID[kind])throw new Error(`Unknown building model: ${kind}`);
 const d=BUILDING_BY_ID[kind],root=new T.Group(),p=styleMilitaryPalette(palette(),{...d,id:kind,structure:true}),body=new T.Group(),muzzles=[],animated=[];root.name=`Wanxiang_${kind}`;body.name='Hull';root.add(body);
 if(kind==='hq'||kind==='factory'||kind==='airfield'||kind==='repair_bay'){
  // Warm mineral concrete frames carry the teal panels; they are matte masonry,
  // rather than another green metal surface under the same directional light.
  p.ceramic.color.set('#c7c1ad');p.ceramic.roughness=.79;p.ceramic.metalness=.06;p.ceramic.clearcoat=.03;
  p.edge.color.set('#c99a47');p.edge.roughness=.63;p.edge.metalness=.56;
  p.red.color.set('#c27b38');p.red.roughness=.67;p.red.metalness=.12;
 }
 let oilMechanism=null,factoryHoist=null;
 const radius=d.radius,group=(parent,pos)=>{const g=new T.Group();g.position.set(...pos);parent.add(g);return g;};
 const defenceBox=(parent,size,material,pos=[0,0,0],bevel=.025)=>mesh(parent,bevel<.02?new T.BoxGeometry(...size):new RoundedBoxGeometry(...size,1,Math.min(bevel,...size.map(v=>v*.45))),material,pos);
 const beam=(parent,a,b,w,mat)=>{const pa=V(...a),pb=V(...b),m=box(parent,[w,pa.distanceTo(pb),w],mat,pa.clone().add(pb).multiplyScalar(.5).toArray(),.025);m.quaternion.setFromUnitVectors(V(0,1,0),pb.sub(pa).normalize());return m;};
 const component=(parent,name,pos=[0,0,0],introducedAt=1)=>{const g=group(parent,pos);g.name=name;g.userData={level,introducedAt,upgradeComponent:introducedAt>1};return g;};
 const socket=(parent,pos,role='weapon')=>{const g=component(parent,role==='tool'?'Tool':'Muzzle',pos);g.userData.role=role;if(role!=='tool')muzzles.push(g);return g;};
 const induction=(parent,pos,height=.9,r=.23)=>{cylinder(parent,r,height,p.glass,[pos[0],pos[1]+height/2,pos[2]],'y',r,16);for(let n=0;n<5;n++)cylinder(parent,r+.075,.065,p.dark,[pos[0],pos[1]+.08+n*(height-.16)/4,pos[2]],'y',r+.075,16);cylinder(parent,r+.09,.07,p.edge,[pos[0],pos[1]+height,pos[2]],'y',r+.09,16);};
 const panel=(parent,pos,width=.9,height=.56)=>{box(parent,[width,height,.15],p.teal,pos,.045);for(let n=0;n<5;n++)box(parent,[width*.12,height*.78,.035],p.glass,[pos[0]+(n-2)*width*.18,pos[1],pos[2]+.094],.012);};
 const scanner=(parent,name,pos,size=.58,introducedAt=1)=>{
  const g=component(parent,name,pos,introducedAt);cylinder(g,.1,.4,p.steel,[0,-.25,0]);
  const bowl=component(g,'RadarDish');bowl.rotation.x=-.22;
  mesh(bowl,new T.LatheGeometry([[.04,0],[size*.3,.015],[size*.65,.1],[size,.28]].map(v=>new T.Vector2(...v)),24),p.light,[0,0,0],[Math.PI/2,0,0]);
  mesh(bowl,new T.TorusGeometry(size,.037,6,24),p.edge,[0,0,.28]);
  beam(bowl,[-size*.6,0,.16],[0,0,.53],.035,p.steel);beam(bowl,[size*.6,0,.16],[0,0,.53],.035,p.steel);cylinder(bowl,.07,.17,p.glass,[0,0,.54],'z',.07,12);
  animated.push([g,'radar']);return g;
 };
 const serviceArm=(parent,pos,side,introducedAt=3)=>{
  const stand=component(parent,'ServiceArmBase',pos,introducedAt);cylinder(stand,.2,.23,p.dark);cylinder(stand,.1,.85,p.steel,[0,.47,0]);
  const arm=component(stand,'Tool_ServiceManipulator',[0,.91,0],introducedAt);cylinder(arm,.17,.27,p.edge,[0,0,0],'z',.17,12);beam(arm,[0,0,0],[-side*.55,.27,.23],.15,p.teal);beam(arm,[-side*.55,.27,.23],[-side*.8,-.05,.55],.11,p.light);cylinder(arm,.1,.25,p.dark,[-side*.8,-.07,.59],'z',.1,12);socket(arm,[-side*.8,-.07,.76],'tool');animated.push([arm,'service']);return arm;
 };
 box(body,[radius*1.9,.27,radius*1.9],p.black,[0,.135,0],.2);box(body,[radius*1.8,.13,radius*1.8],p.light,[0,.33,0],.15);
 for(const x of [-1,1])for(const z of [-1,1]){box(body,[.3,.18,.3],p.edge,[x*radius*.72,.47,z*radius*.72]);cylinder(body,.05,.08,p.steel,[x*radius*.72,.59,z*radius*.72]);}
 const vent=(x,y,z)=>{box(body,[.7,.06,.65],p.black,[x,y,z]);for(let i=0;i<6;i++)box(body,[.55,.04,.035],p.steel,[x,y+.03,z-.24+i*.09],.005);};
 const windows=(y,z,width=1.8)=>{box(body,[width,.35,.06],p.black,[0,y,z]);for(let i=0;i<5;i++)box(body,[width/6,.21,.07],p.glass,[(i-2)*width/5,y,z+.03],.025);};
 let turret=null,towerBarrel=null;
 if(kind==='forward_command'){
  const station=component(body,'ForwardCommandShelter');box(station,[2.45,1.02,2.15],p.teal,[-.43,.97,-.22],.14);box(station,[2.62,.16,2.33],p.light,[-.43,1.56,-.22],.09);
  box(station,[1.52,.39,.07],p.glass,[-.43,1.18,.9],.045);box(station,[.78,.75,.08],p.black,[-.43,.82,.94]);box(station,[1.25,.12,.82],p.steel,[-.43,.48,1.38],.05);
  const mast=component(body,'FieldCommunicationsMast',[1.26,.46,-.88]);box(mast,[.48,.55,.53],p.dark,[0,.25,0],.05);cylinder(mast,.075,2.05,p.steel,[0,1.27,0]);beam(mast,[-.45,.12,0],[0,1.48,0],.07,p.edge);beam(mast,[.45,.12,0],[0,1.48,0],.07,p.edge);scanner(mast,'FieldSignalDish',[0,2.27,0],.4);
  box(body,[.65,.45,.83],p.teal,[1.26,.72,.58],.06);panel(body,[1.26,.89,1.03],.43,.21);
  if(level>=2){const armor=component(body,'ArmoredCommunicationsStation',[0,0,0],2);for(const s of [-1,1])box(armor,[.18,.93,1.97],p.light,[-.43+s*1.27,1.02,-.23],.04);box(armor,[1.31,.65,1.19],p.dark,[-.48,1.99,-.5],.08);panel(armor,[-.48,2.03,.13],1.08,.33);cylinder(armor,.04,.94,p.steel,[-.9,2.72,-.76]);}
  if(level===3){serviceArm(body,[-1.62,.61,1.14],-1);serviceArm(body,[1.62,.61,1.14],1);box(body,[2.62,.1,.27],p.edge,[0,.51,1.72],.025);}
 }else if(kind==='fabricator'){
  const reactor=component(body,'FabricationReactor');cylinder(reactor,1.2,.42,p.teal,[0,.66,0],'y',1.05,12);cylinder(reactor,.59,.18,p.edge,[0,.96,0],'y',.59,24);cylinder(reactor,.47,1.08,p.glass,[0,1.55,0],'y',.47,20);cylinder(reactor,.65,.16,p.light,[0,2.12,0],'y',.65,20);
  for(const s of [-1,1])beam(reactor,[s*.62,.88,0],[s*.62,2.18,0],.12,p.dark);
  const rotor=component(root,'Tool_ReactorRotor',[0,1.48,0]);mesh(rotor,new T.TorusGeometry(.76,.07,8,24),p.edge,[0,0,0],[Math.PI/2,0,0]);for(const x of [-.76,.76])box(rotor,[.2,.2,.33],p.teal,[x,0,0]);animated.push([rotor,'reactor']);
  box(body,[.67,.51,.53],p.dark,[0,.8,1.18],.06);panel(body,[0,.9,1.46],.5,.23);for(const s of [-1,1])pipe(body,[[s*.58,.92,0],[s*.97,.72,.5],[s*.97,.56,1.03]],.075,p.steel);
  if(level>=2){const bank=component(body,'TripleReactionChambers',[0,0,0],2);for(const s of [-1,1]){induction(bank,[s*1.14,.56,-.43],1.22,.29);cylinder(bank,.39,.12,p.light,[s*1.14,1.91,-.43],'y',.32,16);pipe(bank,[[s*.44,1.88,-.1],[s*.83,2.03,-.35],[s*1.14,1.83,-.43]],.07,p.edge);}}
  if(level===3){const shield=component(body,'ShieldedFabricationCore',[0,0,0],3);for(let n=0;n<6;n++){const a=n*Math.PI/3,x=Math.cos(a),z=Math.sin(a);beam(shield,[x*1.6,.6,z*1.6],[x*1.46,2.22,z*1.46],.13,p.light);beam(shield,[x*1.46,2.22,z*1.46],[x*.58,2.78,z*.58],.13,p.light);}cylinder(shield,.7,.18,p.teal,[0,2.82,0],'y',.53,12);cylinder(shield,.37,.12,p.glass,[0,2.98,0]);}
 }else if(kind==='radar'){
  const mast=component(body,'RadarTripod');cylinder(mast,.54,.31,p.teal,[0,.62,0],'y',.41,12);cylinder(mast,.17,1.66,p.steel,[0,1.51,-.13],'y',.17,16);
  for(let n=0;n<3;n++){const a=n*Math.PI*2/3;beam(mast,[Math.cos(a)*.91,.48,Math.sin(a)*.91],[0,1.73,-.13],.11,p.edge);}
  scanner(root,'PrimarySearchDish',[0,2.62,-.13],.68);box(body,[.95,.57,.59],p.teal,[0,.81,.89],.07);panel(body,[0,.9,1.2],.67,.28);
  if(level>=2){const arrays=component(root,'DualPhasedArray',[0,2.14,-.13],2);box(arrays,[2.19,.16,.2],p.steel);for(const s of [-1,1]){panel(arrays,[s*.86,0,0],.67,.86);box(arrays,[.73,.1,.25],p.light,[s*.86,.47,0],.025);}animated.push([arrays,'counterRadar']);}
  if(level===3){const crown=component(body,'LayeredDetectionMast',[0,0,0],3);cylinder(crown,.09,1.19,p.steel,[0,3.22,-.13]);const upper=component(root,'UpperTrackingArray',[0,3.67,-.13],3);panel(upper,[0,0,0],1.22,.45);cylinder(upper,.13,.23,p.glass,[0,.36,0]);animated.push([upper,'radar']);for(const s of [-1,1])box(crown,[.26,.7,.57],p.dark,[s*1.02,.84,-.61],.05);}
 }else if(kind==='flame_tower'){
  cylinder(body,.8,.63,p.teal,[0,.78,0],'y',.64,12);cylinder(body,.72,.12,p.edge,[0,1.17,0],'y',.72,20);turret=component(root,'Turret_FlameProjector',[0,1.28,0]);box(turret,[1.13,.49,.91],p.teal,[0,.22,-.1],.11);
  const nozzle=(x)=>{const barrel=component(turret,'Barrel_PressureNozzle',[x,.23,0],x>0?2:1);cylinder(barrel,.16,.77,p.steel,[0,0,.5],'z',.13,16);cylinder(barrel,.23,.23,p.dark,[0,0,.87],'z',.2,16);cylinder(barrel,.13,.025,p.red,[0,0,1],'z',.13,16);for(const s of [-1,1])box(barrel,[.05,.31,.33],p.light,[s*.21,0,.87],.015);socket(barrel,[0,0,1.09]);};
  nozzle(-.22);cylinder(turret,.27,.74,p.red,[0,.32,-.66],'x',.27,16);pipe(turret,[[0,.47,-.57],[-.39,.44,-.1],[-.22,.3,.5]],.065,p.edge);
  if(level>=2){nozzle(.22);const tanks=component(body,'InsulatedFuelTanks',[0,0,0],2);for(const s of [-1,1]){cylinder(tanks,.25,.76,p.red,[s*.92,.87,-.37],'y',.25,16);cylinder(tanks,.3,.5,p.light,[s*.92,.87,-.37],'y',.3,12);pipe(tanks,[[s*.92,1.28,-.37],[s*.62,1.39,-.46],[s*.45,1.28,-.42]],.06,p.steel);}}
  if(level===3){const sweep=component(turret,'SweepingPressureManifold',[0,0,0],3);box(sweep,[1.05,.15,.47],p.light,[0,.54,.55],.035);for(const x of [-.43,0,.43])box(sweep,[.08,.24,.37],p.edge,[x,.3,.69],.015);cylinder(sweep,.17,.88,p.dark,[0,.49,-.62],'x',.17,12);for(const s of [-1,1])cylinder(sweep,.1,.43,p.steel,[s*.51,.35,.13],'z',.1,12);}
 }else if(kind==='tesla_tower'){
  cylinder(body,.89,.48,p.dark,[0,.7,0],'y',.68,12);cylinder(body,.57,.71,p.teal,[0,1.27,0],'y',.44,12);turret=component(root,'Turret_ArcElectrodes',[0,1.68,0]);box(turret,[1.19,.19,.64],p.light,[0,.03,0],.035);
  for(const s of [-1,1]){induction(turret,[s*.43,.1,0],.71,.12);beam(turret,[s*.43,.88,0],[s*.3,1.1,.31],.07,p.edge);mesh(turret,new T.SphereGeometry(.16,12,8),p.glass,[s*.3,1.1,.31]);socket(turret,[s*.3,1.1,.44]);}
  if(level>=2){const coils=component(body,'TwinInductionCoils',[0,0,0],2);for(const s of [-1,1]){induction(coils,[s*.98,.5,-.25],1.21,.21);pipe(coils,[[s*.98,1.72,-.25],[s*.65,1.95,-.45],[s*.35,1.82,-.27]],.065,p.edge);}}
  if(level===3){const capacitor=component(root,'AnnularArcCapacitor',[0,1.66,0],3);mesh(capacitor,new T.TorusGeometry(1.02,.105,8,32),p.edge,[0,0,0],[Math.PI/2,0,0]);for(let n=0;n<6;n++){const a=n*Math.PI/3;box(capacitor,[.27,.3,.22],p.teal,[Math.cos(a)*1.02,0,Math.sin(a)*1.02],.03,[0,-a,0]);}animated.push([capacitor,'reactor']);cylinder(body,.46,.16,p.light,[0,1.7,0],'y',.46,16);}
 }else if(kind==='laser_interceptor'){
  cylinder(body,.88,.49,p.teal,[0,.71,0],'y',.69,12);cylinder(body,.63,.21,p.edge,[0,1.06,0],'y',.63,20);turret=component(root,'Turret_InterceptionOptics',[0,1.24,0]);box(turret,[.99,.35,.77],p.dark,[0,.1,-.15],.09);
  const mirror=(pos,introducedAt)=>{const g=component(turret,'TrackingMirror',pos,introducedAt);cylinder(g,.13,.46,p.steel,[0,-.13,0]);const optic=component(g,'MirrorGimbal',[0,.13,0],introducedAt);cylinder(optic,.31,.37,p.light,[0,0,0],'z',.27,20);cylinder(optic,.24,.045,p.glass,[0,0,.215],'z',.24,20);cylinder(optic,.09,.065,p.glow,[0,0,.25],'z',.09,12);for(const s of [-1,1])box(optic,[.06,.42,.4],p.edge,[s*.31,0,-.04],.02);socket(optic,[0,0,.31]);animated.push([optic,'mirror']);};
  mirror([0,.64,.28],1);induction(body,[0,.46,-.83],.73,.25);
  if(level>=2){mirror([-.69,.31,.02],2);box(turret,[.23,.16,.42],p.light,[-.47,.2,.03],.02);}
  if(level===3){mirror([.69,.31,.02],3);box(turret,[.23,.16,.42],p.light,[.47,.2,.03],.02);const cooling=component(body,'FastResponseCoolingBank',[0,0,0],3);for(const s of [-1,1]){box(cooling,[.24,.67,.75],p.dark,[s*.84,.87,-.33],.04);for(let n=0;n<4;n++)box(cooling,[.3,.04,.12],p.edge,[s*.84,.77+n*.13,-.33],.01);}}
 }else if(kind==='shield_generator'){
  const core=component(body,'ShieldEmitterCore');cylinder(core,.97,.42,p.teal,[0,.65,0],'y',.84,12);induction(core,[0,.9,0],1.46,.42);cylinder(core,.64,.19,p.light,[0,2.49,0],'y',.51,16);
  const field=component(root,'Tool_ShieldHarmonicRotor',[0,1.92,0]);mesh(field,new T.TorusGeometry(.76,.072,8,28),p.glass);for(const s of [-1,1])box(field,[.21,.29,.27],p.edge,[s*.76,0,0],.03);animated.push([field,'shield']);
  for(const s of [-1,1]){box(body,[.39,.68,.89],p.dark,[s*1.07,.84,0],.045);pipe(body,[[s*1.07,1.23,0],[s*.79,1.34,-.21],[s*.42,1.34,-.18]],.07,p.steel);}
  if(level>=2){const ring=component(body,'AnnularShieldEmitters',[0,0,0],2);mesh(ring,new T.TorusGeometry(1.28,.12,8,36),p.light,[0,1.54,0],[Math.PI/2,0,0]);for(let n=0;n<4;n++){const a=n*Math.PI/2,x=Math.cos(a)*1.28,z=Math.sin(a)*1.28;beam(ring,[x,.48,z],[x,1.49,z],.14,p.teal);cylinder(ring,.15,.23,p.glass,[x,1.74,z],'y',.1,12);}}
  if(level===3){const nodes=component(body,'DistributedDomeNodes',[0,0,0],3);for(let n=0;n<4;n++){const a=Math.PI/4+n*Math.PI/2,x=Math.cos(a)*1.58,z=Math.sin(a)*1.58;beam(nodes,[x,.5,z],[x,2.38,z],.12,p.light);beam(nodes,[x,2.38,z],[x*.57,2.79,z*.57],.13,p.edge);mesh(nodes,new T.IcosahedronGeometry(.18,0),p.glass,[x*.57,2.82,z*.57]);}cylinder(nodes,.35,.22,p.dark,[0,2.81,0],'y',.23,12);}
 }else if(kind==='strategic_missile'){
  const bunker=component(body,'StrategicLaunchBunker');box(bunker,[3.88,.58,3.56],p.dark,[0,.74,0],.15);for(const s of [-1,1])box(bunker,[.42,.66,3.36],p.light,[s*1.8,.92,0],.065);turret=component(root,'Turret_StrategicLaunchAssembly',[0,1.1,0]);
  const silo=(x,introducedAt)=>{const g=component(turret,'ArmoredLaunchSilo',[x,0,0],introducedAt);cylinder(g,.67,.21,p.edge,[0,0,0],'y',.67,24);cylinder(g,.53,.22,p.black,[0,.08,0],'y',.53,24);const cover=component(g,'SiloBlastHatch',[0,.22,-.55],introducedAt);box(cover,[1.09,.16,1.04],p.teal,[0,0,.51],.08);box(cover,[.16,.035,.74],p.edge,[0,.1,.51],.02);animated.push([cover,'hatch']);socket(g,[0,.34,.26]);const missile=component(g,'StrategicMissileReadyRound',[0,-.68,0],introducedAt);cylinder(missile,.17,.58,p.light,[0,.16,0],'y',.17,16);cylinder(missile,.17,.39,p.red,[0,.65,0],'y',0,16);animated.push([missile,'siloMissile']);};
  silo(-.77,1);box(bunker,[.86,.71,1.43],p.teal,[1.03,1.35,-.59],.08);panel(bunker,[1.03,1.48,.17],.59,.34);
  if(level>=2){const magazine=component(body,'ReserveMissileMagazine',[0,0,0],2);for(const s of [-1,1]){box(magazine,[.66,.54,1.03],p.light,[s*.76,1.28,-1.24],.07);cylinder(magazine,.18,.72,p.dark,[s*.76,1.63,-1.25],'z',.18,16);}scanner(body,'LaunchTelemetryDish',[1.35,2.32,-1.16],.37,2);}
  if(level===3){silo(.77,3);const protection=component(body,'ReinforcedTwinMagazine',[0,0,0],3);for(const s of [-1,1]){box(protection,[.37,1.07,.57],p.teal,[s*1.79,1.58,.77],.055);box(protection,[.5,.16,.73],p.edge,[s*1.79,2.17,.77],.035);}box(protection,[2.67,.15,.27],p.light,[0,1.41,-1.87],.035);}
 }else if(kind==='strategic_interceptor'){
  const bunker=component(body,'StrategicInterceptionBunker');box(bunker,[3.22,.56,3.17],p.teal,[0,.72,0],.14);box(bunker,[3.42,.15,3.37],p.light,[0,1.07,0],.1);turret=component(root,'Turret_StrategicInterceptionRack',[0,1.26,0]);
  const launcher=(x,introducedAt)=>{const g=component(turret,'VerticalInterceptorLauncher',[x,0,.31],introducedAt);box(g,[.78,.18,1.21],p.dark);for(const s of [-1,1])beam(g,[s*.32,0,-.42],[s*.32,.97,-.24],.09,p.edge);cylinder(g,.26,1.16,p.light,[0,.66,.05],'y',.26,16);cylinder(g,.19,.43,p.teal,[0,1.24,.05],'y',0,16);cylinder(g,.3,.12,p.dark,[0,.13,.05],'y',.3,16);socket(g,[0,1.51,.05]);};
  launcher(-.66,1);box(bunker,[.88,.47,.81],p.dark,[.67,1.39,-.81],.065);scanner(root,'StrategicTrackingDish',[.67,2.17,-.81],.5);
  if(level>=2){launcher(.66,2);const drive=component(body,'DualLauncherPowerUnit',[0,0,0],2);for(const s of [-1,1])induction(drive,[s*1.49,1.15,-.92],.62,.15);}
  if(level===3){const array=component(root,'JointStrategicTrackingArray',[0,2.69,-.92],3);box(array,[2.82,.13,.22],p.steel);for(const s of [-1,1])panel(array,[s*1.05,.15,0],.68,.76);cylinder(array,.05,.64,p.steel,[0,.31,0]);animated.push([array,'counterRadar']);for(const s of [-1,1])beam(body,[s*1.31,1.16,-1.06],[s*1.31,2.71,-1.06],.11,p.edge);}
 }else if(kind==='extractor'){
  oilMechanism=makePumpjack(root,p);animated.push(...oilMechanism.animated);
 }else if(['turret','aa_tower','artillery_tower'].includes(kind)){
  cylinder(body,radius*.7,.55,p.teal,[0,.7,0],'y',radius*.55,12);cylinder(body,radius*.61,.15,p.edge,[0,1.04,0],'y',radius*.61,24);turret=group(root,[0,1.14,0]);
  box(turret,[1.15,.64,1.1],p.teal,[0,.3,0],.16);box(turret,[.75,.12,.75],p.light,[0,.68,-.05]);
  const barrel=(x,z,length)=>{
   const gun=group(turret,[x,0,0]);gun.name='TowerCannon';
   cylinder(gun,.17,length,p.steel,[0,.39,z],'z',.17,24);
   cylinder(gun,.26,.36,p.dark,[0,.39,.45],'z',.26,24);
   cylinder(gun,.235,.08,p.edge,[0,.39,.64],'z',.235,24);
   const lip=component(gun,'OpenCannonMuzzle',[0,.39,z+length/2]);
   mesh(lip,new T.LatheGeometry([[.13,-.135],[.22,-.135],[.22,.135],[.13,.135],[.13,-.135]].map(v=>new T.Vector2(...v)),24),p.dark,[0,0,0],[Math.PI/2,0,0]);
   cylinder(lip,.129,.015,p.black,[0,0,-.10],'z',.129,24);
   const m=group(gun,[0,.39,z+length/2+.15]);m.name='Muzzle';muzzles.push(m);
  };towerBarrel=barrel;
  if(kind==='aa_tower'){
   for(const x of [-.7,.7]){
    const pod=component(turret,'ElevatedAirDefencePod',[x,.5,0]);pod.rotation.x=-.35;
    defenceBox(pod,[.45,.72,1.25],p.teal,[0,0,0],.07);
    defenceBox(pod,[.38,.65,.05],p.dark,[0,0,.65],.025);
    for(const y of [-.18,.18]){
     cylinder(pod,.145,.025,p.steel,[0,y,.684],'z',.145,24);
     cylinder(pod,.12,.035,p.black,[0,y,.701],'z',.12,24);
     cylinder(pod,.058,.035,p.red,[0,y,.723],'z',.033,16);
     muzzles.push(group(pod,[0,y,.80]));
    }
    for(const z of[-.43,.12])defenceBox(pod,[.49,.055,.13],p.steel,[0,-.24,z],.015);
    cylinder(pod,.16,.12,p.dark,[Math.sign(x)*.265,0,-.18],'x',.16,24);
   }
   cylinder(turret,.035,.85,p.steel,[0,1.09,-.32]);const radar=group(turret,[0,1.5,-.32]);box(radar,[.88,.29,.08],p.teal);box(radar,[.68,.12,.03],p.glass,[0,0,.06]);animated.push([radar,'radar']);
  }else{barrel((kind==='turret'&&level>1)||(kind==='artillery_tower'&&level===3)?-.27:0,kind==='artillery_tower'?1.05:.85,kind==='artillery_tower'?2.15:1.5);for(const x of [-.42,.42])box(turret,[.2,.42,.9],p.dark,[x,.33,.5]);}
  if(kind==='artillery_tower'){for(const x of [-1.1,1.1]){box(body,[.4,.7,1.65],p.dark,[x,.69,0],.07);box(body,[.47,.12,1.8],p.edge,[x,1.08,0],.07);}for(let i=0;i<3;i++)cylinder(turret,.09,.58,p.edge,[.72+i*.16,.31,-.1],'z',.09,12);}
 }else if(kind==='hq'){
  buildCommandArchitecture(body,p,kind);
  const radar=group(root,[.72,4.07,.25]);radar.name='CommandRoofScanner';cylinder(radar,.07,.28,p.steel,[0,-.15,0]);box(radar,[.66,.24,.09],p.teal,[0,.08,0],.025);for(const x of [-.22,0,.22])box(radar,[.025,.18,.025],p.edge,[x,.08,.06],.005);animated.push([radar,'radar']);
  turret=group(root,[1.55,2.15,1.15]);turret.name='HeadquartersSentry';cylinder(turret,.26,.12,p.dark);box(turret,[.44,.3,.4],p.light,[0,.2,0],.06);
  for(const x of [-.11,.11]){const gun=group(turret,[x,.2,0]);gun.name='HeadquartersRecoilCannon';cylinder(gun,.053,.67,p.steel,[0,0,.4],'z',.053,12);cylinder(gun,.075,.12,p.dark,[0,0,.73],'z',.075,12);const m=group(gun,[0,0,.84]);m.name='Muzzle';muzzles.push(m);}
 }else if(kind==='factory'){
  buildCommandArchitecture(body,p,kind);
 }else if(kind==='airfield'){
  box(body,[4.6,.15,4.6],p.dark,[0,.5,0],.16);const ring=mesh(body,new T.RingGeometry(1.28,1.35,48),p.edge,[0,.584,0],[-Math.PI/2,0,0]);ring.castShadow=false;
  for(const x of [-.4,.4])box(body,[.09,.035,1.3],p.light,[x,.59,0]);box(body,[.8,.035,.09],p.light,[0,.59,0]);
  box(body,[1.1,1.1,1.2],p.teal,[-1.65,1.07,-1.5],.1);box(body,[1.1,.4,1.2],p.glass,[-1.65,1.78,-1.5],.08);box(body,[1.4,.14,1.4],p.light,[-1.65,2.08,-1.5]);
  for(const x of [-2,2])for(const z of [-2,2])cylinder(body,.08,.08,p.glow,[x,.68,z]);
 }else if(kind==='shipyard'){
  for(const x of [-1.8,1.8]){box(body,[.62,.48,5.3],p.teal,[x,.73,-.6]);for(let z=-2.6;z<2;z+=.5)box(body,[.6,.05,.08],p.edge,[x,1,z]);beam(body,[x,.9,-1.9],[x,3.4,-1.9],.23,p.steel);}
  box(body,[4,.27,.6],p.edge,[0,3.5,-1.9]);const hoist=group(root,[0,3.2,-1.9]);cylinder(hoist,.028,1.65,p.steel,[0,-.8,0]);box(hoist,[.35,.4,.3],p.black,[0,-1.7,0]);animated.push([hoist,'crane']);box(body,[1.2,1.1,1.3],p.teal,[0,1,1.25]);windows(1.12,1.93,1);
 }else if(kind==='lab'){
  box(body,[3.9,1.03,3.65],p.teal,[0,.96,0],.16);box(body,[4.08,.18,3.83],p.light,[0,1.58,0],.13);
  box(body,[1.33,.68,.08],p.black,[0,.96,1.86]);windows(1.1,1.92,1.13);
  const research=group(root,[0,1.74,-.28]);research.name='ResearchArray';
  cylinder(research,.78,.15,p.dark);cylinder(research,.63,.52,p.glass,[0,.33,0]);cylinder(research,.78,.12,p.edge,[0,.63,0]);
  const sphere=mesh(research,new T.IcosahedronGeometry(.39,1),p.glass,[0,1.16,0]);animated.push([sphere,'research']);
  for(const s of [-1,1]){beam(research,[s*.95,0,0],[s*.95,1.8,0],.14,p.light);beam(research,[s*.95,1.8,0],[s*.3,2.05,0],.12,p.edge);cylinder(research,.13,.35,p.glow,[s*.3,2.05,0],'x');box(body,[.5,.58,1.7],p.dark,[s*1.45,1.93,-.32],.055);for(let j=0;j<4;j++)box(body,[.58,.07,.12],p.edge,[s*1.45,2.04,-.84+j*.34],.012);}
  pipe(body,[[-1.32,1.74,.66],[-1.32,2.18,.55],[-.78,2.18,.3]],.065,p.steel);vent(1.16,1.71,1.03);
 }else if(kind==='repair_bay'){
  box(body,[4.4,.12,4.25],p.dark,[0,.48,0],.12);
  for(const s of [-1,1]){box(body,[.53,.2,2.6],p.steel,[s*.72,.63,.19],.045);for(let j=0;j<7;j++)box(body,[.58,.035,.1],p.edge,[s*.72,.75,-.97+j*.38],.008);box(body,[.7,1.33,1.05],p.teal,[s*1.62,1.08,-1.3],.08);box(body,[.55,.27,.06],p.glass,[s*1.62,1.39,-.75],.025);}
  box(body,[4,.25,.45],p.light,[0,2.88,-1.17],.05);for(const x of [-1.65,1.65])beam(body,[x,.55,-1.17],[x,2.8,-1.17],.19,p.edge);
  const arm=group(root,[.35,2.61,-1.15]);arm.name='ServiceHoist';box(arm,[.37,.35,.53],p.dark);cylinder(arm,.055,.84,p.steel,[0,-.5,0]);box(arm,[.49,.18,.43],p.light,[0,-.96,0]);for(const x of [-.19,.19])box(arm,[.07,.35,.09],p.edge,[x,-1.14,.04],.02);animated.push([arm,'crane']);
  for(const x of [-1.97,1.97]){box(body,[.1,.045,2.55],p.glow,[x,.59,.42],.012);cylinder(body,.25,.57,p.red,[x,1.02,1.34]);}
  box(body,[1.02,.045,.19],p.light,[0,.57,1.71]);box(body,[.19,.045,.8],p.light,[0,.57,1.71]);
 }else if(kind==='experimental'){
  box(body,[5.85,2.45,4.7],p.dark,[0,1.64,-.15],.18);box(body,[6.1,.22,4.9],p.light,[0,2.98,-.15],.17);
  for(const s of [-1,1]){box(body,[.68,2.7,4.75],p.teal,[s*2.58,1.73,-.13],.11);for(let j=0;j<3;j++)box(body,[.13,2.3,.27],p.edge,[s*2.96,1.73,-1.65+j*1.5],.025);box(body,[.29,1.58,.23],p.glass,[s*2.13,1.56,2.26],.035);cylinder(body,.36,1.08,p.dark,[s*1.86,3.63,-1.49]);cylinder(body,.4,.15,p.edge,[s*1.86,4.13,-1.49]);}
  box(body,[3.74,2.22,.08],p.black,[0,1.6,2.24]);for(let j=0;j<9;j++)box(body,[3.55,.13,.09],p.steel,[0,.61+j*.23,2.31],.012);
  box(body,[2.14,.65,1.86],p.teal,[0,3.36,-.48],.12);box(body,[1.72,.33,.06],p.glass,[0,3.44,.49],.03);
  for(const x of [-1.29,1.29]){box(body,[.19,.12,4.13],p.edge,[x,3.15,-.12],.025);vent(x,3.28,-1.22);}
  box(body,[3.7,.09,1.2],p.dark,[0,.47,2.72],.055);for(const x of [-1.63,1.63])box(body,[.14,.04,1.1],p.edge,[x,.54,2.72],.01);
 }else{
  box(body,[4,1.5,3.8],p.teal,[0,1.22,0],.17);box(body,[4.35,.2,4.1],p.light,[0,2.1,0],.17);
  box(body,[2.25,1.2,.09],p.black,[0,1.08,1.95]);for(let i=0;i<7;i++)box(body,[2.1,.08,.06],p.steel,[0,.63+i*.14,2.01]);
  for(const x of [-1.55,1.55]){box(body,[.24,1.35,.3],p.edge,[x,1.1,1.95]);box(body,[.15,.33,.04],p.glow,[x,1.55,2.12]);vent(x*.7,2.25,-.9);}
  box(body,[2.5,.07,1.1],p.dark,[0,.46,2.35]);for(const x of [-.9,.9])box(body,[.1,.04,1.05],p.edge,[x,.51,2.35]);
  if(kind==='mechworks'){for(const x of [-1.45,1.45]){cylinder(body,.32,1.1,p.dark,[x,2.75,.2]);cylinder(body,.33,.15,p.glass,[x,3.15,.2]);}box(body,[1.65,.8,1.4],p.teal,[0,2.58,-.1]);}
  else{for(const x of [-1.6,1.6]){cylinder(body,.22,1.55,p.steel,[x,2.7,-1.5]);cylinder(body,.28,.16,p.black,[x,3.5,-1.5]);}}
 }
 replaceBuildingCore(body,p,kind);
 if(['turret','aa_tower'].includes(kind)){
  const base=component(body,'DefenceServiceFoundation');
  for(const side of[-1,1]){
   defenceBox(base,[.30,.38,.74],p.ceramic,[side*.91,.60,0],.045);
   defenceBox(base,[.32,.11,.88],p.dark,[side*.91,.39,0],.025);
   for(const z of[-.28,.28])cylinder(base,.065,.08,p.steel,[side*.91,.82,z],'y',.065,12);
   const cabinet=component(base,'DefenceElectricalCabinet',[side*.71,.62,-.77]);
   defenceBox(cabinet,[.36,.45,.40],p.teal,[0,.13,0],.04);
   defenceBox(cabinet,[.28,.27,.025],p.dark,[0,.15,-.222],.012);
   for(const y of[.05,.15,.25])defenceBox(cabinet,[.20,.025,.02],p.steel,[0,y,-.242],.004);
   pipe(base,[[side*.72,.48,-.65],[side*.51,.48,-.45],[side*.51,.85,-.28]],.037,p.dark);
  }
  const equipment=component(turret,'DefenceTurretEquipment');
  for(const side of[-1,1]){
   defenceBox(equipment,[.09,.40,.63],p.dark,[side*.605,.32,-.10],.025);
   defenceBox(equipment,[.065,.32,.53],p.teal,[side*.679,.35,-.10],.035);
   for(const z of[-.27,.05])cylinder(equipment,.03,.018,p.steel,[side*.725,.39,z],'x',.03,12);
  }
  const optics=component(equipment,'DefenceTargetOptics',[.34,.75,.24]);
  defenceBox(optics,[.23,.18,.27],p.dark,[0,0,0],.028);
  cylinder(optics,.060,.025,p.black,[0,0,.151],'z',.060,20);
  cylinder(optics,.041,.012,p.glass,[0,0,.170],'z',.041,20);
  for(const x of[-.18,0,.18])defenceBox(equipment,[.035,.032,.29],p.steel,[x,.773,-.25],.006);
 }
 if(kind==='factory'){
  const authored=body.getObjectByName('Blender_B_factory');
  factoryHoist=component(authored,'FactoryWorkingHoist');
  for(const child of [...authored.children])if(child.isMesh&&/^Crane (trolley|winding drum|drum cheek|suspended cable|pulley block|hook)/.test(child.name))factoryHoist.add(child);
 }
 if(level>1&&!specialistBuildings.has(kind)){
  const kit=group(body,[0,0,0]);kit.name=`Mk${level}_BuildingEquipment`;
  const part=(name,pos=[0,0,0],parent=kit)=>{const g=group(parent,pos);g.name=name;g.userData={upgradeComponent:true,level};return g;};
  const radar=(pos,width=.95,parent=kit)=>{const g=part('TrackingArray',pos,parent);cylinder(g,.07,.45,p.steel,[0,-.2,0]);box(g,[width,.42,.13],p.teal,[0,.13,0],.035);for(let i=-3;i<=3;i++)box(g,[.027,.31,.026],p.edge,[i*width/8,.13,.08],.005);animated.push([g,'radar']);return g;};
  const tank=(pos,r=.33,height=.9)=>{const g=part('AuxiliaryStorageTank',pos);cylinder(g,r,height,p.teal,[0,height/2,0]);for(const y of [.08,height-.08])cylinder(g,r+.04,.1,p.edge,[0,y,0]);pipe(g,[[0,.13,r],[0,.13,r+.23],[0,-.05,r+.23]],.06,p.steel);return g;};
  const coil=(pos,height=1.1)=>{const g=part('PowerInductionStack',pos);cylinder(g,.24,height,p.glass,[0,height/2,0]);for(let j=0;j<5;j++)cylinder(g,.32,.07,p.dark,[0,.06+j*(height-.12)/4,0]);cylinder(g,.35,.08,p.edge,[0,height,0]);return g;};
  const crane=(pos,span=2.8)=>{const g=part('AssemblyGantry',pos);for(const s of [-1,1])beam(g,[s*span/2,0,0],[s*span/2,1.42,0],.17,p.steel);box(g,[span+.2,.19,.25],p.edge,[0,1.42,0],.025);const trolley=part('GantryTrolley',[0,1.23,0],g);box(trolley,[.44,.28,.43],p.dark);cylinder(trolley,.025,.61,p.steel,[0,-.41,0]);box(trolley,[.28,.18,.22],p.edge,[0,-.75,0]);animated.push([trolley,'crane']);return g;};
  const defencePod=(parent,pos)=>{const g=part('AdditionalDefencePod',pos,parent);box(g,[.35,.58,.9],p.light,[0,0,0],.045);for(const y of [-.15,.15]){cylinder(g,.085,.11,p.black,[0,y,.49],'z',.085,12);const m=group(g,[0,y,.6]);m.name='Muzzle';muzzles.push(m);}return g;};
  if(kind==='hq'){
   const tower=part('CommandObservationTower',[.61,3.99,.24]);box(tower,[1.13,.66,.97],p.dark,[0,.3,0],.08);for(const s of [-1,1])box(tower,[.055,.25,.67],p.glass,[s*.583,.41,0],.02);box(tower,[1.3,.13,1.15],p.light,[0,.71,0],.08);radar([0,1.3,0],1.27,tower);
   if(level===3){for(const s of [-1,1]){const antenna=part('CommunicationsMast',[s*1.39,1.87,-.89]);box(antenna,[.27,1.68,.27],p.teal,[0,.79,0],.04);cylinder(antenna,.37,.12,p.edge,[0,1.63,0],'z',.31,24);cylinder(antenna,.23,.04,p.glass,[0,1.63,.08],'z');beam(kit,[s*1.65,.53,-1.66],[s*1.65,2.5,-1.12],.25,p.dark);}box(tower,[.6,.27,.4],p.teal,[0,.99,-.3],.05);}
  }else if(kind==='extractor'){
   tank([1.05,.44,.75],.25,1.33);
   pipe(kit,[[1.05,.69,.75],[.85,.69,1.24],[.35,.69,1.24]],.045,p.steel);
   const filter=part('OilFilterBank',[0,0,0]);for(const z of [.15,.46]){cylinder(filter,.09,.42,p.edge,[1.09,.70,z],'y',.09,16);cylinder(filter,.115,.05,p.dark,[1.09,.94,z],'y',.115,16);}
   if(level===3){const pump=part('SecondaryPump',[1.01,1.18,-.91]);box(pump,[.39,.39,.49],p.red,[0,0,0],.045);cylinder(pump,.12,.065,p.dark,[0,0,.285],'z',.12,20);const rotor=part('InjectionPumpRotor',[0,0,.33],pump);for(const s of [-1,1])box(rotor,[.17,.032,.025],p.edge,[s*.06,0,0],.006);animated.push([rotor,'injectionRotor']);pipe(kit,[[1.01,1.34,-.91],[.86,1.67,-.91],[.56,1.5,-.91],[.56,.69,-.91]],.035,p.steel);cylinder(kit,.24,.12,p.red,[-.99,1.89,-.83],'y',.20,24);}
  }else if(kind==='factory'){
   crane([0,2.76,.65],3.23);for(const s of [-1,1]){const ventBank=part('RoofCoolingBank',[s*1.55,2.76,.84]);box(ventBank,[.47,.5,1.02],p.dark,[0,.22,0],.05);for(let j=0;j<4;j++)box(ventBank,[.53,.08,.08],p.steel,[0,.28,-.36+j*.24],.012);}
   if(level===3){const furnace=part('AdvancedFabricator',[0,2.78,.4]);box(furnace,[1.27,1.1,.96],p.teal,[0,.49,0],.1);for(const s of [-1,1])coil([s*.57,3.88,.4],.83);box(kit,[2.7,.38,.21],p.light,[0,2.34,1.89],.035);for(const x of [-.98,0,.98])box(kit,[.35,.2,.045],p.glass,[x,2.35,2.02],.02);}
  }else if(kind==='turret'){
   towerBarrel(.27,.85,1.5);for(const s of [-1,1])box(turret,[.2,.52,.83],p.light,[s*.72,.38,-.05],.035);
   if(level===3){for(const s of [-1,1])defencePod(turret,[s*.94,.57,-.3]);radar([0,1.29,-.43],.73,turret);cylinder(kit,1.02,.12,p.dark,[0,1.11,0],'y',1.02,12);}
  }else if(kind==='aa_tower'){
   for(const s of [-1,1])defencePod(turret,[s*.71,1.12,0]);
   if(level===3){for(const s of [-1,1])defencePod(turret,[s*1.15,.55,-.13]);radar([0,2.03,-.4],1.18,turret);for(const s of [-1,1])coil([s*.71,.49,-.65],.68);}
  }else if(kind==='artillery_tower'){
   for(const s of [-1,1]){cylinder(turret,.33,.55,p.dark,[s*.78,.39,-.38],'x');cylinder(turret,.25,.58,p.edge,[s*.78,.39,-.38],'x');for(let j=0;j<4;j++)box(turret,[.14,.32,.085],p.edge,[s*.23,.41,.93+j*.22],.01);}
   if(level===3){towerBarrel(.27,1.05,2.15);radar([0,1.17,-.49],.7,turret);for(const s of [-1,1])box(kit,[.2,.65,1.19],p.light,[s*1.24,.81,-.19],.035);}
  }else if(kind==='airfield'){
   tank([1.7,.62,-1.56],.3,1.13);tank([1.03,.62,-1.56],.25,.94);radar([-1.65,2.6,-1.5],.95);
   if(level===3){crane([0,.63,-1.96],3.85);for(const s of [-1,1]){
    box(kit,[.43,.52,1.3],p.teal,[s*2,.88,.45],.04);box(kit,[.34,.08,.97],p.glass,[s*2,1.2,.45],.02);
    for(let j=0;j<4;j++)box(kit,[.035,.045,1.05],p.dark,[s*2.23,.73+j*.10,.45],.004);
    box(kit,[.47,.09,1.34],p.steel,[s*2,1.17,.45],.018);
   }
   box(kit,[1.1,.43,1.2],p.dark,[-1.65,2.43,-1.5],.07);
   box(kit,[.90,.22,.035],p.glass,[-1.65,2.45,-.879],.012);
   for(const x of [-2.02,-1.65,-1.28])box(kit,[.055,.27,.055],p.ceramic,[x,2.45,-.857],.008);
   box(kit,[1.20,.09,1.30],p.teal,[-1.65,2.68,-1.5],.03);
   }
  }else if(kind==='mechworks'){
   crane([0,2.22,.93],3.47);for(const s of [-1,1]){const arm=part('AssemblyManipulator',[s*1.81,1.58,1.53]);box(arm,[.2,.81,.24],p.steel,[0,.27,0],.035,[0,0,s*.34]);box(arm,[.63,.18,.23],p.edge,[-s*.27,.61,0],.025);}
   if(level===3){coil([-.72,3.02,-.38],1.4);coil([.72,3.02,-.38],1.4);box(kit,[1.86,.17,1.56],p.light,[0,3.03,-.38],.07);}
  }else if(kind==='shipyard'){
   crane([0,1.12,.63],3.57);for(const s of [-1,1])tank([s*1.77,1.02,-2.37],.25,.85);
   if(level===3){const tower=part('DockControlTower',[0,1.63,1.23]);box(tower,[1.18,1.12,1.1],p.dark,[0,.48,0],.07);box(tower,[1.05,.29,.075],p.glass,[0,.74,.59],.025);box(tower,[1.4,.16,1.3],p.light,[0,1.14,0],.07);radar([0,1.67,0],.83,tower);box(kit,[4.02,.21,.23],p.teal,[0,3.86,-1.9],.03);}
  }else if(kind==='lab'){
   for(const s of [-1,1])coil([s*1.47,2.25,-.4],.91);
   if(level===3){radar([0,3.08,-1.35],1.3);const ring=part('ResearchAccelerator',[0,2.85,-.28]);mesh(ring,new T.TorusGeometry(1.25,.1,8,48),p.edge,[0,0,0],[Math.PI/2,0,0]);for(const s of [-1,1])box(ring,[.19,.47,.23],p.dark,[s*1.25,0,0],.035);animated.push([ring,'radar']);}
  }else if(kind==='repair_bay'){
   for(const s of [-1,1]){const tool=part('ServiceManipulator',[s*1.76,.7,.8]);box(tool,[.16,1.04,.16],p.teal,[0,.5,0],.025);box(tool,[.7,.16,.2],p.edge,[-s*.27,1.05,0],.025);cylinder(tool,.12,.24,p.glass,[-s*.53,.95,.07]);}
   if(level===3){crane([0,.62,1.58],3.31);for(const s of [-1,1])coil([s*1.63,1.8,-1.33],.72);}
  }else if(kind==='experimental'){
   crane([0,3.16,.51],4.58);for(const s of [-1,1])coil([s*2.39,3.13,-1.6],1.21);
   if(level===3){const dome=part('ExperimentalCommandCore',[0,3.81,-.57]);cylinder(dome,.59,.26,p.dark);mesh(dome,new T.SphereGeometry(.45,20,12,0,Math.PI*2,0,Math.PI/2),p.glass,[0,.2,0]);for(const s of [-1,1]){box(kit,[.43,.71,1.49],p.light,[s*2.4,3.43,.53],.07);radar([s*1.22,4.33,-1.55],.7);}}
  }
 }
 // Consolidate every static assembly, including the new root-mounted mechanisms.
 // Animated mesh leaves (the original research core and pump rod) must survive merging.
 const moving=new Set(animated.map(([g])=>g));
 const rec=g=>{for(const c of [...g.children])if(c.isGroup)rec(c);consolidate(g,moving);};rec(root);
 const turretHomeZ=turret?.position.z??0;
 for(const [g,anim]of animated){g.userData.animation=anim;g.userData.homePosition=g.position.toArray();g.userData.homeRotation=g.rotation.toArray().slice(0,3);}
 for(const [index,muzzle]of muzzles.entries()){muzzle.name='Muzzle';muzzle.userData={...muzzle.userData,role:'weapon',socketIndex:index,level};}
 root.traverse(g=>{if(g.isGroup){g.userData.level=level;g.userData.kind=kind;if(!g.name)g.name=g===turret?'Turret':'Assembly';}});
 component(body,'UpgradeSocket',[0,.46,0]);
 root.userData={type:'wanxiang-building',kind,level,mark:['I','II','III'][level-1],version:'0.5.0',modelProfile:`${kind}_mk${level}`,muzzleCount:muzzles.length,...(oilMechanism?{artRevision:13}:kind==='factory'?{artRevision:68}:kind==='airfield'?{artRevision:47}: {})};
 if(kind==='repair_bay')root.userData.artRevision=48;
 if(kind==='turret'||kind==='aa_tower')root.userData.artRevision=71;
 return{root,palette:p,muzzles,update(t,active,recoil=0,state={}){
  oilMechanism?.update(t,active);
  if(factoryHoist)factoryHoist.position.x=(state.queue?state.queue.length>0:active)?Math.sin(t*.8)*.32:0;
  if(turret){turret.rotation.y=state.heading??0;turret.position.z=turretHomeZ-recoil*.12;}
  for(const [g,anim]of animated){
   const home=g.userData.homePosition,rotation=g.userData.homeRotation;
   if(anim==='pump')g.rotation.x=rotation[0]+(active?Math.sin(t*2)*.2:0);
   if(anim==='injectionRotor')g.rotation.z=rotation[2]+(active?t*4:0);
   if(anim==='rod')g.position.y=home[1]+(active?Math.sin(t*2)*.2:0);
   if(anim==='radar')g.rotation.y=rotation[1]+t*.7;
   if(anim==='counterRadar')g.rotation.y=rotation[1]-t*.43;
   if(anim==='research'){g.rotation.y=rotation[1]+t*.6;g.rotation.z=rotation[2]+Math.sin(t)*.15;}
   if(anim==='crane')g.position.x=home[0]+Math.sin(t*.6)*.6;
   if(anim==='service'){g.rotation.y=rotation[1]+(active?Math.sin(t*1.2+home[0])*.2:0);g.rotation.x=rotation[0]+(active?Math.sin(t*1.8)*.09:0);}
   if(anim==='reactor')g.rotation.y=rotation[1]+(active?t*.42:0);
   if(anim==='shield'){g.rotation.y=rotation[1]+t*.37;g.rotation.z=rotation[2]+Math.sin(t*.6)*.13;}
   if(anim==='mirror')g.rotation.x=rotation[0]+(state.aimPitch??(active?Math.sin(t*1.1)*.17:0));
   if(anim==='hatch')g.rotation.x=rotation[0]-Math.min(1,Math.max(0,state.launchProgress??recoil))*1.25;
   if(anim==='siloMissile')g.position.y=-.68+Math.min(1,Math.max(0,state.launchProgress??recoil))*1.15;
  }
 },dispose(){disposeModel(root);}};
}
