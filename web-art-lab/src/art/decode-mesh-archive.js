// Quantized offline meshes: centimetre-scale art retains sub-millimetre positions
// without parsing megabytes of duplicated JSON decimal numbers on a phone.
function decode(value,scale){
 const binary=atob(value),bytes=new Uint8Array(binary.length);
 for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
 const view=new DataView(bytes.buffer),result=new Float32Array(bytes.length/2);
 for(let i=0;i<result.length;i++)result[i]=view.getInt16(i*2,true)/scale;
 return result;
}
export function decodeMeshArchive(archive){
 for(const parts of Object.values(archive))for(const part of parts)for(const key of ['positions','normals','lodPositions','lodNormals','ao','lodAo']){
  if(typeof part[key]!=='string')continue;
  let encoded=part[key],decoded;Object.defineProperty(part,key,{enumerable:true,get(){if(!decoded){if(key.toLowerCase().includes('ao')){const bytes=atob(encoded);decoded=Float32Array.from(bytes,c=>c.charCodeAt(0)/255);}else decoded=decode(encoded,key.toLowerCase().includes('normal')?32767:4096);encoded=null;}return decoded;}});
 }
 return archive;
}
