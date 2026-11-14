import * as T from 'three';
import {mesh,cylinder,pipe,consolidate} from '../geometry.js';
import {paintedSteelShades} from './military-tank-palette.js';

const node=(parent,name)=>{const g=new T.Group();g.name=name;parent.add(g);return g;};
const plate=(g,size,mat,pos,rotation=[0,0,0])=>mesh(g,new T.BoxGeometry(...size),mat,pos,rotation);

// Samples the same loft stations as the airframe. Service panels follow its
// elliptical skin rather than hovering above the tapered nose or shoulders.
export function aircraftSkinHeight(sections,x,z){
 let a=sections[0],b=sections.at(-1);
 for(let i=1;i<sections.length;i++)if(z<=sections[i][0]){a=sections[i-1];b=sections[i];break;}
 const f=T.MathUtils.clamp((z-a[0])/(b[0]-a[0]),0,1);
 const rx=T.MathUtils.lerp(a[1],b[1],f),ry=T.MathUtils.lerp(a[2],b[2],f),y=T.MathUtils.lerp(a[3],b[3],f);
 if(rx<=0||Math.abs(x)>=rx)throw new Error('Aircraft panel exceeds its fuselage station');
 return y+ry*Math.sqrt(1-x*x/(rx*rx));
}
function skinPanel(parent,sections,p,{x,z,width,length}){
 const g=node(parent,'ConformalServiceHatch'),positions=[],indices=[],nx=4,nz=6;
 for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
  const px=x+(i/nx-.5)*width,pz=z+(j/nz-.5)*length;
  positions.push(px,aircraftSkinHeight(sections,px,pz)+.010,pz);
 }
 for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){const a=j*(nx+1)+i,b=a+nx+1;indices.push(a,b,a+1,a+1,b,b+1);}
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setIndex(indices);geometry.computeVertexNormals();mesh(g,geometry,p.light);
 const rim=[];
 for(const [sx,sz]of[[-1,-1],[-1,1],[1,1],[1,-1],[-1,-1]]){
  const px=x+sx*width*.5,pz=z+sz*length*.5;rim.push([px,aircraftSkinHeight(sections,px,pz)+.018,pz]);
 }
 // Subdivide the long edges so their seal follows the skin between stations.
 const seal=[];
 for(let edge=0;edge<4;edge++)for(let j=0;j<5;j++){
  const f=j/5,px=T.MathUtils.lerp(rim[edge][0],rim[edge+1][0],f),pz=T.MathUtils.lerp(rim[edge][2],rim[edge+1][2],f);
  seal.push([px,aircraftSkinHeight(sections,px,pz)+.018,pz]);
 }
 seal.push(seal[0]);pipe(g,seal,.005,p.dark);
 for(const side of[-1,1])for(const end of[-1,1]){
  const px=x+side*width*.34,pz=z+end*length*.36;
  cylinder(g,.010,.009,p.steel,[px,aircraftSkinHeight(sections,px,pz)+.020,pz],'y',.010,8);
 }
 return g;
}
export function addAircraftSurfaceDetail(body,p,{id,sections,wingY,flaperons,cockpit}){
 const detail=node(body,'ManufacturedAirframeDetail'),drone=id==='recon_drone';
 const hatches=node(detail,'AirframeServicePanels');
 for(const side of[-1,1])skinPanel(hatches,sections,p,{x:side*(drone?.15:.27),z:drone?-.55:-.82,width:drone?.10:.16,length:drone?.38:.42});
 skinPanel(hatches,sections,p,{x:0,z:drone?.70:1.47,width:drone?.12:.11,length:drone?.24:.18});
 for(const side of[-1,1]){
  const control=node(detail,'FlaperonControlSurface');
  const outline=flaperons.map(([x,z])=>[side*x,wingY+.014,z]);
  control.userData.surfaceSamples=outline;
  pipe(control,[...outline,outline[0]],.009,p.dark);
  for(let i=0;i<2;i++){
   const f=.30+i*.40,x=side*T.MathUtils.lerp(flaperons[0][0],flaperons[1][0],f),z=T.MathUtils.lerp(flaperons[0][1],flaperons[1][1],f);
   plate(control,[.05,.024,.10],p.steel,[x,wingY+.026,z]);
  }
 }
 if(cockpit){
  const frame=node(detail,'CanopyWeatherSeal'),{x,y,z,rx,ry,rz}=cockpit;
  // The lower ellipse sits at the visible canopy sill, the hoop runs over it.
  pipe(frame,Array.from({length:25},(_,i)=>{const a=i*Math.PI/12;return[x+Math.cos(a)*rx,y+.01,z+Math.sin(a)*rz];}),.012,p.dark);
  pipe(frame,Array.from({length:13},(_,i)=>{const a=i*Math.PI/12;return[x+Math.cos(a)*rx,y+Math.sin(a)*ry+.012,z-.10];}),.012,p.light);
  const latch=node(frame,'EmergencyCanopyLatch');plate(latch,[.018,.025,.10],p.edge,[x+rx+.012,y+.022,z+.20]);
 }
 return detail;
}
export function addCompressorFace(parent,p,pos,r=.15){
 const g=node(parent,'RecessedCompressorFace');g.position.fromArray(pos);
 cylinder(g,r,.008,p.dark,[0,0,0],'z',r,16);
 for(let i=0;i<8;i++){const a=i*Math.PI/4;plate(g,[r*.65,.014,.018],p.steel,[Math.cos(a)*r*.53,Math.sin(a)*r*.53,.016],[0,0,a+.30]);}
 cylinder(g,r*.24,.045,p.steel,[0,0,.027],'z',r*.16,16);return g;
}
export function finishAircraftSurface(root){
 root.traverse(o=>{if(!o.isMesh||o.geometry.attributes.color)return;const a=o.geometry.attributes;o.geometry.setAttribute('color',new T.BufferAttribute(paintedSteelShades(a.position.array,a.normal.array),3));o.material.vertexColors=true;});
}
export function mergeAircraftSurface(root){for(const child of[...root.children])if(child.isGroup)mergeAircraftSurface(child);consolidate(root);}
