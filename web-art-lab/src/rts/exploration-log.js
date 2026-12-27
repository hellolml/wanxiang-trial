// On this 4 km map one player may uncover hundreds of thousands of cells.
// Exploration is append-only, unlike current visibility. Keep a discovery log
// for subscribed teams only. It is derived, never part of authoritative saves.
const histories=new WeakMap();
const STRIDE=2048,OFFSET=1024,MAX_CELLS=1100000;
const index=(x,z)=>(z+OFFSET)*STRIDE+x+OFFSET;
const valid=(x,z)=>Number.isInteger(x)&&Number.isInteger(z)&&x>=-OFFSET&&x<OFFSET&&z>=-OFFSET&&z<OFFSET;

function append(log,x,z){
 if(!valid(x,z)){log.invalid=true;return;}
 const id=index(x,z);
 log.ids.push(id);
 // A run cannot extend into another row, even at the eastern boundary.
 const runs=log.runs,n=runs.length;
 if(n&&id%STRIDE&&runs[n-2]+runs[n-1]===id)runs[n-1]++;
 else runs.push(id,1);
}

export const explorationHistory=cells=>histories.get(cells);
export const explorationId=(x,z)=>valid(x,z)?index(x,z):null;
export function watchExploration(cells){
 let log=histories.get(cells);
 if(log)return log;
 log={ids:[],runs:[]};histories.set(cells,log);
 for(const key in cells){
  const comma=key.indexOf(','),x=Number(key.slice(0,comma)),z=Number(key.slice(comma+1));
  if(cells[key]!==true||key!==x+','+z){log.invalid=true;break;}
  append(log,x,z);
 }
 return log;
}

export function revealCell(cells,x,z,log){
 const key=x+','+z;
 if(log&&cells[key]!==true)append(log,x,z);
 cells[key]=true;
}

export function mergeExploration(cells,other){
 const log=histories.get(cells);
 if(!log){Object.assign(cells,other);return;}
 for(const key in other){
  if(cells[key]!==true){
   const comma=key.indexOf(',');
   append(log,Number(key.slice(0,comma)),Number(key.slice(comma+1)));
  }
  cells[key]=other[key];
 }
}

function revealIndex(cells,id,log){
 revealCell(cells,id%STRIDE-OFFSET,Math.floor(id/STRIDE)-OFFSET,log);
}

// The local worker is reliable and ordered. A keyframe always carries a
// complete history, a regular frame carries only discoveries since the last.
export function explorationFrame(cells,previous){
 const log=watchExploration(cells);
 if(log.invalid)return null;
 const offset=previous?.log===log?previous.count:0;
 return {log,count:log.ids.length,packet:{offset,ids:log.ids.slice(offset)}};
}

export function applyExplorationFrame(previous,packet){
 const cells=packet.offset?previous:{};
 const log=cells&&watchExploration(cells);
 if(!log||log.ids.length!==packet.offset)throw new Error('战场探索记录缺少前序快照');
 for(const id of packet.ids)revealIndex(cells,id,log);
 return cells;
}

// Limit both legacy runs and acknowledged row updates before expanding them.
export function validateExploredRows(runs){
 const bad=()=>{throw new Error('联机探索范围无效');};
 if(!Array.isArray(runs)||runs.length>MAX_CELLS*2||runs.length%2)bad();
 let count=0;
 for(let i=0;i<runs.length;i+=2){
  const start=runs[i],length=runs[i+1];
  if(!Number.isSafeInteger(start)||start<0||start>=STRIDE*STRIDE||!Number.isSafeInteger(length)||
     length<1||start%STRIDE+length>STRIDE||(count+=length)>MAX_CELLS)bad();
 }
 return count;
}

export function unpackExploredRows(runs,previous){
 validateExploredRows(runs);
 // The optional live viewer can skip its exact prefix. The sender may have
 // extended the last run since the previous poll. A shorter, reordered or
 // unrelated stream must instead rebuild a separate table from this packet.
 const old=previous&&histories.get(previous),prefix=old?.runs;
 const reuse=prefix&&!old.invalid&&prefix.length<=runs.length&&
  prefix.every((value,i)=>i===prefix.length-1?value<=runs[i]:value===runs[i]);
 const cells=reuse?previous:{},log=reuse?old:watchExploration(cells);
 const first=reuse&&prefix.length?prefix.length-2:0;
 const skip=reuse&&prefix.length?prefix.at(-1):0;
 for(let i=first;i<runs.length;i+=2)for(let j=i===first?skip:0;j<runs[i+1];j++)revealIndex(cells,runs[i]+j,log);
 return cells;
}

// Checkpoints and inspected teams may already have a materialized visibility
// table. Convert its immutable runs in insertion order to the worker format.
export function visibleRuns(cells){
 if(!cells)return null;
 const log=watchExploration(cells);
 if(log.invalid)return null;
 return coverageFromRuns(log.runs);
}

function coverageFromRuns(runs){
 const packed=new Int16Array(runs.length/2*3);
 for(let i=0,j=0;i<runs.length;i+=2){
  const start=runs[i],x=start%STRIDE-OFFSET;
  packed[j++]=Math.floor(start/STRIDE)-OFFSET;
  packed[j++]=x;
  packed[j++]=x+runs[i+1]-1;
 }
 return packed;
}

export function explorationIndex(id,minColumn,maxRow,width,height){
 const x=id%STRIDE-OFFSET-minColumn,z=maxRow-(Math.floor(id/STRIDE)-OFFSET);
 return x>=0&&x<width&&z>=0&&z<height?z*width+x:-1;
}

// Network V2 sorts only the newly revealed suffix. A first join, identity
// change or lost acknowledgement requests a complete, independently sorted set.
function sortedRuns(log,offset=0){
 if(offset===0&&log.sorted?.count===log.ids.length)return log.sorted.runs;
 const sorted=Uint32Array.from(offset?log.ids.slice(offset):log.ids).sort(),runs=[];
 for(const id of sorted){
  const n=runs.length;
  if(n&&id%STRIDE&&runs[n-2]+runs[n-1]===id)runs[n-1]++;
  else runs.push(id,1);
 }
 if(offset===0)log.sorted={count:log.ids.length,runs};
 return runs;
}

export function sortedCellRuns(cells){
 const log=watchExploration(cells);
 return log.invalid?null:sortedRuns(log);
}

export function encodeVisionRows(explored,visible,{revision,base=null,offset=0}){
 const history=watchExploration(explored);
 if(history.invalid||!visible)return null;
 if(!Number.isSafeInteger(offset)||offset<0||offset>history.ids.length)throw new Error('联机探索偏移无效');
 return {revision,base,offset,count:history.ids.length,discovered:sortedRuns(history,offset),visible};
}

function sortedCount(runs){
 const count=validateExploredRows(runs);
 for(let i=2;i<runs.length;i+=2)if(runs[i]<runs[i-2]+runs[i-1])throw new Error('联机视野区间重叠');
 return count;
}

export function decodeVisionRows(packet,previous){
 const {revision,base,offset,count,discovered,visible}=packet??{};
 const bad=()=>{throw new Error('联机探索进度不一致，请重新同步');};
 if(!Number.isSafeInteger(revision)||revision<0||!Number.isSafeInteger(offset)||offset<0||
    !Number.isSafeInteger(count)||count>MAX_CELLS||offset+sortedCount(discovered)!==count)bad();
 sortedCount(visible);
 let cells={};
 if(base!==null){
  if(!Number.isSafeInteger(base)||base<0||base>=revision||previous?.revision!==base||
     histories.get(previous.cells)?.ids.length!==offset)bad();
  cells=previous.cells;
  // Check before touching the shared prefix. An invalid packet must not
  // partially advance last frame's fog or poison the next retransmission.
  for(let i=0;i<discovered.length;i+=2)for(let j=0;j<discovered[i+1];j++){
   const id=discovered[i]+j;
   if(cells[(id%STRIDE-OFFSET)+','+(Math.floor(id/STRIDE)-OFFSET)])bad();
  }
 }else if(offset!==0)bad();
 const log=watchExploration(cells);
 for(let i=0;i<discovered.length;i+=2)for(let j=0;j<discovered[i+1];j++)revealIndex(cells,discovered[i]+j,log);
 return {cells,coverage:coverageFromRuns(visible)};
}
