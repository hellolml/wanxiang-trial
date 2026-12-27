import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {cylinder,mesh} from '../geometry.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
const box=(parent,size,material,position,radius=.025,rotation=[0,0,0])=>mesh(parent,new RoundedBoxGeometry(...size,1,Math.min(radius,...size.map(s=>s*.45))),material,position,rotation);
const pipe=(parent,points,radius,material)=>mesh(parent,new T.TubeGeometry(new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p))),18,radius,6,false),material);

const hash=(x,y,z)=>{const n=Math.sin(x*37.1+y*73.7+z*19.3)*43758.5453;return n-Math.floor(n);};
const paint=color=>new T.MeshStandardMaterial({color,roughness:.86,metalness:.18});
function resourceSoil(world){return world?.palette&&world.mapId!=='jade-valley'?new T.Color(world.palette.ground).lerp(new T.Color(world.palette.road),.20):new T.Color('#66704e');}
function resourceStone(world,fallback){return world?.palette&&world.mapId!=='jade-valley'?new T.Color(world.palette.rock).lerp(new T.Color(world.palette.road),.28):new T.Color(fallback);}

// Each static surface is baked into one vertex-coloured mesh. The same geometry
// is shared by every resource instance, including at 32-player map sizes.
function bakeSurface(group,name,{metalness=.1,roughness=.9}={}){
 const parts=[],materials=new Set();group.updateMatrixWorld(true);
 for(const child of [...group.children]){
  if(!child.isMesh)continue;child.updateMatrix();const original=child.geometry;
  let g=original.index?original.toNonIndexed():original.clone();g.applyMatrix4(child.matrix);g.deleteAttribute('uv');
  const p=g.attributes.position,n=g.attributes.normal,old=child.material.vertexColors?g.attributes.color:null,c=child.material.color,colors=new Float32Array(p.count*3);
  for(let i=0;i<p.count;i++){
   const grain=hash(Math.round(p.getX(i)*31),Math.round(p.getY(i)*31),Math.round(p.getZ(i)*31));
   const tone=.87+grain*.10+Math.max(0,n.getY(i))*.06;
   colors.set([c.r*tone*(old?old.getX(i):1),c.g*tone*(old?old.getY(i):1),c.b*tone*(old?old.getZ(i):1)],i*3);
  }
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));parts.push(g);materials.add(child.material);group.remove(child);original.dispose();
 }
 const geometry=mergeGeometries(parts,false);for(const g of parts)g.dispose();for(const m of materials)m.dispose();
 const material=new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness,metalness});
 const surface=new T.Mesh(geometry,material);surface.name=name;surface.castShadow=true;surface.receiveShadow=true;group.add(surface);return surface;
}
function boulder(parent,material,position,scale,seed){
 const g=new T.IcosahedronGeometry(1,1),p=g.attributes.position;
 // Adjacent triangle corners receive the same displacement, so the outcrop is
 // watertight but never a repeated smooth sphere or an untextured cube.
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i),r=.86+hash(Math.round(x*100)+seed,Math.round(y*100),Math.round(z*100))*.22;
  p.setXYZ(i,x*r,Math.max(-.32,y*r),z*r);
 }
 g.computeVertexNormals();const rock=mesh(parent,g,material,position);rock.scale.set(...scale);return rock;
}
function dustBed(parent,material,rx,rz){
 const vertices=[],colors=[],center=new T.Color(material.color),segments=32;
 for(let i=0;i<segments;i++){
  const a=i/segments*Math.PI*2,b=(i+1)/segments*Math.PI*2;
  const radius=angle=>1+Math.sin(angle*5)*.055+Math.cos(angle*9)*.025;
  for(const [x,z,v]of [[0,0,.80],[Math.sin(a)*rx*radius(a),Math.cos(a)*rz*radius(a),1],[Math.sin(b)*rx*radius(b),Math.cos(b)*rz*radius(b),1]]){vertices.push(x,.016,z);colors.push(center.r*v,center.g*v,center.b*v);}
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals();
 // Retain the rim colour fade when baking with the rest of the ground surface.
 const m=new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:1});const bed=mesh(parent,g,m);bed.castShadow=false;
}

// Instanced battle views need only a transform and resource identity per site.
export function oilAnchor(point){
 const root=new T.Group();
 root.name=`OilPad_${point.id}`;root.userData.resourceId=point.id;root.userData.artRevision=15;
 root.position.set(point.x,0,point.z);
 return root;
}

export function makeOilPad(point,world=null){
 const root=oilAnchor(point),ground=new T.Group(),hardware=new T.Group();
 const concrete=paint('#807e69'),dirt=paint(resourceSoil(world)),stone=paint(resourceStone(world,'#737764')),steel=paint('#526252'),dark=paint('#293a34'),warning=paint('#bf7834'),rust=paint('#855b38');
 dustBed(ground,dirt,1.42,1.28);
 box(ground,[1.40,.09,1.20],concrete,[0,.05,0],.06);
 for(let i=0;i<8;i++){const a=i*2.399;boulder(ground,stone,[Math.sin(a)*(1.06+(i%2)*.18),.045,Math.cos(a)*.94],[.09+(i%3)*.018,.08,.11],i);}
 // A closed wellhead, bolted flanges, side manifold and a restrained valve wheel.
 cylinder(hardware,.15,.38,steel,[0,.24,0],'y',.15,20);
 for(const y of [.12,.43]){cylinder(hardware,.25,.055,dark,[0,y,0],'y',.25,24);for(let i=0;i<8;i++){const a=i*Math.PI/4;cylinder(hardware,.022,.045,rust,[Math.sin(a)*.20,y+.039,Math.cos(a)*.20],'y',.022,6);}}
 cylinder(hardware,.19,.075,steel,[0,.49,0],'y',.19,24);cylinder(hardware,.11,.045,dark,[0,.548,0]);
 pipe(hardware,[[0,.30,0],[.34,.30,0],[.43,.24,0],[.43,.15,.36]],.065,steel);
 box(hardware,[.17,.18,.18],dark,[.37,.30,0],.025);cylinder(hardware,.024,.19,rust,[.37,.48,0]);
 mesh(hardware,new T.TorusGeometry(.135,.019,6,20),warning,[.37,.59,0],[Math.PI/2,0,0]);
 for(let i=0;i<3;i++)box(hardware,[.22,.018,.018],warning,[.37,.59,0],.005,[0,i*Math.PI/3,0]);
 box(hardware,[.31,.15,.21],dark,[-.43,.18,.27],.025);box(hardware,[.22,.085,.012],warning,[-.43,.20,.383],.007);
 for(const x of [-.56,.56])for(const z of [-.45,.45]){cylinder(hardware,.035,.35,dark,[x,.235,z],'y',.035,12);cylinder(hardware,.041,.065,warning,[x,.40,z]);}
 // Ground and metal remain exactly two instanced surfaces, not dozens of props.
 bakeSurface(ground,'WellGround');bakeSurface(hardware,'WellheadHardware',{metalness:.36,roughness:.68});
 root.add(...[...ground.children],...[...hardware.children]);
 for(const m of [concrete,dirt,stone,steel,dark,warning,rust])m.dispose();return root;
}

export function crystalAnchor(node,world=null){
 const root=new T.Group(),ore=new T.Group();
 root.name=`Crystal_${node.id??`${node.x}_${node.z}`}`;
 root.position.set(node.x,0,node.z);root.rotation.y=hash(node.x,0,node.z)*Math.PI*2;
 root.scale.setScalar(world?.mapId==='four-continents'?1.32:.82);
 root.userData.artRevision=15;
 ore.name='RemainingCrystal';
 root.userData.ore=ore;
 return root;
}

export function makeCrystalDeposit(node,world=null){
 const root=crystalAnchor(node,world),bed=new T.Group(),ore=root.userData.ore;
 const earth=paint(resourceSoil(world)),stone=paint(resourceStone(world,'#687367')),darkStone=paint(resourceStone(world,'#515c51').clone().multiplyScalar(.81)),mineral=paint('#579c84'),mineralLight=paint('#8dc4ae');
 const large=world?.mapId==='four-continents';
 if(large){
  mineral.color.set('#25b5ae');
  mineralLight.color.set('#95efe2');
 }
 dustBed(bed,earth,1.45,1.18);
 for(let i=0;i<6;i++){const a=i*2.399;boulder(bed,i%2?stone:darkStone,[Math.sin(a)*(.37+i*.09),.16+(i%2)*.11,Math.cos(a)*(.34+i*.08)],[.45+(i%3)*.11,.30+(i%2)*.33,.42+(i%2)*.17],i+9);}
 for(let i=0;i<11;i++){const a=i*2.399;boulder(bed,stone,[Math.sin(a)*1.11,.04,Math.cos(a)*.89],[.10,.10,.14],i+20);}
 for(let i=0;i<7;i++){
  const a=i*2.399,r=.27+(i%3)*.11,h=.42+(i%3)*.18,vertices=[],indices=[],sides=6;
  // Irregular hexagonal crystal with a short pointed termination and darker base.
  for(const [y,rad]of [[0,.15],[h*.73,.14],[h,.035]])for(let j=0;j<sides;j++){const t=j/sides*Math.PI*2;vertices.push(Math.sin(t)*rad,y,Math.cos(t)*rad);}
  for(let k=0;k<2;k++)for(let j=0;j<sides;j++){const b=k*sides+j,c=k*sides+(j+1)%sides;indices.push(b,b+sides,c,c,b+sides,c+sides);}
  for(let j=1;j<5;j++)indices.push(12,12+j+1,12+j);
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.setIndex(indices);g.computeVertexNormals();
  const shard=mesh(ore,g,i%3===0?mineralLight:mineral,[Math.sin(a)*r,.34,Math.cos(a)*r],[Math.cos(a)*.22,a,Math.sin(a)*.26]);shard.scale.setScalar(.88+(i%2)*.18);
  if(large){
   shard.scale.multiply(new T.Vector3(1.36,1.55+(i%3)*.27,1.36));
   shard.rotation.x*=1.55;shard.rotation.z*=-1.55;
  }
 }
 // Exposed veins climb the host stone instead of floating luminous blocks.
 for(let i=0;i<4;i++){const a=i*1.7;box(ore,[.055,.026,.44],mineral,[Math.sin(a)*.49,.58+(i%2)*.14,Math.cos(a)*.36],.009,[.35,a,.18]);}
 bakeSurface(bed,'OreHostRock',{roughness:.98});bakeSurface(ore,'MineralVeins',{metalness:.20,roughness:.48});root.add(...[...bed.children],ore);
 if(large)ore.children[0].material.emissive.set('#145058');
 for(const m of [earth,stone,darkStone,mineral,mineralLight])m.dispose();return root;
}
