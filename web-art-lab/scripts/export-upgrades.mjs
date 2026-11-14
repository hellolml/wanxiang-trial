import {writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,join} from 'node:path';
import {Box3,Vector3} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {makeUnitModel} from '../src/units/models.js';
import {makeBuildingModel} from '../src/rts/building-models.js';
import {BY_ID} from '../src/units/catalog.js';
import {BUILDINGS,REFITS} from '../src/rts/definitions.js';

class NodeFileReader{
 async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend?.();}
 async readAsDataURL(blob){this.result=`data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`;this.onloadend?.();}
}
globalThis.FileReader=NodeFileReader;
const projectRoot=fileURLToPath(new URL('../',import.meta.url));
const output=resolve(projectRoot,'exports/base05');
await mkdir(output,{recursive:true});
const entries=[
 ...Object.keys(REFITS).flatMap(id=>[1,2,3].map(level=>({id,level,type:'unit',definition:BY_ID[id]}))),
 {id:'builder',level:1,type:'unit',definition:BY_ID.builder},
 ...BUILDINGS.flatMap(definition=>[1,2,3].map(level=>({id:definition.id,level,type:'building',definition}))),
];
const manifest=[];
for(const {id,level,type,definition}of entries){
 const model=type==='unit'?makeUnitModel(id,{battle:true,level}):makeBuildingModel(id,{level});
 try{
  model.root.updateMatrixWorld(true);
  let triangles=0,vertices=0,meshCount=0;const materials=new Set(),equipment=[];
  model.root.traverse(o=>{
   if(o.userData.upgradeComponent)equipment.push(o.name);
   if(!o.isMesh)return;
   meshCount++;const positions=o.geometry.attributes.position;vertices+=positions.count;
   for(const value of positions.array)if(!Number.isFinite(value))throw new Error(`${id} level ${level} has non-finite geometry`);
   triangles+=(o.geometry.index?.count??positions.count)/3;
   for(const material of Array.isArray(o.material)?o.material:[o.material])materials.add(material.uuid);
  });
  // Precise vertex bounds are required when comparing against Blender after its axis conversion.
  const bounds=new Box3().setFromObject(model.root,true),size=bounds.getSize(new Vector3());
  if(bounds.isEmpty()||!bounds.min.toArray().concat(bounds.max.toArray()).every(Number.isFinite))throw new Error(`Invalid bounds: ${id}`);
  const file=`${id}_${type==='unit'?'mk':'lv'}${level}.glb`;
  for(const muzzle of model.muzzles)if(!muzzle.name)muzzle.name='Muzzle';
  const data=await new GLTFExporter().parseAsync(model.root,{binary:true});
  await writeFile(join(output,file),Buffer.from(data));
  manifest.push({id,name:definition.name,type,category:definition.category,level,mark:['I','II','III'][level-1],file,bytes:data.byteLength,triangles,vertices,meshCount,materialCount:materials.size,muzzleCount:model.muzzles.length,bounds:{min:bounds.min.toArray(),max:bounds.max.toArray()},size:size.toArray(),equipment:[...new Set(equipment)],source:type==='unit'?'src/units/models.js':'src/rts/building-models.js',note:'Real meshes and PBR materials; named articulated parts and muzzle nodes are preserved. Runtime animation and combat logic remain in JavaScript.'});
  console.log(`${file}: ${triangles} triangles, ${(data.byteLength/1048576).toFixed(2)} MiB`);
 }finally{model.dispose();}
}
await writeFile(join(output,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
const summary={version:'RTS05',total:manifest.length,units:manifest.filter(x=>x.type==='unit').length,buildings:manifest.filter(x=>x.type==='building').length,glbBytes:manifest.reduce((sum,x)=>sum+x.bytes,0),triangles:manifest.reduce((sum,x)=>sum+x.triangles,0),maxTriangles:Math.max(...manifest.map(x=>x.triangles)),maxBuildingHeight:Math.max(...manifest.filter(x=>x.type==='building').map(x=>x.bounds.max[1])),manifest:'manifest.json'};
await writeFile(join(output,'export-report.json'),JSON.stringify(summary,null,2)+'\n');
console.log(JSON.stringify(summary,null,2));
