const angleDelta=(from,to)=>Math.atan2(Math.sin(to-from),Math.cos(to-from));
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));

// A single snapshot of presentation latency, with no prediction or simulation writes.
// Stable visual copies are reused between packets, including by the instanced LOD.
export class NetworkPresentation {
 constructor(){this.units=new Map();this.projectiles=new Map();this.unitViews=new Map();this.reset();}
 reset(){this.units.clear();this.projectiles.clear();this.unitViews.clear();this.snapshot=null;this.sampleTime=null;this.interval=.2;this.sinceSnapshot=0;this.generation=0;}
 update(sim,units,projectiles,dt){
  if(!sim.networkView){if(this.snapshot)this.reset();return{units,projectiles};}
  const changed=this.snapshot!==sim||this.sampleTime!==sim.time,delta=Number.isFinite(sim.time)&&Number.isFinite(this.sampleTime)?sim.time-this.sampleTime:0;
  this.sinceSnapshot+=Math.max(0,Number.isFinite(dt)?dt:0);
  if(changed&&delta>0){this.interval=clamp(Math.max(delta,this.sinceSnapshot),.05,.3);this.sinceSnapshot=0;}
  else if(this.sampleTime===null||delta<0)this.sinceSnapshot=0;
  const discontinuity=changed&&(delta<0||delta>1);this.snapshot=sim;this.sampleTime=sim.time;this.generation++;
  return{units:this.sample(units,this.units,dt,changed,discontinuity,false),projectiles:this.sample(projectiles,this.projectiles,dt,changed,discontinuity,true)};
 }
 sample(list,cache,dt,changed,discontinuity,projectile){
  const result=[],duration=this.interval,elapsed=Math.max(0,Number.isFinite(dt)?dt:0);
  for(const source of list){
   let state=cache.get(source.id);const y=Number.isFinite(source.y)?source.y:0,heading=source.heading??0,identity=source.kind??source.fx;
   const moved=state&&(state.to.x!==source.x||state.to.y!==y||state.to.z!==source.z||state.to.heading!==heading);
   if(!state){state={source,identity,visual:{...source},from:{x:source.x,y,z:source.z,heading},to:{x:source.x,y,z:source.z,heading},elapsed:duration,duration};cache.set(source.id,state);if(cache===this.units)this.unitViews.set(source.id,state.visual);}
   else if(changed||moved||state.source!==source){
    const current=state.visual,limit=projectile?Math.max(24,(source.speed??30)*duration*3):12,snap=state.identity!==identity||discontinuity||Math.hypot(source.x-current.x,y-(current.y??0),source.z-current.z)>limit;
    if(moved||snap){Object.assign(state.from,{x:snap?source.x:current.x,y:snap?y:current.y??0,z:snap?source.z:current.z,heading:snap?heading:current.heading??0});Object.assign(state.to,{x:source.x,y,z:source.z,heading});state.elapsed=snap?duration:0;state.duration=duration;}
    // Preserve object identity for effective-stat caches and avoid thousands of
    // short-lived clones per packet. Optional flags removed by a snapshot vanish.
    for(const key in current)if(!(key in source))delete current[key];Object.assign(current,source);state.source=source;state.identity=identity;
   }
   state.seen=this.generation;state.elapsed=Math.min(state.duration,state.elapsed+elapsed);const blend=state.elapsed/state.duration,v=state.visual;
   v.x=state.from.x+(state.to.x-state.from.x)*blend;v.z=state.from.z+(state.to.z-state.from.z)*blend;
   if(Number.isFinite(source.y))v.y=state.from.y+(state.to.y-state.from.y)*blend;
   if(Number.isFinite(source.heading))v.heading=state.from.heading+angleDelta(state.from.heading,state.to.heading)*blend;
   result.push(v);
  }
  for(const [id,state]of cache)if(state.seen!==this.generation){cache.delete(id);if(cache===this.units)this.unitViews.delete(id);}
  return result;
 }
}
