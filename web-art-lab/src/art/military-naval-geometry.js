import * as T from 'three';
import {mesh,cylinder,pipe} from '../geometry.js';

export function navalLoft(contour,rings){
 const positions=[],indices=[],count=contour.length;
 for(const [height,width,length]of rings)for(const [x,z]of contour)positions.push(x*width,height,z*length);
 for(let ring=0;ring<rings.length-1;ring++)for(let edge=0;edge<count;edge++){
  const first=ring*count+edge,next=ring*count+(edge+1)%count;
  indices.push(first,next+count,next,first,first+count,next+count);
 }
 for(let edge=1;edge<count-1;edge++){indices.push(0,edge,edge+1);const top=(rings.length-1)*count;indices.push(top,top+edge+1,top+edge);}
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setIndex(indices);geometry.computeVertexNormals();return geometry;
}

export function navalBlock(width,height,length,taper=.82){
 const corner=.12,contour=[[-.5+corner,-.5],[.5-corner,-.5],[.5,-.5+corner],[.5,.5-corner],[.5-corner,.5],[-.5+corner,.5],[-.5,.5-corner],[-.5,-.5+corner]];
 const geometry=navalLoft(contour,[[0,width,length],[height,width*taper,length*taper]]),flat=geometry.toNonIndexed();geometry.dispose();flat.computeVertexNormals();return flat;
}

export function navalDeck(contour,thickness,openings=[]){
 const shape=new T.Shape();shape.moveTo(...contour[0]);for(const point of contour.slice(1))shape.lineTo(...point);shape.closePath();
 for(const [left,right,back,front]of openings){const hole=new T.Path();hole.moveTo(left,back);hole.lineTo(left,front);hole.lineTo(right,front);hole.lineTo(right,back);hole.closePath();shape.holes.push(hole);}
 const geometry=new T.ExtrudeGeometry(shape,{depth:thickness,bevelEnabled:false,curveSegments:1});geometry.rotateX(Math.PI/2);return geometry;
}

export function bridgeWing(parent,p,{width,y,z,length=.62}){
 const wing=new T.Group();wing.name='BridgeObservationWings';parent.add(wing);
 for(const side of[-1,1]){
  mesh(wing,new T.BoxGeometry(width*.32,.055,length),p.army,[side*width*.40,y,z]);
  pipe(wing,[[side*width*.55,y+.19,z-length*.45],[side*width*.55,y+.19,z+length*.45],[side*width*.29,y+.19,z+length*.45]],.012,p.steel);
  for(const end of[-1,1])cylinder(wing,.012,.18,p.steel,[side*width*.55,y+.10,z+end*length*.45],'y',.012,8);
  pipe(wing,[[side*width*.32,y-.23,z],[side*width*.52,y-.025,z]],.022,p.dark);
 }
 return wing;
}
