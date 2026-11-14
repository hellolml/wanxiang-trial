import * as T from 'three';
import {mesh,cylinder,currentGeometryDetail} from '../geometry.js';

export function addOpenJetExhaust(parent,p,position,radius){
 const nozzle=new T.Group();nozzle.name='OpenJetExhaust';nozzle.position.set(...position);parent.add(nozzle);
 nozzle.userData={exhaustRevision:110,apertureRadius:radius*.74,mouthPlane:-.025};
 const tactical=currentGeometryDetail()==='tactical';
 const profile=[[radius*.96,-.025],[radius*1.04,.035],[radius,.14],[radius*.70,.10],[radius*.74,-.025],[radius*.96,-.025]].map(point=>new T.Vector2(...point));
 mesh(nozzle,new T.LatheGeometry(profile,tactical?16:24),p.steel,[0,0,0],[Math.PI/2,0,0]);
 cylinder(nozzle,radius*.72,.012,p.black,[0,0,.116],'z',radius*.72,16);
 for(let index=0;index<(tactical?4:6);index++){
  const angle=index*Math.PI*2/(tactical?4:6);
  mesh(nozzle,new T.BoxGeometry(radius*.60,.014,.022),p.steel,[Math.cos(angle)*radius*.43,Math.sin(angle)*radius*.43,.082],[0,0,angle+.20]);
 }
 mesh(nozzle,new T.ConeGeometry(radius*.20,.10,tactical?8:16),p.steel,[0,0,.07],[-Math.PI/2,0,0]);
 if(!tactical)for(let index=0;index<8;index++){
  const angle=index*Math.PI/4;
  mesh(nozzle,new T.BoxGeometry(radius*.14,radius*.10,.10),p.dark,[Math.cos(angle)*radius*.98,Math.sin(angle)*radius*.98,.07],[0,0,angle]);
 }
 return nozzle;
}
