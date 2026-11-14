import {currentGeometryDetail} from '../geometry.js';
import * as T from 'three';
import archive from './tactical-b-data.js';
import {buildAirfieldCore} from './airfield-architecture.js';
import {addRepairWorkshop} from './repair-workshop.js';
// Authored ambient occlusion remains intact. A restrained mineral/paint finish
// separates roof planes, lower wall courses and individual fabricated panels
// without adding texture fetches or new material draws to the tactical batches.
function finishBuildingSurface(geometry,part){
 if(!['ceramic','teal','dark','steel','edge'].includes(part.material))return;
 const position=geometry.attributes.position,normal=geometry.attributes.normal,old=geometry.attributes.color;
 geometry.computeBoundingBox();const bounds=geometry.boundingBox,height=Math.max(.1,bounds.max.y-bounds.min.y);
 const seed=[...part.name].reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,7),panel=.97+(seed%13)/400,values=new Float32Array(position.count*3);
 for(let i=0;i<position.count;i++){
  const course=(position.getY(i)-bounds.min.y)/height,up=Math.max(0,normal.getY(i));
  const lower=.88+.10*Math.min(1,course*2),edgeLight=.025*up;
  const shade=Math.min(1.02,(lower+edgeLight)*panel);
  for(let c=0;c<3;c++)values[i*3+c]=(old?old.getComponent(i,c):1)*shade;
 }
 geometry.setAttribute('color',new T.BufferAttribute(values,3));
 geometry.userData.manufacturedFinish=true;
}
// Offline Blender meshes are synchronous, so worker-driven combat never waits
// for a model download. Meshes still pass through the existing palette/LOD batch.
export function addAuthoredB(parent,p,key){
 const parts=archive[key];if(!parts)return false;
 const group=new T.Group();group.name=`Blender_B_${key}`;parent.add(group);
 for(const part of parts){
  if(key==='repair_bay'&&/^(Workshop roof|Roof slope|Skylight|Roof ventilation bank)/.test(part.name))continue;
  const lean=currentGeometryDetail()==='tactical',positions=lean?part.lodPositions??part.positions:part.positions,normals=lean?part.lodNormals??part.normals:part.normals;const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));const ao=lean?part.lodAo??part.ao:part.ao;if(ao){const colors=new Float32Array(ao.length*3);ao.forEach((v,i)=>colors.set([v,v,v],i*3));geometry.setAttribute('color',new T.BufferAttribute(colors,3));p[part.material].vertexColors=true;}const mesh=new T.Mesh(geometry,p[part.material]);mesh.name=part.name;mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);}
 if(['hq','factory','extractor','airfield','mechworks','shipyard','lab','repair_bay','experimental','turret','aa_tower','artillery_tower'].includes(key)){
  for(const source of group.children){finishBuildingSurface(source.geometry,{name:source.name,material:archive[key].find(p=>p.name===source.name)?.material});if(source.geometry.attributes.color)source.material.vertexColors=true;}
  group.userData.surfaceFinish='manufactured-mineral-v1';
 }
 group.userData.assetSource=`art/source/tactical-b/${key}.blend`;return true;
}
export function replaceBuildingCore(body,p,kind){
 if(!archive[kind])return false;
 for(const child of [...body.children]){child.traverse(o=>{if(o.isMesh)o.geometry.dispose();});body.remove(child);}
 // A shared foundation and anchor pads remain consistent with collision radius.
 const foundation=new T.Mesh(new T.BoxGeometry(kind==='hq'?5.05:kind==='extractor'?3.06:kind==='airfield'?5.13:kind.includes('tower')||kind==='turret'?2.65:4.5,.28,kind==='hq'?5.05:kind==='extractor'?3.06:kind==='airfield'?5.13:kind.includes('tower')||kind==='turret'?2.65:4.5),p.ceramic);foundation.position.y=.16;foundation.receiveShadow=true;body.add(foundation);
 if(kind==='airfield'){
  // The compound enables vertex tint on the shared concrete material; give the
  // separate foundation its neutral tint so it does not become black in review.
  foundation.geometry.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(foundation.geometry.attributes.position.count*3).fill(1),3));
  buildAirfieldCore(body,p);return true;
 }
 const added=addAuthoredB(body,p,kind);
 if(kind==='repair_bay'){
  foundation.geometry.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(foundation.geometry.attributes.position.count*3).fill(1),3));
  addRepairWorkshop(body,p);
 }
 return added;
}
