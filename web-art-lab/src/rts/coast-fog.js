import {FogRaster} from './fog-raster.js';

// Reuse the large-map exploration cursor, even across worker frames. The
// unfiltered RGBA table remains authoritative for dirty checks. Only the
// presentation texture receives a narrow 3x3 weighted edge filter.
export class CoastFogRaster extends FogRaster {
 constructor(world,width,height,pixels){
  super(world,width,height,new Uint8Array(pixels.length));
  this.pixels=pixels;
  this.pending=[];
  this.queued=new Uint8Array(width*height);
  this.lastContacts=[];
 }
 queue(i){
  if(this.queued[i])return;
  this.pending.push(i);this.queued[i]=1;
 }
 changedCell(i){
  if(this.resetting)return;
  const w=this.width,x=i%w;
  for(let row=i-w;row<=i+w;row+=w){
   if(row<0||row>=this.visibility.length)continue;
   if(x>0)this.queue(row-1);
   this.queue(row);
   if(x+1<w)this.queue(row+1);
  }
 }
 paint(i){
  const {pixels,data,contacts,width:w}=this,offset=i*4,x=i%w;
  const value=data[offset+3];
  let a=0;
  if(!contacts[i]){
   let sum=0;
   for(let dz=-1;dz<=1;dz++){
    const row=i+dz*w;
    for(let dx=-1;dx<=1;dx++){
     const alpha=row<0||row>=this.visibility.length||x+dx<0||x+dx>=w?value:data[(row+dx)*4+3];
     sum+=alpha*(dx===0?2:1)*(dz===0?2:1);
    }
   }
   const soft=Math.round(sum/16);
   a=value===249?Math.max(207,soft):value===145?Math.max(108,soft):Math.min(90,soft);
  }
  const changed=pixels[offset]!==data[offset]||pixels[offset+3]!==a;
  pixels[offset]=data[offset];pixels[offset+1]=data[offset+1];pixels[offset+2]=data[offset+2];pixels[offset+3]=a;
  return changed;
 }
 update(visible,explored,allVisible=false){
  const first=this.open===undefined;
  this.resetting=allVisible||this.open===true;
  const changed=super.update(visible,explored,allVisible);
  if(first||this.resetting||!this.large){
   if(first||changed)this.pixels.set(this.data);
   if(!allVisible&&(this.resetting||!this.large)){
    this.resetting=false;
    if(changed)for(let i=0;i<this.visibility.length;i++)if(this.visibility[i])this.changedCell(i);
   }
  }
  this.open=allVisible;
  // Camera projection can move a contact to a different already-lit cell.
  for(const i of this.lastContacts)if(!this.contacts[i])this.queue(i);
  this.lastContacts.length=0;
  if(this.large)for(const i of this.large.contacts){this.queue(i);this.lastContacts.push(i);}
  let dirty=changed;
  for(const i of this.pending){if(this.paint(i))dirty=true;this.queued[i]=0;}
  this.pending.length=0;
  return dirty;
 }
}
