import * as T from 'three';
import {finishScenery} from './four-continents-build.js';
import {REEF_HARBORS} from './reef-harbors.js';
import {BRIDGES, BRIDGE_GAP_HALF_LENGTH, FOUR_CONTINENTS, OFFSHORE_PLATFORMS, bridgeProfile, bridgeHeightAt} from './four-continents.js';

// main.js places the match sun at target + (-25,48,-22).
const SX = 25 / 48, SZ = 22 / 48;
function fade(distance, start, end) {
 const t = Math.max(0, Math.min(1, (distance-start)/(end-start)));
 return 1 - t*t*(3-2*t);
}

// One texel per metre. Only walk small windows around geometry, never the
// entire sea. Contacts combine by maximum so a pier beneath a span, or an
// outcrop made up of overlapping blocks, receives just one shadow.
export function createWaterContactMap(...args){return finishScenery(waterContactSteps(...args));}
export function* waterContactSteps(world, rocks) {
 const w = world.maxX == null ? world.width ?? FOUR_CONTINENTS.width : world.maxX - world.minX;
 const h = world.maxZ == null ? world.depth ?? FOUR_CONTINENTS.depth : world.maxZ - world.minZ;
 const data = new Uint8Array(w*h*2);
 const x0 = world.minX+.5, z0 = world.minZ+.5;

 // A rock slice contains dozens of short edges. Cache their common
 // attenuation profiles, indexed by squared distance in square metres.
 const profiles = new Map();
 function rockProfile(foam,shade,blur) {
  const key = Math.round(foam*10);
  if (!profiles.has(key)) {
   const limit = Math.ceil(Math.max(key/10,blur)**2*64);
   const bands = new Uint8Array((limit+1)*2);
   for (let i=0;i<=limit;i++) {
    const d = Math.sqrt(i/64);
    bands[i*2] = key ? Math.round(255*fade(d,1.1,key/10)) : 0;
    bands[i*2+1] = Math.round(255*shade*fade(d,-blur*.4,blur));
   }
   profiles.set(key,bands);
  }
  return profiles.get(key);
 }

 // Oriented chamfered rectangle. Zero width gives a line segment with
 // round distance contours, used for the rock-water intersection curves.
 function stamp(x,z,dx,dz,half,reach,cut,foam,shade,blur) {
  const pad = Math.max(foam,blur);
  const rx = Math.abs(dx)*reach+Math.abs(dz)*half+pad;
  const rz = Math.abs(dz)*reach+Math.abs(dx)*half+pad;
  const j0 = Math.max(0,Math.ceil(z-rz-z0)), j1 = Math.min(h-1,Math.floor(z+rz-z0));
  const i0 = Math.max(0,Math.ceil(x-rx-x0)), i1 = Math.min(w-1,Math.floor(x+rx-x0));
  const profile = half===0 ? rockProfile(foam,shade,blur) : null;
  for (let j=j0;j<=j1;j++) {
   const v = z0+j-z;
   for (let i=i0;i<=i1;i++) {
    const u = x0+i-x;
    const a = Math.abs(u*dz-v*dx)-half, b = Math.abs(u*dx+v*dz)-reach;
    const k = (j*w+i)*2;
    if (profile) {
     const edge = Math.max(b,0);
     const r = Math.round((a*a+edge*edge)*64)*2;
     if (r<profile.length) {
      data[k] = Math.max(data[k],profile[r]);
      data[k+1] = Math.max(data[k+1],profile[r+1]);
     }
     continue;
    }
    const d = cut ? Math.max(a,b,(a+b+cut)*Math.SQRT1_2)
     : a>0 && b>0 ? Math.sqrt(a*a+b*b) : Math.max(a,b);
    if (d>=pad) continue;
    if (foam && d>-1.8) {
     const ring = fade(d,1.1,foam)*fade(-d,.2,1.8);
     data[k] = Math.max(data[k],Math.round(255*ring));
    }
    data[k+1] = Math.max(data[k+1],Math.round(255*shade*fade(d,-blur*.4,blur)));
   }
  }
 }

 for (const b of BRIDGES) {
  const {length,extension,ramp,top} = bridgeProfile(b);
  const dx = (b.x2-b.x1)/length, dz = (b.z2-b.z1)/length;
  // Project the level span and the two inclined road sections separately.
  const stations = [-extension, ramp-extension, length+extension-ramp, length+extension];
  for (let i=1;i<stations.length;i++) {
   const a = stations[i-1], c = stations[i], mid = (a+c)*.5;
   const ya = bridgeHeightAt(b,a), yc = bridgeHeightAt(b,c);
   const vx = dx*(c-a)+SX*(yc-ya), vz = dz*(c-a)+SZ*(yc-ya);
   const span = Math.hypot(vx,vz);
   stamp(b.x1+mid*dx+SX*(ya+yc)*.5,b.z1+mid*dz+SZ*(ya+yc)*.5,
         vx/span,vz/span,b.width*.5,span*.5+1.6,0,0,.74,3.2);
  }
  // Match buildSeaBridges and the submerged legs of the Blender Pier.
  const supports = b.full ? [1/6,1/3,2/3,5/6] : [.3,.57,.82];
  for (const f of supports) {
   const x = b.x1+length*f*dx, z = b.z1+length*f*dz, scale = b.width/20;
   for (const side of [-1,1]) {
    const cx = x+side*7.8*scale*dz, cz = z-side*7.8*scale*dx;
    stamp(cx,cz,dx,dz,2.3*scale,2.6,.8,4.7*scale,1,3.1);
    stamp(cx+SX*top*.36,cz+SZ*top*.36,dx,dz,1.75*scale,2.1,.48,0,.82,2.3);
   }
  }
  for (const s of [stations[0]+ramp*.55,stations[3]-ramp*.55]) {
   stamp(b.x1+s*dx,b.z1+s*dz,dx,dz,(b.width-.65)*.5,2,0,4.2,.94,2.6);
  }
 }
 for (const p of OFFSHORE_PLATFORMS) {
  // The model has a radius of 15.3 m at sea level. The slipway's top
  // crosses the water at 21.67 m from its centre, beyond the flat face.
  const dx = Math.cos(p.rampAngle), dz = Math.sin(p.rampAngle);
  const face = 15.3*Math.cos(Math.PI/8), cut = face*(2-Math.SQRT2);
  stamp(p.x,p.z,dx,dz,face,face,cut,5.7,1,3.6);
  stamp(p.x+SX*2.2,p.z+SZ*2.2,dx,dz,face,face,cut,0,.87,2.5);
  const tip = 13.78+10.22*2.2/2.85, mid = (face+tip)*.5;
  stamp(p.x+dx*mid,p.z+dz*mid,dx,dz,3.6,(tip-face)*.5,0,4.2,.92,2.3);
 }

 // Parallel shoulders of the repair slipway. Keep the central lane free.
 if(world.layoutRevision>=6)for(const dock of REEF_HARBORS){
  const dx=Math.sin(dock.yaw),dz=Math.cos(dock.yaw);
  for(const side of [-1,1]){
   const length=side<0?6.8:13.9,x=5.35*side,z=-11.95+length/2;
   stamp(dock.x+x*dz+z*dx,dock.z+z*dz-x*dx,dx,dz,1.32,length/2,.23,2.46,.89,2.25);
  }
 }

 // Slice the instanced Blender triangles at sea level, including individual
 // fragments of Scree. A second, elevated slice projects the sunward profile
 // onto the sea. Neither needs a CPU copy of the entire heightfield.
 const matrix = new T.Matrix4(), bounds = new T.Box3();
 rocks?.updateWorldMatrix(true,true);
 const meshes=[];
 rocks?.traverse(mesh=>{if(mesh.isInstancedMesh)meshes.push(mesh);});
 for(const mesh of meshes){
  const g = mesh.geometry, pos = g.attributes.position, idx = g.index?.array;
  if (!g.boundingBox) g.computeBoundingBox();
  const points = Array.from({length:pos.count},()=>new T.Vector3());
  const count = idx?.length ?? pos.count;
  function section(y,foam) {
   for (let i=0;i<count;i+=3) {
    let a = points[idx ? idx[i] : i], b = points[idx ? idx[i+1] : i+1], c = points[idx ? idx[i+2] : i+2];
    const sa = a.y>y, sb = b.y>y, sc = c.y>y;
    if (sa===sb && sb===sc) continue;
    // Place the single vertex on one side of the plane first.
    if (sa===sb) { const t=a; a=c; c=t; }
    else if (sa===sc) { const t=a; a=b; b=t; }
    const t1 = (y-a.y)/(b.y-a.y), t2 = (y-a.y)/(c.y-a.y);
    const ax = a.x+t1*(b.x-a.x), az = a.z+t1*(b.z-a.z);
    const vx = a.x+t2*(c.x-a.x)-ax, vz = a.z+t2*(c.z-a.z)-az;
    const length = Math.sqrt(vx*vx+vz*vz);
    if (length<.001) continue;
    const height = y-FOUR_CONTINENTS.waterLevel;
    stamp(ax+vx*.5+SX*height,az+vz*.5+SZ*height,vx/length,vz/length,
          0,length*.5,0,foam,foam ? .94 : .73,foam ? 2.5 : 2.9);
   }
  }
  for (let i=0;i<mesh.count;i++) {
   if(i%32===0)yield;
   mesh.getMatrixAt(i,matrix);
   matrix.premultiply(mesh.matrixWorld);
   bounds.copy(g.boundingBox).applyMatrix4(matrix);
   const sea = FOUR_CONTINENTS.waterLevel;
   if (bounds.min.y>sea || bounds.max.y<=sea) continue;
   for (let j=0;j<points.length;j++) points[j].fromBufferAttribute(pos,j).applyMatrix4(matrix);
   const height = bounds.max.y-sea;
   section(sea,Math.min(5.3,3+height*.66));
   if (height>1) section(sea+height*.64,0);
  }
 }

 return {data,width:w,height:h};
}

// Only about 1.4% of this map touches a structure or rock. Keep the dense
// buffer temporary, then upload only occupied tiles. The 4 m border contains
// actual neighbours for seamless bilinear filtering through mip level 2.
export const CONTACT_TILE=32, CONTACT_BORDER=4;
export function packWaterContacts({data,width,height}) {
 const tile=CONTACT_TILE, pad=CONTACT_BORDER, stride=tile+2*pad;
 const cols=Math.ceil(width/tile), rows=Math.ceil(height/tile);
 const lookup=new Uint8Array(cols*rows*2);
 const cells=new Uint16Array(data.buffer,data.byteOffset,width*height);
 const active=[];
 for (let j=0;j<rows;j++) for(let i=0;i<cols;i++){
  const left=Math.max(i*tile-pad,0), right=Math.min(i*tile+tile+pad,width);
  const bottom=Math.min(j*tile+tile+pad,height);
  scan: for(let y=Math.max(j*tile-pad,0);y<bottom;y++) {
   for(let k=y*width+left;k<y*width+right;k++) if(cells[k]) {
    active.push(j*cols+i);
    break scan;
   }
  }
 }
 // The first tile stays clear for all the empty pages.
 const across=Math.ceil(Math.sqrt(active.length+1)), span=across*stride;
 const pixels=new Uint16Array(span*span);
 for(let i=0;i<active.length;i++) {
  const id=active[i], tx=(i+1)%across, ty=Math.floor((i+1)/across);
  lookup[id*2]=tx;
  lookup[id*2+1]=ty;
  const x=id%cols*tile-pad, y=Math.floor(id/cols)*tile-pad;
  const left=Math.max(x,0), right=Math.min(x+stride,width);
  for(let row=Math.max(y,0);row<Math.min(y+stride,height);row++) {
   const dest=(ty*stride+row-y)*span+tx*stride+left-x;
   pixels.set(cells.subarray(row*width+left,row*width+right),dest);
  }
 }
 const pages=new T.DataTexture(lookup,cols,rows,T.RGFormat);
 pages.name='WaterContactIndex';
 pages.needsUpdate=true;
 const atlas=new T.DataTexture(new Uint8Array(pixels.buffer),span,span,T.RGFormat);
 atlas.name='FourContinentsWaterContacts';
 atlas.magFilter=T.LinearFilter;
 atlas.minFilter=T.LinearMipmapLinearFilter;
 atlas.generateMipmaps=true;
 atlas.needsUpdate=true;
 return {atlas,pages};
}

// Deck shadows live in the green channel of the sparse contact texture.
// Patch only the affected span and duplicated border texels. Reopening the
// bridge restores its original samples, without rasterising every island.
export function bindSpanShadows(world,atlas,pages){
 const pixels=atlas.image,lookup=pages.image,tile=CONTACT_TILE,pad=CONTACT_BORDER,stride=tile+pad*2;
 const cuts=BRIDGES.filter(b=>b.full).map(b=>({b,closed:false,samples:null}));
 function samples(b){
  const {length,top}=bridgeProfile(b);
  const x=(b.x1+b.x2)/2+SX*top-world.minX,z=(b.z1+b.z2)/2+SZ*top-world.minZ;
  const dx=(b.x2-b.x1)/length,dz=(b.z2-b.z1)/length;
  const result=[];
  for(let j=Math.floor((z-32)/tile);j<=Math.floor((z+32)/tile);j++){
   for(let i=Math.floor((x-32)/tile);i<=Math.floor((x+32)/tile);i++){
    if(j<0||i<0||i>=lookup.width||j>=lookup.height)continue;
    const k=(i+j*lookup.width)*2,ax=lookup.data[k],az=lookup.data[k+1];
    if(!ax&&!az)continue;
    for(let v=0;v<stride;v++)for(let u=0;u<stride;u++){
     const a=i*tile-pad+u+.5-x,c=j*tile-pad+v+.5-z;
     if(Math.abs(c*dx-a*dz)>b.width*.5+4)continue;
     const along=Math.abs(a*dx+c*dz);
     if(along>BRIDGE_GAP_HALF_LENGTH+2)continue;
     const index=((az*stride+v)*pixels.width+ax*stride+u)*2+1;
     const open=pixels.data[index];
     if(open)result.push({index,open,cut:Math.round(open*fade(BRIDGE_GAP_HALF_LENGTH-along,-2,2))});
    }
   }
  }
  return result;
 }
 return states=>{
  for(const cut of cuts){
   const phase=states?.find(s=>s.id===cut.b.id)?.phase;
   const close=phase==='closed'||phase==='repairing';
   if(close===cut.closed)continue;
   cut.closed=close;cut.samples??=samples(cut.b);
   for(const sample of cut.samples)pixels.data[sample.index]=close?sample.cut:sample.open;
   atlas.needsUpdate=true;
  }
 };
}

