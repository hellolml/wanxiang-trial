import * as T from 'three';
import {mesh,cylinder,consolidate} from '../geometry.js';

export function addTankRearService(hull,p){
 const service=new T.Group();service.name='TankRearService';hull.add(service);
 const plate=(parent,size,material,position)=>mesh(parent,new T.BoxGeometry(...size),material,position);
 for(const side of [-1,1]){
  const recovery=new T.Group();recovery.name='RearRecoveryEye';recovery.position.set(side*.53,.63,-1.89);service.add(recovery);
  plate(recovery,[.22,.20,.065],p.army,[0,0,0]);
  for(const offset of [-.072,.072])cylinder(recovery,.019,.018,p.steel,[offset,.057,-.041],'z',.019,6);
  const geometry=new T.TorusGeometry(.064,.018,4,12);
  geometry.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count*3).fill(1),3));
  const eye=new T.Mesh(geometry,p.steel);eye.name='OpenTowEye';eye.position.set(0,-.013,-.089);eye.castShadow=eye.receiveShadow=true;recovery.add(eye);
  for(const offset of [-.054,.054])plate(recovery,[.035,.065,.06],p.dark,[offset,-.013,-.044]);
  consolidate(recovery);
  const exhaust=new T.Group();exhaust.name='ShieldedRearExhaust';exhaust.position.set(side*.30,.735,-2.07);service.add(exhaust);
  plate(exhaust,[.21,.14,.16],p.dark,[0,0,0]);
  plate(exhaust,[.25,.035,.19],p.army,[0,.086,-.005]);
  for(const offset of [-.11,.11])plate(exhaust,[.025,.12,.15],p.steel,[offset,.005,-.005]);
  plate(exhaust,[.17,.09,.012],p.black,[0,-.002,-.087]);
  for(const offset of [-.025,.025])plate(exhaust,[.17,.014,.026],p.steel,[0,offset,-.098]);
  consolidate(exhaust);
 }
 return service;
}
