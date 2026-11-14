import * as T from 'three';

const copyPose=(target,source)=>{target.position.copy(source.position);if(!target.rotation.equals(source.rotation))target.rotation.copy(source.rotation);target.scale.copy(source.scale);target.visible=source.visible;};

// Factory animation closures stay on an off-scene template. Each instance restores
// its own previous pose before evaluating that closure, including wheels whose
// update intentionally does nothing while stationary. Geometry stays shared;
// skeletons, articulated objects, uniforms and muzzle sockets remain independent.
export class BattleModelCache {
 constructor({maxTemplates=16}={}){this.maxTemplates=maxTemplates;this.templates=new Map();this.instances=new Set();this.createdTemplates=0;this.createdInstances=0;}
 prepare(key,factory){
  let entry=this.templates.get(key);if(!entry){const model=factory(),nodes=[];model.root.traverse(node=>{if(!node.isBone&&!node.isSkinnedMesh)nodes.push(node);});entry={model,nodes,home:nodes.map(node=>({position:node.position.clone(),rotation:node.rotation.clone(),scale:node.scale.clone(),visible:node.visible})),references:0};this.templates.set(key,entry);this.createdTemplates++;}return entry;
 }
 acquire(key,factory){
  const entry=this.prepare(key,factory);this.templates.delete(key);this.templates.set(key,entry);for(let i=0;i<entry.nodes.length;i++)copyPose(entry.nodes[i],entry.home[i]);
  const template=entry.model,root=template.root.clone(true),mapping=new Map();
  const map=(a,b)=>{mapping.set(a,b);for(let i=0;i<a.children.length;i++)map(a.children[i],b.children[i]);};map(template.root,root);
  for(const source of entry.nodes)if(source.militaryFootRig){const rig=source.militaryFootRig;mapping.get(source).militaryFootRig={...rig,ankle:mapping.get(rig.ankle),foot:mapping.get(rig.foot),matrix:new T.Matrix4(),normal:new T.Vector3(),up:rig.up.clone()};}
  const palette={...template.palette,teal:template.palette.teal.clone()},ownedMaterials=[palette.teal],skeletons=[];
  template.root.traverse(source=>{if(!source.isSkinnedMesh)return;const target=mapping.get(source),skeleton=new T.Skeleton(source.skeleton.bones.map(bone=>mapping.get(bone)),source.skeleton.boneInverses.map(m=>m.clone()));target.skeleton=skeleton;skeletons.push(skeleton);const material=source.material.clone();material.onBeforeCompile=shader=>{source.material.onBeforeCompile(shader);if(shader.uniforms.battleTeamColor)shader.uniforms.battleTeamColor.value=palette.teal.color;};material.customProgramCacheKey=source.material.customProgramCacheKey;target.material=material;ownedMaterials.push(material);});
  const pairs=entry.nodes.map(source=>[source,mapping.get(source)]),packed=template.battlePacked;
  for(const [source,target]of pairs)copyPose(target,source);
  const instance={root,palette,muzzles:template.muzzles.map(muzzle=>mapping.get(muzzle)),battleCost:template.battleCost,battlePacked:packed?{mesh:mapping.get(packed.mesh),skeleton:skeletons[0],ranges:packed.ranges.map(range=>({...range,source:mapping.get(range.source),bone:mapping.get(range.bone)}))}:null,
   update(...args){for(const [source,target]of pairs)copyPose(source,target);template.update(...args);for(const [source,target]of pairs)copyPose(target,source);},
   dispose:()=>{if(!this.instances.delete(instance))return;root.removeFromParent();for(const skeleton of skeletons)skeleton.dispose();for(const material of ownedMaterials)material.dispose();entry.references--;this.trim();}
  };
  entry.references++;this.instances.add(instance);this.createdInstances++;this.trim();return instance;
 }
 trim(){if(this.templates.size<=this.maxTemplates)return;for(const [key,entry]of this.templates){if(this.templates.size<=this.maxTemplates)break;if(!entry.references){entry.model.dispose();this.templates.delete(key);}}}
 dispose(){for(const instance of [...this.instances])instance.dispose();for(const entry of this.templates.values())entry.model.dispose();this.templates.clear();}
}
