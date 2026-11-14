import * as T from 'three';

// Weld only the shading neighbourhood, not UV vertices. Slight interior
// relaxation softens the large planar shoulders without expanding the rock's
// footprint, lifting its base, or adding triangles to hundreds of instances.
export function finishBoulder(geometry){
 const p=geometry.attributes.position,index=geometry.index,original=geometry.attributes.normal;
 if(!index||!p||!original)return geometry;
 geometry.computeBoundingBox();const bounds=geometry.boundingBox.clone(),ids=[],nodes=[],lookup=new Map();
 for(let i=0;i<p.count;i++){
  const point=new T.Vector3().fromBufferAttribute(p,i),key=point.toArray().map(v=>Math.round(v*1e5)).join('/');
  if(!lookup.has(key)){lookup.set(key,nodes.length);nodes.push({point,neighbors:new Set(),faces:[]});}
  ids[i]=lookup.get(key);
 }
 for(let i=0;i<index.count;i+=3){const face=[ids[index.getX(i)],ids[index.getX(i+1)],ids[index.getX(i+2)]];
  for(let j=0;j<3;j++){nodes[face[j]].neighbors.add(face[(j+1)%3]);nodes[face[j]].neighbors.add(face[(j+2)%3]);}
 }
 const softened=nodes.map(node=>{
  const point=node.point;
  // Preserve exact extents and grounding; all other points move inward toward
  // a convex combination of their original connected neighbours.
  if(['x','y','z'].some(axis=>Math.abs(point[axis]-bounds.min[axis])<1e-5||Math.abs(point[axis]-bounds.max[axis])<1e-5)||!node.neighbors.size)return point.clone();
  const average=new T.Vector3();for(const i of node.neighbors)average.add(nodes[i].point);
  return point.clone().lerp(average.divideScalar(node.neighbors.size),.04);
 });
 for(let i=0;i<p.count;i++)p.setXYZ(i,...softened[ids[i]].toArray());
 for(let i=0;i<index.count;i+=3){const idsFace=[ids[index.getX(i)],ids[index.getX(i+1)],ids[index.getX(i+2)]],a=softened[idsFace[0]],b=softened[idsFace[1]],c=softened[idsFace[2]],normal=new T.Vector3().subVectors(b,a).cross(new T.Vector3().subVectors(c,a));
  for(const id of idsFace)nodes[id].faces.push(normal);
 }
 for(let i=0;i<p.count;i++){
  const facet=new T.Vector3().fromBufferAttribute(original,i).normalize(),smooth=new T.Vector3();
  // Smooth only neighbouring faces on the same weathered shoulder. Mixing
  // perpendicular fracture planes erased the stone's readable cut edges.
  for(const face of nodes[ids[i]].faces){
   const alignment=face.clone().normalize().dot(facet);
   if(alignment>=Math.cos(42*Math.PI/180))smooth.addScaledVector(face,alignment*alignment);
  }
  if(smooth.lengthSq()>1e-12)facet.lerp(smooth.normalize(),.38).normalize();
  original.setXYZ(i,...facet.toArray());
 }
 p.needsUpdate=original.needsUpdate=true;geometry.computeBoundingBox();geometry.computeBoundingSphere();
 geometry.userData.boulderFinish='creased-mineral-shoulders-v2';return geometry;
}
