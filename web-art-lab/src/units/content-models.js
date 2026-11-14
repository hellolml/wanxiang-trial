import {addMilitaryMechTorso,makeMilitaryMechLeg} from '../art/military-mech-frame.js';
import {updateMilitaryFootRig} from '../art/military-foot-rig.js';
import {makeMechRotaryAssembly,makeMechTrackingOptics,addMechProtectedCapacitor} from '../art/military-mech-specialists.js';
import * as T from 'three';
import {mesh,box,cylinder,pipe,armour,palette,consolidate} from '../geometry.js';
import {BY_ID} from './catalog.js';
export const CONTENT_MODEL_IDS=new Set(['cryo','jammer','amphibious_builder','base_vehicle','transport','recon_drone','air_transport','interceptor_mech','minigun_mech','mobile_fortress','landing_craft','sonar_boat','carrier']);

// New tactical platforms use physical cargo bays, tools, optical gimbals and launch decks.
// Named moving assemblies survive consolidation and are exported with the model.
export function makeContentModel(id,k){
 const {group,fin,torus,muzzle,chassis,cannon,canopy,disposeModel}=k,d=BY_ID[id],p=palette();
 const root=new T.Group();root.name=`Wanxiang_${id}`;const muzzles=[],guns=[],motors=[],legs=[],doors=[];
 const tool=(parent,pos)=>{const a=group(parent,'Tool',pos);cylinder(a,.15,.25,p.dark,[0,0,0],'x');box(a,[.18,.76,.2],p.edge,[0,.3,.12],.025,[-.3,0,0]);box(a,[.16,.17,.86],p.light,[0,.64,.58],.025);cylinder(a,.08,.25,p.glass,[0,.6,1.08],'z');muzzles.push(muzzle(a,[0,.6,1.25]));motors.push([a,'swing',.12]);return a;};
 const lens=(parent,pos,r=.19)=>{const a=group(parent,'TrackingMirror',pos);cylinder(a,r*1.3,.2,p.dark);box(a,[r*2,.35,r*1.8],p.light,[0,.23,0],.04);cylinder(a,r,.15,p.edge,[0,.24,r],'z');cylinder(a,r*.8,.015,p.glass,[0,.24,r+.09],'z');muzzles.push(muzzle(a,[0,.24,r+.14]));motors.push([a,'scan',.3]);return a;};
 const sensor=(parent,pos,w=1)=>{const a=group(parent,'SensorArray',pos);cylinder(a,.045,.8,p.steel,[0,.1,0]);box(a,[w,.43,.12],p.teal,[0,.61,0],.035);for(let j=-2;j<=2;j++)box(a,[.028,.32,.025],p.glass,[j*w/6,.61,.08],.005);motors.push([a,'y',.7]);return a;};
 const engine=(parent,pos,r=.25)=>{cylinder(parent,r,1.1,p.dark,pos,'z');const [x,y,z]=pos;torus(parent,r,.05,p.edge,[x,y,z-.58]);cylinder(parent,r*.7,.015,p.glow,[x,y,z-.63],'z');};
 const rotor=(parent,pos,r=.65)=>{const hub=group(parent,'Propeller',pos);cylinder(hub,.1,.15,p.edge);for(let j=0;j<4;j++){const a=group(hub,'Blade');a.rotation.y=j*Math.PI/2;box(a,[.12,.035,r],p.dark,[0,0,r*.53],.01);}motors.push([hub,'y',18]);return hub;};
 const gun=(parent,pos,length=1,r=.1)=>{const g=cannon(parent,p,pos,length,r);guns.push(g);muzzles.push(g.m);return g.g;};
 const ramp=(parent,pos,w,len)=>{const g=group(parent,'CargoRamp',pos);box(g,[w,.13,len],p.light,[0,0,len*.5],.035);for(let j=0;j<5;j++)box(g,[w*.9,.035,.045],p.edge,[0,.083,.1+j*len*.19],.008);doors.push(g);return g;};

 let body;
 if(['cryo','jammer','base_vehicle','transport'].includes(id)){
  const c=chassis(root,p,id==='cryo'?'tank':'builder');body=c.body;motors.push(...c.wheels.map(w=>[w,'wheel',3]));
  if(id==='cryo'){
   const top=group(root,'CryogenicTurret',[0,1.32,-.03]);box(top,[1.15,.47,1.18],p.teal,[0,.2,0],.08);
   for(const side of [-1,1]){cylinder(body,.29,.89,p.glass,[side*.6,1.61,-.74],'z');for(const z of [-1.1,-.36])torus(body,.31,.055,p.light,[side*.6,1.61,z]);pipe(top,[[side*.48,.2,-.52],[side*.61,.42,.15],[side*.23,.35,.58]],.07,p.steel);}
   const nozzle=group(top,'ColdMistNozzle',[0,.28,.58]);box(nozzle,[.73,.26,.63],p.light,[0,0,.28],.05);box(nozzle,[.65,.18,.04],p.glass,[0,0,.61],.025);for(let i=-2;i<=2;i++)cylinder(nozzle,.036,.14,p.dark,[i*.11,0,.69],'z');muzzles.push(muzzle(nozzle,[0,0,.81]));
  }else if(id==='jammer'){
   canopy(body,p,[0,1.28,.69],[.67,.46,.53]);box(body,[1.36,.68,1.39],p.light,[0,1.58,-.62],.08);
   const array=group(root,'DirectionalJammer',[0,2.07,-.57]);cylinder(array,.34,.16,p.dark);for(const side of [-1,1]){const panel=group(array,'JammerPanel',[side*.69,.38,0]);panel.rotation.y=side*.37;box(panel,[.62,.85,.11],p.teal,[0,0,0],.05);for(let j=0;j<4;j++)box(panel,[.44,.05,.035],p.glass,[0,-.26+j*.17,.08],.008);}torus(array,.33,.06,p.edge,[0,.55,0]);cylinder(array,.2,.1,p.glass,[0,.55,.06],'z');motors.push([array,'scan',.32]);muzzles.push(muzzle(array,[0,.55,.2]));
  }else{
   const base=id==='base_vehicle';box(body,[1.71,base?1.1:.85,2.13],p.teal,[0,base?1.72:1.57,-.37],.1);box(body,[1.51,.15,1.91],p.light,[0,base?2.34:2.08,-.37],.07);
   box(body,[1.38,.36,.055],p.glass,[0,1.67,.73],.04);for(const side of [-1,1]){box(body,[.055,.28,.62],p.glass,[side*.87,1.7,.37],.02);box(body,[.18,.51,1.5],p.light,[side*.98,1.58,-.48],.045);}
   if(base){sensor(body,[0,2.37,-.65],1.12);for(const side of [-1,1]){const foot=group(body,'DeploymentStabilizer',[side*1.14,.77,-.8]);box(foot,[.57,.2,.24],p.edge,[0,0,0],.03);box(foot,[.14,.35,.16],p.steel,[side*.2,-.25,0],.02);box(foot,[.44,.12,.44],p.dark,[side*.2,-.45,0],.03);}box(body,[1.02,.5,.08],p.dark,[0,1.5,-1.47]);}
   else{box(body,[1.22,.67,.06],p.black,[0,1.45,-1.46],.035);const door=ramp(body,[0,1.1,-1.51],1.27,1.05);door.rotation.x=-1.15;for(const side of [-1,1])cylinder(body,.07,.44,p.dark,[side*.79,2,.51],'z');}
  }
 }else if(['recon_drone','air_transport'].includes(id)){
  body=group(root,'Airframe');const recon=id==='recon_drone';armour(body,[[.2,recon?.24:.63,recon?1.48:1.72,.2],[.62,recon?.39:.81,recon?1.55:1.8,.26],[.94,recon?.23:.66,1.3,.24]],p.teal);canopy(body,p,[0,.76,.87],[recon?.21:.46,.3,.5]);
  for(const side of [-1,1]){const w=group(body,'Wing');w.scale.x=side;fin(w,[[.27,-.5],[recon?2.5:2.08,-.46],[recon?2.38:2.31,.07],[.28,.4]],.72,.085,p.light);fin(w,[[.1,-1.17],[.88,-1.34],[.97,-1.8],[.13,-1.62]],.88,.06,p.teal);box(w,[.075,.53,.66],p.light,[.3,1.11,-1.42],.02,[.15,0,-.25]);if(!recon){engine(body,[side*1.38,.52,-.12],.34);rotor(body,[side*1.38,.57,.52],.64).rotation.x=Math.PI/2;}}
  if(recon){engine(body,[0,.52,-1.3],.19);const optics=group(body,'ObservationGimbal',[0,.11,.57]);mesh(optics,new T.SphereGeometry(.28,16,12),p.dark);cylinder(optics,.16,.08,p.glass,[0,-.08,.24],'z');motors.push([optics,'scan',.28]);sensor(body,[0,.79,-.37],.63);}
  else{box(body,[1.14,.72,.07],p.black,[0,.52,-1.78],.04);const door=ramp(body,[0,.16,-1.81],1.18,1.08);door.rotation.x=-1.03;for(const side of [-1,1]){pipe(body,[[side*.67,.3,.85],[side*.88,-.05,.85],[side*.88,-.05,-.83]],.045,p.dark);box(body,[.31,.24,.78],p.edge,[side*.84,.55,-1.05],.035);}}
 }else if(['interceptor_mech','minigun_mech'].includes(id)){
  body=group(root,'MechTorso',[0,1.3,0]);addMilitaryMechTorso(body,p,.7);
  for(const side of[-1,1]){const g=makeMilitaryMechLeg(root,p,side,[side*.5,1.282,0]);legs.push({g,phase:side===1?0:Math.PI,restY:g.position.y});}
  canopy(body,p,[0,.83,.39],[.26,.2,.14]);
  if(id==='interceptor_mech'){
   const optics=makeMechTrackingOptics(body,p,[0,1.10,-.08]);muzzles.push(optics.m);motors.push([optics.g,'scan',.5]);
   for(const side of[-1,1])addMechProtectedCapacitor(body,p,[side*.67,.38,-.52]);
  }else{
   for(const side of[-1,1]){cylinder(body,.27,.35,p.dark,[side*.85,.60,-.12],'x',.27,24);cylinder(body,.20,.38,p.light,[side*.85,.60,-.12],'x',.20,24);pipe(body,[[side*.89,.5,-.2],[side*1.05,.2,.1],[side*.94,.1,.4]],.055,p.dark);}
   const rotary=makeMechRotaryAssembly(body,p,[.89,.34,.37]);muzzles.push(rotary.m);motors.push([rotary.rotor,'barrel',17]);
   box(body,[.39,.32,.57],p.light,[-.87,.35,.45],.04);
  }
 }else if(id==='mobile_fortress'){
  body=group(root,'MobileAssemblyHull');box(body,[2.91,.62,3.18],p.dark,[0,.86,0],.13);box(body,[2.72,1.3,2.97],p.teal,[0,1.77,-.14],.16);box(body,[2.84,.16,3.08],p.light,[0,2.49,-.14],.09);
  for(const side of [-1,1]){for(const z of [-1.01,1.01]){box(body,[.69,.7,1.66],p.black,[side*1.69,.62,z],.16);for(const offset of [-.45,0,.45]){const wheel=group(body,'FortressRoadWheel',[side*1.95,.62,z+offset]);cylinder(wheel,.26,.13,p.teal,[0,0,0],'x');cylinder(wheel,.09,.16,p.edge,[0,0,0],'x');motors.push([wheel,'wheel',2]);}}tool(body,[side*1.2,2.56,-1.02]);box(body,[.08,.9,1.57],p.black,[side*1.39,1.51,.08],.045);for(let j=0;j<5;j++)box(body,[.09,.07,1.43],p.steel,[side*1.44,1.18+j*.17,.08],.01);}
  const top=group(body,'DefenceTurret',[0,2.64,.74]);box(top,[.82,.37,.68],p.teal,[0,.1,0],.08);gun(top,[0,.13,.34],1.3,.11);sensor(body,[0,2.59,-.93],.85);cylinder(body,.46,.22,p.glass,[0,2.68,-.2]);
 }else{
  body=group(root,'Hull');const carrier=id==='carrier',builder=id==='amphibious_builder',landing=id==='landing_craft',w=carrier?1.2:landing?1:builder?.86:.59,len=carrier?3:landing?2.05:builder?1.91:1.87;
  fin(body,[[-w,-len],[w,-len],[w,len*.7],[w*.6,len],[0,len+.17],[-w*.6,len],[-w,len*.7]],.6,.4,p.teal);box(body,[w*1.8,.075,len*1.65],p.light,[0,.64,-.12],.06);
  if(carrier){box(body,[2.63,.22,5.51],p.dark,[0,.84,-.17],.06);for(const side of [-1,1])box(body,[.055,.015,4.97],p.edge,[side*.76,.967,-.13],.01);for(let j=0;j<9;j++)box(body,[.035,.018,.22],p.light,[0,.976,-2.44+j*.54],.003);box(body,[.73,.95,1.68],p.teal,[-.8,1.44,-.48],.08);box(body,[.79,.26,.91],p.light,[-.8,2.06,-.37],.05);box(body,[.05,.19,.63],p.glass,[-.38,2.06,-.32],.02);sensor(body,[-.8,2.35,-.49],.63);const elevator=group(body,'AircraftElevator',[.59,.989,.75]);box(elevator,[1.05,.07,1.31],p.edge,[0,0,0],.025);box(elevator,[.87,.025,1.13],p.teal,[0,.05,0],.02);motors.push([elevator,'elevator',.09]);box(body,[.09,.53,1.33],p.black,[1.25,.67,.66],.035);}
  else if(landing){for(const side of [-1,1]){box(body,[.18,.8,2.9],p.teal,[side*.9,1.07,-.11],.065);box(body,[.2,.12,2.83],p.light,[side*.9,1.53,-.11],.035);}box(body,[1.63,.16,2.69],p.dark,[0,.79,.07],.045);box(body,[1.57,.75,.67],p.teal,[0,1.19,-1.54],.065);box(body,[1.29,.25,.05],p.glass,[0,1.41,-1.18],.025);const door=ramp(body,[0,.85,1.46],1.57,.78);door.rotation.x=-.71;}
  else if(builder){box(body,[1.15,.72,.88],p.teal,[0,1.04,-1.01],.06);box(body,[.95,.24,.05],p.glass,[0,1.29,-.54],.025);tool(body,[0,.85,.2]);for(const side of [-1,1]){box(body,[.36,.26,1.48],p.edge,[side*.79,.85,.3],.04);box(body,[.14,.67,.17],p.steel,[side*.83,1.2,.72],.025);}box(body,[1.03,.11,.83],p.dark,[0,.78,1.25],.03);}
  else{box(body,[.8,.65,.91],p.teal,[0,1.01,-.15],.07);box(body,[.69,.21,.06],p.glass,[0,1.2,.33],.02);sensor(body,[0,1.36,-.21],.73);const sonar=group(body,'DippingSonar',[0,.93,-1.15]);box(sonar,[.63,.15,.16],p.edge,[0,.39,0],.02);for(const side of [-1,1])box(sonar,[.11,.75,.13],p.steel,[side*.28,.04,0],.02);cylinder(sonar,.2,.39,p.dark,[0,-.31,0]);torus(sonar,.21,.04,p.glass,[0,-.38,0],[Math.PI/2,0,0]);motors.push([sonar,'sonar',.05]);}
  for(const side of [-1,1])rotor(body,[side*.31,.31,-len-.11],.18).rotation.x=Math.PI/2;
 }
 const merge=g=>{for(const child of [...g.children])if(child.isGroup)merge(child);consolidate(g);};merge(root);
 root.position.y=d.category==='air'?1.15:0;
 root.userData={type:'wanxiang-roster',unit:id,family:d.family,version:'0.5.0'};
 return{root,palette:p,muzzles,update(t,moving,recoil=0,state={}){root.position.y=d.category==='air'?1.15+Math.sin(t*2)*.04:0;
  for(const [g,kind,speed]of motors){if(kind==='wheel'){if(moving)g.rotation.x=t*speed;}else if(kind==='swing')g.rotation.x=Math.sin(t*2)*speed;else if(kind==='scan')g.rotation.y=Math.sin(t*.7)*speed;else if(kind==='barrel')g.rotation.z=t*speed*(recoil?1:.2);else if(kind==='elevator')g.position.y=.989+Math.sin(t*.8)*speed;else if(kind==='sonar')g.rotation.x=Math.sin(t)*speed;else g.rotation[kind]=t*speed;}
  for(const leg of legs)updateMilitaryFootRig(leg.g,Math.sin(t*5+leg.phase),moving);for(const c of guns)c.g.position.z=c.base-recoil*.15;
  for(const door of doors)door.rotation.x=state.unloading?-.1:id==='landing_craft'?-.71:-1.05;
 },dispose(){disposeModel(root);}};
}
