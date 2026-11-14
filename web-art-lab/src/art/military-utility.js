import * as T from 'three';
import archive from './military-utility-data.js';
import {palette,box,cylinder,pipe,mesh,consolidate} from '../geometry.js';
import {UTILITY_ARMY_COLORS as army} from './military-utility-palette.js';
import {refineUtilityWheels,addUtilityBodyDetail} from './military-utility-detail.js';
import {addWheelSuspension} from './military-wheel-suspension.js';
const group=(parent,name,pos=[0,0,0])=>{const g=new T.Group();g.name=name;g.position.set(...pos);parent.add(g);return g;};
const beam=(parent,a,b,width,material)=>{const from=new T.Vector3(...a),to=new T.Vector3(...b),part=box(parent,[width,from.distanceTo(to),width],material,from.clone().add(to).multiplyScalar(.5).toArray(),.025);part.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),to.sub(from).normalize());return part;};

// Authored four-wheel chassis, plus role equipment. The utility derivative opens
// the rear roof in the importer, rather than hiding another solid cab underneath.
export function makeMilitaryUtility(kind){
 const p=palette(),root=new T.Group(),pickup=kind!=='scout';
 // The reference army uses grey-green painted steel, with pale armour only on
 // small panels. Keep the source atlas shading and separate rubber/glass roles.
 p.army=p.teal.clone();p.army.name='neutral_grey_green_hull';p.army.color.set(army.hull);
 p.teal.color.set('#356f64');p.teal.name='faction_identification_panels';
 p.ceramic.color.set(army.armour);p.light.color.set(army.equipment);p.dark.color.set(army.dark);
 p.light.name=pickup?'engineering_secondary_paint':'recon_secondary_paint';
 p.army.roughness=.79;p.army.clearcoat=.08;p.ceramic.roughness=.78;p.ceramic.clearcoat=.08;p.light.roughness=.72;
 p.glass.color.set('#244b60');p.glass.emissive.set('#17394e');p.glass.emissiveIntensity=.08;p.glass.metalness=.12;root.name=`Wanxiang_${kind}`;
 p.steel.color.set('#4f625a');p.steel.roughness=.52;p.steel.metalness=.56;
 p.rubber.color.set('#202725');p.rubber.roughness=.91;
 const nodes=archive.nodes.map(n=>{
  const object=group(root,n.name,n.translation);if(n.rotation)object.quaternion.fromArray(n.rotation);if(n.scale)object.scale.fromArray(n.scale);
  for(const part of pickup?n.pickupParts??n.parts:n.parts){const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(part.positions,3));geometry.setAttribute('normal',new T.Float32BufferAttribute(part.normals,3));geometry.setAttribute('color',new T.Float32BufferAttribute(part.colors,3));const material=p[part.material==='teal'?'army':part.material];material.vertexColors=true;const m=mesh(object,geometry,material);m.name=`${n.name}_${part.material}`;}
  return object;
 });
 archive.nodes.forEach((n,i)=>n.children.forEach(child=>nodes[i].add(nodes[child])));for(const i of archive.roots)root.add(nodes[i]);root.updateMatrixWorld(true);
 const bounds=new T.Box3().setFromObject(root),body=nodes.find((_,i)=>archive.nodes[i].name==='Hummer_003');body.position.y-=bounds.min.y;body.name='Chassis';
 const wheels=nodes.filter((_,i)=>archive.nodes[i].name.startsWith('Wheel')),muzzles=[];let turret=null,barrel=null,crane=null,forearm=null;
 root.userData={unit:kind,assetSource:archive.source,artRevision:17,preserveArmyPalette:true,utilityBody:pickup?'open-service-bed':'armoured-recon'};
 refineUtilityWheels(wheels,p);addUtilityBodyDetail(body,p,pickup);addWheelSuspension(body,wheels,p);
 const socket=(parent,pos)=>{const m=group(parent,'Muzzle',pos);muzzles.push(m);return m;};
 // Small lamps stay separate from windows; faction panels never tint tyres.
 for(const side of [-1,1]){box(body,[.15,.035,.015],p.glow,[side*.47,.61,1.395],.01);box(body,[.1,.12,.055],p.red,[side*.64,.59,-1.413],.015);}
 const identification=group(body,'FactionIdentification');
 for(const side of [-1,1])box(identification,[.022,.15,.34],p.teal,[side*.688,.70,.17],.012);
 box(identification,[.44,.015,.16],p.teal,[0,1.111,.17],.012);
 consolidate(identification);
 if(pickup){
  box(body,[1.12,.39,.075],p.ceramic,[0,.99,-.072],.035);box(body,[.82,.18,.012],p.glass,[0,1.045,-.114],.013);
  box(body,[1.19,.055,1.21],p.dark,[0,.752,-.734],.025);
  for(const side of [-1,1]){box(body,[.065,.25,1.21],p.army,[side*.595,.865,-.734],.025);box(body,[.37,.19,.58],p.light,[side*.41,.88,-.75],.035);box(body,[.21,.025,.36],p.steel,[side*.41,.99,-.75],.009);}
  box(body,[1.23,.23,.06],p.army,[0,.854,-1.33],.025);
  // Cab-back roll bar and bed rails expose the actual working space.
  pipe(body,[[-.62,.82,-.18],[-.62,1.24,-.18],[.62,1.24,-.18],[.62,.82,-.18]],.026,p.steel);
  crane=group(root,kind==='builder'?'ConstructionCrane':'RepairArm',[kind==='builder'?.15:-.12,.91,-.64]);
  cylinder(crane,.23,.13,p.dark);cylinder(crane,.17,.17,p.edge,[0,.12,0]);
  const shoulder=group(crane,'HydraulicShoulder',[0,.21,0]);
  beam(shoulder,[0,0,0],[0,.59,-.23],.14,p.light);cylinder(shoulder,.115,.25,p.dark,[0,.60,-.23],'x');
  beam(shoulder,[.10,.06,0],[.10,.42,-.24],.045,p.steel);cylinder(shoulder,.065,.25,p.dark,[.1,.22,-.12],'y');
  forearm=group(shoulder,'TelescopicForearm',[0,.6,-.23]);
  beam(forearm,[0,0,0],[0,.12,.72],.12,p.light);beam(forearm,[0,.12,.54],[0,.16,.91],.065,p.steel);
  pipe(shoulder,[[-.09,.02,0],[-.09,.56,-.31],[-.09,.76,.12]],.023,p.dark);
  const tool=group(forearm,kind==='builder'?'ConstructionTool':'RepairWelder',[0,.14,.93]);
  if(kind==='builder'){
   cylinder(tool,.018,.28,p.dark,[0,-.12,0]);box(tool,[.22,.13,.17],p.dark,[0,-.28,0],.02);
   for(const side of [-1,1])box(tool,[.045,.18,.06],p.edge,[side*.075,-.40,0],.01,[0,0,side*.2]);socket(tool,[0,-.48,0]);
   for(const side of [-1,1])box(body,[.16,.17,.49],p.edge,[side*.70,.62,-.80],.02);
  }else{
   cylinder(tool,.085,.25,p.steel,[0,0,.10],'z');cylinder(tool,.055,.03,p.glow,[0,0,.24],'z');socket(tool,[0,0,.27]);
   cylinder(body,.22,.15,p.edge,[.49,.96,-1.07],'x');cylinder(body,.16,.17,p.dark,[.49,.96,-1.07],'x');
   for(const y of [.84,1.04])cylinder(body,.22,.04,p.steel,[-.36,y,-1.1]);cylinder(body,.18,.20,p.glass,[-.36,.94,-1.1]);
  }
  consolidate(shoulder);consolidate(forearm);consolidate(tool);consolidate(crane);
 }else{
  turret=group(root,'ScoutSensor',[0,1.23,-.15]);cylinder(turret,.27,.11,p.dark);cylinder(turret,.25,.05,p.edge,[0,.08,0]);
  box(turret,[.34,.18,.48],p.army,[0,.17,.02],.035);box(turret,[.20,.16,.27],p.dark,[-.23,.19,.01],.025);
  barrel=group(turret,'RecoilCannon',[0,.22,.26]);cylinder(barrel,.052,.79,p.steel,[0,0,.395],'z',.052,16);cylinder(barrel,.075,.29,p.dark,[0,0,.16],'z',.075,16);cylinder(barrel,.069,.12,p.dark,[0,0,.78],'z',.069,16);cylinder(barrel,.037,.012,p.black,[0,0,.846],'z',.037,12);socket(barrel,[0,0,.86]);
  for(const side of [-1,1]){cylinder(turret,.07,.13,p.dark,[side*.15,.31,-.12],'z',.07,12);cylinder(turret,.052,.012,p.glass,[side*.15,.31,-.043],'z',.052,12);}
  pipe(body,[[.54,1.12,-.84],[.54,1.66,-.84],[.49,1.88,-.9]],.013,p.steel);
  box(body,[.34,.17,.32],p.dark,[-.4,1.17,-.97],.035);box(body,[.23,.09,.022],p.glass,[-.4,1.19,-.794],.012);
  consolidate(turret);consolidate(barrel);
 }
 consolidate(body);const restBarrel=barrel?.position.z;
 return {root,palette:p,muzzles,turret,barrel,update(t,moving,recoil=0){for(const wheel of wheels)if(moving)wheel.rotation.x=t*4.5;if(barrel)barrel.position.z=restBarrel-recoil*.1;if(crane)crane.rotation.y=Math.sin(t*.8)*.055;if(forearm)forearm.rotation.x=Math.sin(t*1.6)*.025;},dispose(){const geometries=new Set(),materials=new Set(Object.values(p));root.traverse(o=>{if(o.isMesh){geometries.add(o.geometry);for(const material of Array.isArray(o.material)?o.material:[o.material])materials.add(material);}});for(const g of geometries)g.dispose();for(const material of materials)material.dispose();}};
}
