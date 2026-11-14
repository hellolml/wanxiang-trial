import * as T from 'three';
import {mesh,box,cylinder,pipe,armour,currentGeometryDetail} from '../geometry.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {installMilitaryFootRig,updateMilitaryFootRig} from './military-foot-rig.js';

// Manufactured armour plates use a restrained chamfer, not soft inflated cubes.
const plate=(parent,size,mat,pos,radius=.025,rotation=[0,0,0])=>mesh(parent,
 Math.min(...size)<(currentGeometryDetail()==='tactical'?.13:.045)?new T.BoxGeometry(...size):new RoundedBoxGeometry(...size,1,Math.min(radius,...size.map(v=>v*.2))),mat,pos,rotation);
function node(parent,name,pos=[0,0,0]){const g=new T.Group();g.name=name;g.position.set(...pos);parent.add(g);return g;}
function piston(parent,a,b,p){
 const start=new T.Vector3(...a),end=new T.Vector3(...b),direction=end.clone().sub(start),length=direction.length();
 const joint=node(parent,'MechHydraulicCylinder',start.toArray());joint.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),direction.normalize());
 cylinder(joint,.048,length*.63,p.dark,[0,length*.315,0],'y',.048,16);
 cylinder(joint,.026,length*.48,p.steel,[0,length*.76,0],'y',.026,16);
 for(const y of[.05,length*.6])cylinder(joint,.063,.043,p.edge,[0,y,0],'y',.063,16);
}

export function addMilitaryMechTorso(torso,p,wide){
 const core=node(torso,'MechLayeredArmour');
 armour(core,[[0,wide*.84,.43,.12],[.12,wide,.49,.14],[.72,wide*.93,.45,.15],[1.01,wide*.61,.30,.12]],p.ceramic);
 plate(core,[wide*1.25,.58,.14],p.dark,[0,.47,.45],.055,[-.15,0,0]);
 plate(core,[wide*1.13,.50,.13],p.light,[0,.48,.535],.05,[-.15,0,0]);
 plate(core,[wide*.70,.075,.035],p.edge,[0,.70,.601],.008);
 for(const side of[-1,1]){
  plate(core,[.28,.53,.62],p.ceramic,[side*wide,.57,-.03],.06,[0,0,side*.12]);
  plate(core,[.13,.34,.43],p.dark,[side*(wide+.16),.53,-.015],.02,[0,0,side*.12]);
  plate(core,[.11,.24,.34],p.light,[side*(wide+.24),.54,.01],.025);
  plate(core,[.23,.10,.18],p.dark,[side*wide*.55,.81,.18],.025);
  plate(core,[.14,.06,.10],p.glass,[side*wide*.55,.82,.28],.014);
 }
 const pack=node(torso,'MechCoolingBackpack',[0,.52,-.53]);
 plate(pack,[wide*1.33,.65,.37],p.dark,[0,0,0],.065);
 plate(pack,[wide*1.25,.48,.12],p.light,[0,.03,-.21],.035);
 for(let i=0;i<5;i++)plate(pack,[wide*.91,.034,.10],p.dark,[0,-.14+i*.072,-.276],.006);
 for(const side of[-1,1]){
  cylinder(pack,.075,.46,p.steel,[side*wide*.62,.02,-.02],'y',.075,20);
  cylinder(pack,.093,.05,p.dark,[side*wide*.62,.26,-.02],'y',.093,20);
 }
 // Inspection fasteners are omitted at tactical distances.
 if(currentGeometryDetail()!=='tactical')for(const side of[-1,1])for(const y of[.31,.62])
  cylinder(core,.027,.027,p.edge,[side*wide*.42,y,.625],'z',.027,6);
 torso.userData.mechFrameRevision=97;
}

export function makeMilitaryMechLeg(root,p,side,pos){
 const leg=node(root,'ArticulatedLeg',pos),out=side*.22;
 cylinder(leg,.21,.40,p.dark,[0,0,0],'x',.21,24);
 cylinder(leg,.16,.44,p.light,[0,0,0],'x',.16,24);
 cylinder(leg,.085,.48,p.steel,[0,0,0],'x',.085,24);
 const upper=node(leg,'MechUpperLeg',[side*.12,-.30,.015]);
 plate(upper,[.37,.51,.37],p.dark,[0,0,0],.055,[0,0,side*.18]);
 plate(upper,[.39,.42,.15],p.ceramic,[side*.045,.015,.22],.055,[0,0,side*.18]);
 plate(upper,[.29,.075,.05],p.light,[side*.045,.13,.305],.009,[0,0,side*.18]);
 const knee=node(leg,'MechKneeAssembly',[out,-.60,.04]);
 cylinder(knee,.215,.46,p.dark,[0,0,0],'x',.215,24);
 cylinder(knee,.17,.49,p.steel,[0,0,0],'x',.17,24);
 cylinder(knee,.12,.52,p.light,[0,0,0],'x',.12,24);
 plate(knee,[.36,.28,.12],p.ceramic,[0,0,.22],.045,[-.20,0,0]);
 const shin=node(leg,'MechShinArmour',[out,-.89,.055]);
 plate(shin,[.32,.40,.30],p.dark,[0,0,0],.045);
 plate(shin,[.43,.39,.16],p.ceramic,[0,.015,.20],.06,[-.12,0,0]);
 plate(shin,[.30,.24,.045],p.light,[0,.025,.29],.015,[-.12,0,0]);
 for(const y of[-.06,.025,.11])plate(shin,[.26,.025,.035],p.dark,[0,y,.319],.004);
 piston(leg,[side*.32,-.15,-.12],[side*.40,-.98,-.11],p);
 pipe(leg,[[side*.20,-.08,-.16],[side*.33,-.35,-.27],[side*.37,-.69,-.23]],.025,p.rubber);
 const foot=node(leg,'MechGroundedFoot',[out,-1.19,.16]);
 plate(foot,[.61,.17,.78],p.rubber,[0,0,0],.045);
 plate(foot,[.56,.10,.70],p.dark,[0,.09,.025],.025);
 plate(foot,[.52,.12,.35],p.light,[0,.145,.18],.04,[-.10,0,0]);
 for(const x of[-.18,0,.18])plate(foot,[.018,.085,.27],p.dark,[x,.17,.23],.002,[-.10,0,0]);
 for(const z of[-.12,.08,.28])plate(foot,[.62,.032,.055],p.steel,[0,-.075,z],.005);
 installMilitaryFootRig(leg,foot,p);
 updateMilitaryFootRig(leg,0,false);
 leg.userData.mechFrameRevision=97;
 return leg;
}

export function makeMilitaryMechCannon(parent,p,pos){
 const g=node(parent,'MechAutocannon',pos);
 plate(g,[.35,.28,.43],p.dark,[0,0,.12],.04);
 plate(g,[.37,.14,.38],p.light,[0,.15,.14],.025);
 for(const side of[-1,1]){
  cylinder(g,.065,.30,p.steel,[side*.20,-.01,.30],'z',.065,20);
  plate(g,[.055,.21,.37],p.ceramic,[side*.20,.03,.12],.018);
 }
 cylinder(g,.075,.67,p.steel,[0,0,.58],'z',.075,24);
 cylinder(g,.12,.35,p.dark,[0,0,.52],'z',.12,24);
 for(const at of[.35,.70])cylinder(g,.137,.045,p.light,[0,0,at],'z',.137,24);
 for(let i=0;i<8;i++){
  const angle=i*Math.PI/4;
  plate(g,[.032,.025,.27],p.black,[Math.sin(angle)*.123,Math.cos(angle)*.123,.52],.004,[0,0,-angle]);
 }
 const profile=[[.09,0],[.12,.05],[.12,.19],[.064,.19],[.064,.065],[.07,0]].map(v=>new T.Vector2(...v));
 mesh(g,new T.LatheGeometry(profile,currentGeometryDetail()==='tactical'?16:32),p.dark,[0,0,.87],[Math.PI/2,0,0]);
 cylinder(g,.062,.012,p.black,[0,0,.895],'z',.062,24);
 const m=node(g,'Muzzle',[0,0,1.11]);
 return {g,m,base:g.position.z};
}
