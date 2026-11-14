import {mkdir,writeFile} from 'node:fs/promises';
import {Box3} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {makeBuildingModel} from '../src/rts/building-models.js';
class NodeFileReader{async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend?.();}async readAsDataURL(blob){this.result=`data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`;this.onloadend?.();}}
globalThis.FileReader=NodeFileReader;
const output=new URL('../../art/source/tactical-b/oilworks/',import.meta.url),models=[];await mkdir(output,{recursive:true});
for(const level of [1,2,3]){
 const model=makeBuildingModel('extractor',{level});model.update(0,false);model.root.updateMatrixWorld(true);
 let triangles=0;model.root.traverse(o=>{if(o.isMesh)triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;});
 const bounds=new Box3().setFromObject(model.root),data=await new GLTFExporter().parseAsync(model.root,{binary:true}),file=`extractor-mk${level}.glb`;
 await writeFile(new URL(file,output),Buffer.from(data));models.push({level,file,triangles,bytes:data.byteLength,bounds:{min:bounds.min.toArray(),max:bounds.max.toArray()},source:'Project-authored Blender oilworks, revision 13'});model.dispose();console.log(file,triangles,data.byteLength);
}
await writeFile(new URL('manifest.json',output),JSON.stringify({note:'Complete assembled game structures with named mechanisms. Runtime closed-linkage animation is in src/art/pumpjack.js. Separate editable source meshes remain in tactical-b/extractor*.blend.',models},null,2));
