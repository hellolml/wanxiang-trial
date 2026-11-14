import * as T from 'three';

// Authored broadleaf cards are disconnected quads. Group their centres into
// deterministic canopy lobes: lighting follows several branching masses rather
// than one green sphere. Geometry/UVs and navigation footprints stay untouched.
export function softenCrownNormals(geometry){
 geometry.computeBoundingBox();
 const bounds=geometry.boundingBox,size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3());
 const position=geometry.attributes.position,normals=geometry.attributes.normal;
 const parents=Array.from({length:position.count},(_,i)=>i);
 const find=i=>{while(parents[i]!==i){parents[i]=parents[parents[i]];i=parents[i];}return i;};
 const indices=geometry.index;
 for(let i=0;i<(indices?.count??0);i+=3){const a=find(indices.getX(i));parents[find(indices.getX(i+1))]=a;parents[find(indices.getX(i+2))]=a;}
 const cards=new Map();for(let i=0;i<position.count;i++){const key=find(i);if(!cards.has(key))cards.set(key,{ids:[],center:new T.Vector3()});const card=cards.get(key);card.ids.push(i);card.center.add(new T.Vector3().fromBufferAttribute(position,i));}
 const leaves=[...cards.values()];for(const leaf of leaves)leaf.center.multiplyScalar(1/leaf.ids.length);
 const centers=[center.clone()];
 // Farthest-point seeds are independent of exported card order.
 for(let k=1;k<6;k++){let best=leaves[0],distance=-1;for(const leaf of leaves){const d=Math.min(...centers.map(c=>c.distanceToSquared(leaf.center)));if(d>distance){distance=d;best=leaf;}}centers.push(best.center.clone());}
 const nearest=p=>{let best=0,d=Infinity;centers.forEach((c,i)=>{const q=p.distanceToSquared(c);if(q<d){d=q;best=i;}});return best;};
 for(let pass=0;pass<8;pass++){const sums=centers.map(()=>new T.Vector3()),counts=centers.map(()=>0);for(const leaf of leaves){const k=nearest(leaf.center);sums[k].add(leaf.center);counts[k]++;}centers.forEach((c,i)=>{if(counts[i])c.copy(sums[i].multiplyScalar(1/counts[i]));});}
 const width=Math.max(size.x,.001),height=Math.max(size.y,.001),depth=Math.max(size.z,.001),occlusion=new Float32Array(position.count),colors=new Float32Array(position.count*3);
 const radial=new T.Vector3(),local=new T.Vector3(),original=new T.Vector3();
 for(const leaf of leaves){
  const lobe=centers[nearest(leaf.center)],c=leaf.center;
  const reach=Math.hypot((c.x-center.x)/width*2,(c.z-center.z)/depth*2),top=(c.y-bounds.min.y)/height;
  const variation=Math.sin(c.x*19.31+c.y*31.47+c.z*23.19)*43758.5453,tone=variation-Math.floor(variation);
  const ao=T.MathUtils.clamp(.56+Math.min(1,reach)*.28+top*.18,.56,1);
  for(const i of leaf.ids){
   radial.set((position.getX(i)-center.x)/width*2,.24+(position.getY(i)-center.y)/height*1.5,(position.getZ(i)-center.z)/depth*2).normalize();
   local.set(position.getX(i)-lobe.x,.35+(position.getY(i)-lobe.y)*.8,position.getZ(i)-lobe.z).normalize();
   original.fromBufferAttribute(normals,i);if(original.dot(radial)<0)original.negate();
   radial.multiplyScalar(.26).addScaledVector(local,.38).addScaledVector(original,.36).normalize();normals.setXYZ(i,radial.x,radial.y,radial.z);
   occlusion[i]=ao;colors[i*3]=.80+tone*.18;colors[i*3+1]=.87+tone*.12;colors[i*3+2]=.72+tone*.19;
  }
 }
 geometry.setAttribute('canopyOcclusion',new T.BufferAttribute(occlusion,1));geometry.setAttribute('color',new T.BufferAttribute(colors,3));normals.needsUpdate=true;return geometry;
}
