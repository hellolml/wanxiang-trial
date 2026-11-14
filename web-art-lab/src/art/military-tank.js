import * as T from 'three';
import archive from './military-tank-data.js';
import identification from './military-tank-identification-data.js';
import {palette} from '../geometry.js';
import {TANK_ARMY_COLORS as army,paintedSteelShades} from './military-tank-palette.js';
import {addTankRearService} from './military-tank-service.js';

// Original wheel, turret and barrel pivots are imported in game units. Colour is
// baked offline, so Android and packed battle instances never await a GLB fetch.
// The licensed texture was desert brown. Multiplying it by green leaves yellow
// highlights; re-colour its three paint bands while retaining the baked shading.
const paint=[new T.Color('#354d43'),new T.Color('#607d6a'),new T.Color('#879c88')];
export function armyCamouflageColors(source){
 const result=new Float32Array(source.length),color=new T.Color();
 for(let i=0;i<source.length;i+=3){
  const value=source[i],lower=value<.8,lo=lower?.474:.8,hi=lower?.8:1;
  const t=Math.max(0,Math.min(1,(value-lo)/(hi-lo)));
  color.copy(paint[lower?0:1]).lerp(paint[lower?1:2],t);
  // Preserve small texture variations independently of the broad camo pattern.
  color.multiplyScalar(.96+Math.min(.08,Math.max(0,source[i+1]-source[i]*.48)*.19));
  result[i]=color.r;result[i+1]=color.g;result[i+2]=color.b;
 }
 return result;
}
export function makeMilitaryTank(){
 const p=palette(),root=new T.Group();root.name='Wanxiang_tank';
 p.army=p.teal.clone();p.army.name='neutral_grey_green_hull';p.army.color.set(army.hull);p.army.roughness=.79;p.army.clearcoat=.08;
 p.teal.color.set('#356f64');p.teal.name='faction_identification_panels';
 p.ceramic.color.set(army.armour);p.ceramic.roughness=.78;p.ceramic.clearcoat=.08;
 p.light.color.set(army.equipment);p.light.roughness=.72;p.light.name='armour_secondary_paint';
 p.dark.color.set(army.dark);p.steel.color.set('#4f625a');p.steel.roughness=.47;p.steel.metalness=.58;
 p.edge.color.set('#9b8553');p.edge.roughness=.51;
 // The gunner/driver optics keep a restrained powered blue indicator. Its
 // radiance must survive the normalized eight-bit battle emission channel.
 p.glass.color.set('#244b60');p.glass.emissive.set('#17394e');p.glass.emissiveIntensity=.2;
 const camouflage=new T.MeshStandardMaterial({color:'#ffffff',vertexColors:true,roughness:.74,metalness:.08});camouflage.name='B_Camouflage';
 const materials={...p,camouflage},nodes=archive.nodes.map(n=>{
  const group=new T.Group();group.name=n.name;group.position.fromArray(n.translation);
  if(n.rotation)group.quaternion.fromArray(n.rotation);if(n.scale)group.scale.fromArray(n.scale);
  for(const part of n.parts){
   const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(part.positions,3));geometry.setAttribute('normal',new T.Float32BufferAttribute(part.normals,3));
   const painted=['teal','ceramic','dark'].includes(part.material),material=materials[part.material==='teal'?'army':part.material==='edge'&&n.name.includes('Wheel')?'steel':part.material];
   const colors=part.colors?(part.material==='camouflage'?armyCamouflageColors(part.colors):part.colors):painted?paintedSteelShades(part.positions,part.normals):null;
   if(colors){geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));material.vertexColors=true;}
   const mesh=new T.Mesh(geometry,material);mesh.name=`${n.name}_${part.material}`;mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);
  }
  return group;
 });
 archive.nodes.forEach((n,i)=>n.children.forEach(child=>nodes[i].add(nodes[child])));archive.roots.forEach(id=>root.add(nodes[id]));root.updateMatrixWorld(true);
 const bounds=new T.Box3().setFromObject(root),hull=nodes[20],turret=nodes[19],barrel=nodes[18];hull.position.y-=bounds.min.y;
 hull.name='Hull';turret.name='Turret';barrel.name='RecoilCannon';root.userData={unit:'tank',assetSource:archive.source,artRevision:16,preserveArmyPalette:true};
 root.updateMatrixWorld(true);addIdentification(root,turret,p);addTankRearService(hull,p);
 // Socket lies at the actual barrel mouth, never the vehicle bounding-box edge.
 const gunBounds=new T.Box3();for(const c of barrel.children)if(c.isMesh){c.geometry.computeBoundingBox();gunBounds.union(c.geometry.boundingBox);}
 const muzzle=new T.Group();muzzle.name='Muzzle';muzzle.position.set((gunBounds.min.x+gunBounds.max.x)/2,(gunBounds.min.y+gunBounds.max.y)/2,gunBounds.max.z+.025);barrel.add(muzzle);
 const homeZ=barrel.position.z,wheels=nodes.filter((_,i)=>archive.nodes[i].name.includes('Wheel'));
 return {root,palette:p,turret,barrel,muzzles:[muzzle],update(t,moving,recoil=0){root.position.y=moving?Math.sin(t*7)*.008:0;for(const wheel of wheels)if(moving)wheel.rotation.x=t*3;barrel.position.z=homeZ-recoil*.18;},dispose(){const geometries=new Set(),materials=new Set([...Object.values(p),camouflage]);root.traverse(o=>{if(o.isMesh){geometries.add(o.geometry);for(const material of Array.isArray(o.material)?o.material:[o.material])materials.add(material);}});for(const g of geometries)g.dispose();for(const material of materials)material.dispose();}};
}

// Offline-clipped markings follow the turret's existing pivot. They have no
// texture requests, shader hooks or per-instance projection work.
function addIdentification(root,turret,p){
 const marks=new T.Group();marks.name='FactionIdentification';turret.add(marks);
 for(const part of identification){
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(part.positions,3));g.setAttribute('normal',new T.Float32BufferAttribute(part.normals,3));g.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(part.positions.length).fill(1),3));
  const mesh=new T.Mesh(g,p[part.material]);mesh.name=part.name;mesh.castShadow=false;mesh.receiveShadow=true;marks.add(mesh);
 }
}
