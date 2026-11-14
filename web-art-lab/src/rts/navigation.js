// A small deterministic navigation grid used only when a building blocks a direct route.
// Other units are handled by local separation, so moving formations do not invalidate paths.
export function clearRoute(a,b,obstacles,padding=.6){
 const dx=b.x-a.x,dz=b.z-a.z,l2=dx*dx+dz*dz,minX=Math.min(a.x,b.x),maxX=Math.max(a.x,b.x),minZ=Math.min(a.z,b.z),maxZ=Math.max(a.z,b.z);
 for(const o of obstacles){
  const radius=o.radius+padding;
  // This broad phase only rejects disjoint bounds; nearby circles retain the
  // original distance test, including its exact collision boundary.
  if(o.x+radius<minX||o.x-radius>maxX||o.z+radius<minZ||o.z-radius>maxZ)continue;
  const t=l2?Math.max(0,Math.min(1,((o.x-a.x)*dx+(o.z-a.z)*dz)/l2)):0;
  if(Math.hypot(a.x+t*dx-o.x,a.z+t*dz-o.z)<=radius)return false;
 }
 return true;
}
const gridKey=(x,z)=>x>=-65536&&x<65536&&z>=-65536&&z<65536?(x+65536)*131072+z+65536:`${x},${z}`;
class OpenHeap {
 constructor(nodes=[]){this.nodes=nodes;this.nodes.length=0;this.sequence=0;}
 get length(){return this.nodes.length;}
 before(a,b){return a.f<b.f||(a.f===b.f&&a.sequence<b.sequence);}
 push(node){node.sequence=this.sequence++;const nodes=this.nodes;let i=nodes.length;nodes.push(node);while(i){const p=(i-1)>>1;if(!this.before(node,nodes[p]))break;nodes[i]=nodes[p];i=p;}nodes[i]=node;}
 pop(){const nodes=this.nodes,first=nodes[0],last=nodes.pop();if(nodes.length){let i=0;while(i*2+1<nodes.length){let child=i*2+1;if(child+1<nodes.length&&this.before(nodes[child+1],nodes[child]))child++;if(!this.before(nodes[child],last))break;nodes[i]=nodes[child];i=child;}nodes[i]=last;}return first;}
}
function findDenseRoute(start,goal,workspace,epoch,validity,edges,valid,options,point){
 const {left,bottom,columns,rows,seen,closed,costs}=workspace,values=validity.values,edgeValues=edges.values,open=new OpenHeap(workspace.heap),first=workspace.node(start.x,start.z,0,null),firstIndex=(start.z-bottom)*columns+start.x-left;
 const knownValid=(index,column,row)=>values[index]?values[index]===1:valid(column,row);first.f=Math.hypot(first.x-goal.x,first.z-goal.z);seen[firstIndex]=epoch;costs[firstIndex]=0;open.push(first);let visits=0;
 while(open.length&&visits++<(options.maxVisits??2200)){
  const current=open.pop(),localColumn=current.x-left,localRow=current.z-bottom,index=localRow*columns+localColumn;if(closed[index]===epoch)continue;closed[index]=epoch;
  if(current.x===goal.x&&current.z===goal.z){const path=[];let node=current;while(node){path.push(point(node.x,node.z));node=node.parent;}open.nodes.length=0;return path.reverse();}
  for(let deltaColumn=-1;deltaColumn<=1;deltaColumn++)for(let deltaRow=-1;deltaRow<=1;deltaRow++){
   if(!deltaColumn&&!deltaRow)continue;const nextColumn=localColumn+deltaColumn,nextRow=localRow+deltaRow;if(nextColumn<0||nextColumn>=columns||nextRow<0||nextRow>=rows)continue;
   const nextIndex=index+deltaRow*columns+deltaColumn,cost=current.g+(deltaColumn&&deltaRow?Math.SQRT2:1);if(closed[nextIndex]===epoch||seen[nextIndex]===epoch&&cost>=costs[nextIndex])continue;
   const column=current.x+deltaColumn,row=current.z+deltaRow;if(!knownValid(nextIndex,column,row))continue;
   const bit=1<<((deltaColumn+1)*3+deltaRow+1),known=bit<<9,previous=edgeValues[index];let clear;
   if(previous&known)clear=!!(previous&bit);else{clear=options.segmentClear(point(current.x,current.z),point(column,row));if(!previous)edges.count++;edgeValues[index]=previous|known|(clear?bit:0);}if(!clear)continue;
   if(deltaColumn&&deltaRow&&(!knownValid(index+deltaColumn,column,current.z)||!knownValid(index+deltaRow*columns,current.x,row)))continue;
   seen[nextIndex]=epoch;costs[nextIndex]=cost;const next=workspace.node(column,row,cost,current);next.f=cost+Math.hypot(column-goal.x,row-goal.z);open.push(next);
  }
 }
 workspace.heap.length=0;return[];
}
export function findRoute(start,goal,obstacles,isAccessible,validity=new Map(),options={}){
 const step=options.step??1.5,point=(x,z)=>({x:x*step,z:z*step});
 const workspace=options.workspace?.step===step?options.workspace:null,epoch=workspace?.begin();
 const denseValidity=validity.workspace?.step===step?validity:null,sparseValidity=validity.overflow??validity,edgeCache=options.edgeValidity,denseEdges=edgeCache?.workspace?.step===step?edgeCache:null,sparseEdges=edgeCache?.overflow??edgeCache;
 const makeNode=(column,row,cost,parent)=>workspace?workspace.node(column,row,cost,parent):{x:column,z:row,g:cost,parent};
 const edgeClear=(column,row,dx,dz)=>{
  if(!edgeCache)return options.segmentClear(point(column,row),point(column+dx,row+dz));
  const index=denseEdges?denseEdges.workspace.index(column,row):-1,key=index>=0?index:gridKey(column,row),bit=1<<((dx+1)*3+dz+1),known=bit<<9,previous=index>=0?denseEdges.values[index]:sparseEdges.get(key)??0;
  if(previous&known)return !!(previous&bit);
  const clear=options.segmentClear(point(column,row),point(column+dx,row+dz)),value=previous|known|(clear?bit:0);if(index>=0){if(!previous)denseEdges.count++;denseEdges.values[index]=value;}else{if(!previous&&sparseEdges.size>=65536)sparseEdges.clear();sparseEdges.set(key,value);}return clear;
 };
 const valid=(x,z)=>{
  const index=denseValidity?denseValidity.workspace.index(x,z):-1,key=index>=0?index:gridKey(x,z),cached=index>=0?denseValidity.values[index]:sparseValidity.get(key);if(index>=0?cached!==0:cached!==undefined)return index>=0?cached===1:cached;
  const p=point(x,z);let accessible=isAccessible(p);
  if(accessible)for(const o of obstacles){const dx=o.x-p.x,dz=o.z-p.z,radius=o.radius+.65;if(dx>radius||dx<-radius||dz>radius||dz<-radius)continue;if(Math.hypot(dx,dz)<=radius){accessible=false;break;}}
  if(index>=0){denseValidity.values[index]=accessible?1:2;denseValidity.count++;}else{if(sparseValidity.size>=65536)sparseValidity.clear();sparseValidity.set(key,accessible);}return accessible;
 };
 function nearest(p){const x=Math.round(p.x/step),z=Math.round(p.z/step);for(let radius=0;radius<=7;radius++){let best=null,bestDistance=Infinity;for(let dx=-radius;dx<=radius;dx++)for(let dz=-radius;dz<=radius;dz++){if(Math.max(Math.abs(dx),Math.abs(dz))!==radius||!valid(x+dx,z+dz)||(options.segmentClear&&!options.segmentClear(p,point(x+dx,z+dz))))continue;const distance=Math.hypot((x+dx)*step-p.x,(z+dz)*step-p.z);if(distance<bestDistance){bestDistance=distance;best={x:x+dx,z:z+dz};}}if(best)return best;}return null;}
 const a=nearest(start),b=nearest(goal);if(!a||!b)return[];if(workspace&&(workspace.index(a.x,a.z)<0||workspace.index(b.x,b.z)<0))return findRoute(start,goal,obstacles,isAccessible,validity,{...options,workspace:null});
 if(workspace&&denseValidity?.workspace===workspace&&denseEdges?.workspace===workspace&&options.segmentClear)return findDenseRoute(a,b,workspace,epoch,denseValidity,denseEdges,valid,options,point);
 const heuristic=n=>Math.hypot(n.x-b.x,n.z-b.z),first=makeNode(a.x,a.z,0,null);first.f=heuristic(first);const open=new OpenHeap(workspace?.heap),best=workspace?null:new Map([[gridKey(a.x,a.z),0]]),closed=workspace?null:new Set();if(workspace){const firstKey=workspace.index(a.x,a.z);workspace.seen[firstKey]=epoch;workspace.costs[firstKey]=0;}open.push(first);let visits=0;
 // Sequence numbers preserve stable Array.sort tie ordering without repeatedly
 // sorting the whole frontier. Thus path choices and the visit cap are unchanged.
 while(open.length&&visits++<(options.maxVisits??2200)){const n=open.pop(),k=workspace?workspace.index(n.x,n.z):gridKey(n.x,n.z);if(workspace?workspace.closed[k]===epoch:closed.has(k))continue;if(workspace)workspace.closed[k]=epoch;else closed.add(k);if(n.x===b.x&&n.z===b.z){const path=[];let at=n;while(at){path.push(point(at.x,at.z));at=at.parent;}open.nodes.length=0;return path.reverse();}
  for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){if(!dx&&!dz)continue;const x=n.x+dx,z=n.z+dz,nextKey=workspace?workspace.index(x,z):gridKey(x,z),g=n.g+(dx&&dz?Math.SQRT2:1);if(workspace?(nextKey<0||workspace.closed[nextKey]===epoch||workspace.seen[nextKey]===epoch&&g>=workspace.costs[nextKey]):closed.has(nextKey)||g>=(best.get(nextKey)??Infinity))continue;if(!valid(x,z)||(options.segmentClear&&!edgeClear(n.x,n.z,dx,dz))||(dx&&dz&&(!valid(n.x+dx,n.z)||!valid(n.x,n.z+dz))))continue;if(workspace){workspace.seen[nextKey]=epoch;workspace.costs[nextKey]=g;}else best.set(nextKey,g);const next=makeNode(x,z,g,n);next.f=g+heuristic(next);open.push(next);}
 }
 if(workspace)workspace.heap.length=0;return[];
}
