import * as T from 'three';
import {finishScenery} from './four-continents-build.js';

// A separate camera-only upper bound for crags and tree tops. Never add
// model height to a tank, a click, the build surface or the navigation grid.
// Four-metre cells, heights rounded upward to 1/16 m (about 1.7 MiB).
export function sceneryClearance(...args){return finishScenery(sceneryClearanceSteps(...args));}
export function* sceneryClearanceSteps(world,rocks,trees=[]){
 const pitch=4,scale=16;
 const columns=Math.ceil((world.maxX-world.minX)/pitch)+1;
 const rows=Math.ceil((world.maxZ-world.minZ)/pitch)+1;
 const ceiling=new Uint16Array(columns*rows);
 const matrix=new T.Matrix4(),point=new T.Vector3();
 function cover(x0,z0,x1,z1,h){
  for(let j=Math.max(0,z0);j<=Math.min(z1+1,rows-1);j++){
   for(let i=Math.max(0,x0);i<=Math.min(x1+1,columns-1);i++){
    const k=j*columns+i;
    if(ceiling[k]<h)ceiling[k]=h;
   }
  }
 }
 // Rasterize the projected bounds of the actual faces before the view
 // compactor shortens the instance buffers. Four high corners per cell
 // keep the bilinear result conservative even for a very thin blade.
 for(const mesh of rocks.children){
  if(!mesh.isInstancedMesh || !/^(Cliff|Rock)/.test(mesh.name))continue;
  const pos=mesh.geometry.attributes.position,idx=mesh.geometry.index?.array;
  const xs=new Int16Array(pos.count),zs=new Int16Array(pos.count),ys=new Int16Array(pos.count);
  for(let i=0;i<mesh.count;i++){
   if(i%64===0)yield;
   mesh.getMatrixAt(i,matrix);
   for(let j=0;j<pos.count;j++){
    point.fromBufferAttribute(pos,j).applyMatrix4(matrix);
    xs[j]=Math.floor((point.x-world.minX)/pitch);
    zs[j]=Math.floor((point.z-world.minZ)/pitch);
    ys[j]=Math.ceil(point.y*scale);
   }
   for(let j=0;j<(idx?.length??pos.count);j+=3){
    const a=idx?idx[j]:j,b=idx?idx[j+1]:j+1,c=idx?idx[j+2]:j+2;
    const h=Math.max(ys[a],ys[b],ys[c]);
    if(h<9*scale)continue;
    cover(Math.min(xs[a],xs[b],xs[c]),Math.min(zs[a],zs[b],zs[c]),
          Math.max(xs[a],xs[b],xs[c]),Math.max(zs[a],zs[b],zs[c]),h);
   }
  }
 }
 for(const p of trees){
  const h=p.y+13.5*p.scale;
  const x=Math.floor((p.x-world.minX)/pitch),z=Math.floor((p.z-world.minZ)/pitch);
  if(h>13)cover(x,z,x,z,Math.ceil(h*scale));
 }
 // Limit the change in clearance per metre. Approaching an obstacle from
 // any direction should raise the camera before it reaches the vertical face.
 const drop=pitch*scale;
 for(let j=0;j<rows;j++){
  const base=j*columns;
  for(let i=base+1;i<base+columns;i++)ceiling[i]=Math.max(ceiling[i],ceiling[i-1]-drop);
  for(let i=base+columns-2;i>=base;i--)ceiling[i]=Math.max(ceiling[i],ceiling[i+1]-drop);
 }
 for(let i=columns;i<ceiling.length;i++)ceiling[i]=Math.max(ceiling[i],ceiling[i-columns]-drop);
 for(let i=ceiling.length-columns-1;i>=0;i--)ceiling[i]=Math.max(ceiling[i],ceiling[i+columns]-drop);
 return (x,z)=>{
  const u=(x-world.minX)/pitch,v=(z-world.minZ)/pitch,i=Math.floor(u),j=Math.floor(v);
  if(i<0||i>=columns-1||j<0||j>=rows-1)return 0;
  const k=j*columns+i,a=u-i,b=v-j;
  return ((1-b)*((1-a)*ceiling[k]+a*ceiling[k+1])+b*((1-a)*ceiling[k+columns]+a*ceiling[k+columns+1]))/scale;
 };
}
