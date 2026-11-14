import * as T from 'three';
import {cylinder} from '../geometry.js';

export function installMilitaryFootRig(leg,foot,p){
 const pivot=foot.position.clone().add(new T.Vector3(0,.13,-.06));
 const ankle=new T.Group();ankle.name='LevelledAnkle';ankle.position.copy(pivot);leg.add(ankle);
 ankle.add(foot);foot.position.sub(pivot);
 const bearing=new T.Group();bearing.name='MechAnkleBearing';bearing.position.copy(pivot);leg.add(bearing);
 cylinder(bearing,.11,.34,p.dark,[0,0,0],'x',.11,16);
 cylinder(bearing,.075,.37,p.steel,[0,0,0],'x',.075,12);
 foot.updateWorldMatrix(true,true);
 const inverse=foot.matrixWorld.clone().invert(),bounds=new T.Box3(),matrix=new T.Matrix4();
 foot.traverse(part=>{if(!part.isMesh)return;part.geometry.computeBoundingBox();matrix.multiplyMatrices(inverse,part.matrixWorld);bounds.union(part.geometry.boundingBox.clone().applyMatrix4(matrix));});
 const corners=[];
 for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y])for(const z of [bounds.min.z,bounds.max.z])corners.push([x,y,z]);
 leg.militaryFootRig={ankle,foot,corners,matrix:new T.Matrix4(),normal:new T.Vector3(),up:new T.Vector3(0,1,0)};
 leg.userData.footRigRevision=109;
}

export function updateMilitaryFootRig(leg,phase,moving,amplitude=.16){
 const rig=leg.militaryFootRig;
 leg.rotation.x=moving?phase*amplitude:0;leg.updateMatrix();
 const elements=leg.matrix.elements;
 rig.normal.set(elements[1],elements[5],elements[9]).normalize();
 rig.ankle.quaternion.setFromUnitVectors(rig.up,rig.normal);rig.ankle.updateMatrix();rig.foot.updateMatrix();
 rig.matrix.multiplyMatrices(leg.matrix,rig.ankle.matrix).multiply(rig.foot.matrix);
 const transform=rig.matrix.elements;
 let minimum=Infinity;
 for(const [x,y,z]of rig.corners)minimum=Math.min(minimum,transform[1]*x+transform[5]*y+transform[9]*z+transform[13]);
 leg.position.y+=.001-minimum+(moving?Math.max(0,phase)*.07:0);
}
