import { writeFile,mkdir } from 'node:fs/promises';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { makeTank } from '../src/geometry.js';
// GLTFExporter uses FileReader for binary buffers; this model has no DOM textures.
class NodeFileReader {
  async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend?.();}
  async readAsDataURL(blob){this.result=`data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`;this.onloadend?.();}
}
globalThis.FileReader=NodeFileReader;
const tank=makeTank();const data=await new GLTFExporter().parseAsync(tank.root,{binary:true});
await mkdir('exports',{recursive:true});await writeFile('exports/Wanxiang-Canglei-Art01.glb',Buffer.from(data));
console.log(`GLB exported: ${data.byteLength} bytes`);
