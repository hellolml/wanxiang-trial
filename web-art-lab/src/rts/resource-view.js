import * as T from 'three';
import {makeOilPad,makeCrystalDeposit} from './resource-models.js';

const matrix=new T.Matrix4();
const origin={id:0,x:0,z:0};

// Keep the jade deposit and capped oil well distinct when each fits in
// a handful of pixels. The ore remains a separate, depletable surface.
function distantParts(oil,world){
 const base=new T.CylinderGeometry(oil?.94:.77,1.31,.20,7);
 base.translate(0,.10,0);
 const top=oil?new T.BoxGeometry(.97,.45,.77):new T.OctahedronGeometry(.73);
 top.translate(0,oil?.39:.55,0);
 const color=oil?'#875738':world?.mapId==='four-continents'?'#52d5c8':'#80bda4';
 return [
  {geometry:base,material:new T.MeshStandardMaterial({color:oil?'#817b61':'#5d655b',roughness:1})},
  {geometry:top,material:new T.MeshStandardMaterial({color,roughness:.76})},
 ];
}

// Bake the four full-detail surfaces once per map, not once for every
// oil well and mineral bed. The batches own their geometry and material.
function resourceParts(oil,world,distant){
 if(distant)return distantParts(oil,world);
 if(oil)return makeOilPad(origin,world).children;
 const crystal=makeCrystalDeposit(origin,world);
 return [crystal.children[0],crystal.userData.ore.children[0]];
}

export class ResourceView {
 constructor(parent){
  this.root=new T.Group();this.root.name='ResourceInstances';parent.add(this.root);
  this.batches=new Map();this.surfacesByKind=[];this.uploads=0;this.distant=false;
 }
 surfaces(oil,world){
  const kind=(this.distant?2:0)+(oil?1:0);
  if(this.surfacesByKind[kind])return this.surfacesByKind[kind];
  const prefix=this.distant?'far:':'';
  const keys=oil?['oil:0','oil:1']:['crystal:0','crystal:1:0'];
  const parts=resourceParts(oil,world,this.distant).map(({geometry,material},i)=>{
   const batch={geometry,material,mesh:null,capacity:0,count:0,matrices:[],previous:[],distant:this.distant};
   this.batches.set(prefix+keys[i],batch);
   return batch;
  });
  this.surfacesByKind[kind]=parts;
  return parts;
 }
 add(batch,localMatrix){
  const index=batch.count++;
  (batch.matrices[index]??=new T.Matrix4()).copy(localMatrix);
 }
 update(oilPads,crystals,world,limit=Infinity,height=0){
  this.distant=Number.isFinite(limit)&&Number.isFinite(height)&&height>=(this.distant?limit-24:limit);
  for(const batch of this.batches.values())batch.count=0;
  this.uploads=0;
  let oil,mineral;
  for(const pad of oilPads)if(pad.visible){
   oil??=this.surfaces(true,world);
   pad.updateMatrix();
   this.add(oil[0],pad.matrix);this.add(oil[1],pad.matrix);
   pad.visible=false;
  }
  for(const {root}of crystals.values())if(root.visible){
   mineral??=this.surfaces(false,world);
   root.updateMatrix();
   this.add(mineral[0],root.matrix);
   const ore=root.userData.ore;
   if(ore.visible){
    ore.updateMatrix();
    this.add(mineral[1],matrix.multiplyMatrices(root.matrix,ore.matrix));
   }
   root.visible=false;
  }
  for(const batch of this.batches.values()){
   if(!batch.count){if(batch.mesh)batch.mesh.visible=false;continue;}
   if(batch.capacity<batch.count){
    if(batch.mesh){batch.mesh.removeFromParent();batch.mesh.dispose();}
    batch.capacity=Math.max(32,2**Math.ceil(Math.log2(batch.count)));
    batch.mesh=new T.InstancedMesh(batch.geometry,batch.material,batch.capacity);
    batch.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    batch.mesh.castShadow=batch.mesh.receiveShadow=!batch.distant;
    batch.mesh.frustumCulled=false;batch.previous=[];this.root.add(batch.mesh);
   }
   const mesh=batch.mesh;mesh.visible=true;mesh.count=batch.count;let changed=false;
   for(let i=0;i<batch.count;i++){
    const transform=batch.matrices[i];
    if(batch.previous[i]?.equals(transform))continue;
    mesh.setMatrixAt(i,transform);
    (batch.previous[i]??=new T.Matrix4()).copy(transform);
    changed=true;this.uploads++;
   }
   if(changed)mesh.instanceMatrix.needsUpdate=true;
  }
 }
 clear(){
  for(const batch of this.batches.values()){
   batch.mesh?.removeFromParent();batch.mesh?.dispose();batch.geometry.dispose();batch.material.dispose();
  }
  this.batches.clear();this.surfacesByKind.length=0;this.distant=false;
 }
 dispose(){this.clear();this.root.removeFromParent();}
}
