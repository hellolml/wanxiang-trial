import * as T from 'three';
import {mesh,cylinder,consolidate,currentGeometryDetail} from '../geometry.js';

export function addWheelSuspension(chassis,wheels,p){
 chassis.updateWorldMatrix(true,true);
 const inverse=chassis.matrixWorld.clone().invert(),axles=[],tactical=currentGeometryDetail()==='tactical';
 for(const wheel of wheels){
  wheel.updateWorldMatrix(true,true);
  const tyre=wheel.getObjectByName('CurvedAllTerrainTyre');
  if(!tyre)throw new Error('Wheel suspension requires a physical tyre');
  tyre.geometry.computeBoundingBox();
  const center=tyre.geometry.boundingBox.getCenter(new T.Vector3()).applyMatrix4(tyre.matrixWorld).applyMatrix4(inverse);
  let axle=axles.find(entry=>Math.abs(entry[0].z-center.z)<.03);
  if(!axle){axle=[];axles.push(axle);}axle.push(center);
 }
 const root=new T.Group();root.name='WheelSuspension';chassis.add(root);
 const plate=(parent,size,material,position)=>mesh(parent,new T.BoxGeometry(...size),material,position);
 for(const pair of axles){
  if(pair.length!==2)throw new Error('Each suspension axle requires two wheels');
  pair.sort((left,right)=>left.x-right.x);
  const [left,right]=pair,center=left.clone().add(right).multiplyScalar(.5),width=right.x-left.x;
  const axle=new T.Group();axle.name='DrivenWheelAxle';axle.position.copy(center);axle.userData.wheelCenters=pair.map(point=>point.toArray());root.add(axle);
  cylinder(axle,.038,width,p.steel,[0,0,0],'x',.038,tactical?4:8);
  cylinder(axle,.093,.22,p.dark,[0,0,0],'x',.093,8);
  for(const side of [-1,1]){
   const spring=new T.Group();spring.name='LayeredLeafSpring';spring.position.set(side*width*.30,.085,0);axle.add(spring);
   for(let layer=0;layer<(tactical?1:3);layer++){
    const length=.55-layer*.12;
    plate(spring,[.072,.017,length],layer===0?p.steel:p.dark,[0,-layer*.020,0]);
   }
   if(!tactical)for(const end of [-1,1]){
    plate(spring,[.10,.13,.065],p.army,[0,.070,end*.24]);
   }
   if(!tactical)plate(spring,[.10,.073,.035],p.steel,[0,-.014,0]);
   consolidate(spring);
  }
  consolidate(axle);
 }
 root.userData.axleCount=axles.length;
 return root;
}
