import * as T from 'three';

// Asymmetric, layered crowns with visible forked limbs; all parts join existing
// terrain batches. Seeded shapes keep saved maps visually stable.
export function addValleyTree(shape,m,x,base,z,seed){
 const scale=1.05+seed*.45,turn=seed*6.283;
 const branch=(a,b,r0,r1)=>{
  const start=new T.Vector3(...a),end=new T.Vector3(...b),direction=end.clone().sub(start);
  const g=new T.CylinderGeometry(r1,r0,direction.length(),8,1);
  g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),direction.normalize()));
  g.translate(...start.add(end).multiplyScalar(.5).toArray());
  shape('ValleyTrees',g,m.trunk,[x,base,z],[scale,scale,scale],turn);
 };
 branch([0,0,0],[.18,2.5,-.08],.24,.105);
 const crowns=[[-.8,2.65,.22,1.02],[.7,2.95,.45,.98],[-.15,3.62,-.38,1.12],[.55,4.12,-.12,.76]];
 for(let k=0;k<crowns.length;k++){
  const [cx,cy,cz,size]=crowns[k];
  branch([.12,1.65+k*.25,-.04],[cx,cy-.14,cz],.10-k*.012,.035);
  const g=new T.SphereGeometry(1,16,10),p=g.attributes.position,colors=[];
  for(let j=0;j<p.count;j++){
   const ax=p.getX(j),ay=p.getY(j),az=p.getZ(j);
   const shade=.73+(ay+1)*.115+.035*Math.sin(ax*7+az*6);colors.push(shade*.95,shade,shade*.92);
   const lobe=1+.10*Math.sin(ax*10+seed*9)*Math.cos(az*9-ay*5)+.065*Math.sin(az*15+ay*8);
   p.setXYZ(j,(cx+ax*size*lobe)*scale,(cy+ay*size*.57*lobe)*scale,(cz+az*size*.86*lobe)*scale);
  }
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.computeVertexNormals();
  shape(k===3?'ValleyFoliageLight':'ValleyFoliage',g,k===3?m.treeLeafTip:m.treeLeaf,[x,base,z],[1,1,1],turn);
 }
}
