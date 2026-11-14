import {writeFile,mkdir} from 'node:fs/promises';
import {Box3,Vector3} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {makeUnitModel} from '../src/units/models.js';
import {UNITS} from '../src/units/catalog.js';
class NodeFileReader {async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend?.();}async readAsDataURL(blob){this.result=`data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`;this.onloadend?.();}}
globalThis.FileReader=NodeFileReader;
await mkdir('exports/roster03',{recursive:true});const manifest=[];
for(const u of UNITS){const m=makeUnitModel(u.id);let triangles=0;m.root.traverse(o=>{if(o.isMesh)triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;});const bounds=new Box3().setFromObject(m.root);const data=await new GLTFExporter().parseAsync(m.root,{binary:true});await writeFile(`exports/roster03/${u.id}.glb`,Buffer.from(data));manifest.push({id:u.id,name:u.name,type:u.subtitle,category:u.category,family:u.family,tier:u.tier,cost:u.cost,role:u.role,targets:u.targets,file:`${u.id}.glb`,bytes:data.byteLength,triangles,bounds:{min:bounds.min.toArray(),max:bounds.max.toArray()},size:bounds.getSize(new Vector3()).toArray(),note:'Static meshes and PBR materials; runtime animations and combat rules are in JavaScript.'});m.dispose();console.log(`${u.id}: ${triangles} triangles, ${data.byteLength} bytes`);}
await writeFile('exports/roster03/manifest.json',JSON.stringify(manifest,null,2));
