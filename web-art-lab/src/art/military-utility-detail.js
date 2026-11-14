import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {box,cylinder,mesh,consolidate,currentGeometryDetail} from '../geometry.js';

// Manufactured panel edges need a single chamfer, rather than the rounded
// multi-segment bevel used by bulky cast hulls.
const plate=(parent,dimensions,material,position,radius)=>currentGeometryDetail()==='tactical'?
 box(parent,dimensions,material,position,radius):
 mesh(parent,new RoundedBoxGeometry(...dimensions,1,Math.min(radius,...dimensions.map(d=>d*.45))),material,position);

// Curved sidewalls and recessed rims retain the imported wheel pivots and tyre
// footprint. Tread blocks rotate with the wheel, including the packed battle rig.
export function refineUtilityWheels(wheels,p,options={}){
 const tactical=currentGeometryDetail()==='tactical',segments=tactical?16:(options.radialSegments??32);
 for(const wheel of wheels){
  const tyre=wheel.children.find(o=>o.isMesh&&o.material===p.rubber);
  const rim=wheel.children.find(o=>o.isMesh&&o.material===p.steel);
  if(!tyre||!rim)continue;
  tyre.geometry.computeBoundingBox();const bounds=tyre.geometry.boundingBox,center=bounds.getCenter(new T.Vector3());
  const radius=(bounds.max.y-bounds.min.y)/2,half=(bounds.max.x-bounds.min.x)/2;
  const profile=tactical?
   [[.39,-1],[.9,-1],[1,-.6],[1,.6],[.9,1],[.39,1]]:
   [[.39,-1],[.79,-1],[.96,-.78],[1,-.48],[1,.48],[.96,.78],[.79,1],[.39,1]];
  const g=new T.LatheGeometry(profile.map(([r,x])=>new T.Vector2(r*radius,x*half)),segments);
  g.rotateZ(-Math.PI/2);g.translate(center.x,center.y,center.z);
  g.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count*3).fill(.88),3));
  tyre.geometry.dispose();tyre.geometry=g;tyre.name='CurvedAllTerrainTyre';
  const side=Math.sign(wheel.position.x),face=center.x+side*half;
  const rimProfile=[[.02,-.024],[.085,-.025],[.13,-.010],[.145,0],[.148,-.010],[.13,-.035]];
  if(side>0)rimProfile.reverse();
  const rg=new T.LatheGeometry(rimProfile.map(([r,x])=>new T.Vector2(r,face+side*x)),tactical?12:segments);
  rg.rotateZ(-Math.PI/2);rg.translate(0,center.y,center.z);rim.geometry.dispose();rim.geometry=rg;rim.name='RecessedMilitaryWheelRim';
  const rp=rg.attributes.position,tints=new Float32Array(rp.count*3);
  for(let i=0;i<rp.count;i++){
   const shade=.48+.32*Math.min(1,Math.hypot(rp.getY(i)-center.y,rp.getZ(i)-center.z)/.148);
   tints.fill(shade,i*3,i*3+3);
  }
  rg.setAttribute('color',new T.Float32BufferAttribute(tints,3));
  const tread=new T.Group();tread.name='RotatingTyreTread';wheel.add(tread);
  const count=tactical?0:(options.treadRows??24);
  for(let i=0;i<count;i++)for(const shoulder of [-1,1]){
   const angle=i*Math.PI*2/count+shoulder*.045,part=mesh(tread,new T.BoxGeometry(half*.78,.008,tactical?.046:.029),p.rubber,[center.x+shoulder*half*.46,center.y+Math.cos(angle)*(radius-.005),center.z+Math.sin(angle)*(radius-.005)]);
   part.rotation.x=angle;part.rotation.y=shoulder*.22;
  }
  cylinder(tread,.047,.020,p.army,[face+side*.005,center.y,center.z],'x',.047,16);
  // These hub bolts are useful in the inspection view; omit sub-pixel screws
  // from the tactical version without flattening the wheel itself.
  if(!tactical)for(let i=0;i<5;i++){
   const angle=i*Math.PI*2/5;
   cylinder(tread,.010,.009,p.light,[face+side*.007,center.y+Math.cos(angle)*.07,center.z+Math.sin(angle)*.07],'x',.010,8);
  }
  consolidate(tread);
  const hub=new T.Group();hub.name='RollingHubGeometry';hub.userData.rollingGeometry=true;hub.position.copy(center).negate();
  for(const part of [...wheel.children])hub.add(part);
  wheel.add(hub);wheel.position.add(center.clone().multiply(wheel.scale).applyQuaternion(wheel.quaternion));
 }
 const stations=[];
 for(const wheel of wheels){let station=stations.find(pair=>Math.abs(pair[0].position.z-wheel.position.z)<.03);if(!station){station=[];stations.push(station);}station.push(wheel);}
 for(const station of stations){const position=station.reduce((sum,wheel)=>sum+wheel.position.z,0)/station.length;for(const wheel of station)wheel.position.z=position;}
}

export function addUtilityBodyDetail(body,p,pickup){
 const detail=new T.Group();detail.name='UtilityArmourDetail';body.add(detail);
 // Separate lower door reinforcement from the glass, with a dark recessed
 // border and painted inset. Keep the existing faction plates on the exterior.
 for(const side of [-1,1]){
  plate(detail,[.014,.30,.66],p.dark,[side*.684,.688,.22],.014);
  plate(detail,[.014,.263,.616],p.army,[side*.686,.691,.22],.014);
  plate(detail,[.016,.026,.125],p.dark,[side*.703,.835,.07],.005);
  plate(detail,[.06,.045,.12],p.light,[side*.693,.60,.49],.012);
  plate(detail,[.06,.045,.12],p.light,[side*.693,.78,.49],.012);
  plate(detail,[.17,.075,.71],p.dark,[side*.705,.435,.23],.018);
  plate(detail,[.155,.015,.56],p.steel,[side*.712,.476,.23],.006);
  // Armoured windscreen visor, deliberately limited to the cab front.
  plate(detail,[.035,.043,.34],p.army,[side*.56,1.116,.35],.012);
  plate(detail,[.09,.08,.055],p.army,[side*.50,.55,1.423],.014);
  cylinder(detail,.026,.09,p.dark,[side*.50,.552,1.447],'x',.026,16);
 }
 // A raised cooling grille is integrated into the bonnet rather than appearing
 // as floating painted stripes. The source hood has its own stepped geometry.
 plate(detail,[.40,.017,.22],p.dark,[0,.793,1.065],.006);
 for(let i=0;i<5;i++)plate(detail,[.345,.012,.014],p.light,[0,.806,.986+i*.039],.003);
 plate(detail,[1.15,.055,.08],p.army,[0,.482,1.422],.018);
 if(!pickup){
  plate(detail,[.38,.045,.36],p.dark,[.30,1.115,-.63],.014);
  plate(detail,[.34,.035,.32],p.army,[.30,1.148,-.63],.014);
  for(const x of [.19,.41])plate(detail,[.034,.026,.345],p.light,[x,1.175,-.63],.005);
 }
 consolidate(detail);
}
