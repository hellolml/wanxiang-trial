export class GpuTimer {
 constructor(gl,{sampleEvery=17,maxPending=4}={}){
  this.gl=gl;this.sampleEvery=Number.isInteger(sampleEvery)&&sampleEvery>0?sampleEvery:17;this.maxPending=Number.isInteger(maxPending)&&maxPending>0?Math.min(maxPending,8):4;this.frames=0;this.pending=[];this.active=null;this.disjointEvents=0;this.discarded=0;this.status='unsupported';this.extension=null;
  try{this.extension=gl?.getExtension?.('EXT_disjoint_timer_query_webgl2')??null;if(this.extension)this.status='ready';}catch{this.status='error';}
 }
 clear(){
  if(this.gl?.isContextLost?.()){this.discarded+=this.pending.length+(this.active?1:0);this.pending=[];this.active=null;return;}
  if(this.active){try{this.gl.endQuery(this.extension.TIME_ELAPSED_EXT);}catch{}this.pending.push(this.active);this.active=null;}
  for(const entry of this.pending){try{this.gl.deleteQuery(entry.query);}catch{}this.discarded++;}this.pending=[];
 }
 poll(){
  const values=[];if(!this.extension)return{values,invalidated:false};
  try{
   if(this.gl.isContextLost?.()){this.discarded+=this.pending.length+(this.active?1:0);this.pending=[];this.active=null;this.status='context-lost';return{values,invalidated:true};}
   if(!this.pending.length)return{values,invalidated:false};
   if(this.gl.getParameter(this.extension.GPU_DISJOINT_EXT)){this.disjointEvents++;this.clear();this.status='disjoint';return{values,invalidated:true};}
   while(this.pending.length){const entry=this.pending[0];if(!this.gl.getQueryParameter(entry.query,this.gl.QUERY_RESULT_AVAILABLE))break;this.pending.shift();const nanoseconds=this.gl.getQueryParameter(entry.query,this.gl.QUERY_RESULT);this.gl.deleteQuery(entry.query);if(Number.isFinite(nanoseconds)&&nanoseconds>=0)values.push({...entry.tag,milliseconds:nanoseconds/1e6});else this.discarded++;}
   this.status='ready';
  }catch{this.clear();this.status='error';}
  return{values,invalidated:false};
 }
 begin(tag){
  if(!this.extension||this.active||['error','context-lost'].includes(this.status)||this.frames++%this.sampleEvery||this.pending.length>=this.maxPending)return false;
  let query=null;try{if(this.gl.isContextLost?.()){this.status='context-lost';return false;}if(this.gl.getQuery?.(this.extension.TIME_ELAPSED_EXT,this.gl.CURRENT_QUERY))return false;query=this.gl.createQuery();if(!query)return false;this.gl.beginQuery(this.extension.TIME_ELAPSED_EXT,query);this.active={query,tag};return true;}catch{if(query)try{this.gl.deleteQuery(query);}catch{}this.status='error';return false;}
 }
 end(){if(!this.active)return;try{this.gl.endQuery(this.extension.TIME_ELAPSED_EXT);this.pending.push(this.active);this.active=null;}catch{this.clear();this.status='error';}}
 dispose(){this.clear();}
}
