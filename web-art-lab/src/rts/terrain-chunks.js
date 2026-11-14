import {Box3,BufferGeometry,Color,Group,InstancedMesh,Matrix4,Mesh,Sphere,Uint16BufferAttribute,Uint32BufferAttribute,Vector3} from 'three';

export function freezeTerrainMatrices(root){
 let frozen=0;root.traverse(object=>{if(object===root)return;if(object.matrixAutoUpdate)object.updateMatrix();object.matrixAutoUpdate=false;frozen++;});return frozen;
}

function copyFlags(target,source){target.castShadow=source.castShadow;target.receiveShadow=source.receiveShadow;target.frustumCulled=source.frustumCulled;target.renderOrder=source.renderOrder;target.layers.mask=source.layers.mask;target.customDepthMaterial=source.customDepthMaterial;target.customDistanceMaterial=source.customDistanceMaterial;}

function chunkInstances(source,cellSize){
 if(source.morphTexture||Object.values(source.geometry.attributes).some(attribute=>attribute.isInstancedBufferAttribute))return 0;
 const cells=new Map(),matrix=new Matrix4(),color=new Color();
 for(let index=0;index<source.count;index++){source.getMatrixAt(index,matrix);const key=`${Math.floor(matrix.elements[12]/cellSize)},${Math.floor(matrix.elements[14]/cellSize)}`;let cell=cells.get(key);if(!cell){cell=[];cells.set(key,cell);}cell.push(index);}
 if(cells.size<2)return 0;const group=new Group();group.copy(source,false);group.name=source.name;group.userData.terrainChunks=cells.size;
 for(const [key,indices]of cells){
  const part=new InstancedMesh(source.geometry,source.material,indices.length);part.name=`${source.name}_Chunk_${key}`;copyFlags(part,source);
  indices.forEach((index,destination)=>{source.getMatrixAt(index,matrix);part.setMatrixAt(destination,matrix);if(source.instanceColor){source.getColorAt(index,color);part.setColorAt(destination,color);}});part.computeBoundingBox();part.computeBoundingSphere();
  const dispose=()=>{part.dispose();source.geometry.removeEventListener('dispose',dispose);};source.geometry.addEventListener('dispose',dispose);group.add(part);
 }
 for(const child of [...source.children])group.add(child);source.parent.add(group);source.removeFromParent();source.dispose();return cells.size;
}

export function chunkStaticTerrain(root,{cellSize=96,minTriangles=2048}={}){
 const sources=[],vertexPoint=new Vector3();root.traverse(object=>{if(object.isMesh)sources.push(object);});let chunks=0;
 for(const source of sources){
  const geometry=source.geometry,positions=geometry.attributes.position,index=geometry.index,count=index?.count??positions?.count??0;
  if(!source.parent||!positions||source.isSkinnedMesh||Array.isArray(source.material)||source.material.transparent||Object.hasOwn(source,'onBeforeRender')||Object.hasOwn(source,'onAfterRender'))continue;
  if(source.isInstancedMesh){chunks+=chunkInstances(source,cellSize);continue;}
  if(geometry.groups.length||Object.keys(geometry.morphAttributes).length||count/3<minTriangles||geometry.drawRange.start||geometry.drawRange.count<count)continue;
  const cells=new Map();
  for(let offset=0;offset<count;offset+=3){
   const first=index?index.getX(offset):offset,second=index?index.getX(offset+1):offset+1,third=index?index.getX(offset+2):offset+2,column=Math.floor((positions.getX(first)+positions.getX(second)+positions.getX(third))/(3*cellSize)),row=Math.floor((positions.getZ(first)+positions.getZ(second)+positions.getZ(third))/(3*cellSize)),key=`${column},${row}`;
   let cell=cells.get(key);if(!cell){cell={indices:[],bounds:new Box3()};cells.set(key,cell);}cell.indices.push(first,second,third);
   for(const vertex of [first,second,third])cell.bounds.expandByPoint(vertexPoint.fromBufferAttribute(positions,vertex));
  }
  if(cells.size<2)continue;
  const group=new Group();group.copy(source,false);group.name=source.name;group.userData.terrainChunks=cells.size;
  for(const [key,cell]of cells){
   const part=new BufferGeometry();part.userData=geometry.userData;for(const [name,attribute]of Object.entries(geometry.attributes))part.setAttribute(name,attribute);
   part.setIndex(positions.count>65535?new Uint32BufferAttribute(cell.indices,1):new Uint16BufferAttribute(cell.indices,1));part.boundingBox=cell.bounds;part.boundingSphere=cell.bounds.getBoundingSphere(new Sphere());
   const mesh=new Mesh(part,source.material);mesh.name=`${source.name}_Chunk_${key}`;copyFlags(mesh,source);group.add(mesh);chunks++;
  }
  for(const child of [...source.children])group.add(child);source.parent.add(group);source.removeFromParent();geometry.dispose();
 }
 return chunks;
}
