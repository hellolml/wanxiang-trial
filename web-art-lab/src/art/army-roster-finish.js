import * as T from 'three';
import {cylinder,mesh,consolidate} from '../geometry.js';
import {paintedSteelShades} from './military-tank-palette.js';

// A shared coat of manufactured steel connects every branch to the authored
// tank. Weapon optics remain a separate material: purple coils or orange fuel
// equipment do not turn the entire vehicle into a different-coloured faction.
export const ROSTER_ARMY_COLORS=Object.freeze({hull:'#526b58',armour:'#6e826a',dark:'#283b35',steel:'#4f625a',rubber:'#202824',hardware:'#948367'});
export function armySecondaryColor(d){
 if(d.builder||d.repair||d.mineRate)return '#8b7950';
 if(d.fx==='flame')return '#657b63';
 if(['lightning','emp','plasma','beam','intercept'].includes(d.fx))return '#52694f';
 if(d.fx==='cryo')return '#5d736c';
 if(d.category==='air')return '#607768';
 if(d.category==='naval')return '#4d6b58';
 if(d.category==='mech')return '#5b7352';
 return '#425c50';
}

const cloneVertex=v=>({p:v.p.clone(),n:v.n.clone(),shade:v.shade});
function clipPolygon(vertices,axis,edge,greater){
 const result=[];
 for(let i=0;i<vertices.length;i++){
  const a=vertices[i],b=vertices[(i+1)%vertices.length],inside=v=>greater?v.p[axis]>=edge:v.p[axis]<=edge,ai=inside(a),bi=inside(b);
  if(ai)result.push(cloneVertex(a));
  if(ai!==bi){const t=(edge-a.p[axis])/(b.p[axis]-a.p[axis]);result.push({p:a.p.clone().lerp(b.p,t),n:a.n.clone().lerp(b.n,t).normalize(),shade:a.shade+(b.shade-a.shade)*t});}
 }
 return result;
}
function upperSurface(source,rootInverse,minUp=.62){
 const matrix=new T.Matrix4().multiplyMatrices(rootInverse,source.matrixWorld),winding=matrix.determinant()<0?-1:1,normalMatrix=new T.Matrix3().getNormalMatrix(matrix),geometry=source.geometry,p=geometry.attributes.position,n=geometry.attributes.normal,color=geometry.attributes.color,triangles=[],bounds=new T.Box3();let area=0;
 for(let i=0;i<(geometry.index?.count??p.count);i+=3){
  const triangle=[];
  for(let j=0;j<3;j++){const k=geometry.index?geometry.index.getX(i+j):i+j;triangle.push({p:new T.Vector3().fromBufferAttribute(p,k).applyMatrix4(matrix),n:new T.Vector3().fromBufferAttribute(n,k).applyMatrix3(normalMatrix).normalize(),shade:color?color.getX(k):1});}
  const face=new T.Vector3().subVectors(triangle[1].p,triangle[0].p).cross(new T.Vector3().subVectors(triangle[2].p,triangle[0].p));
  // The source may be mirrored; normals retain its physical upward direction.
  const triangleArea=face.length()*.5;if(triangleArea<1e-7)continue;
  if(minUp>=.1&&(triangle.reduce((sum,v)=>sum+v.n.y,0)/3<minUp||face.y*winding/face.length()<.85))continue;
  triangles.push(triangle);area+=triangleArea;for(const v of triangle)bounds.expandByPoint(v.p);
 }
 return {source,matrix,triangles,bounds,area};
}
function occlusionTriangles(surfaces){
 const result=[];
 for(const {triangles}of surfaces)for(const triangle of triangles){
  const [a,b,c]=triangle.map(v=>v.p),denominator=(b.z-c.z)*(a.x-c.x)+(c.x-b.x)*(a.z-c.z);if(Math.abs(denominator)<1e-8)continue;
  result.push({a,b,c,denominator,minX:Math.min(a.x,b.x,c.x),maxX:Math.max(a.x,b.x,c.x),minZ:Math.min(a.z,b.z,c.z),maxZ:Math.max(a.z,b.z,c.z)});
 }
 return result;
}
function exposed(point,occluders){
 for(const t of occluders){
  if(point.x<t.minX||point.x>t.maxX||point.z<t.minZ||point.z>t.maxZ)continue;
  const a=((t.b.z-t.c.z)*(point.x-t.c.x)+(t.c.x-t.b.x)*(point.z-t.c.z))/t.denominator,b=((t.c.z-t.a.z)*(point.x-t.c.x)+(t.a.x-t.c.x)*(point.z-t.c.z))/t.denominator,c=1-a-b;
  if(a<-.00001||b<-.00001||c<-.00001)continue;
  if(a*t.a.y+b*t.b.y+c*t.c.y>point.y+.001)return false;
 }
 return true;
}
function patchArea(vertices){let area=0;for(let i=0;i<vertices.length;i+=3)area+=new T.Vector3().subVectors(vertices[i+1].p,vertices[i].p).cross(new T.Vector3().subVectors(vertices[i+2].p,vertices[i].p)).length()*.5;return area;}
function clippedPatch(surface,occluders,x,z,halfWidth,halfLength){
 const result=[];
 for(const triangle of surface.triangles){
  let polygon=triangle;
  for(const [axis,edge,greater]of [['x',x-halfWidth,true],['x',x+halfWidth,false],['z',z-halfLength,true],['z',z+halfLength,false]]){polygon=clipPolygon(polygon,axis,edge,greater);if(polygon.length<3)break;}
  for(let i=1;i<polygon.length-1;i++){const face=[polygon[0],polygon[i],polygon[i+1]],point=face.reduce((sum,v)=>sum.add(v.p),new T.Vector3()).multiplyScalar(1/3);if(exposed(point,occluders))result.push(...face);}
 }
 return result;
}
function surfacePlate(vertices,surface,bottom,top,material,name,parent){
 const inverse=surface.matrix.clone().invert(),positions=[],edges=new Map(),key=v=>v.toArray().map(n=>Math.round(n*1e5)).join('/');
 const point=(v,y)=>{const p=v.clone();p.y+=y;return p.applyMatrix4(inverse).toArray();};
 const triangle=(a,b,c)=>positions.push(...a,...b,...c);
 for(let i=0;i<vertices.length;i+=3){
  const face=vertices.slice(i,i+3).map(v=>v.p);triangle(...face.map(v=>point(v,top)));triangle(...[face[2],face[1],face[0]].map(v=>point(v,bottom)));
  for(let j=0;j<3;j++){const a=face[j],b=face[(j+1)%3],ka=key(a),kb=key(b),id=[ka,kb].sort().join('|');if(edges.has(id))edges.delete(id);else edges.set(id,[a,b]);}
 }
 for(const [a,b]of edges.values()){const at=point(a,top),bt=point(b,top),ab=point(a,bottom),bb=point(b,bottom);triangle(at,ab,bt);triangle(bt,ab,bb);}
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.computeVertexNormals();const part=new T.Mesh(geometry,material);part.name=name;part.position.copy(surface.source.position);part.quaternion.copy(surface.source.quaternion);part.scale.copy(surface.source.scale);part.castShadow=part.receiveShadow=true;parent.add(part);return part;
}
function addSurfaceServiceHatch(candidates,occluders,p){
 for(const surface of candidates){
  const size=surface.bounds.getSize(new T.Vector3()),center=surface.bounds.getCenter(new T.Vector3()),halfWidth=Math.min(.35,size.x*.18),halfLength=Math.min(.25,size.z*.15);
  if(halfWidth<.18||halfLength<.15)continue;
  for(const [progress,side]of [[.72,0],[.3,0],[.62,-.27],[.62,.27]]){
   const x=center.x+size.x*side,z=surface.bounds.min.z+size.z*progress,outer=clippedPatch(surface,occluders,x,z,halfWidth,halfLength),area=patchArea(outer);
   // A hatch is one connected, broad manufactured feature. Reject fragments on
   // tiny runway lines, partly hidden panels and narrow rounded joint caps.
   if(area<halfWidth*halfLength*3.65)continue;
   const inner=clippedPatch(surface,occluders,x,z,halfWidth*.79,halfLength*.72);if(patchArea(inner)<area*.48)continue;
   const group=new T.Group();group.name='ArmyManufacturing_SurfaceServiceHatch';group.userData={manufacturingPart:true,surfaceAttachment:true,host:surface.source.parent.name};surface.source.parent.add(group);
   surfacePlate(outer,surface,.004,.027,p.army,'LayeredAccessFrame',group);surfacePlate(inner,surface,.027,.037,p.light,'RecessedInspectionLid',group);
   for(const offset of [-.1,0,.1]){const slots=clippedPatch(surface,occluders,x,z+offset*halfLength/.25,halfWidth*.57,.016);if(slots.length)surfacePlate(slots,surface,.037,.041,p.black,'InsetBreatherSlot',group);}
   return group;
  }
 }
 return null;
}
function chamferPlate(parent,w,h,l,material,position){
 const corner=Math.min(w,l)*.18,outline=[[-w/2+corner,-l/2],[w/2-corner,-l/2],[w/2,-l/2+corner],[w/2,l/2-corner],[w/2-corner,l/2],[-w/2+corner,l/2],[-w/2,l/2-corner],[-w/2,-l/2+corner]],points=[],indices=[];
 for(const y of [-h/2,h/2])for(const [x,z]of outline)points.push(x,y,z);
 for(let i=0;i<8;i++){const j=(i+1)%8;indices.push(i,i+8,j,j,i+8,j+8);}
 for(let i=1;i<7;i++)indices.push(0,i,i+1,8,8+i+1,8+i);
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));geometry.setIndex(indices);geometry.computeVertexNormals();return mesh(parent,geometry,material,position);
}
function addManufacturingAssemblies(model,d){
 const {root,palette:p}=model,parts=[];
 const group=(parent,name)=>{const g=new T.Group();g.name=`ArmyManufacturing_${name}`;g.userData.manufacturingPart=true;parent.add(g);parts.push(g);return g;};
 // These deliberately machined four-face ring sections stay lean in both LODs.
 // The general geometry helper replaces toruses with a rounder tactical mesh.
 const ring=(parent,r,tube,material,position,rotation=[0,0,0],segments=16)=>{const part=new T.Mesh(new T.TorusGeometry(r,tube,4,segments),material);part.position.set(...position);part.rotation.set(...rotation);part.castShadow=part.receiveShadow=true;parent.add(part);return part;};
 if(['ground','support'].includes(d.category)){
  const parent=root.getObjectByName('Chassis')??root.getObjectByName('HoverChassis')??root,g=group(parent,d.mobility==='hover'?'HoverPodShields':'SegmentedRunningGearGuards');
  for(const side of [-1,1])for(const z of [-.86,0,.86]){
   chamferPlate(g,.24,.17,.77,p.army,[side*1.3,1.075,z]);chamferPlate(g,.2,.032,.64,p.light,[side*1.3,1.176,z]);
  }
  consolidate(g);
 }else if(d.category==='mech'){
  const joints=[];root.traverse(o=>{if(o.isGroup&&(/^(Leg_\d|ArticulatedLeg)$/.test(o.name)))joints.push(o);});
  for(const joint of joints){const g=group(joint,'JointBearingCovers');for(const side of [-1,1]){
   const center=side*(joint.name.startsWith('Leg_')?.181:.202);
   ring(g,.145,.017,p.army,[center,0,0],[0,Math.PI/2,0]);const cap=new T.Mesh(new T.CylinderGeometry(.11,.11,.014,12),p.steel);cap.position.set(center+side*.009,0,0);cap.rotation.z=Math.PI/2;cap.castShadow=cap.receiveShadow=true;g.add(cap);
  }consolidate(g);}
  if(d.id==='mobile_fortress'){
   const wheels=[];root.traverse(o=>{if(o.isGroup&&o.name==='FortressRoadWheel')wheels.push(o);});
   for(const wheel of wheels){const g=group(wheel,'RoadWheelBearing');ring(g,.19,.016,p.steel,[Math.sign(wheel.position.x)*.076,0,0],[0,Math.PI/2,0]);consolidate(g);}
  }
 }else if(d.category==='air'){
  const rotors=[];root.traverse(o=>{if(o.isGroup&&['RotorHub','DuctedRotor','Propeller'].includes(o.name))rotors.push(o);});
  for(const rotor of rotors){const g=group(rotor,'RotorHubCollar');ring(g,.105,.017,p.steel,[0,.08,0],[Math.PI/2,0,0]);consolidate(g);}
  const parent=root.getObjectByName('Aircraft')??root.getObjectByName('Airframe');
  if(parent&&!rotors.length){const g=group(parent,'EngineNozzleCollars'),expanded=['heavy_interceptor','emp_bomber'].includes(d.id),recon=d.id==='recon_drone';
   for(const side of recon?[0]:[-1,1]){const x=recon?0:side*(expanded?.88:.78),y=recon?.52:expanded?.35:.41,z=recon?-1.86:expanded?-1.46:-1.045,r=recon?.18:expanded?.24:.21;ring(g,r,.02,p.steel,[x,y,z],[0,0,0],20);}consolidate(g);
  }
 }else if(d.category==='naval'){
  const masts=[];root.traverse(o=>{if(o.isGroup&&['SensorArray','SearchRadar','UpgradeTrackingArray'].includes(o.name))masts.push(o);});
  for(const mast of masts){const g=group(mast,'MastStepCollar');cylinder(g,.115,.105,p.army,[0,-.12,0]);cylinder(g,.13,.027,p.steel,[0,-.062,0]);consolidate(g);}
  if(d.id==='submarine'){
   const hull=root.getObjectByName('Hull')??root,g=group(hull,'TorpedoTubeCollars');
   for(const side of [-1,1])ring(g,.125,.017,p.steel,[side*.21,.5,1.784],[0,0,0],20);consolidate(g);
  }
  if(d.id==='repair_ship'){
   const cranes=[];root.traverse(o=>{if(o.isGroup&&o.name==='DockCrane')cranes.push(o);});
   for(const crane of cranes){const g=group(crane,'CraneBaseJournal');cylinder(g,.103,.11,p.army,[0,.1,0]);cylinder(g,.115,.024,p.steel,[0,.17,0]);consolidate(g);}
  }
  if(d.id==='amphibious_builder'){
   const tool=root.getObjectByName('Tool');if(tool){const g=group(tool,'WeldingHeadCoupling');ring(g,.081,.012,p.steel,[0,.6,1.15]);consolidate(g);}
  }
 }
 return parts;
}
function makeIdentification(surface,p,occluders){
 const {source,matrix,bounds,triangles}=surface,size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3()),halfWidth=Math.min(.39,size.x*.24),halfLength=Math.min(.19,size.z*.12),inverse=matrix.clone().invert(),normalInverse=new T.Matrix3().getNormalMatrix(inverse);
 let best=[];
 for(const [progress,side]of [[.72,0],[.3,0],[.5,0],[.62,-.24],[.62,.24]]){
  const z=bounds.min.z+size.z*progress,x=center.x+size.x*side,result=[];
  for(const triangle of triangles){
   let polygon=triangle;
   for(const [axis,edge,greater]of [['x',x-halfWidth,true],['x',x+halfWidth,false],['z',z-halfLength,true],['z',z+halfLength,false]]){polygon=clipPolygon(polygon,axis,edge,greater);if(polygon.length<3)break;}
   for(let i=1;i<polygon.length-1;i++){
    const face=[polygon[0],polygon[i],polygon[i+1]],point=face.reduce((sum,v)=>sum.add(v.p),new T.Vector3()).multiplyScalar(1/3);
    if(exposed(point,occluders))result.push(...face);
   }
  }
  if(result.length>best.length)best=result;
 }
 if(!best.length)return false;
 const positions=[],normals=[],colors=[];
 // The paint is on upward-facing metal. A vertical offset keeps its projected
 // footprint inside thin roof panels; a smoothed bevel normal can otherwise
 // push an edge sideways into empty space or under another equipment rack.
 for(const vertex of best){const point=vertex.p.clone();point.y+=.004;positions.push(...point.applyMatrix4(inverse).toArray());normals.push(...vertex.n.clone().applyMatrix3(normalInverse).normalize().toArray());colors.push(vertex.shade,vertex.shade,vertex.shade);}
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 const identification=new T.Group();identification.name='FactionIdentification';identification.userData={surfacePaint:true,host:source.parent.name};source.parent.add(identification);
 const mark=new T.Mesh(geometry,p.teal);mark.name='SurfaceIdentification';mark.position.copy(source.position);mark.quaternion.copy(source.quaternion);mark.scale.copy(source.scale);mark.castShadow=false;mark.receiveShadow=true;identification.add(mark);p.teal.vertexColors=true;
 return true;
}
function shadePaint(source){
 const g=source.geometry,p=g.attributes.position,n=g.attributes.normal,old=g.attributes.color,values=paintedSteelShades(p.array,n.array);
 for(let i=0;i<p.count;i++){
  for(let channel=0;channel<3;channel++)values[i*3+channel]*=old?old.getComponent(i,channel):1;
 }
 g.setAttribute('color',new T.BufferAttribute(values,3));source.material.vertexColors=true;
}

export function finishArmyRosterModel(model,d){
 const {root,palette:p}=model;
 // Licensed tank/utility hulls already have authored atlas shading and separate
 // identification paint. Preserve those maps rather than applying a second coat.
 if(root.userData.preserveArmyPalette){root.userData.armyFinishVersion=1;return model;}
 p.army=p.teal.clone();p.army.name='neutral_army_painted_steel';p.army.color.set(ROSTER_ARMY_COLORS.hull);p.army.roughness=.79;p.army.metalness=.22;p.army.clearcoat=.08;
 p.teal.color.set('#356f64');p.teal.name='faction_identification_panels';p.teal.roughness=.77;p.teal.metalness=.2;p.teal.clearcoat=.08;
 p.ceramic.color.set(ROSTER_ARMY_COLORS.armour);p.ceramic.roughness=.78;p.ceramic.clearcoat=.08;
 p.light.color.set(armySecondaryColor(d));p.light.roughness=.76;p.light.metalness=.2;p.light.clearcoat=.08;p.light.name='army_secondary_equipment';
 p.dark.color.set(ROSTER_ARMY_COLORS.dark);p.dark.roughness=.76;p.dark.clearcoat=.04;
 p.steel.color.set(ROSTER_ARMY_COLORS.steel);p.steel.roughness=.47;p.steel.metalness=.58;
 p.edge.color.set(ROSTER_ARMY_COLORS.hardware);p.edge.roughness=.48;p.edge.metalness=.63;
 p.black.color.set('#18251f');p.black.roughness=.8;p.black.metalness=.12;
 p.rubber.color.set(ROSTER_ARMY_COLORS.rubber);p.rubber.roughness=.96;p.rubber.metalness=0;
 p.red.color.set(d.fx==='flame'?'#bd6738':'#b65d3e');p.red.roughness=.73;p.red.clearcoat=.08;
 if(!['lightning','emp','plasma','beam','intercept','cryo','flame'].includes(d.fx)){p.glass.color.set('#294d58');p.glass.emissive.set('#173945');p.glass.emissiveIntensity=.12;}
 p.glass.roughness=.3;p.glass.metalness=.14;p.glass.clearcoat=.5;
 root.updateMatrixWorld(true);const originalBounds=new T.Box3().setFromObject(root);const assemblies=addManufacturingAssemblies(model,d);root.updateMatrixWorld(true);
 // Existing collision and bridge profiles remain authoritative. Optional
 // collars/skirts are kept only when their real mesh fits the original envelope.
 for(const assembly of assemblies)if(!originalBounds.clone().expandByScalar(.025).containsBox(new T.Box3().setFromObject(assembly))){assembly.traverse(o=>{if(o.isMesh)o.geometry.dispose();});assembly.removeFromParent();}
 const inverse=root.matrixWorld.clone().invert(),candidates=[],surfaces=[];
 root.traverse(source=>{if(!source.isMesh)return;if(source.material===p.teal)source.material=p.army;if([p.army,p.light,p.ceramic,p.dark].includes(source.material))shadePaint(source);surfaces.push(upperSurface(source,inverse,.03));if([p.army,p.light,p.dark].includes(source.material))candidates.push(upperSurface(source,inverse));});
 candidates.sort((a,b)=>b.area-a.area);
 let occluders=occlusionTriangles(surfaces);
 const hatch=addSurfaceServiceHatch(candidates,occluders,p);
 if(hatch){root.updateMatrixWorld(true);hatch.traverse(source=>{if(!source.isMesh)return;shadePaint(source);surfaces.push(upperSurface(source,inverse,.03));if(source.material===p.army||source.material===p.light)candidates.unshift(upperSurface(source,inverse));});occluders=occlusionTriangles(surfaces);}
 let marked=false;for(const surface of candidates)if(surface.area>0&&[p.army,p.light].includes(surface.source.material)&&makeIdentification(surface,p,occluders)){marked=true;break;}
 if(!marked)throw new Error(`No exposed armour surface for ${d.id} identification`);
 const manufacturingParts=[];root.traverse(o=>{if(o.userData.manufacturingPart)manufacturingParts.push(o.name);});
 root.userData={...root.userData,preserveArmyPalette:true,armyFinishVersion:1,armyFinish:'painted-steel-with-surface-identification',manufacturingParts,manufacturingEnvelope:{min:originalBounds.min.toArray(),max:originalBounds.max.toArray()}};
 return model;
}
