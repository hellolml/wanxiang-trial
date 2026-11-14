import * as T from 'three';

const matrix=new T.Matrix4(),parentMatrix=new T.Matrix4();
// The original resource geometry/material is copied once per surface, then reused
// for all visible deposits. Mining amount and fog still determine each instance.
export class ResourceView {
 constructor(parent){this.root=new T.Group();this.root.name='ResourceInstances';parent.add(this.root);this.batches=new Map();this.uploads=0;}
 add(key,mesh,localMatrix){let batch=this.batches.get(key);if(!batch){batch={geometry:mesh.geometry.clone(),material:mesh.material.clone(),mesh:null,capacity:0,count:0,matrices:[],previous:[]};this.batches.set(key,batch);}const index=batch.count++;if(!batch.matrices[index])batch.matrices[index]=new T.Matrix4();batch.matrices[index].copy(localMatrix);}
 update(oilPads,crystals){
  for(const batch of this.batches.values())batch.count=0;this.uploads=0;
  for(const pad of oilPads){if(pad.visible){pad.updateMatrix();for(let i=0;i<pad.children.length;i++){const child=pad.children[i];if(!child.isMesh)continue;child.updateMatrix();matrix.multiplyMatrices(pad.matrix,child.matrix);this.add(`oil:${i}`,child,matrix);}}pad.visible=false;}
  for(const {root}of crystals.values()){if(root.visible){root.updateMatrix();for(let i=0;i<root.children.length;i++){const child=root.children[i];if(!child.visible)continue;child.updateMatrix();parentMatrix.multiplyMatrices(root.matrix,child.matrix);if(child.isMesh)this.add(`crystal:${i}`,child,parentMatrix);else for(let j=0;j<child.children.length;j++){const mesh=child.children[j];if(!mesh.isMesh||!mesh.visible)continue;mesh.updateMatrix();matrix.multiplyMatrices(parentMatrix,mesh.matrix);this.add(`crystal:${i}:${j}`,mesh,matrix);}}}root.visible=false;}
  for(const batch of this.batches.values()){
   if(!batch.count){if(batch.mesh)batch.mesh.visible=false;continue;}
   if(batch.capacity<batch.count){if(batch.mesh){batch.mesh.removeFromParent();batch.mesh.dispose();}batch.capacity=Math.max(32,2**Math.ceil(Math.log2(batch.count)));batch.mesh=new T.InstancedMesh(batch.geometry,batch.material,batch.capacity);batch.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);batch.mesh.castShadow=true;batch.mesh.receiveShadow=true;batch.mesh.frustumCulled=false;batch.previous=[];this.root.add(batch.mesh);}
   const mesh=batch.mesh;mesh.visible=true;mesh.count=batch.count;let changed=false;
   for(let i=0;i<batch.count;i++){const transform=batch.matrices[i];if(!batch.previous[i]?.equals(transform)){mesh.setMatrixAt(i,transform);if(!batch.previous[i])batch.previous[i]=new T.Matrix4();batch.previous[i].copy(transform);changed=true;this.uploads++;}}
   if(changed)mesh.instanceMatrix.needsUpdate=true;
  }
 }
 clear(){for(const batch of this.batches.values()){batch.mesh?.removeFromParent();batch.mesh?.dispose();batch.geometry.dispose();batch.material.dispose();}this.batches.clear();}
 dispose(){this.clear();this.root.removeFromParent();}
}
