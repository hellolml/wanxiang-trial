import * as T from 'three';

// Scenery shares the terrain's material batches. Trees are placed only in
// already blocked cells; reeds remain low and entirely on the water side.
export function addBroadleafTree(shape,m,x,z,seed){
 const height=2.5+seed*.7;
 shape('ForestTrunks',new T.CylinderGeometry(.08,.18,height,8),m.trunk,[x,height/2,z]);
 for(let i=0;i<3;i++){
  const angle=i*2.4+seed*6;
  const branch=new T.CylinderGeometry(.04,.07,.8,6);branch.rotateZ(.65);branch.rotateY(angle);
  shape('ForestTrunks',branch,m.trunk,[x+Math.cos(angle)*.2,height*.73,z+Math.sin(angle)*.2]);
 }
 for(let i=0;i<4;i++){
  const a=i*2.4+seed*6,r=i===3?0:.52,y=height*.82+(i===3?.65:Math.sin(a)*.18);
  const g=new T.IcosahedronGeometry(1,1);
  // Soft canopy normals and irregular lobes avoid the stacked gem silhouette.
  const pos=g.attributes.position;
  for(let j=0;j<pos.count;j++){
   const px=pos.getX(j),py=pos.getY(j),pz=pos.getZ(j),scale=1+.07*Math.sin(px*5+py*3+pz*4+seed*11);
   pos.setXYZ(j,px*scale,py*scale,pz*scale);
  }
  const normals=g.attributes.normal;
  for(let j=0;j<pos.count;j++){const v=new T.Vector3().fromBufferAttribute(pos,j).normalize();normals.setXYZ(j,v.x,v.y,v.z);}
  normals.needsUpdate=true;
  shape(i===3?'ForestTips':'ForestCanopies',g,i===3?m.leafTip:m.leaf,[x+Math.cos(a)*r,y,z+Math.sin(a)*r],[.73,.62,.76],a);
 }
}
export function addShoreReeds(shape,m,s,seed){
 const x=s.x+s.dx*.48,z=s.z+s.dz*.48;
 for(let i=0;i<4;i++){
  const a=i*2.4+seed*6,h=.22+seed*.23;
  shape('BankReeds',new T.ConeGeometry(.025,h,3),m.leaf,[x+Math.cos(a)*.13,h/2-.12,z+Math.sin(a)*.13],[1,1,1],a);
 }
}
