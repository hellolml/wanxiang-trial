import {writeFile,mkdir} from 'node:fs/promises';
import {Box3,Vector3} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {makeBuildingModel} from '../src/rts/building-models.js';
import {BUILDINGS} from '../src/rts/definitions.js';
class NodeFileReader{async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend?.();}async readAsDataURL(blob){this.result=`data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`;this.onloadend?.();}}
globalThis.FileReader=NodeFileReader;
await mkdir('exports/base04',{recursive:true});const manifest=[];
for(const d of BUILDINGS){const m=makeBuildingModel(d.id);let triangles=0;m.root.traverse(o=>{if(o.isMesh)triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;});const b=new Box3().setFromObject(m.root),data=await new GLTFExporter().parseAsync(m.root,{binary:true});await writeFile(`exports/base04/${d.id}.glb`,Buffer.from(data));manifest.push({id:d.id,name:d.name,file:`${d.id}.glb`,triangles,bytes:data.byteLength,bounds:{min:b.min.toArray(),max:b.max.toArray()},size:b.getSize(new Vector3()).toArray(),note:'PBR model with separate moving parts; pump, radar and turret animations run in JavaScript.'});m.dispose();console.log(`${d.id}: ${triangles} triangles`);}
await writeFile('exports/base04/manifest.json',JSON.stringify(manifest,null,2));
