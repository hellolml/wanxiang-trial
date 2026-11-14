import {makeMilitaryMechWeapon,makeMechAirDefencePod,addMechFuelTank} from '../art/military-mech-weapons.js';
import * as T from 'three';
import {addMilitaryMechTorso,makeMilitaryMechLeg,makeMilitaryMechCannon} from '../art/military-mech-frame.js';
import {updateMilitaryFootRig} from '../art/military-foot-rig.js';
import {mesh,box,cylinder,pipe,armour,palette,consolidate} from '../geometry.js';
import {BY_ID} from './catalog.js';

// Shared engineering parts; each branch changes the silhouette, equipment and articulated nodes.
export function makeExpandedModel(id,k){
 const {group,fin,torus,muzzle,chassis,cannon,canopy,disposeModel}=k,d=BY_ID[id],p=palette();
 const root=new T.Group();root.name=`Wanxiang_${id}`;const muzzles=[],guns=[],motors=[],legs=[];
 const gun=(parent,pos,length=1.5,r=.12)=>{const c=id==='assault_mech'?makeMilitaryMechCannon(parent,p,pos):['flame_mech','plasma_mech','siege_mech'].includes(id)?makeMilitaryMechWeapon(parent,p,pos,id):cannon(parent,p,pos,length,r);guns.push(c);muzzles.push(c.m);return c.g;};
 const sensor=(parent,pos,size=.6)=>{const r=group(parent,'SearchRadar',pos);cylinder(r,.045,.45,p.steel,[0,-.1,0]);box(r,[size,.25,.08],p.light,[0,.14,0],.03);for(let j=-2;j<=2;j++)box(r,[.018,.17,.02],p.edge,[j*size/6,.14,.05],.005);motors.push([r,'y',1.2]);return r;};
 const emitter=(parent,pos,r=.3)=>{const g=group(parent,'EnergyEmitter',pos);cylinder(g,r,.15,p.dark);cylinder(g,r*.82,.1,p.edge,[0,.1,0]);mesh(g,new T.SphereGeometry(r*.65,20,12),p.glass,[0,.22,0]);for(let j=0;j<4;j++){const a=j*Math.PI/2;box(g,[.07,.36,.09],p.edge,[Math.sin(a)*r,.22,Math.cos(a)*r],.025);}return g;};
 const rocketPod=(parent,pos,n=4)=>{const g=group(parent,'MissilePod',pos);g.rotation.x=-.23;box(g,[.7,.62,1.02],p.light,[0,0,0],.08);box(g,[.61,.53,.06],p.dark,[0,0,.55],.04);for(let j=0;j<n;j++){const x=(j%2-.5)*.29,y=(Math.floor(j/2)-(Math.ceil(n/2)-1)/2)*.23;cylinder(g,.078,.15,p.red,[x,y,.59],'z',.025,12);muzzles.push(muzzle(g,[x,y,.7]));}return g;};
 const vents=(parent,pos,n=6)=>{for(let j=0;j<n;j++)box(parent,[.65,.045,.045],p.dark,[pos[0],pos[1],pos[2]-j*.1],.01);};
 const cab=(parent,pos,scale)=>{canopy(parent,p,pos,scale);box(parent,[scale[0]*1.8,.05,.08],p.edge,[pos[0],pos[1]+.06,pos[2]+scale[2]*.9],.01);};
 const rotor=(parent,pos,r=.65)=>{const hub=group(parent,'RotorHub',pos);cylinder(hub,.12,.2,p.edge);for(let j=0;j<4;j++){const blade=group(hub,'RotorBlade');blade.rotation.y=j*Math.PI/2;box(blade,[.13,.035,r],p.dark,[0,.1,r*.52],.025);}motors.push([hub,'y',19]);return hub;};
 if(d.category==='ground'||d.category==='support'){
  let base;
  if(id==='hover'){
   base=group(root,'HoverChassis');armour(base,[[.55,.8,1.4,.32],[.93,1.05,1.5,.36],[1.18,.76,1.18,.3]],p.teal);
   for(const s of [-1,1]){box(base,[.57,.35,2.8],p.dark,[s*1.12,.4,0],.14);box(base,[.51,.06,2.2],p.glass,[s*1.13,.29,0],.035);box(base,[.62,.15,2.5],p.light,[s*1.1,.7,0],.06);for(const z of [-.9,.9])torus(base,.22,.045,p.edge,[s*1.12,.42,z],[Math.PI/2,0,0]);}
  }else{const c=chassis(root,p,id==='heavy_miner'?'artillery':id==='command'?'engineer':'tank');base=c.body;motors.push(...c.wheels.map(w=>[w,'x',3,'move']));}
  if(id==='heavy_miner'){
   cab(base,[0,1.24,.72],[.72,.5,.54]);box(base,[1.65,.15,1.35],p.dark,[0,1.24,-.8],.04);
   for(const s of [-1,1])box(base,[.16,.68,1.55],p.light,[s*.85,1.53,-.75],.04);box(base,[1.7,.68,.14],p.light,[0,1.53,-1.5],.035);
   for(let j=0;j<13;j++)mesh(base,new T.OctahedronGeometry(.22),p.glass,[Math.sin(j*2.4)*.56,1.65+(j%3)*.12,-.84+Math.cos(j*2.4)*.48]);
   for(const s of [-1,1]){const drill=group(root,'HeavyDrill',[s*.5,.85,2]);mesh(drill,new T.ConeGeometry(.28,.8,20),p.steel,[0,0,0],[Math.PI/2,0,0]);for(let j=0;j<4;j++)torus(drill,.07+j*.053,.025,p.edge,[0,0,.34-j*.17]);motors.push([drill,'z',9,'move']);muzzles.push(muzzle(drill,[0,0,.44]));}
  }else if(id==='command'){
   cab(base,[0,1.28,.64],[.71,.43,.52]);box(base,[1.35,.6,1.35],p.light,[0,1.51,-.65],.07);sensor(base,[0,2.2,-.7],1.2);for(const s of [-1,1]){pipe(base,[[s*.68,1.3,-1.1],[s*.7,2.5,-1.1]],.022,p.dark);mesh(base,new T.SphereGeometry(.06,8,8),p.glow,[s*.7,2.5,-1.1]);}gun(base,[.63,1.76,.3],.7,.055);emitter(base,[-.5,1.85,-.6],.2);
  }else if(id==='rocket'){
   const platform=group(root,'RocketPlatform',[0,1.3,-.22]);cylinder(platform,.55,.19,p.dark);rocketPod(platform,[-.46,.55,0],6);rocketPod(platform,[.46,.55,0],6);vents(base,[0,1.25,-1]);for(const s of [-1,1])pipe(platform,[[s*.34,.1,-.5],[s*.34,.45,.45]],.045,p.steel);
  }else{
   const heavy=id==='heavy_tank',destroyer=id==='destroyer',laser=id==='laser',shield=id==='shield_tank';const top=group(root,'WeaponPlatform',[0,1.24,-.27]);
   armour(top,[[0,heavy?.97:.78,.8,.25],[.48,heavy?.87:.61,destroyer?1:.66,.22],[.58,heavy?.71:.5,.52,.19]],p.teal);
   for(const s of [-1,1]){box(top,[.18,.37,heavy?1.35:.98],p.light,[s*(heavy?.97:.73),.25,-.1],.055);for(let j=0;j<3;j++)cylinder(top,.03,.016,p.edge,[s*.59,.597,-.35+j*.22],'y',.03,6);}
   if(heavy){for(const s of [-1,1])gun(top,[s*.29,.24,.52],2,.15);for(const s of [-1,1])box(base,[.18,.38,1.8],p.teal,[s*1.5,.84,-.15],.06);}
   else if(destroyer){gun(top,[0,.25,.67],3,.14);box(top,[.45,.33,1.1],p.light,[0,.35,-.51],.04);cab(top,[-.44,.59,-.38],[.15,.12,.18]);}
   else if(laser){const frame=group(top,'LaserFork',[0,.27,.53]);for(const s of [-1,1]){box(frame,[.13,.19,1.7],p.edge,[s*.2,0,.68],.035);for(let j=0;j<4;j++)box(frame,[.22,.26,.06],p.dark,[s*.2,0,.15+j*.3],.015);}cylinder(frame,.12,1.3,p.glass,[0,0,.57],'z');muzzles.push(muzzle(frame,[0,0,1.62]));emitter(top,[0,.66,-.27],.32);}
   else {gun(top,[0,.23,.55],id==='hover'?1.3:1.6,.13);if(shield){emitter(top,[0,.72,-.37],.4);for(const s of [-1,1])box(top,[.19,.55,.27],p.glass,[s*.88,.25,-.5],.05);}else{vents(top,[0,.602,-.29],4);}}
  }
 }else if(d.category==='air'){
  const light=id==='light_gunship',beam=id==='beam_gunship',emp=id==='emp_bomber';const hull=group(root,'Airframe');
  armour(hull,[[.15,.3,1.35,.24],[.48,light?.52:.7,1.55,.32],[.82,.3,.8,.22]],p.teal);cab(hull,[0,.65,.57],[.3,.33,.6]);
  if(light){rotor(hull,[0,1.2,0],1.28);box(hull,[.18,.2,1.4],p.light,[0,.4,-1.7],.04);const tail=rotor(hull,[0,.57,-2.2],.34);tail.rotation.z=Math.PI/2;for(const s of [-1,1])pipe(hull,[[s*.43,.35,-.5],[s*.57,.03,-.7],[s*.57,.03,.7]],.04,p.dark);gun(hull,[0,.2,1.06],.65,.08);}
  else if(beam){for(const s of [-1,1]){box(hull,[1.15,.15,.58],p.light,[s*.85,.47,-.2],.04);torus(hull,.5,.095,p.teal,[s*1.33,.49,-.2],[Math.PI/2,0,0]);rotor(hull,[s*1.33,.47,-.2],.44);cylinder(hull,.16,1.35,p.dark,[s*.4,.18,.65],'z');for(let j=0;j<4;j++)torus(hull,.18,.036,p.edge,[s*.4,.18,.25+j*.27]);cylinder(hull,.105,1.1,p.glass,[s*.4,.18,.71],'z');muzzles.push(muzzle(hull,[s*.4,.18,1.4]));}emitter(hull,[0,.85,-.6],.38);}
  else{for(const s of [-1,1]){const w=group(hull,'Wing');w.scale.x=s;fin(w,[[.42,-.8],[emp?2.25:1.85,-.28],[emp?2.32:1.96,.65],[.36,.4]],.48,.11,p.light);fin(w,[[.1,-1],[.9,-1.27],[.88,-1.68],[.13,-1.43]],.65,.085,p.teal);box(w,[.09,.63,.73],p.light,[.38,.84,-1.15],.03,[.15,0,-.27]);cylinder(hull,.26,1.4,p.dark,[s*.88,.35,-.75],'z');torus(hull,.24,.045,p.edge,[s*.88,.35,-1.49]);cylinder(hull,.16,.015,p.glow,[s*.88,.35,-1.52],'z');if(!emp){gun(hull,[s*.49,.26,.79],1.15,.09);box(hull,[.22,.15,.7],p.teal,[s*1.6,.59,0],.04);}}if(emp){for(const z of [-.57,.1,.73]){torus(hull,.45,.075,p.edge,[0,.19,z]);cylinder(hull,.31,.24,p.glass,[0,.17,z],'z');}muzzles.push(muzzle(hull,[0,.05,.3]));}else emitter(hull,[0,.77,-.63],.32);}
  root.position.y=1.15;
 }else if(d.category==='mech'){
  const siege=id==='siege_mech',flame=id==='flame_mech',aa=id==='aa_mech',repair=id==='repair_mech';const wide=siege?1.1:.7;
  const torso=group(root,'MechTorso',[0,1.3,0]);addMilitaryMechTorso(torso,p,wide);
  for(const side of[-1,1])for(const z of siege?[-.68,.68]:[0]){const leg=makeMilitaryMechLeg(root,p,side,[side*(siege?.8:.47),1.282,z]);legs.push({g:leg,phase:side===1?0:Math.PI,restY:leg.position.y});}
  cab(torso,[0,.83,.39],[.3,.2,.13]);vents(torso,[0,1.045,-.1],3);
  if(siege){const cradle=group(torso,'SiegeCradle',[0,.98,-.25]);for(const s of [-1,1]){box(cradle,[.2,.44,1.3],p.light,[s*.4,.2,.1],.055);pipe(cradle,[[s*.3,.1,-.6],[s*.3,.6,.9]],.055,p.steel);}const g=gun(cradle,[0,.49,.2],2.8,.24);g.rotation.x=-.12;for(const s of [-1,1])box(torso,[.52,.38,.5],p.dark,[s*.62,.48,-.72],.05);}
  else if(aa){for(const s of [-1,1]){const rack=makeMechAirDefencePod(torso,p,[s*.96,.59,.07]);muzzles.push(...rack.muzzles);}sensor(torso,[0,1.48,-.13],.92);}
  else if(repair){for(const s of [-1,1]){const arm=group(torso,'RepairArm',[s*.94,.65,.02]);box(arm,[.22,.65,.24],p.light,[0,-.22,.07],.035,[-.35,0,0]);box(arm,[.2,.2,.65],p.teal,[0,-.48,.35],.035);cylinder(arm,.1,.2,p.glass,[0,-.46,.72],'z');muzzles.push(muzzle(arm,[0,-.46,.88]));motors.push([arm,'x',.4,'swing']);}emitter(torso,[0,1.15,-.1],.31);box(torso,[.83,.95,.43],p.light,[0,.52,-.65],.08);}
  else{for(const s of [-1,1]){const arm=group(torso,'WeaponArm',[s*(wide+.26),.66,.08]);cylinder(arm,.2,.25,p.edge,[0,0,0],'x');gun(arm,[0,-.21,.12],flame?.9:id==='plasma_mech'?1.2:1.05,flame?.22:id==='plasma_mech'?.17:.105);box(arm,[.45,.28,.57],p.light,[0,.05,.17],.04);if(flame){addMechFuelTank(torso,p,[s*.49,.53,-.72]);pipe(torso,[[s*.5,.62,-.72],[s*.98,.35,-.4],[s*.98,.32,.4]],.042,p.edge);}}if(id==='plasma_mech'){emitter(torso,[0,1.1,-.1],.34);for(const s of [-1,1])box(torso,[.13,.38,.37],p.glass,[s*.7,.39,.49],.03);}}
 }else if(d.category==='naval'){
  const sub=id==='submarine',large=id==='battleship';const hull=group(root,'Hull');
  if(sub){const body=mesh(hull,new T.CapsuleGeometry(.44,2.7,8,24),p.teal,[0,.52,0],[Math.PI/2,0,0]);body.scale.x=1.15;box(hull,[.47,.6,.72],p.light,[0,1.05,-.25],.16);pipe(hull,[[0,1.2,-.25],[0,1.7,-.25],[0,1.7,.07]],.035,p.dark);for(const s of [-1,1]){fin(hull,[[s*.25,-.7],[s*1,-1.2],[s*.9,-1.45],[s*.22,-1.25]],.5,.06,p.dark);cylinder(hull,.12,.045,p.black,[s*.21,.5,1.77],'z');muzzles.push(muzzle(hull,[s*.21,.5,1.84]));}torus(hull,.3,.05,p.edge,[0,.51,-1.8]);rotor(hull,[0,.51,-1.85],.25).rotation.x=Math.PI/2;}
  else{
   const w=large?.97:.73,len=large?2.7:2.05;fin(hull,[[-w,-len],[w,-len],[w,len*.38],[w*.52,len*.84],[0,len],[-w*.52,len*.84],[-w,len*.38]],.55,.38,p.teal);fin(hull,[[-w*.87,-len*.93],[w*.87,-len*.93],[w*.87,len*.32],[0,len*.91],[-w*.87,len*.32]],.6,.05,p.light);
   box(hull,[w*1.1,.6,large?1.2:.95],p.teal,[0,.91,-.45],.09);box(hull,[w,.32,.61],p.light,[0,1.27,-.43],.06);for(const s of [-1,1]){box(hull,[.05,.14,.45],p.glass,[s*w*.55,1.31,-.31],.014);pipe(hull,[[s*w*.9,.66,-len*.87],[s*w*.9,.9,-len*.8],[s*w*.9,.9,len*.3],[s*w*.53,.9,len*.67]],.018,p.edge);for(let j=0;j<5;j++)cylinder(hull,.015,.22,p.dark,[s*w*.9,.78,-len*.7+j*len*.21]);torus(hull,.13,.035,p.red,[s*w*1.015,.45,-.5],[0,Math.PI/2,0]);}
   if(id==='repair_ship'){box(hull,[1,.56,.85],p.light,[0,.93,.77],.06);for(const s of [-1,1]){const crane=group(hull,'DockCrane',[s*.41,.76,-1.35]);box(crane,[.14,1.2,.14],p.edge,[0,.55,0],.03);box(crane,[.14,.14,1.1],p.light,[0,1.1,.43],.03);pipe(crane,[[0,1.1,.9],[0,.76,1]],.025,p.dark);muzzles.push(muzzle(crane,[0,.74,1]));motors.push([crane,'y',.17,'swing']);}emitter(hull,[0,1.33,.77],.25);}
   else if(id==='missile_ship'){rocketPod(hull,[-.32,.94,.75],4);rocketPod(hull,[.32,.94,.75],4);sensor(hull,[0,1.73,-.45],.75);}
   else if(id==='frigate'){gun(hull,[0,.89,1.07],.92,.1);for(const s of [-1,1])rocketPod(hull,[s*.57,.94,-1.14],2);sensor(hull,[0,1.8,-.43],1);torus(hull,.23,.055,p.glass,[0,.71,-1.62],[Math.PI/2,0,0]);}
   else{for(const z of large?[1.1,-1.76]:[.82]){const turret=group(hull,'DeckTurret',[0,.71,z]);if(large&&z<0)turret.rotation.y=Math.PI;box(turret,[large?.92:.65,.4,.65],p.teal,[0,.17,0],.07);if(large){for(const s of [-1,1])gun(turret,[s*.22,.21,.25],1.65,.11);}else gun(turret,[0,.21,.25],.96,.085);}sensor(hull,[0,1.68,-.5],large?.75:.48);}
   for(const s of [-1,1]){const prop=rotor(hull,[s*.3,.3,-len-.12],.17);prop.rotation.x=Math.PI/2;}
  }
 }
 const merge=g=>{for(const c of [...g.children])if(c.isGroup)merge(c);consolidate(g);};merge(root);
 root.userData={type:'wanxiang-roster',unit:id,family:d.family,version:'0.3.0'};
 return {root,palette:p,muzzles,update(t,moving,recoil=0){root.position.y=d.category==='air'?1.15+Math.sin(t*2)*.055:d.mobility==='hover'?.03+Math.sin(t*3)*.02:0;for(const [g,axis,speed,kind]of motors){if(kind==='move'){if(moving)g.rotation[axis]=t*speed;}else if(kind==='swing')g.rotation[axis]=moving?Math.sin(t*2)*speed:0;else g.rotation[axis]=t*speed;}for(const leg of legs)updateMilitaryFootRig(leg.g,Math.sin(t*5+leg.phase),moving);for(const c of guns)c.g.position.z=c.base-recoil*.16;},dispose(){disposeModel(root);}};
}
