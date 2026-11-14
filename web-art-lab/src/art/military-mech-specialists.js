import * as T from 'three';
import {mesh,cylinder,pipe,currentGeometryDetail} from '../geometry.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
const node=(parent,name,pos=[0,0,0])=>{const g=new T.Group();g.name=name;g.position.set(...pos);parent.add(g);return g;};
const plate=(parent,size,mat,pos,rotation=[0,0,0])=>mesh(parent,new RoundedBoxGeometry(...size,1,Math.min(.025,...size.map(v=>v*.2))),mat,pos,rotation);
function ring(g,p,r,width,z,material=p.dark){
 const profile=[[r-.035,0],[r,0],[r,width],[r-.035,width],[r-.035,0]].map(v=>new T.Vector2(...v));
 mesh(g,new T.LatheGeometry(profile,currentGeometryDetail()==='tactical'?16:32),material,[0,0,z],[Math.PI/2,0,0]);
}
export function makeMechRotaryAssembly(parent,p,pos){
 const g=node(parent,'ArmouredRotaryWeapon',pos);
 plate(g,[.59,.49,.53],p.dark,[0,0,.12]);plate(g,[.61,.13,.48],p.ceramic,[0,.29,.12]);
 for(const side of[-1,1]){plate(g,[.08,.38,.50],p.light,[side*.32,.015,.12]);pipe(g,[[side*.21,-.19,-.12],[side*.28,-.27,.17],[side*.22,-.18,.45]],.025,p.rubber);}
 cylinder(g,.245,.29,p.steel,[0,0,.37],'z',.245,24);
 // Housing stays fixed while the six-barrel cluster turns on its own bearing.
 const rotor=node(g,'MinigunRotor',[0,0,.40]);
 cylinder(rotor,.13,.16,p.dark,[0,0,.05],'z',.13,24);
 for(let i=0;i<6;i++){
  const a=i*Math.PI/3,x=Math.sin(a)*.16,y=Math.cos(a)*.16;
  cylinder(rotor,.045,.88,p.steel,[x,y,.49],'z',.045,24);
  const mouth=node(rotor,'RotaryBarrelMouth',[x,y,.91]);ring(mouth,p,.055,.075,0,p.dark);
  cylinder(mouth,.019,.008,p.black,[0,0,.018],'z',.019,16);
 }
 for(const z of[.13,.69])ring(rotor,p,.235,.065,z,p.light);
 // A side ammunition feeder with a separate connector, rather than a huge disc.
 plate(g,[.31,.26,.34],p.light,[-.39,-.03,.10]);pipe(g,[[-.51,0,-.12],[-.57,-.08,.17],[-.33,-.10,.32]],.048,p.dark);
 const m=node(rotor,'Muzzle',[0,0,1.015]);return {g,rotor,m};
}

export function makeMechTrackingOptics(parent,p,pos){
 const g=node(parent,'FastTrackingGimbal',pos);
 cylinder(g,.32,.13,p.dark,[0,0,0],'y',.32,24);cylinder(g,.24,.12,p.steel,[0,.10,0],'y',.24,24);
 for(const side of[-1,1]){plate(g,[.075,.39,.24],p.ceramic,[side*.31,.29,0]);cylinder(g,.10,.09,p.dark,[side*.32,.34,0],'x',.10,20);}
 const head=node(g,'InterceptorOpticalHead',[0,.34,0]);
 plate(head,[.47,.34,.44],p.dark,[0,0,.02]);plate(head,[.49,.11,.43],p.light,[0,.20,.01]);
 cylinder(head,.172,.15,p.steel,[0,0,.25],'z',.172,24);
 ring(head,p,.18,.055,.32,p.dark);cylinder(head,.137,.028,p.glass,[0,0,.33],'z',.137,24);
 // Two small rangefinding apertures separate tracking from the main emitter.
 for(const side of[-1,1]){cylinder(head,.040,.08,p.dark,[side*.20,-.07,.23],'z',.04,16);cylinder(head,.026,.016,p.glass,[side*.20,-.07,.279],'z',.026,16);}
 pipe(g,[[0,.13,-.11],[.18,.22,-.29],[.16,.43,-.20]],.025,p.rubber);
 return {g,head,m:node(head,'Muzzle',[0,0,.393])};
}

export function addMechProtectedCapacitor(parent,p,pos){
 const g=node(parent,'ArmouredInterceptorCapacitor',pos);
 cylinder(g,.17,.64,p.glass,[0,0,0],'y',.17,24);
 for(const y of[-.33,.33])cylinder(g,.215,.085,p.dark,[0,y,0],'y',.215,24);
 for(const side of[-1,1])plate(g,[.095,.62,.32],p.ceramic,[side*.19,0,0]);
 for(const y of[-.17,.17])cylinder(g,.197,.035,p.light,[0,y,0],'y',.197,24);
 pipe(g,[[0,-.34,0],[.12,-.44,.06],[.13,-.39,.25]],.025,p.rubber);
 return g;
}
