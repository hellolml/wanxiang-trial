import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {Box3,Vector3} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {makeUnitModel} from '../src/units/models.js';
import {UNITS} from '../src/units/catalog.js';
import {withGeometryDetail} from '../src/geometry.js';

// Export the game's geometry and materials for an offline visual audit. This
// does not replace the JavaScript animations or the packed battlefield tests.
class NodeFileReader {
 async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend?.();}
 async readAsDataURL(blob){this.result=`data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`;this.onloadend?.();}
}
globalThis.FileReader=NodeFileReader;
const out=resolve(process.argv[2]??'../work/unit-model-review106');
const wanted=process.argv[3]?process.argv[3].split(','):null,units=wanted?UNITS.filter(u=>wanted.includes(u.id)):UNITS;
const detail=process.argv[4]??'inspection';
if(!['inspection','tactical'].includes(detail))throw new Error('Unknown geometry detail');
const pose=process.argv[5]??'rest';
if(!['rest','walk'].includes(pose))throw new Error('Unknown review pose');
if(wanted&&units.length!==new Set(wanted).size)throw new Error('Unknown unit in requested audit');
await mkdir(out,{recursive:true});const manifest=[];
for(const unit of units){
 const entry={id:unit.id,name:unit.name,subtitle:unit.subtitle,category:unit.category,levels:[]};
 for(const level of[1,2,3]){
  const model=withGeometryDetail(detail,()=>makeUnitModel(unit.id,{level,battle:detail==='tactical'}));model.update(pose==='walk'?.43:0,pose==='walk',0,{});model.root.updateMatrixWorld(true);
  const bounds=new Box3().setFromObject(model.root,true);let triangles=0;
  model.root.traverseVisible(o=>{if(o.isMesh)triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;});
  const file=`${unit.id}-mk${level}.glb`,data=await new GLTFExporter().parseAsync(model.root,{binary:true});
  await writeFile(resolve(out,file),Buffer.from(data));entry.levels.push({level,file,triangles,artRevision:model.root.userData.artRevision,bounds:{min:bounds.min.toArray(),max:bounds.max.toArray()},size:bounds.getSize(new Vector3()).toArray()});model.dispose();
 }
 manifest.push(entry);console.log(`${unit.id}: Mk I–III exported`);
}
await writeFile(resolve(out,'manifest.json'),JSON.stringify({source:'Game makeUnitModel factory',pose,geometryDetail:detail,units:manifest},null,2)+'\n');
