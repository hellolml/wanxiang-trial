import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

function chamferedBlock(width,height,depth,corner=.12,taper=1){
 const inset=Math.min(corner,width*.22,depth*.22),shape=new T.Shape();
 const contour=[[-width/2+inset,-depth/2],[width/2-inset,-depth/2],[width/2,-depth/2+inset],[width/2,depth/2-inset],[width/2-inset,depth/2],[-width/2+inset,depth/2],[-width/2,depth/2-inset],[-width/2,-depth/2+inset]];
 shape.moveTo(...contour[0]);for(const point of contour.slice(1))shape.lineTo(...point);shape.closePath();
 const geometry=new T.ExtrudeGeometry(shape,{depth:height,bevelEnabled:false,curveSegments:1});geometry.rotateX(Math.PI/2);geometry.translate(0,height/2,0);
 const positions=geometry.attributes.position;for(let index=0;index<positions.count;index++)if(positions.getY(index)>0){positions.setX(index,positions.getX(index)*taper);positions.setZ(index,positions.getZ(index)*taper);}geometry.computeVertexNormals();return geometry;
}

function consolidate(group){
 group.updateMatrixWorld(true);const batches=new Map(),inverse=group.matrixWorld.clone().invert();
 group.traverse(part=>{
  if(!part.isMesh)return;
  let geometry=part.geometry.clone();geometry.applyMatrix4(new T.Matrix4().multiplyMatrices(inverse,part.matrixWorld));
  if(geometry.index){const expanded=geometry.toNonIndexed();geometry.dispose();geometry=expanded;}
  if(!batches.has(part.material))batches.set(part.material,[]);batches.get(part.material).push(geometry);part.geometry.dispose();
 });
 group.clear();
 for(const [material,geometries]of batches){const geometry=mergeGeometries(geometries,false);for(const source of geometries)source.dispose();const mesh=new T.Mesh(geometry,material);mesh.name=`${group.name}_${material.name}`;mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);}
}

export function makeFrontlineRelay(){
 const root=new T.Group(),body=new T.Group(),radar=new T.Group(),lamps=new T.Group();
 root.name='MilitaryFrontlineRelay';body.name='RelayFacility';radar.name='RelayRadar';lamps.name='RelayStatusLamps';root.add(body,radar,lamps);
 const paint=(name,color,roughness,metalness)=>{const material=new T.MeshStandardMaterial({color,roughness,metalness});material.name=name;return material;};
 const concrete=paint('reinforced_foundation','#6c7165',.96,.04),olive=paint('relay_olive_armour','#68795b',.78,.22),armor=paint('grey_green_panels','#8a9382',.75,.25),steel=paint('galvanized_frame','#66766c',.48,.65),dark=paint('recessed_equipment','#27362f',.88,.22),khaki=paint('service_markings','#b4a278',.84,.1);
 const signal=new T.MeshBasicMaterial({color:'#b9ae92'});signal.name='relay_state';
 const part=(parent,geometry,material,position,rotation=[0,0,0])=>{const mesh=new T.Mesh(geometry,material);mesh.position.set(...position);mesh.rotation.set(...rotation);parent.add(mesh);return mesh;};
 const box=(parent,size,material,position,rotation)=>part(parent,new T.BoxGeometry(...size),material,position,rotation);
 const block=(parent,size,material,position,taper=1)=>part(parent,chamferedBlock(...size,.12,taper),material,position);
 const cylinder=(parent,bottom,top,height,material,position,rotation=[0,0,0],segments=12)=>part(parent,new T.CylinderGeometry(top,bottom,height,segments),material,position,rotation);
 const beam=(parent,start,end,radius,material)=>{const from=new T.Vector3(...start),to=new T.Vector3(...end),mesh=cylinder(parent,radius,radius,from.distanceTo(to),material,from.clone().add(to).multiplyScalar(.5).toArray(),undefined,6);mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),to.sub(from).normalize());return mesh;};
 cylinder(body,2.65,2.5,.30,concrete,[0,.04,0],undefined,8);
 cylinder(body,2.5,2.42,.12,dark,[0,.24,0],undefined,8);
 cylinder(body,2.42,2.42,.08,steel,[0,.34,0],undefined,8);
 for(let index=0;index<8;index++){
  const angle=index*Math.PI/4,x=Math.sin(angle)*2.3,z=Math.cos(angle)*2.3;
  box(body,[.35,.05,.20],khaki,[x,.405,z],[0,angle,0]);
  cylinder(body,.045,.045,.055,dark,[x,.45,z],undefined,6);
 }
 block(body,[2.25,1.55,2.7],olive,[-.61,1.17,.05]);
 block(body,[2.4,.15,2.82],dark,[-.61,1.98,.05]);
 block(body,[2.32,.18,2.74],armor,[-.61,2.12,.05],.91);
 for(const side of[-1,1]){
  box(body,[.09,1.4,.16],steel,[-.61+side*1.04,1.22,1.34]);
  for(const z of[-1.18,-.42,.42,1.18])box(body,[.085,.16,.11],steel,[-.61+side*1.12,1.84,z]);
 }
 box(body,[1.36,.95,.065],dark,[-.73,1.15,-1.34]);
 block(body,[1.19,.78,.075],armor,[-.73,1.15,-1.39]);
 for(const side of[-1,1]){
  box(body,[.055,.58,.035],steel,[-.73+side*.44,1.15,-1.445]);
  for(const height of[.85,1.45])cylinder(body,.035,.035,.035,dark,[-.73+side*.50,height,-1.445],[Math.PI/2,0,0],6);
 }
 box(body,[.72,.065,.025],khaki,[-.73,1.37,-1.445]);
 for(let index=0;index<4;index++)box(body,[.56,.035,.045],dark,[-.73,.99+index*.065,-1.45]);
 beam(body,[-.05,.67,-1.39],[.29,.67,-1.39],.035,dark);
 beam(body,[.29,.67,-1.39],[.29,1.67,-1.39],.035,dark);
 beam(body,[.29,1.67,-1.39],[.64,1.67,-.90],.035,dark);
 box(body,[.94,1.36,.065],dark,[-.55,1.13,1.415]);
 block(body,[.79,1.22,.08],armor,[-.55,1.12,1.46]);
 box(body,[.57,.08,.025],khaki,[-.55,1.57,1.51]);
 box(body,[.075,.20,.07],dark,[-.29,1.03,1.53]);
 for(const height of[.76,1.4])box(body,[.1,.12,.09],steel,[-.94,height,1.53]);
 box(body,[1.15,.12,.38],steel,[-.55,.45,1.64]);
 box(body,[1.28,.13,.34],concrete,[-.55,.24,1.96]);
 box(body,[.40,.60,.07],dark,[.16,1.18,1.43]);
 box(body,[.30,.33,.025],olive,[.16,1.24,1.48]);
 for(const height of[1.18,1.3])box(lamps,[.18,.028,.02],signal,[.16,height,1.50]);
 box(body,[.07,.70,1.45],dark,[-1.765,1.18,-.22]);
 for(let index=0;index<9;index++)box(body,[.10,.045,1.28],steel,[-1.81,.88+index*.075,-.22],[0,0,-.22]);
 for(const z of[-.85,.8]){
  beam(body,[-1.5,2.24,z],[-1.5,2.34,z+.24],.025,steel);
  beam(body,[-1.5,2.34,z+.24],[-1.12,2.34,z+.24],.025,steel);
  beam(body,[-1.12,2.34,z+.24],[-1.12,2.24,z],.025,steel);
 }
 box(body,[.06,.9,.06],steel,[-1.05,2.64,-.8]);
 cylinder(body,.07,.045,.22,dark,[-1.05,2.35,-.8]);
 beam(body,[-1.05,3.09,-.8],[-1.05,3.43,-.8],.016,steel);
 block(body,[.92,.86,1.23],olive,[1.13,.86,.88]);
 block(body,[1.0,.12,1.31],armor,[1.13,1.34,.88]);
 box(body,[.05,.54,.90],dark,[1.61,.88,.88]);
 for(let index=0;index<7;index++)box(body,[.08,.036,.82],steel,[1.65,.64+index*.075,.88]);
 cylinder(body,.28,.28,.05,dark,[1.13,1.415,.88]);
 for(let index=0;index<6;index++)box(body,[.43,.025,.045],steel,[1.13,1.448,.88],[0,index*Math.PI/3,0]);
 cylinder(body,.07,.07,.03,armor,[1.13,1.47,.88]);
 box(body,[.55,.49,.06],dark,[1.13,.87,1.52]);
 box(body,[.38,.10,.025],khaki,[1.13,1.02,1.56]);
 cylinder(body,.24,.24,.22,steel,[.70,.72,-1.54],[Math.PI/2,0,0]);
 cylinder(body,.26,.26,.04,olive,[.70,.72,-1.68],[Math.PI/2,0,0]);
 part(body,new T.TorusGeometry(.17,.034,5,18),dark,[.70,.72,-1.71]);
 beam(body,[.70,.56,-1.54],[1.11,.42,-1.12],.038,dark);
 beam(body,[1.11,.42,-1.12],[1.11,.52,.3],.038,dark);
 const centerX=1.02,centerZ=-.57;
 for(const side of[-1,1])for(const end of[-1,1]){
  const x=centerX+side*.40,z=centerZ+end*.40;
  block(body,[.28,.14,.28],steel,[x,.46,z]);
  beam(body,[x,.53,z],[centerX+side*.17,4.22,centerZ+end*.17],.048,steel);
 }
 for(let level=0;level<4;level++){
  const bottom=.69+level*.82,top=bottom+.78,wide=.39-level*.05,narrow=wide-.05;
  for(const side of[-1,1]){
   beam(body,[centerX+side*wide,bottom,centerZ-wide],[centerX+side*narrow,top,centerZ+narrow],.026,steel);
   beam(body,[centerX-wide,bottom,centerZ+side*wide],[centerX+narrow,top,centerZ+side*narrow],.026,steel);
  }
  block(body,[wide*2+.09,.065,wide*2+.09],dark,[centerX,top,centerZ]);
 }
 for(const side of[-1,1])beam(body,[centerX+side*.14,.56,centerZ-.43],[centerX+side*.14,3.96,centerZ-.22],.019,steel);
 for(let rung=0;rung<12;rung++){const height=.69+rung*.27,z=centerZ-.43+(height-.56)/3.40*.21;beam(body,[centerX-.14,height,z],[centerX+.14,height,z],.019,steel);}
 beam(body,[centerX+.08,.52,centerZ+.08],[centerX+.08,4.30,centerZ+.08],.033,dark);
 cylinder(body,.29,.25,.19,olive,[centerX,4.26,centerZ]);
 cylinder(body,.20,.20,.17,steel,[centerX,4.42,centerZ]);
 radar.position.set(centerX,4.50,centerZ);
 cylinder(radar,.18,.18,.15,dark,[0,.04,0]);
 for(const side of[-1,1]){
  beam(radar,[side*.14,.09,0],[side*.52,.45,0],.042,steel);
  box(radar,[.075,.48,.13],steel,[side*.52,.57,.015]);
 }
 block(radar,[2.0,.72,.24],olive,[0,.77,0]);
 box(radar,[1.83,.56,.035],dark,[0,.77,.14]);
 for(let index=0;index<12;index++)box(radar,[.09,.47,.025],steel,[-.825+index*.15,.77,.17]);
 box(radar,[1.5,.07,.18],steel,[0,.65,-.20]);
 for(const side of[-1,1])beam(radar,[0,.1,-.02],[side*.70,.77,-.22],.034,steel);
 block(radar,[.48,.38,.18],armor,[0,.84,-.22]);
 for(const side of[-1,1])box(radar,[.06,.52,.10],steel,[side*.76,.77,-.16]);
 box(lamps,[.11,.08,.13],signal,[centerX,4.47,centerZ]);
 consolidate(body);consolidate(radar);consolidate(lamps);
 for(const lamp of lamps.children)lamp.castShadow=false;
 return{root,radar,signal};
}
