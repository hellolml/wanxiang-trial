import * as T from 'three';
import {palette,mesh,box,cylinder,pipe,consolidate,currentGeometryDetail} from '../geometry.js';
import {addOpenJetExhaust} from './military-jet-exhaust.js';
import {addAircraftSurfaceDetail,finishAircraftSurface,mergeAircraftSurface} from './military-airframe-detail.js';
import {ROSTER_ARMY_COLORS as army} from './army-roster-finish.js';

// The inspection and packed battlefield models share this airframe. Broad
// manufactured panels survive mobile rasterization without a separate LOD skin.
export function aircraftLoft(sections,material,parent,name){
 const vertices=[],indices=[],segments=24;
 for(const [z,rx,ry,y] of sections)for(let i=0;i<=segments;i++){
  const a=i/segments*Math.PI*2;vertices.push(Math.cos(a)*rx,y+Math.sin(a)*ry,z);
 }
 for(let row=0;row<sections.length-1;row++)for(let i=0;i<segments;i++){
  const a=row*(segments+1)+i,b=a+segments+1;indices.push(a,a+1,b,a+1,b+1,b);
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.setIndex(indices);g.computeVertexNormals();
 const m=mesh(parent,g,material);m.name=name;return m;
}
export function aircraftWing(parent,points,y,material,name){
 const shape=new T.Shape();shape.moveTo(...points[0]);for(const point of points.slice(1))shape.lineTo(...point);shape.closePath();
 const g=new T.ExtrudeGeometry(shape,{depth:.085,steps:1,bevelEnabled:true,bevelSegments:2,bevelSize:.028,bevelThickness:.018});g.rotateX(Math.PI/2);
 const assembly=new T.Group();assembly.name=name;parent.add(assembly);mesh(assembly,g,material,[0,y,0]);consolidate(assembly);return assembly;
}
export function makeMilitaryInterceptor(){
 const root=new T.Group(),airframe=new T.Group(),p=palette();root.name='Wanxiang_interceptor';airframe.name='Aircraft';root.add(airframe);
 p.teal.color.set('#356f64');p.army=p.teal.clone();p.army.color.set(army.hull);p.army.name='neutral_grey_green_hull';
 p.light.color.set('#748675');p.ceramic.color.set(army.armour);p.dark.color.set(army.dark);p.steel.color.set(army.steel);p.edge.color.set(army.hardware);
 for(const m of [p.army,p.light,p.ceramic]){m.roughness=.79;m.metalness=.16;m.clearcoat=.1;}
 p.rubber.color.set(army.rubber);p.rubber.roughness=.96;p.rubber.metalness=0;p.steel.roughness=.47;p.steel.metalness=.58;
 p.glass.color.set('#203c49');p.glass.emissive.set('#08141b');p.glass.emissiveIntensity=.12;p.glass.roughness=.18;
 // Rounded shoulder, tapering radome and an elliptical cockpit give the body
 // a continuous silhouette instead of a stack of flat rectangular plates.
 const sections=[[-1.73,0,0,.47],[-1.50,.40,.20,.48],[-.92,.53,.27,.49],[-.20,.52,.29,.49],[.60,.38,.26,.50],[1.14,.25,.18,.48],[1.65,.09,.08,.43],[1.84,0,0,.40]];aircraftLoft(sections,p.army,airframe,'SculptedFuselage');
 aircraftLoft([[.95,0,0,.49],[1.02,.23,.155,.48],[1.37,.16,.12,.46],[1.72,.055,.05,.42],[1.84,0,0,.40]],p.dark,airframe,'RadarNose');
 const frame=mesh(airframe,new T.SphereGeometry(1,24,16),p.dark,[0,.74,.52]);frame.scale.set(.29,.245,.62);frame.name='CockpitFrame';
 const glass=mesh(airframe,new T.SphereGeometry(1,24,16),p.glass,[0,.775,.53]);glass.scale.set(.256,.224,.565);glass.name='CockpitGlass';
 pipe(airframe,Array.from({length:9},(_,i)=>{const a=Math.PI*i/8;return [Math.cos(a)*.262,.775+Math.sin(a)*.228,.36];}),.016,p.light);
 box(airframe,[.055,.035,.58],p.light,[0,.982,.20],.013,[-.13,0,0]);
 const identification=new T.Group();identification.name='FactionIdentification';airframe.add(identification);
 const guns=[],muzzles=[];
 for(const side of [-1,1]){
  aircraftWing(airframe,[[.35,.44],[side*2.05,-.64],[side*1.98,-1.10],[side*.44,-.64]].map(([x,z],i)=>[i===0?side*x:x,z]),.54,p.army,'SweptWing');
  aircraftWing(airframe,[[side*.71,-.08],[side*1.81,-.74],[side*1.76,-.94],[side*.73,-.43]],.560,p.dark,'InsetWingPanel');
  aircraftWing(airframe,[[side*.75,-.13],[side*1.77,-.76],[side*1.73,-.88],[side*.77,-.41]],.578,p.ceramic,'WingServicePanel');
  box(airframe,[.07,.025,.10],side<0?p.red:p.glass,[side*1.97,.558,-.86],.012);
  aircraftWing(airframe,[[side*.43,-1.00],[side*1.12,-1.37],[side*1.09,-1.66],[side*.27,-1.48]],.66,p.light,'Tailplane');
  const rudder=aircraftWing(airframe,[[0,-1.00],[.35,-1.23],[.44,-1.64],[0,-1.48 ]].map(([x,z])=>[side*x,z]),0,p.army,'TwinRudder');rudder.rotation.z=side*Math.PI/2;rudder.position.set(side*.31,.62,0);
  box(identification,[.085,.02,.40],p.teal,[side*1.60,.566,-.64],.009,[0,side*.30,0]);
  // Recessed intake, dark duct and concentric nozzle make the propulsion read
  // as machinery; amber trim is limited to a narrow exhaust heat shield.
  box(airframe,[.34,.24,.56],p.dark,[side*.55,.41,.05],.045);
  box(airframe,[.27,.14,.025],p.black,[side*.55,.42,.343],.025);
  mesh(airframe,new T.CylinderGeometry(.245,.22,1.50,currentGeometryDetail()==='tactical'?16:24,1,true),p.army,[side*.58,.42,-.79],[Math.PI/2,0,0]);
  addOpenJetExhaust(airframe,p,[side*.58,.42,-1.60],.235);
  box(airframe,[.20,.10,.32],p.light,[side*.87,.385,-.31],.02);
  const gun=new T.Group();gun.name='RecoilCannon';gun.position.set(side*.44,.33,.71);airframe.add(gun);
  cylinder(gun,.075,.48,p.steel,[0,0,.24],'z',.075,16);cylinder(gun,.053,.016,p.black,[0,0,.486],'z',.053,16);
  const muzzle=new T.Group();muzzle.name='Muzzle';muzzle.position.set(0,0,.51);gun.add(muzzle);muzzles.push(muzzle);guns.push(gun);consolidate(gun);
 }
 addAircraftSurfaceDetail(airframe,p,{id:'interceptor',sections,wingY:.54,flaperons:[[.86,-.65],[1.92,-.98],[1.88,-1.035],[.86,-.73]],cockpit:{x:0,y:.775,z:.53,rx:.256,ry:.224,rz:.565}});
 finishAircraftSurface(root);consolidate(identification);consolidate(airframe);root.position.y=1.15;
 root.userData={unit:'interceptor',artRevision:106,preserveArmyPalette:true,airframeStyle:'olive-twin-engine-interceptor'};
 const refitGuns=[];
 const model={root,palette:p,muzzles,update(t,moving,recoil=0){root.position.y=1.15+Math.sin(t*2)*.045;for(const gun of guns)gun.position.z=.71-recoil*.06;for(const gun of refitGuns)gun.position.z=.48-recoil*.055;},dispose(){const gs=new Set(),ms=new Set(Object.values(p));root.traverse(o=>{if(o.isMesh){gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])ms.add(m);}});gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());}};
 model.addInterceptorRefit=level=>{
  const kit=new T.Group();kit.name=`InterceptorMk${level}Avionics`;kit.userData={upgradeComponent:true,level};airframe.add(kit);
  for(const side of[-1,1]){
   box(kit,[.20,.25,.36],p.army,[side*.75,.39,.49],.03);
   const gun=new T.Group();gun.name='IntegratedRefitCannon';gun.position.set(side*.75,.29,.48);kit.add(gun);
   cylinder(gun,.06,.70,p.steel,[0,0,.35],'z',.06,20);
   cylinder(gun,.08,.10,p.dark,[0,0,.67],'z',.08,20);cylinder(gun,.038,.015,p.black,[0,0,.73],'z',.038,16);
   const tip=new T.Group();tip.name='Muzzle';tip.position.set(0,0,.75);gun.add(tip);muzzles.push(tip);refitGuns.push(gun);
  }
  if(level===3){
   const avionics=new T.Group();avionics.name='StreamlinedAvionicsFairing';kit.add(avionics);
   aircraftLoft([[-1.13,.13,.04,.75],[-1.0,.18,.065,.75],[-.50,.20,.07,.76],[-.30,.12,.035,.77]],p.light,avionics,'DorsalAvionicsShell');
   for(let j=0;j<4;j++)box(avionics,[.17,.016,.03],p.dark,[0,.825,-.98+j*.12],.004);
   const optics=new T.Group();optics.name='VentralTargetingOptics';optics.position.set(0,.25,1.18);kit.add(optics);
   mesh(optics,new T.SphereGeometry(.087,20,12),p.dark);
   cylinder(optics,.064,.06,p.steel,[0,0,.073],'z',.064,20);cylinder(optics,.048,.012,p.glass,[0,0,.109],'z',.048,20);
   const tip=new T.Group();tip.name='Muzzle';tip.position.set(0,0,.128);optics.add(tip);muzzles.push(tip);
   for(const side of[-1,1])aircraftWing(kit,[[side*1.42,-.60],[side*1.87,-.76],[side*1.82,-.91],[side*1.40,-.73]],.58,p.light,'ReinforcedWingtipPanel');
  }
  finishAircraftSurface(kit);mergeAircraftSurface(kit);return model;
 };
 return model;
}
