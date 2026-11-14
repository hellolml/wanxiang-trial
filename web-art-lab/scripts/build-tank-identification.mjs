// Bake stable turret markings offline so runtime construction does no ray casting.
import * as T from 'three';
import fs from 'node:fs';
import archive from '../src/art/military-tank-data.js';
const root=new T.Group(),nodes=archive.nodes.map(n=>{
 const object=new T.Group();object.name=n.name;object.position.fromArray(n.translation);
 if(n.rotation)object.quaternion.fromArray(n.rotation);if(n.scale)object.scale.fromArray(n.scale);
 for(const part of n.parts){const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(part.positions,3));geometry.setAttribute('normal',new T.Float32BufferAttribute(part.normals,3));object.add(new T.Mesh(geometry,new T.MeshBasicMaterial()));}
 return object;
});
archive.nodes.forEach((n,i)=>n.children.forEach(child=>nodes[i].add(nodes[child])));archive.roots.forEach(id=>root.add(nodes[id]));root.updateMatrixWorld(true);
const hull=nodes[20],turret=nodes[19],barrel=nodes[18];hull.position.y-=new T.Box3().setFromObject(root).min.y;hull.name='Hull';turret.name='Turret';barrel.name='RecoilCannon';root.updateMatrixWorld(true);
const p={dark:new T.MeshBasicMaterial(),teal:new T.MeshBasicMaterial(),ceramic:new T.MeshBasicMaterial()};addIdentification(root,turret,p);
const entries=root.getObjectByName('FactionIdentification').children.map(o=>({name:o.name,material:o.material===p.teal?'teal':o.material===p.dark?'dark':'ceramic',positions:Array.from(o.geometry.attributes.position.array,n=>+n.toFixed(6)),normals:Array.from(o.geometry.attributes.normal.array,n=>+n.toFixed(6))}));
fs.writeFileSync(new URL('../src/art/military-tank-identification-data.js',import.meta.url),'// Surface-clipped paint, baked from the imported Tank_006 armour.\n// Regenerate with: node scripts/build-tank-identification.mjs\nexport default '+JSON.stringify(entries)+';\n');
console.log(`Baked ${entries.length} markings (${entries.reduce((n,e)=>n+e.positions.length/9,0)} triangles).`);
// Clip paint against the actual armour triangles. The backing, colour and
// recognition stripe lie against cast surfaces instead of spanning protrusions
// with a floating rectangular plane. All patches follow the turret pivot.
function addIdentification(root,turret,p){
 const sources=[];turret.traverse(o=>{if(o.isMesh&&o.parent!==root.getObjectByName('RecoilCannon'))sources.push(o);});
 const marks=new T.Group();marks.name='FactionIdentification';turret.add(marks);marks.updateMatrixWorld(true);
 const point=new T.Vector3(),normal=new T.Vector3(),inverse=marks.matrixWorld.clone().invert(),ray=new T.Raycaster();
 const patch=(name,axis,u,v,loU,hiU,loV,hiV,side,material,offset)=>{
  const positions=[];
  for(const source of sources){
   const g=source.geometry,vertices=g.attributes.position,indices=g.index,n=indices?.count??vertices.count;
   for(let i=0;i<n;i+=3){
    let polygon=[0,1,2].map(j=>point.fromBufferAttribute(vertices,indices?indices.getX(i+j):i+j).applyMatrix4(source.matrixWorld).clone());
    normal.copy(polygon[1]).sub(polygon[0]).cross(point.copy(polygon[2]).sub(polygon[0])).normalize();
    if(normal[axis]*side<.6)continue;
    for(const [coordinate,bound,sign]of [[u,loU,1],[u,hiU,-1],[v,loV,1],[v,hiV,-1]]){
     const result=[];
     for(let j=0;j<polygon.length;j++){
      const a=polygon[j],b=polygon[(j+1)%polygon.length],insideA=(a[coordinate]-bound)*sign>=0,insideB=(b[coordinate]-bound)*sign>=0;
      if(insideA)result.push(a);
      if(insideA!==insideB)result.push(a.clone().lerp(b,(bound-a[coordinate])/(b[coordinate]-a[coordinate])));
     }
     polygon=result;if(polygon.length<3)break;
    }
    if(polygon.length<3)continue;
    const centre=polygon.reduce((sum,vertex)=>sum.add(vertex),new T.Vector3()).multiplyScalar(1/polygon.length),origin=centre.clone(),direction=new T.Vector3();origin[axis]=side*3;direction[axis]=-side;ray.set(origin,direction);
    // Cast armour overlaps some interior shelves in the source. Do not spend
    // triangles painting a hidden shelf or create a colour layer inside it.
    const visible=ray.intersectObjects(sources,false)[0];if(!visible||visible.point.distanceTo(centre)>.008)continue;
    for(let j=1;j<polygon.length-1;j++){
     const triangle=[polygon[0],polygon[j],polygon[j+1]].map(vertex=>vertex.clone().addScaledVector(normal,offset)),midpoint=triangle.reduce((sum,vertex)=>sum.add(vertex),new T.Vector3()).multiplyScalar(1/3),probe=midpoint.clone();probe[axis]=side*3;ray.set(probe,direction);
     const face=ray.intersectObjects(sources,false)[0];if(!face||face.point.distanceTo(midpoint)>.016)continue;
     for(const vertex of triangle)positions.push(...vertex.applyMatrix4(inverse).toArray());
    }
   }
  }
  if(!positions.length)throw new Error('Tank identification is outside the imported armour');
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(positions.length).fill(1),3));g.computeVertexNormals();
  const m=new T.Mesh(g,material);m.name=name;m.castShadow=false;m.receiveShadow=true;marks.add(m);
 };
 for(const side of [-1,1]){
  patch(`TurretIdentificationBacking_${side}`,'x','y','z',.97,1.20,-.075,.55,side,p.dark,.003);
  patch(`TurretIdentification_${side}`,'x','y','z',.985,1.185,-.06,.535,side,p.teal,.006);
  patch(`TurretRecognitionStripe_${side}`,'x','y','z',1.04,1.07,.01,.43,side,p.ceramic,.009);
 }
 patch('RoofIdentificationBacking','y','x','z',-.225,.425,-.615,-.045,1,p.dark,.003);
 patch('RoofIdentification','y','x','z',-.21,.41,-.60,-.06,1,p.teal,.006);
}
