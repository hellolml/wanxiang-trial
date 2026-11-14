import {mkdir,writeFile} from 'node:fs/promises';
import {Box3,Vector3} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {makeUnitModel} from '../src/units/models.js';
class NodeFileReader{async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend?.();}async readAsDataURL(blob){this.result=`data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`;this.onloadend?.();}}
globalThis.FileReader=NodeFileReader;
const output=new URL('../../art/source/tactical-b/vehicles/',import.meta.url),manifest=[];await mkdir(output,{recursive:true});
for(const kind of ['scout','builder','engineer'])for(const level of [1,2,3]){const model=makeUnitModel(kind,{level});let triangles=0;model.root.traverse(o=>{if(o.isMesh)triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;});const bounds=new Box3().setFromObject(model.root),data=await new GLTFExporter().parseAsync(model.root,{binary:true}),file=`${kind}-mk${level}.glb`;await writeFile(new URL(file,output),Buffer.from(data));manifest.push({kind,level,file,triangles,bytes:data.byteLength,bounds:{min:bounds.min.toArray(),max:bounds.max.toArray()},source:model.root.userData.assetSource});model.dispose();console.log(file,triangles,data.byteLength);}
await writeFile(new URL('manifest.json',output),JSON.stringify({note:'Modified game models for project editing; not a standalone asset redistribution. Static geometry includes named pivots and sockets. Runtime animation and gameplay remain in military-utility.js.',models:manifest},null,2));
