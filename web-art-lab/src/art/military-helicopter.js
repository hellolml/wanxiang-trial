import * as T from 'three';
import archive from './military-helicopter-data.js';
import {palette,box,cylinder,mesh,consolidate} from '../geometry.js';
import {ROSTER_ARMY_COLORS as army} from './army-roster-finish.js';
const group=(parent,name,pos=[0,0,0])=>{const g=new T.Group();g.name=name;g.position.set(...pos);parent.add(g);return g;};

export function makeMilitaryHelicopter(){
 const root=new T.Group(),p=palette();root.name='Wanxiang_light_gunship';
 p.army=p.teal.clone();p.army.color.set(army.hull);p.army.name='neutral_grey_green_hull';
 p.teal.name='faction_identification_panels';p.light.color.set('#607768');p.ceramic.color.set(army.armour);p.dark.color.set(army.dark);p.steel.color.set(army.steel);p.edge.color.set(army.hardware);p.rubber.color.set(army.rubber);
 for(const material of [p.army,p.light,p.ceramic]){material.roughness=.79;material.metalness=.18;material.clearcoat=.08;}
 p.dark.roughness=.88;p.rubber.roughness=.94;p.rubber.metalness=0;p.steel.roughness=.54;p.steel.metalness=.45;
 p.glass.color.set('#344b52');p.glass.emissive.set('#000000');p.glass.roughness=.22;
 const nodes=archive.nodes.map(n=>{
  const object=new T.Group();object.name=n.name;object.position.fromArray(n.translation);
  if(n.rotation)object.quaternion.fromArray(n.rotation);if(n.scale)object.scale.fromArray(n.scale);
  for(const part of n.parts){
   const g=new T.BufferGeometry();for(const [name,data]of [['position',part.positions],['normal',part.normals],['color',part.colors]])g.setAttribute(name,new T.Float32BufferAttribute(data,3));
   const material=p[part.material];material.vertexColors=true;const m=mesh(object,g,material);m.name=`${n.name}_${part.material}`;
  }
  return object;
 });
 archive.nodes.forEach((n,i)=>n.children.forEach(child=>nodes[i].add(nodes[child])));archive.roots.forEach(i=>root.add(nodes[i]));root.updateMatrixWorld(true);
 const body=nodes[2],bounds=new T.Box3().setFromObject(root);body.position.y-=bounds.min.y;body.name='Airframe';
 const mainRotor=nodes[0],tailRotor=nodes[1];mainRotor.name='MainRotor';tailRotor.name='TailRotor';
 const muzzles=[],guns=[],identification=group(body,'FactionIdentification');
 for(const side of [-1,1]){
  const mount=group(body,'WingWeaponMount',[side*.74,.43,.63]);
  box(mount,[.22,.18,.46],p.light,[0,0,0],.035);
  const mark=box(identification,[.13,.012,.18],p.teal,[side*.74,.526,.63],.003);mark.name='WingIdentification';
  const gun=group(mount,'RecoilCannon',[0,-.08,.17]);
  cylinder(gun,.056,.61,p.steel,[0,0,.305],'z',.056,16);cylinder(gun,.09,.21,p.dark,[0,0,.10],'z',.09,16);
  cylinder(gun,.075,.09,p.dark,[0,0,.59],'z',.075,16);cylinder(gun,.043,.012,p.black,[0,0,.641],'z',.043,12);
  muzzles.push(group(gun,'Muzzle',[0,0,.66]));guns.push({g:gun,z:gun.position.z});consolidate(mount);consolidate(gun);
 }
 const optics=group(body,'ChinOptics',[0,.22,1.61]);
 mesh(optics,new T.SphereGeometry(.12,16,12),p.dark);
 cylinder(optics,.064,.04,p.glass,[0,-.01,.105],'z',.064,16);consolidate(optics);consolidate(identification);consolidate(body);
 root.position.y=1.15;
 root.userData={unit:'light_gunship',assetSource:archive.source,artRevision:29,preserveArmyPalette:true,rotorAxes:{main:'y',tail:'x'}};
 return {root,palette:p,muzzles,mainRotor,tailRotor,update(t,moving,recoil=0){
  root.position.y=1.15+Math.sin(t*2)*.045;
  mainRotor.rotation.y=t*22;tailRotor.rotation.x=t*31;
  for(const gun of guns)gun.g.position.z=gun.z-recoil*.045;
 },dispose(){const geometries=new Set(),materials=new Set(Object.values(p));root.traverse(o=>{if(o.isMesh){geometries.add(o.geometry);for(const material of Array.isArray(o.material)?o.material:[o.material])materials.add(material);}});geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());}};
}
