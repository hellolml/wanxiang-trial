export class FogRaster {
 constructor(world,width,height,data){
  this.width=width;this.height=height;this.data=data;this.minColumn=world.minX/4;this.maxRow=world.maxZ/4-1;this.contacts=new Uint8Array(width*height);this.visibility=new Uint8Array(width*height);this.indices=new Map();
  for(let row=0;row<height;row++)for(let column=0;column<width;column++)this.indices.set(`${this.minColumn+column},${this.maxRow-row}`,row*width+column);
 }
 clearContacts(){this.contacts.fill(0);}
 markCell(cellX,cellZ){const column=cellX-this.minColumn,row=this.maxRow-cellZ;if(column>=0&&row>=0&&column<this.width&&row<this.height)this.contacts[row*this.width+column]=1;}
 markPoint(x,z){this.markCell(Math.floor(x/4),Math.floor(z/4));}
 update(visible,explored,allVisible=false){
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
