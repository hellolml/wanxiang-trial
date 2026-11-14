export function createNavigationField(workspace,edges=false){
 if(!workspace||workspace.costs.length>262144)return new Map();
 return{workspace,values:edges?new Uint32Array(workspace.costs.length):new Uint8Array(workspace.costs.length),count:0,overflow:new Map(),get size(){return this.count+this.overflow.size;}};
}

export function createNavigationWorkspace(world,step=2){
 if(![world?.minX,world?.maxX,world?.minZ,world?.maxZ,step].every(Number.isFinite)||step<=0)return null;
 const left=Math.floor(world.minX/step)-1,bottom=Math.floor(world.minZ/step)-1,columns=Math.ceil(world.maxX/step)-left+2,rows=Math.ceil(world.maxZ/step)-bottom+2,total=columns*rows;
 if(columns<=0||rows<=0||total>1000000)return null;
 return{step,left,bottom,columns,rows,minX:world.minX,maxX:world.maxX,minZ:world.minZ,maxZ:world.maxZ,costs:new Float64Array(total),seen:new Uint32Array(total),closed:new Uint32Array(total),epoch:0,pool:[],heap:[],used:0,
  matches(world,step=2){return this.step===step&&this.minX===world?.minX&&this.maxX===world?.maxX&&this.minZ===world?.minZ&&this.maxZ===world?.maxZ;},
  index(column,row){const x=column-this.left,z=row-this.bottom;return x>=0&&x<this.columns&&z>=0&&z<this.rows?z*this.columns+x:-1;},
  begin(){this.used=0;this.heap.length=0;this.epoch=(this.epoch+1)>>>0;if(!this.epoch){this.seen.fill(0);this.closed.fill(0);this.epoch=1;}return this.epoch;},
  node(column,row,cost,parent){const index=this.used++;let node=this.pool[index];if(!node){node={x:0,z:0,g:0,f:0,parent:null,sequence:0};if(index<32768)this.pool[index]=node;}node.x=column;node.z=row;node.g=cost;node.parent=parent;return node;}
 };
}
