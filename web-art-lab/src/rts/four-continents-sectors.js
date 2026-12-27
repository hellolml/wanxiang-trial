import * as T from 'three';
import {finishScenery} from './four-continents-build.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// Same terrain and transforms at every tier. The thresholds are projected
// heights in the standard battle camera, with separate enter/exit bands.
const budgets={
 desktop:{terrain:1010,rocks:730,scree:430,foliage:235,treeScale:1,overview:Infinity},
 high:{terrain:855,rocks:585,scree:290,foliage:162,treeScale:1.26,overview:1080},
 balanced:{terrain:655,rocks:385,scree:215,foliage:105,treeScale:1.85,overview:750},
 performance:{terrain:505,rocks:285,scree:135,foliage:66,treeScale:2.55,overview:560},
};
export function sceneryBudget(quality){
 return budgets[quality]??budgets.desktop;
}

// Match the projected size of a metre at the focal point to the normal
// RTS camera (34° vertical FOV, pitched 56° down). A wider review lens
// looking across a strait can see an entire continent from only 620 m up.
const referenceScale=Math.sin(56*Math.PI/180)/Math.tan(17*Math.PI/180);
const forward=new T.Vector3();
export function sceneryHeight(camera){
 const h=Math.abs(camera.position.y);
 if(!camera.isPerspectiveCamera)return h;
 const slope=Math.max(.45,-camera.getWorldDirection(forward).y);
 return Math.max(h,h*referenceScale/(slope*camera.projectionMatrix.elements[5]));
}

// The battle's dynamic sun covers at most 104 m around the focus.
// From strategic height the terrain contact atlas and the projected
// bridge shadows cover the whole view. Keep the review's wide sun intact.
export function sceneryShadows(root){
 const casters=[];
 root.traverse(o=>{if(o.isMesh&&o.castShadow)casters.push(o);});
 let enabled=true;
 return (height,low)=>{
  const limit=low?165:465;
  const active=height<(enabled?limit:limit-34);
  if(active===enabled)return;
  for(const mesh of casters)mesh.castShadow=active;
  enabled=active;
 };
}

// Sort a static species into spatial runs once. Frustum culling then changes
// just the visible prefix of its one instance buffer, keeping matrices and
// their per-instance colours paired. No draw call per (species, cell).
function compactInstances(mesh,size,mirror,tight=false,mobile=false){
 const cells=new Map(),matrix=new T.Matrix4(),box=new T.Box3();
 const geometry=mesh.geometry;
 if(!geometry.boundingBox)geometry.computeBoundingBox();
 if(!geometry.boundingBox||mesh.count<2)return null;
 const matrices=mesh.instanceMatrix,colors=mesh.instanceColor;
 for(let i=0;i<mesh.count;i++){
  mesh.getMatrixAt(i,matrix);
  const key=Math.floor(matrix.elements[12]/size)+','+Math.floor(matrix.elements[14]/size);
  let cell=cells.get(key);
  if(!cell){
   cell={indices:[],bounds:new T.Box3(),visible:true};
   cells.set(key,cell);
  }
  box.copy(geometry.boundingBox).applyMatrix4(matrix);
  cell.bounds.union(box);cell.indices.push(i);
 }
 if(cells.size<2)return null;
 const sorted=new Float32Array(matrices.array.length);
 const tints=colors&&new Float32Array(colors.array.length);
 const runs=[];
 // On phones a single cell around a spawn can contain more than 100k
 // triangles of leaves. Test its actual plants only if the cell is visible.
 const spheres=tight?new Float32Array(mesh.count*4):null;
 const order=tight?new Uint32Array(mesh.count):null;
 const sphere=new T.Sphere();
 if(tight&&!geometry.boundingSphere)geometry.computeBoundingSphere();
 let offset=0;
 for(const {indices,bounds} of cells.values()){
  const first=offset;
  for(const i of indices){
   if(tight){
    mesh.getMatrixAt(i,matrix);
    sphere.copy(geometry.boundingSphere).applyMatrix4(matrix);
    sphere.center.toArray(spheres,4*offset);
    spheres[4*offset+3]=sphere.radius+.25;
   }
   sorted.set(matrices.array.subarray(i*16,i*16+16),offset*16);
   if(colors)tints.set(colors.array.subarray(i*3,i*3+3),offset*3);
   offset++;
  }
  // Leave room for shadows on adjoining ground, plus the reflected image
  // below the waterline for the independent marine reflection pass.
  if(mirror)bounds.min.y=Math.min(bounds.min.y,-bounds.max.y);
  if(mesh.castShadow&&!mirror){
   // The sun is at (-25,48,-22) relative to the focus. Include the
   // projected shadow of a tree or high cliff even across a terrace.
   const reach=Math.max(0,bounds.max.y)/48;
   bounds.min.y=Math.min(0,bounds.min.y);
   bounds.max.x+=25*reach;
   bounds.max.z+=22*reach;
  }
  bounds.expandByScalar(mirror&&mesh.castShadow?14:2);
  runs.push({bounds,first,visible:true,count:offset-first,
   matrices:sorted.subarray(first*16,offset*16),colors:tints?.subarray(first*3,offset*3)});
 }
 // On a close pan, most of the thousands of tree and cliff cells are on
 // another continent. Reject their whole region before testing each cell.
 // Union the padded bounds so a long cast shadow still keeps its cell alive.
 let regions=[{visible:true,runs}];
 if(mobile&&runs.length>=96){
  const grid=new Map();
  for(const run of runs){
   const {min,max}=run.bounds;
   const key=Math.floor((min.x+max.x)/640)+','+Math.floor((min.z+max.z)/640);
   let region=grid.get(key);
   if(!region){
    region={bounds:new T.Box3(),visible:true,runs:[]};
    grid.set(key,region);
   }
   region.bounds.union(run.bounds);
   region.runs.push(run);
  }
  regions=Array.from(grid.values());
 }
 mesh.frustumCulled=false;
 matrices.setUsage(T.DynamicDrawUsage);
 colors?.setUsage(T.DynamicDrawUsage);
 return frustum=>{
  let dirty=false;
  for(const region of regions){
   const active=!region.bounds||frustum.intersectsBox(region.bounds);
   if(!active&&!region.visible)continue;
   region.visible=active;
   for(const run of region.runs){
    const inView=active&&frustum.intersectsBox(run.bounds);
    if(inView!==run.visible){run.visible=inView;dirty=true;}
   }
  }
  if(!dirty&&!tight)return;
  let count=0;
  for(const region of regions)if(region.visible)for(const run of region.runs)if(run.visible){
   if(tight){
    for(let i=run.first;i<run.first+run.count;i++){
     sphere.center.fromArray(spheres,4*i);
     sphere.radius=spheres[4*i+3];
     if(!frustum.intersectsSphere(sphere))continue;
     // These batches contain static, uncoloured, non-shadow-casting plants.
     const j=i*16,k=count*16;
     if(order[count]!==i+1){
      order[count]=i+1;
      for(let a=0;a<16;a++)matrices.array[k+a]=sorted[j+a];
      dirty=true;
     }
     count++;
    }
    continue;
   }
   matrices.array.set(run.matrices,count*16);
   if(colors)colors.array.set(run.colors,count*3);
   count+=run.count;
  }
  mesh.count=count;
  if(!count||!dirty)return;
  for(const attribute of [matrices,colors])if(attribute){
   attribute.clearUpdateRanges();
   attribute.addUpdateRange(0,count*attribute.itemSize);
   attribute.needsUpdate=true;
  }
 };
}

// A strip holds up to eight regular 97 x 81 grids (under 65536 vertices).
// Each length uses just one immutable index buffer for the entire map.
// Order the cells by narrow columns so both ends of the strip can be
// clipped with a single drawRange. Preserve the NE-SW diagonal of every cell.
const columnWidth=8;
function columnIndices(plane,count,cache){
 const {widthSegments:n,heightSegments:m}=plane.parameters;
 const key=n+','+m+','+count;
 let attribute=cache.get(key);
 if(!attribute){
  const source=plane.index.array;
  const index=new Uint16Array(count*source.length);
  let to=0;
  for(let i=0;i<count;i++){
   const base=i*plane.attributes.position.count;
   for(let x=0;x<n;x+=columnWidth){
    const width=Math.min(columnWidth,n-x)*6;
    for(let row=0;row<m;row++){
     const start=(row*n+x)*6;
     for(let j=start;j<start+width;j++)index[to++]=base+source[j];
    }
   }
  }
  attribute=new T.BufferAttribute(index,1);
  cache.set(key,attribute);
 }
 return attribute;
}

function mobileStrip(tiles,slices,cache){
 const first=tiles[0].geometry,strip=new T.BufferGeometry();
 const {widthSegments:n,heightSegments:m}=first.parameters;
 strip.setIndex(columnIndices(first,tiles.length,cache));
 for(const [name,attr] of Object.entries(first.attributes)){
  const data=new attr.array.constructor(attr.array.length*tiles.length);
  for(let i=0;i<tiles.length;i++)data.set(tiles[i].geometry.attributes[name].array,attr.array.length*i);
  strip.setAttribute(name,new T.BufferAttribute(data,attr.itemSize,attr.normalized));
 }
 // Only translations are baked here. Do not transform the seam normals.
 const xyz=strip.attributes.position.array;
 let start=0;
 for(let i=0;i<tiles.length;i++){
  const tile=tiles[i],size=tile.geometry.attributes.position.array.length;
  const base=i*size;
  for(let k=base;k<base+size;k+=3){
   xyz[k]+=tile.position.x;
   xyz[k+2]+=tile.position.z;
  }
  const z0=xyz[base+2],z1=xyz[base+size-1];
  for(let x=0;x<n;x+=columnWidth){
   const right=Math.min(n,x+columnWidth);
   const end=start+(right-x)*m*6;
   const box=new T.Box3(new T.Vector3(xyz[base+3*x],Infinity,z0),
                        new T.Vector3(xyz[base+3*right],-Infinity,z1));
   for(let row=0;row<=m;row++){
    const at=base+row*(n+1)*3+1;
    for(let col=x;col<=right;col++){
     const y=xyz[at+3*col];
     box.min.y=Math.min(box.min.y,y);
     box.max.y=Math.max(box.max.y,y);
    }
   }
   slices.push({bounds:box.expandByScalar(1),start,end});
   start=end;
  }
 }
 return strip;
}


// Sum the six incident triangles of the NE-SW grid directly. Their
// horizontal areas are equal. The perimeter is sampled across tile seams
// by the caller, just as for the full-precision desktop normals.
export function terrainNormals(plane,dx,dz){
 const {widthSegments:n,heightSegments:m}=plane.parameters;
 const y=plane.attributes.position.array,stride=3*(n+1);
 const data=new Int16Array(y.length);
 for(let j=1;j<m;j++)for(let i=1;i<n;i++){
  const k=j*stride+i*3+1;
  const e=y[k+3],w=y[k-3],s=y[k+stride],north=y[k-stride];
  const ne=y[k-stride+3],sw=y[k+stride-3];
  const gx=(2*(w-e)+north-ne+sw-s)/(6*dx);
  const gz=(2*(north-s)+ne-e+w-sw)/(6*dz);
  const r=32767/Math.sqrt(1+gx*gx+gz*gz);
  data[k-1]=Math.round(gx*r);
  data[k]=Math.round(r);
  data[k+1]=Math.round(gz*r);
 }
 plane.setAttribute('normal',new T.BufferAttribute(data,3,true));
}


function* packTerrainRows(detail,mobile){
 const rows=new Map(),ranges=new Map(),cache=new Map();
 if(!detail?.children.length)return ranges;
 for(const tile of detail.children){
  const z=tile.position.z;
  if(!rows.has(z))rows.set(z,[]);
  rows.get(z).push(tile);
 }
 detail.clear();
 for(const row of rows.values()){
  yield;
  row.sort((a,b)=>a.position.x-b.position.x);
  for(let x=0;x<row.length;x+=8){
   const tiles=row.slice(x,x+8),first=tiles[0];
   if(tiles.length===1&&!mobile){detail.add(first);continue;}
   const parts=tiles.map(tile=>tile.geometry),slices=[];
   let geometry;
   if(mobile&&first.geometry.parameters?.widthSegments){
    geometry=mobileStrip(tiles,slices,cache);
   }else{
    let offset=0;
    for(const tile of tiles){
     const g=tile.geometry.applyMatrix4(tile.matrix);
     g.computeBoundingBox();
     slices.push({bounds:g.boundingBox.expandByScalar(1),start:offset,end:offset+g.index.count});
     offset+=g.index.count;
    }
    geometry=mergeGeometries(parts);
   }
   const strip=new T.Mesh(geometry,first.material);
   strip.receiveShadow=first.receiveShadow;
   strip.castShadow=first.castShadow;
   strip.matrixAutoUpdate=false;
   ranges.set(strip,slices);
   detail.add(strip);
   // tileSampler still holds each source position attribute. Reuse views
   // into this strip instead of retaining a second copy of the heightfield.
   const xyz=strip.geometry.attributes.position.array;
   let base=0;
   for(const part of parts){
    const p=part.attributes.position;
    p.array=xyz.subarray(base,base+p.array.length);
    base+=p.array.length;
    part.dispose();
   }
  }
 }
 return ranges;
}

function visibleStrip(frustum,mesh,slices){
 let first=-1,last=0;
 for(const slice of slices)if(frustum.intersectsBox(slice.bounds)){
  if(first<0)first=slice.start;
  last=slice.end;
 }
 if(first<0)return false;
 mesh.geometry.setDrawRange(first,last-first);
 return true;
}

// The static map groups sit at world origin. Unlike sphere culling, tile
// boxes exclude the corners outside the sloping camera footprint.
export function scenerySectors(options){return finishScenery(scenerySectorSteps(options));}
export function* scenerySectorSteps({bridges,platforms,skyline,canopy,forests,middle,rocks,foliage,terrainChunks,detail,mobile=false}){
 const batches=[],tiles=[],frustum=new T.Frustum(),clip=new T.Matrix4(),previous=new T.Matrix4();
 let revision=0;
 for(const [root,size,mirror] of [
  [bridges,268,true],[platforms,320,true],[skyline,mobile?165:300],[canopy,mobile?105:240],
  [forests,mobile?28:48],[middle,mobile?44:82],[rocks,mobile?36:52],[foliage,42],
 ]){
  const meshes=[];
  root?.traverse(mesh=>{if(mesh.isInstancedMesh)meshes.push(mesh);});
  for(const mesh of meshes){
   yield;
   const update=compactInstances(mesh,size,mirror,mobile&&root===foliage&&!mesh.castShadow&&!mesh.instanceColor,mobile);
   if(update)batches.push({root,mesh,update});
  }
 }
 const ranges=yield* packTerrainRows(detail,mobile);
 if(mobile){
  const coarse=yield* packTerrainRows(terrainChunks,true);
  for(const [mesh,slices] of coarse)ranges.set(mesh,slices);
 }
 for(const group of [terrainChunks,detail]){
  for(const mesh of group?.children??[]){
   const g=mesh.geometry;
   if(!g.boundingBox)g.computeBoundingBox();
   const bounds=g.boundingBox.clone().applyMatrix4(mesh.matrix).expandByScalar(1);
   tiles.push({group,mesh,bounds,slices:ranges.get(mesh)});
  }
 }
 return camera=>{
  camera.updateMatrixWorld();
  clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  if(!revision||!clip.equals(previous)){
   previous.copy(clip);
   frustum.setFromProjectionMatrix(clip);
   revision++;
  }
  // Static camera frames need no cell or box tests. A span or LOD group
  // that was hidden during a pan still catches up when it reappears.
  for(const batch of batches)if(batch.revision!==revision&&batch.root.visible&&batch.mesh.visible&&batch.mesh.parent.visible){
   batch.update(frustum);
   batch.revision=revision;
  }
  for(const tile of tiles)if(tile.revision!==revision&&tile.group.visible){
   tile.mesh.visible=frustum.intersectsBox(tile.bounds)&&(!tile.slices||visibleStrip(frustum,tile.mesh,tile.slices));
   tile.revision=revision;
  }
 };
}
