import * as T from 'three';
import {mesh,box,cylinder,pipe,consolidate} from './geometry.js';
export function makeHarbor({gallery=false}={}){
 const root=new T.Group(),mat=(color,roughness=.8)=>new T.MeshStandardMaterial({color,roughness});const stone=mat('#698b8d'),edge=mat('#355664'),wood=mat('#af9270'),jade=mat('#377e76'),brass=mat('#bda86c');
 const water=new T.MeshStandardMaterial({color:'#207180',roughness:.28,metalness:.2,transparent:true,opacity:.78,depthWrite:false});
 if(gallery){
  box(root,[7.7,.56,6.8],edge,[0,-.5,0],.35);box(root,[7.35,.05,6.42],water,[0,.1,0],.23);
  for(const side of [-1,1]){box(root,[.9,.35,6.4],stone,[side*3.15,-.01,0],.05);for(const z of [-2.5,0,2.5]){cylinder(root,.15,.42,brass,[side*3.15,.39,z]);cylinder(root,.19,.1,jade,[side*3.15,.63,z]);}}
  box(root,[5.5,.35,.83],stone,[0,-.01,-2.75],.04);for(let j=0;j<5;j++)box(root,[.8,.04,.64],wood,[-1.9+j*.95,.19,-2.75],.02);
  pipe(root,[[-2.8,.58,-2.8],[0,.5,-2.8],[2.8,.58,-2.8]],.025,brass);
 }else{
  box(root,[42,.6,25],edge,[0,-.4,0],.4);box(root,[41,.06,15.25],water,[0,-.05,-4.1],.04);box(root,[41,.24,8.5],stone,[0,-.02,7.5],.05);
  for(let x=-19;x<=19;x+=2){box(root,[1.91,.04,1.8],mat('#86978b'),[x,.12,7.4],.02);box(root,[1.85,.25,.38],edge,[x,.05,3.45],.03);if(x%3===0)cylinder(root,.12,.5,brass,[x,.34,3.75]);}
  for(const side of [-1,1]){for(let i=0;i<7;i++){const a=i*2.4;const gem=mesh(root,new T.OctahedronGeometry(.35),jade,[side*7+Math.sin(a)*.6,.5,9+Math.cos(a)*.6]);gem.scale.y=1.7;}box(root,[3.5,.14,1.2],wood,[side*15,.03,2.9],.03);for(let i=0;i<7;i++)box(root,[.42,.05,1.16],stone,[side*15-1.4+i*.46,.13,2.9],.01);cylinder(root,1.6,.035,side<0?jade:mat('#b87562'),[side*16,.14,7]);for(const z of [-9,1]){cylinder(root,.12,.6,brass,[side*18,.16,z]);mesh(root,new T.SphereGeometry(.22,12,8),side<0?jade:mat('#b87562'),[side*18,.6,z]);}}
 }
 for(let i=0;i<(gallery?9:22);i++){const x=(gallery?2.4:18)*Math.sin(i*5.3),z=gallery?Math.cos(i*4.6)*2:-9+(i%6)*2;box(root,[gallery?.36:.8,.008,.025],new T.MeshBasicMaterial({color:'#b1ece0',transparent:true,opacity:.43}),[x,gallery?.137:-.011,z],.003);}
 consolidate(root);return{root};
}
