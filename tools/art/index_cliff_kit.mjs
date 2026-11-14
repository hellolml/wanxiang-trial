import {writeFileSync} from 'node:fs';
import {CLIFF_KIT} from '../../web-art-lab/src/rts/assets/cliff-kit.js';
const indexed=CLIFF_KIT.map(source=>{
 const {uv,...asset}=source; // Runtime rock material uses vertex color, no UV texture.
 const result=Object.fromEntries(Object.keys(asset).map(k=>[k,[]])),index=[],vertices=new Map();
 for(let i=0;i<asset.position.length/3;i++){
  const values=Object.entries(asset).flatMap(([key,data])=>data.slice(i*(key==='uv'?2:3),(i+1)*(key==='uv'?2:3)));
  const key=values.join(',');let vertex=vertices.get(key);
  if(vertex===undefined){vertex=vertices.size;vertices.set(key,vertex);for(const [name,data]of Object.entries(asset)){const size=name==='uv'?2:3;result[name].push(...data.slice(i*size,(i+1)*size));}}
  index.push(vertex);
 }
 return {...result,index};
});
writeFileSync(new URL('../../web-art-lab/src/rts/assets/cliff-kit-indexed.js',import.meta.url),'// Exact attribute deduplication; regenerate with tools/art/index_cliff_kit.mjs.\nexport const CLIFF_KIT='+JSON.stringify(indexed)+';\n');
console.log(CLIFF_KIT.map((a,i)=>({originalVertices:a.position.length/3,indexedVertices:indexed[i].position.length/3,triangles:indexed[i].index.length/3})));
