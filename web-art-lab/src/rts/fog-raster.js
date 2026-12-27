import {explorationHistory,explorationIndex} from './exploration-log.js';

export class FogRaster {
 constructor(world,width,height,data){
  this.width=width;this.height=height;this.data=data;this.minColumn=world.minX/4;this.maxRow=world.maxZ/4-1;this.contacts=new Uint8Array(width*height);this.visibility=new Uint8Array(width*height);this.indices=new Map();
  // Large maps would allocate nearly a million permanent string keys.
  // Use arithmetic for their sparse active cells and retain the full texture.
  if(width*height>262144&&Number.isInteger(this.minColumn)&&Number.isInteger(this.maxRow)){
   this.large={known:new Uint8Array(width*height),contacts:[],lit:[],cursor:0};
   return;
  }
  for(let row=0;row<height;row++)for(let column=0;column<width;column++)this.indices.set(`${this.minColumn+column},${this.maxRow-row}`,row*width+column);
 }
 clearContacts(){
  if(!this.large){this.contacts.fill(0);return;}
  for(const i of this.large.contacts)this.contacts[i]=0;
  this.large.contacts.length=0;
 }
 markCell(cellX,cellZ){const column=cellX-this.minColumn,row=this.maxRow-cellZ;if(column>=0&&row>=0&&column<this.width&&row<this.height){
  const i=row*this.width+column;
  if(this.large&&!this.contacts[i])this.large.contacts.push(i);
  this.contacts[i]=1;
 }}
 markPoint(x,z){this.markCell(Math.floor(x/4),Math.floor(z/4));}
 cellIndex(key){
  const split=key.indexOf(',');
  if(split<1)return -1;
  const x=Number(key.slice(0,split))-this.minColumn,z=this.maxRow-Number(key.slice(split+1));
  return Number.isInteger(x)&&Number.isInteger(z)&&x>=0&&x<this.width&&z>=0&&z<this.height?z*this.width+x:-1;
 }
 updateLarge(visible,explored,allVisible){
  const state=this.large,{known}=state,{data,visibility}=this;
  if(allVisible&&state.full===true)return false;
  const log=explorationHistory(explored);
  const incremental=!allVisible&&state.full===false&&log&&!log.invalid&&state.log===log;
  const dirty=state.lit;
  state.lit=[];
  if(!incremental){
   state.cursor=0;
   known.fill(0);
   visibility.fill(allVisible?2:0);
  }else for(const i of dirty)visibility[i]=known[i];
  if(!allVisible){
   const explore=i=>{
    if(i<0||known[i])return;
    known[i]=visibility[i]=1;
    if(incremental)dirty.push(i);
   };
   if(log&&!log.invalid){
    for(let j=state.cursor;j<log.ids.length;j++)explore(explorationIndex(log.ids[j],this.minColumn,this.maxRow,this.width,this.height));
    state.cursor=log.ids.length;
   }else for(const key in explored)if(explored[key])explore(this.cellIndex(key));
   const reveal=i=>{
    if(i<0||visibility[i]===2)return;
    visibility[i]=2;state.lit.push(i);
    if(incremental)dirty.push(i);
   };
   if(visible instanceof Int16Array){
    for(let j=0;j<visible.length;j+=3){
     const row=this.maxRow-visible[j];
     if(row<0||row>=this.height)continue;
     const lo=Math.max(0,visible[j+1]-this.minColumn),hi=Math.min(this.width-1,visible[j+2]-this.minColumn);
     const start=row*this.width;
     for(let x=lo;x<=hi;x++)reveal(start+x);
    }
   }else for(const key in visible)if(visible[key])reveal(this.cellIndex(key));
   for(const i of state.contacts)reveal(i);
  }
  state.log=log;state.full=allVisible;
  let changed=false;
  for(let j=0,n=incremental?dirty.length:visibility.length;j<n;j++){
   const i=incremental?dirty[j]:j,value=visibility[i],offset=i*4;
   const alpha=value===2?0:value===1?145:249;
   if(state.initialized&&data[offset+3]===alpha)continue;
   data[offset]=value===1?39:19;data[offset+1]=value===1?60:35;
   data[offset+2]=value===1?65:48;data[offset+3]=alpha;changed=true;
   if(state.initialized||value!==0)this.changedCell?.(i);
  }
  state.initialized=true;
  return changed;
 }
 update(visible,explored,allVisible=false){
  if(this.large)return this.updateLarge(visible,explored,allVisible);
  let changed=false;const {data,contacts,visibility,indices}=this;visibility.fill(allVisible?2:0);
  if(!allVisible){
   for(const key in explored)if(explored[key]){const index=indices.get(key);if(index!==undefined)visibility[index]=1;}
   for(const key in visible)if(visible[key]){const index=indices.get(key);if(index!==undefined)visibility[index]=2;}
  }
  for(let index=0;index<visibility.length;index++){
   const value=contacts[index]?2:visibility[index],offset=index*4,red=value===1?39:19,green=value===1?60:35,blue=value===1?65:48,alpha=value===2?0:value===1?145:249;
   if(data[offset]!==red||data[offset+1]!==green||data[offset+2]!==blue||data[offset+3]!==alpha){data[offset]=red;data[offset+1]=green;data[offset+2]=blue;data[offset+3]=alpha;changed=true;}
  }
  return changed;
 }
}
