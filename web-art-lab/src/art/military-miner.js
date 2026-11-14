import * as T from 'three';
import {makeMilitarySixWheel} from './military-six-wheel.js';
import {box,cylinder,pipe,mesh,consolidate} from '../geometry.js';

const group=(parent,name,pos=[0,0,0])=>{const g=new T.Group();g.name=name;g.position.fromArray(pos);parent.add(g);return g;};
const merge=g=>{for(const c of [...g.children])if(c.isGroup)merge(c);consolidate(g);};

// Both collectors use the same authored cab and articulated axles as the other
// army trucks. Their open hopper, cutting tool and heavy separator remain real
// geometry in inspection, packed battle and mid-distance instanced rendering.
export function makeMilitaryMiner(kind){
 const heavy=kind==='heavy_miner',model=makeMilitarySixWheel(kind),{root,palette:p,wheels,muzzles}=model;
 const chassis=root.getObjectByName('Chassis'),bed=root.getObjectByName('LauncherBed');bed.name='OreHopper';
 p.light.color.set('#7b805b');p.light.roughness=.8;
 p.ore=new T.MeshStandardMaterial({color:'#526763',roughness:.93,metalness:.03,vertexColors:true});
 p.glass.color.set('#427d89');p.glass.emissive.set('#194b56');p.glass.emissiveIntensity=.08;
 const drills=[];
 // Solid base, sloped side skirts and rear discharge gate surround exposed ore.
 box(bed,[1.17,.10,2.16],p.steel,[0,.13,0],.028);
 for(const side of[-1,1]){
  box(bed,[.075,.49,2.08],p.army,[side*.60,.38,0],.035);
  box(bed,[.14,.08,2.18],p.light,[side*.62,.66,0],.025);
  for(const z of[-.77,.02,.77]){
   box(bed,[.065,.46,.10],p.dark,[side*.654,.37,z],.012);
   cylinder(bed,.035,.05,p.edge,[side*.69,.58,z],'x',.035,12);
  }
 }
 box(bed,[1.21,.48,.065],p.army,[0,.38,-1.05],.035);
 box(bed,[1.20,.48,.065],p.dark,[0,.38,1.05],.035);
 for(const side of[-1,1])cylinder(bed,.052,.18,p.steel,[side*.44,.18,-1.105],'x',.052,16);
 // Connected low heaps replace the former bright crystals hovering over a tray.
 for(let i=0;i<9;i++){
  const x=(i%3-1)*.31,z=(Math.floor(i/3)-1)*.52;
  const geometry=new T.IcosahedronGeometry(.27,1),pos=geometry.attributes.position,normal=geometry.attributes.normal,colors=[];
  for(let v=0;v<pos.count;v++){
   const top=(pos.getY(v)/.27+1)*.5,shade=.56+top*.25+Math.max(0,normal.getY(v))*.12;
   const vein=.5+.5*Math.sin(pos.getX(v)*19+pos.getZ(v)*13+i*2.1);
   colors.push(shade*(.91+vein*.09),shade,shade*(.94+vein*.06));
  }
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const ore=mesh(bed,geometry,p.ore,[x,.39+(i%2)*.05,z],[i*.3,i*1.7,0]);ore.scale.set(1,.66,1.24);
 }
 const drill=(x,y=.56)=>{
  const mount=group(chassis,'MiningToolMount',[x,y,1.47]);
  box(mount,[.36,.31,.30],p.dark,[0,0,0],.055);
  cylinder(mount,.11,.35,p.steel,[0,0,.20],'z',.11,24);
  const rotor=group(mount,'MiningDrill',[0,0,.39]);
  cylinder(rotor,.17,.40,p.dark,[0,0,.12],'z',.17,24);
  mesh(rotor,new T.ConeGeometry(.25,.63,24),p.steel,[0,0,.48],[Math.PI/2,0,0]);
  // Staggered carbide teeth trace the cutter taper. Their entire silhouette
  // rotates with the drill; the hydraulic support remains attached to the cab.
  for(let ring=0;ring<3;ring++)for(let tooth=0;tooth<6;tooth++){
   const angle=tooth*Math.PI/3+ring*.35,r=.19-ring*.053;
   box(rotor,[.08,.10,.12],p.edge,[Math.cos(angle)*r,Math.sin(angle)*r,.29+ring*.16],.013,[0,0,angle]);
  }
  muzzles.push(group(rotor,'Muzzle',[0,0,.815]));drills.push(rotor);return mount;
 };
 drill(heavy?-.35:0);if(heavy)drill(.35);
 const hydraulics=group(chassis,'MiningHydraulics');
 for(const side of[-1,1]){
  pipe(hydraulics,[[side*.41,.58,1.47],[side*.56,.63,1.28],[side*.56,.81,.88]],.035,p.dark);
  box(hydraulics,[.12,.26,.17],p.light,[side*.58,.69,1.10],.02);
 }
 const separator=()=>{
  const g=group(bed,'OreSeparator',[0,.81,-.68]);g.userData={upgradeComponent:true,level:heavy?1:3};
  box(g,[.96,.32,.59],p.army,[0,0,0],.06);
  for(let n=0;n<5;n++)cylinder(g,.065,.85,p.steel,[0,.19,-.22+n*.11],'x',.065,20);
  for(const side of[-1,1])box(g,[.095,.29,.66],p.light,[side*.50,.14,0],.025);
  box(g,[.38,.24,.44],p.dark,[0,-.11,-.47],.03);
  return g;
 };
 if(heavy)separator();
 let refit=1;
 model.addMinerRefit=level=>{
  if(level<=refit)return model;
  const kit=group(chassis,`Mk${level}_ChassisEquipment`);kit.userData={upgradeComponent:true,level};
  if(refit<2){
   drill(heavy?-.63:-.42,.62);
   for(const side of[-1,1]){
    box(kit,[.075,.25,2.11],p.army,[side*.61,1.66,-1.04],.025);
    pipe(kit,[[side*.61,1.71,-1.89],[side*.61,1.88,-1.89],[side*.61,1.88,-.26],[side*.61,1.71,-.26]],.028,p.steel);
   }
  }
  if(level===3){
   drill(heavy?.63:.42,.62);
   if(!heavy)separator();
   const filter=group(kit,'MinerDustFilter',[0,1.56,-2.13]);
   box(filter,[.81,.28,.25],p.light,[0,0,0],.04);
   for(let n=0;n<4;n++)box(filter,[.55,.035,.055],p.dark,[0,.155,-.08+n*.054],.005);
  }
  merge(root);refit=level;root.userData.minerRefit=level;return model;
 };
 model.update=(t,moving)=>{for(const wheel of wheels)if(moving)wheel.rotation.x=t*4.5;for(const rotor of drills)if(moving)rotor.rotation.z=t*7;};
 model.dispose=()=>{const geometries=new Set(),materials=new Set(Object.values(p));root.traverse(o=>{if(o.isMesh){geometries.add(o.geometry);materials.add(o.material);}});for(const g of geometries)g.dispose();for(const m of materials)m.dispose();};
 root.userData={...root.userData,artRevision:44,utilityBody:heavy?'six-wheel-ore-processor':'six-wheel-mineral-collector',preserveArmyPalette:true};merge(root);return model;
}
