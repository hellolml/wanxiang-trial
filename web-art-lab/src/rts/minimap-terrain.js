import {explorationHistory,explorationId} from './exploration-log.js';
import {terrainAt} from './maps.js';
import {fogEnabled,visibilityAt,packedCoverage,containsCell} from './visibility.js';
const cache=new WeakMap();
const rasters=new WeakMap();
const legacyPalette={ground:'#527349',water:'#246675',rock:'#596878',road:'#b49a65',lava:'#d56528'};
const rgb=hex=>{const n=parseInt(hex.replace('#',''),16);return[n>>16&255,n>>8&255,n&255];};
export function minimapViewport(world,width,height){
 const worldWidth=world.maxX-world.minX,worldDepth=world.maxZ-world.minZ,scale=Math.min(width/worldWidth,height/worldDepth);
 const mapWidth=worldWidth*scale,mapHeight=worldDepth*scale;
 return{x:(width-mapWidth)/2,y:(height-mapHeight)/2,width:mapWidth,height:mapHeight,scale};
}
export function worldToMinimap(world,point,viewport){return{x:viewport.x+(point.x-world.minX)*viewport.scale,y:viewport.y+(point.z-world.minZ)*viewport.scale};}
export function minimapToWorld(world,point,width,height){
 const viewport=minimapViewport(world,width,height),clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 return{x:world.minX+clamp((point.x-viewport.x)/viewport.scale,0,world.maxX-world.minX),z:world.minZ+clamp((point.y-viewport.y)/viewport.scale,0,world.maxZ-world.minZ)};
}
export function minimapTerrain(world){
 let item=cache.get(world);if(item)return item;
 const cols=Math.ceil((world.maxX-world.minX)/4),rows=Math.ceil((world.maxZ-world.minZ)/4),scale=Math.min(1,160/cols,128/rows),width=Math.ceil(cols*scale),height=Math.ceil(rows*scale),palette={...legacyPalette,...world.palette};
 const colors={land:rgb(palette.ground),water:rgb(palette.water),rock:rgb(palette.rock),bridge:rgb(palette.road),lava:rgb(palette.lava)};
 const cells=[],groves=new Set((world.baseGroves??[]).map(p=>`${Math.floor((p.x-world.minX)/world.cellSize)}:${Math.floor((p.z-world.minZ)/world.cellSize)}`)),leaf=rgb(palette.vegetation??'#375e49');
 for(let z=0;z<height;z++)for(let x=0;x<width;x++){
  const point={x:world.minX+(x+.5)/width*(world.maxX-world.minX),z:world.minZ+(z+.5)/height*(world.maxZ-world.minZ)};
  const type=terrainAt(world,point),source=colors[type]??colors.land;
  // Cached contour shading follows actual terrain and road topology, not a concept bitmap.
  let hash=Math.imul(x+17,374761393)^Math.imul(z+31,668265263);hash=Math.imul(hash^(hash>>>13),1274126177);const grain=((hash^(hash>>>16))>>>0)/4294967296-.5;
  let light=1+grain*.075;
  if(type==='rock')light=.9+grain*.14;
  if(type==='water')light=.88+Math.cos(point.z*.09)*.1;
  const foliage=groves.has(`${Math.floor((point.x-world.minX)/world.cellSize)}:${Math.floor((point.z-world.minZ)/world.cellSize)}`);let color=(foliage?leaf:source).map(c=>Math.max(1,Math.min(255,Math.round(c*light))));
  if(type==='land'){
   const road=(world.roads??[]).find(r=>{const dx=r.x2-r.x1,dz=r.z2-r.z1,t=Math.max(0,Math.min(1,((point.x-r.x1)*dx+(point.z-r.z1)*dz)/(dx*dx+dz*dz)));return Math.hypot(point.x-r.x1-dx*t,point.z-r.z1-dz*t)<r.width/2;});
   if(road)color=colors.bridge.map(c=>Math.max(1,Math.round(c*(.9+grain*.08))));
  }
  cells.push({point,color});
 }
 item={width,height,cells};cache.set(world,item);return item;
}
export function paintMinimapPixels(image,terrain,visibility){
 for(let i=0;i<terrain.cells.length;i++){
  const {point,color}=terrain.cells[i],v=visibility(point),factor=v===2?1:v===1?.48:.14,offset=i*4;
  image.data[offset]=Math.round(color[0]*factor);image.data[offset+1]=Math.round(color[1]*factor);image.data[offset+2]=Math.round(color[2]*factor);image.data[offset+3]=255;
 }
 return image;
}

export class MinimapRaster {
 constructor(terrain,data){
  this.terrain=terrain;this.data=data;const count=terrain.cells.length;this.keys=new Array(count);this.colors=new Uint8ClampedArray(count*9);
  this.cellX=new Int32Array(count);this.cellZ=new Int32Array(count);
  for(let index=0;index<count;index++){
   const cell=terrain.cells[index],x=Math.floor(cell.point.x/4),z=Math.floor(cell.point.z/4);
   this.cellX[index]=x;this.cellZ[index]=z;this.keys[index]=x+','+z;
   for(let state=0;state<3;state++){const factor=state===2?1:state===1?.48:.14,offset=(state*count+index)*3;for(let channel=0;channel<3;channel++)this.colors[offset+channel]=Math.round(cell.color[channel]*factor);}
  }
 }
 // A subscribed view only appends discoveries. Read the exact sample cells
 // once on a cold frame, then touch just the samples hit by new discoveries.
 // Ordinary editable tables still use direct reads on every update.
 knownSamples(explored){
  const log=explorationHistory(explored);
  if(!log||log.invalid)return null;
  const n=this.keys.length;
  if(!this.samples){
   const byId=new Map(),next=new Int32Array(n).fill(-1);
   for(let i=0;i<n;i++){
    const id=explorationId(this.cellX[i],this.cellZ[i]);
    if(id===null)continue;
    next[i]=byId.get(id)??-1;byId.set(id,i);
   }
   this.samples={byId,next,values:new Uint8Array(n),count:0};
  }
  const cache=this.samples;
  if(cache.log!==log||log.ids.length<cache.count||log.ids.length-cache.count>n){
   for(let i=0;i<n;i++)cache.values[i]=explored[this.keys[i]]?1:0;
  }else{
   for(let j=cache.count;j<log.ids.length;j++){
    for(let i=cache.byId.get(log.ids[j]);i>=0;i=cache.next[i])cache.values[i]=1;
   }
  }
  cache.log=log;cache.count=log.ids.length;
  return cache.values;
 }
 update(visible,explored,allVisible=false,spans=null){
  const {keys,data,colors}=this,count=keys.length,known=allVisible?null:this.knownSamples(explored);
  let changed=false;
  for(let index=0;index<count;index++){
   const key=keys[index],lit=allVisible||(spans?containsCell(spans[this.cellZ[index]],this.cellX[index]):visible&&key in visible&&visible[key]);
   const state=lit?2:known?known[index]:explored&&key in explored&&explored[key]?1:0;
   const color=(state*count+index)*3,offset=index*4,red=colors[color],green=colors[color+1],blue=colors[color+2];
   if(data[offset]!==red||data[offset+1]!==green||data[offset+2]!==blue||data[offset+3]!==255){data[offset]=red;data[offset+1]=green;data[offset+2]=blue;data[offset+3]=255;changed=true;}
  }
  return changed;
 }
}

export function updateMinimapPixels(image,terrain,sim,team){
 let raster=rasters.get(image);if(!raster||raster.terrain!==terrain||raster.data!==image.data){raster=new MinimapRaster(terrain,image.data);rasters.set(image,raster);}
 const allVisible=!fogEnabled(sim);if(!allVisible&&!sim.visibility&&terrain.cells.length)visibilityAt(sim,team,terrain.cells[0].point);
 const coverage=packedCoverage(sim,team);
 return raster.update(coverage?null:sim.visibilityCells?.[team],sim.explored?.[team],allVisible,coverage?.spans);
}
