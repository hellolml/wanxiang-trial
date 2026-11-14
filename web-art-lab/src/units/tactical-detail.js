import * as T from 'three';
import {box,cylinder,mesh,pipe,V} from '../geometry.js';

const tracked=new Set(['tank','heavy_tank','destroyer','artillery','rocket','laser','shield_tank','flamer','cryo','heavy_miner']);
const gunPlatforms=new Set(['tank','heavy_tank','destroyer','artillery','turret','artillery_tower']);
const planes=new Set(['interceptor','bomber','heavy_interceptor','emp_bomber']);

// These are broad, manufactured features that remain visible after rasterization
// on a phone, rather than rows of sub-pixel rivets. Everything is baked into the
// existing single instanced draw and stays inside the original platform envelope.
export function addTacticalDetails(model,d){
 const {root,palette:p}=model,features=[];
 const group=(name,parent=root)=>{const g=new T.Group();g.name=name;parent.add(g);features.push(name);return g;};
 const flat=(parent,size,material,position,rotation=[0,0,0])=>mesh(parent,new T.BoxGeometry(...size),material,position,rotation);
 const beam=(parent,a,b,width,material)=>{const from=V(...a),to=V(...b),g=flat(parent,[width,from.distanceTo(to),width],material,from.clone().add(to).multiplyScalar(.5).toArray());g.quaternion.setFromUnitVectors(V(0,1,0),to.sub(from).normalize());return g;};
 // Four cross-section faces form a machined chamfer, not a high-poly round tube.
 // Bypass the generic torus quality substitution: this tessellation is deliberate.
 const ring=(parent,r,tube,material,position,rotation=[0,0,0])=>{const m=new T.Mesh(new T.TorusGeometry(r,tube,4,16),material);m.position.set(...position);m.rotation.set(...rotation);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;};
 if(tracked.has(d.id)){
  const imported=root.userData.assetSource==='ITHappy Military Free / Tank_006',trackX=imported?.88:1.49,trackY=imported?.62:.97,wheelY=imported?.26:.59,wheelR=imported?.15:.29;
  const g=group('TacticalTrackShoes'),length=['artillery','heavy_miner'].includes(d.id)?3.6:3.15,half=length*.37;
  for(const side of [-1,1]){
   // Outer shoe edges and a dark inner belt create an actual tread channel.
   for(let i=0;i<9;i++)flat(g,[.06,.075,.16],p.steel,[side*trackX,trackY,-half+i*half/4]);
   for(const z of [-half,half]){if(!imported)ring(g,wheelR,.025,p.steel,[side*(trackX-.014),wheelY,z],[0,Math.PI/2,0]);cylinder(g,imported?.07:.115,.03,p.edge,[side*(trackX-.003),wheelY,z],'x',imported?.07:.115,12);}
  }
  const turret=root.getObjectByName('Turret')??root.getObjectByName('WeaponPlatform');
  if(turret){const g=group('TacticalTurretBearing',turret);cylinder(g,.6,.065,p.black,[0,-.01,0],'y',.6,20);cylinder(g,.57,.055,p.edge,[0,.035,0],'y',.57,20);}
 }
 if(gunPlatforms.has(d.id)){
  for(const muzzle of model.muzzles){const g=group('TacticalMachinedMuzzle',muzzle),r=d.structure?.175:d.id==='artillery'?.18:d.id==='heavy_tank'?.15:.13;
   ring(g,r*1.23,.025,p.steel,[0,0,-.115]);cylinder(g,r*.82,.02,p.black,[0,0,-.103],'z',r*.82,16);
  }
 }
 if(planes.has(d.id)){
  const g=group('TacticalAirframeSeams'),expanded=['heavy_interceptor','emp_bomber'].includes(d.id);
  for(const s of [-1,1]){
   // Broad access panels and a wing-root seam separate the wing from the fuselage.
   box(g,[.16,.045,.57],p.edge,[s*(expanded?1.3:1.39),expanded?.615:.6,.16],.013,[0,-s*.24,0]);
   box(g,[.43,.07,.24],p.teal,[s*(expanded?1.45:1.58),expanded?.605:.58,.34],.025);
   const x=s*(expanded?.88:.78),y=expanded?.35:.41,z=expanded?-1.51:-1.09;
   ring(g,expanded?.205:.177,.026,p.steel,[x,y,z]);cylinder(g,expanded?.13:.115,.045,p.glow,[x,y,z-.005],'z',expanded?.13:.115,16);
  }
 }
 if(d.id==='hq'){
  const g=group('TacticalCommandCornices');
  // Stepped eaves, inset roof and a continuous observation-floor reveal.
  box(g,[2.17,.045,2.17],p.dark,[0,3.496,-.39],.04);
  for(const s of [-1,1]){
   flat(g,[2.45,.065,.085],p.edge,[0,3.50,-.39+s*1.2]);flat(g,[.085,.065,2.45],p.edge,[s*1.2,3.50,-.39]);
   flat(g,[2.21,.045,.04],p.black,[0,1.997,-.39+s*1.18]);flat(g,[.04,.045,2.21],p.black,[s*1.18,1.997,-.39]);
  }
 }
 if(d.id==='factory'){
  const g=group('TacticalFactoryPortal');
  for(const side of [-1,1])flat(g,[.045,.98,.045],p.edge,[side*1.47,1.59,2.09]);
  flat(g,[2.1,.045,.05],p.black,[0,2.33,2.10]);
  const stacks=group('TacticalExhaustCollars');for(const x of [-1.54,1.54]){
   for(const y of [3.20,3.58])cylinder(stacks,.195,.065,p.edge,[x,y,-1.42],'y',.195,16);
   ring(stacks,.195,.028,p.steel,[x,3.75,-1.42],[Math.PI/2,0,0]);
  }
 }
 if(d.id==='extractor'){
  if(root.userData.artRevision===13){
   // The authored saddle and connected manifold already carry these details.
   // Legacy overlays occupy the wrong pivot and clutter the new mechanisms.
   features.push('TacticalPumpCrossbracing','TacticalPumpManifold');
  }else{
  const g=group('TacticalPumpCrossbracing');
  for(const z of [-.25,.39]){beam(g,[-.46,.81,z],[.46,1.63,z],.095,p.steel);beam(g,[.46,.81,z],[-.46,1.63,z],.095,p.steel);}
  flat(g,[1.03,.1,.2],p.edge,[0,1.83,.12]);
  const plumbing=group('TacticalPumpManifold');pipe(plumbing,[[-.71,.44,.42],[-.71,.44,1.03],[.7,.44,1.03],[.7,.59,.67]],.072,p.dark);
  for(const x of [-.62,.62])cylinder(plumbing,.12,.085,p.edge,[x,.44,1.03],'x',.12,12);
  cylinder(plumbing,.17,.075,p.light,[0,.54,1.03],'y',.17,12);flat(plumbing,[.42,.055,.065],p.edge,[0,.60,1.03]);
  }
 }
 if(['turret','aa_tower','artillery_tower'].includes(d.id)){
  const g=group('TacticalDefenceFoundation'),r=d.radius;
  cylinder(g,r*.73,.085,p.steel,[0,.444,0],'y',r*.7,20);
  for(const s of [-1,1])for(const x of [-1,1])box(g,[.24,.14,.29],p.dark,[x*r*.7,.5,s*r*.7],.04);
 }
 root.userData.tacticalDetails=features;return features;
}
