// Strategic paths belong to immutable terrain. Only short detours around
// buildings need the two-metre grid, or invalidation when a site is added.
import {tilePassable,terrainLineClear,terrainPassable} from './maps.js';
import {clearRoute,findRoute} from './navigation.js';

const graphs=new WeakMap();
const schedules=new WeakMap();
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const same=(a,b)=>a.x===b.x&&a.z===b.z;
const copy=p=>({x:p.x,z:p.z});
const cross=(o,a,b)=>(a.x-o.x)*(b.z-o.z)-(a.z-o.z)*(b.x-o.x);
const PADDING=.65;
export const usesArchipelagoRoutes=world=>world?.mapId==='four-continents'&&world.cellSize===8;

// Reserve a share for each army asking for long routes this tick. Counting
// assignments (including cache hits) keeps a cold load and a replay in sync.
// A single order may be large, but cannot consume another player's share.
export function reserveRoute(sim,u,nav){
 let schedule=schedules.get(sim);
 if(!schedule||schedule.time!==sim.time){
  const teams=new Set([u.team]);
  for(const v of sim.units){
   if(v.hp<=0||v.embarkedIn||v.route?.length)continue;
   const p=v.goal??v.attackGoal??v.orderQueue?.[0]?.point??(v.buildJobs?.length?v.approachPoint:null);
   if(p&&distance(v,p)>64)teams.add(v.team);
  }
  const share=Math.max(4,Math.min(16,Math.floor(48/teams.size)));
  schedule={time:sim.time,share,used:0,byTeam:new Map()};
  schedules.set(sim,schedule);
 }
 const used=schedule.byTeam.get(u.team)??0;
 if(used>=schedule.share||schedule.used>=64)return false;
 schedule.byTeam.set(u.team,used+1);
 nav.plans=++schedule.used;
 return true;
}

// Merge identical walkable runs into rectangles. Adjacent rows are linked
// exactly where they overlap, so diagonal corner contact does not join islands.
// An edge stores the entire crossing interval (a portal), not a single waypoint.
function buildGraph(world,mobility){
 const {cols,rows,minX,minZ,cellSize:size,terrain}=world;
 const labels=new Uint32Array(cols*rows),nodes=[null];
 let previous=[];
 for(let row=0;row<rows;row++){
  const runs=[],base=row*cols,z=minZ+row*size;
  let j=0;
  for(let x=0;x<cols;){
   if(!tilePassable(terrain[base+x],mobility)){x++;continue;}
   const start=x++;
   while(x<cols&&tilePassable(terrain[base+x],mobility))x++;
   while(j<previous.length&&previous[j].end<=start)j++;
   const above=previous[j];
   let n;
   if(above&&above.start===start&&above.end===x){
    n=above;
    n.z=(n.top+z+size)/2;
   }else{
    n={id:nodes.length,start,end:x,top:z,x:minX+(start+x)*size/2,z:z+size/2,links:[],component:0};
    nodes.push(n);
    for(let k=j;k<previous.length&&previous[k].start<x;k++){
     const a=previous[k],lo=minX+Math.max(start,a.start)*size+1.25,hi=minX+Math.min(x,a.end)*size-1.25;
     const left={x:lo,z},right={x:hi,z};
     a.links.push({to:n,left,right});
     n.links.push({to:a,left:right,right:left});
    }
   }
   labels.fill(n.id,base+start,base+x);
   runs.push(n);
  }
  previous=runs;
 }
 let component=0;
 for(let id=1;id<nodes.length;id++){
  const seed=nodes[id];
  if(seed.component)continue;
  const stack=[seed];seed.component=++component;
  while(stack.length){
   const n=stack.pop();
   for(const edge of n.links){
    if(!edge.to.component){edge.to.component=component;stack.push(edge.to);}
   }
  }
 }
 const at=p=>{
  const x=Math.floor((p.x-minX)/size),z=Math.floor((p.z-minZ)/size);
  return x>=0&&x<cols&&z>=0&&z<rows?nodes[labels[z*cols+x]]:null;
 };
 const anchor=(n,slot)=>({
  x:Math.max(minX+n.start*size+1.25,Math.min(minX+n.end*size-1.25,(slot+.5)*128)),z:n.z
 });
 return {at,anchor,paths:new Map(),nodes};
}

function graphFor(world,mobility){
 let state=graphs.get(world);
 if(!state||state.terrain!==world.terrain||state.version!==world.topologyVersion){
  state={terrain:world.terrain,version:world.topologyVersion,graphs:new Map()};graphs.set(world,state);
 }
 if(!state.graphs.has(mobility))state.graphs.set(mobility,buildGraph(world,mobility));
 return state.graphs.get(mobility);
}

export function archipelagoRegion(world,p,mobility){
 if(mobility==='air'||mobility==='flying')return 1;
 return graphFor(world,mobility).at(p)?.component??-1;
}

export function sameArchipelagoRegion(world,a,b,mobility){
 const region=archipelagoRegion(world,a,mobility);
 return region>=0&&region===archipelagoRegion(world,b,mobility);
}

// Long horizontal runs can be over a kilometre wide. Quantize the entry
// and exit within them so a group can share a route, independently of which
// unit plans first. Measure travel through the actual crossing intervals.
function corridor(graph,source,target,cache,start,goal){
 if(source===target)return [];
 const a=Math.floor(start.x/128),b=Math.floor(goal.x/128);
 const key=source.id+':'+a+':'+target.id+':'+b;
 const existing=graph.paths.get(key);
 if(existing){cache.corridorHits=(cache.corridorHits??0)+1;return existing;}
 cache.corridorSearches=(cache.corridorSearches??0)+1;
 const costs=new Float64Array(graph.nodes.length).fill(Infinity),parents=[];
 const origin=graph.anchor(source,a),end=graph.anchor(target,b);
 const open=[{n:source,g:0,f:distance(origin,end),p:origin}];
 costs[source.id]=open[0].f;
 while(open.length){
  let best=0;
  for(let i=1;i<open.length;i++)if(open[i].f<open[best].f)best=i;
  const {n,g,f,p}=open[best];open[best]=open.at(-1);open.pop();
  if(costs[n.id]!==f)continue;
  if(n===target)break;
  for(const edge of n.links){
   const next=edge.to,z=edge.left.z,dy=Math.abs(z-p.z);
   const fraction=dy/(dy+Math.abs(end.z-z)||1),ideal=p.x+fraction*(end.x-p.x);
   const x=Math.max(Math.min(edge.left.x,edge.right.x),Math.min(Math.max(edge.left.x,edge.right.x),ideal));
   const q={x,z},cost=g+distance(p,q),estimate=cost+distance(q,end);
   if(estimate>=costs[next.id]-1e-7)continue;
   parents[next.id]={from:n,edge};costs[next.id]=estimate;
   open.push({n:next,g:cost,f:estimate,p:q});
  }
 }
 const path=[];
 for(let n=target;n!==source;n=parents[n.id].from)path.push(parents[n.id].edge);
 path.reverse();
 // A portal needs depth too. A shallow diagonal can clip the upper or lower
 // corner even when the crossing point itself is inside the open interval.
 const inset=[];
 for(const edge of path){
  const dz=edge.left.x<edge.right.x?1.25:-1.25;
  for(const z of [edge.left.z-dz,edge.left.z+dz])inset.push({left:{x:edge.left.x,z},right:{x:edge.right.x,z}});
 }
 if(graph.paths.size>=256)graph.paths.delete(graph.paths.keys().next().value);
 graph.paths.set(key,inset);
 return inset;
}

// Pull a string through the ordered portal intervals. Keep bends away from
// corners of rock and water; every resulting segment is checked again below.
function corners(start,goal,portals){
 let origin=start,left=start,right=start,li=-1,ri=-1;
 const path=[];
 for(let i=0;i<=portals.length;i++){
  const l=portals[i]?.left??goal,r=portals[i]?.right??goal;
  if(cross(origin,right,r)>=0){
   if(same(origin,right)||cross(origin,left,r)<0){right=r;ri=i;}
   else{path.push(left);origin=left;right=left;i=li;ri=li;continue;}
  }
  if(cross(origin,left,l)<=0){
   if(same(origin,left)||cross(origin,right,l)>0){left=l;li=i;}
   else{path.push(right);origin=right;left=right;i=ri;li=ri;}
  }
 }
 if(!path.length||!same(goal,path.at(-1)))path.push(copy(goal));
 return path;
}

function pathLength(start,points){
 let length=0,prev=start;
 for(const p of points){length+=distance(prev,p);prev=p;}
 return length;
}

// Near a bay, aiming at the final goal can favour the long way around the
// inlet. Compare the approach from the opposite shore for large detours.
function chooseBends(graph,source,target,cache,start,end){
 const bends=corners(start,end,corridor(graph,source,target,cache,start,end));
 const length=pathLength(start,bends);
 if(length<1.16*distance(start,end)||bends.length<3)return bends;
 const reverse=corners(end,start,corridor(graph,target,source,cache,end,start));
 if(pathLength(end,reverse)+.01>=length)return bends;
 reverse.pop();reverse.reverse();reverse.push(end);
 return reverse;
}

// A tiny spatial lookup is enough for one movement or separation impulse.
export function clearShortStep(cache,a,b){
 const key=(x,z)=>Math.floor(x/32)*1024+Math.floor(z/32);
 if(!cache.localObstacles){
  cache.localObstacles=new Map();
  for(const o of cache.obstacles){
   const margin=o.radius+PADDING+4;
   for(let x=Math.floor((o.x-margin)/32);x<=Math.floor((o.x+margin)/32);x++){
    for(let z=Math.floor((o.z-margin)/32);z<=Math.floor((o.z+margin)/32);z++){
     const cell=x*1024+z;
     if(!cache.localObstacles.has(cell))cache.localObstacles.set(cell,[]);
     cache.localObstacles.get(cell).push(o);
    }
   }
  }
 }
 const nearby=cache.localObstacles.get(key(a.x,a.z));
 if(!nearby||clearRoute(a,b,nearby,PADDING))return true;
 // Construction may have started under a unit. Allow motion away from it.
 for(const o of nearby){
  if(distance(o,a)<=o.radius+PADDING){
   if((b.x-a.x)*(a.x-o.x)+(b.z-a.z)*(a.z-o.z)<0)return false;
  }else if(!clearRoute(a,b,[o],PADDING))return false;
 }
 return true;
}

function blockFree(p,obstacles){return obstacles.every(o=>distance(o,p)>o.radius+PADDING);}

// A technically empty spot between three adjacent buildings may be a
// pocket with no way out. Prefer a point with a short usable exit lane.
export function hasExitLane(world,p,obstacles,mobility,radius){
 if(!blockFree(p,obstacles))return false;
 for(let i=0;i<12;i++){
  const angle=i*Math.PI/6;
  const q={x:p.x+Math.cos(angle)*6,z:p.z+Math.sin(angle)*6};
  if(clearRoute(p,q,obstacles,PADDING)&&terrainLineClear(world,p,q,mobility,radius))return true;
 }
 return false;
}

// A move or attack can be aimed at the centre of a structure. Pick a free
// approach point. A displaced unit already touching a building may exit it.
function freePoint(world,p,toward,obstacles,mobility,radius,preferExit=false){
 if(blockFree(p,obstacles))return p;
 const angle=Math.atan2(toward.z-p.z,toward.x-p.x);
 let fallback=null;
 for(let r=1;r<=12;r++)for(let i=0;i<16;i++){
  const a=angle+(i%2?-1:1)*Math.ceil(i/2)*Math.PI/8;
  const q={x:p.x+Math.cos(a)*r,z:p.z+Math.sin(a)*r};
  if(!blockFree(q,obstacles)||!terrainPassable(world,q,mobility,radius)||!terrainLineClear(world,p,q,mobility,radius))continue;
  // Leave room to enter the metre-scale local grid from either side.
  if(!preferExit||clearRoute(q,q,obstacles,1.25)&&hasExitLane(world,q,obstacles,mobility,radius))return q;
  fallback??=q;
 }
 return fallback;
}

function detour(a,b,obstacles,terrainClear,passable){
 const minX=Math.min(a.x,b.x)-30,maxX=Math.max(a.x,b.x)+30,minZ=Math.min(a.z,b.z)-30,maxZ=Math.max(a.z,b.z)+30;
 const local=obstacles.filter(o=>o.x+o.radius+1>=minX&&o.z+o.radius+1>=minZ&&o.x-o.radius-1<=maxX&&o.z-o.radius-1<=maxZ);
 const valid=p=>p.x>=minX&&p.x<=maxX&&p.z>=minZ&&p.z<=maxZ&&passable(p);
 const clear=(p,q)=>clearRoute(p,q,local,PADDING)&&terrainClear(p,q);
 // Search out from the more enclosed end. If buildings seal a construction
 // site, this visits its small interior instead of the whole open approach.
 let density=0;
 for(const o of local){
  if(distance(b,o)<16)density++;
  if(distance(a,o)<16)density--;
 }
 const reverse=density>0;
 for(const step of [2,1]){
  const points=findRoute(reverse?b:a,reverse?a:b,local,valid,new Map(),{step,maxVisits:step===2?1500:1000,segmentClear:clear});
  if(!points.length)continue;
  if(reverse)points.reverse();
  points.push(b);
  const simple=[];
  let prev=a;
  for(let i=0;i<points.length;){
   let j=points.length-1;
   while(j>=i&&!clear(prev,points[j]))j--;
   if(j<i)break;
   prev=points[j];simple.push(prev);i=j+1;
  }
  if(prev===b)return simple;
 }
 return null;
}

// Subdivide only obstructed legs, in clear space on either side of the
// buildings. This bounds local search even for a kilometre-long straight.
function appendLeg(path,a,b,obstacles,terrainClear,passable){
 if(clearRoute(a,b,obstacles,PADDING)&&terrainClear(a,b)){path.push(b);return true;}
 const count=Math.ceil(distance(a,b)/40),first=path.length;
 let previous=a;
 for(let i=1;i<=count;i++){
  const p=i===count?b:{x:a.x+(b.x-a.x)*i/count,z:a.z+(b.z-a.z)*i/count};
  if(i<count&&(!passable(p)||!blockFree(p,obstacles)))continue;
  if(clearRoute(previous,p,obstacles,PADDING)&&terrainClear(previous,p))path.push(p);
  else{
   const segment=detour(previous,p,obstacles,terrainClear,passable);
   if(!segment)return false;
   path.push(...segment);
  }
  previous=p;
 }
 // Drop temporary points along a clear straight, keeping the checked turns
 // around structures. This pass is limited to the obstructed leg.
 let write=first;
 previous=a;
 for(let i=first;i<path.length;){
  let j=i;
  while(j+1<path.length&&clearRoute(previous,path[j+1],obstacles,PADDING)&&terrainClear(previous,path[j+1]))j++;
  previous=path[j];path[write++]=previous;i=j+1;
 }
 path.length=write;
 return true;
}

function plan(world,start,goal,cache,mobility,radius){
 const {obstacles}=cache;
 const clear=(a,b)=>terrainLineClear(world,a,b,mobility,radius);
 const passable=p=>terrainPassable(world,p,mobility,radius);
 if(clearRoute(start,goal,obstacles,PADDING)&&clear(start,goal))return [copy(goal)];
 const graph=graphFor(world,mobility),source=graph.at(start),target=graph.at(goal);
 if(!source||!target||source.component!==target.component)return [];
 const end=freePoint(world,goal,start,obstacles,mobility,radius,true);
 if(!end)return [];
 let previous=start;
 const path=[];
 if(!blockFree(start,obstacles)){
  const touching=obstacles.find(o=>distance(start,o)<=o.radius+PADDING);
  const away={x:start.x+(start.x-touching.x),z:start.z+(start.z-touching.z)};
  const escape=freePoint(world,start,away,obstacles,mobility,radius);
  if(!escape||!clearShortStep(cache,start,escape))return [];
  path.push(escape);previous=escape;
 }
 const bends=clear(previous,end)?[end]:chooseBends(graph,source,target,cache,previous,end);
 for(const point of bends){
  const p=freePoint(world,point,previous,obstacles,mobility,radius);
  if(!p||!appendLeg(path,previous,p,obstacles,clear,passable))return [];
  previous=p;
 }
 return path;
}

export function archipelagoRoute(world,u,goal,cache,mobility,radius){
 const key=mobility+':'+radius+':'+u.x+','+u.z+':'+goal.x+','+goal.z;
 let path=cache.routes.get(key);
 if(path)cache.cacheHits++;
 else{
  cache.searches++;
  path=plan(world,u,goal,cache,mobility,radius);
  if(cache.routes.size>=256)cache.routes.delete(cache.routes.keys().next().value);
  cache.routes.set(key,path);
 }
 return path.map(copy);
}

export function invalidateChangedLegs(units,previous,obstacles){
 const old=new Map(previous.obstacles.map(o=>[o.id,o]));
 const changed=obstacles.filter(o=>{
  const before=old.get(o.id);
  return !before||before.x!==o.x||before.z!==o.z||before.radius!==o.radius;
 });
 for(const u of units){
  if(!u.route)continue;
  if(!u.route.length||u.route.some((p,i)=>!clearRoute(i?u.route[i-1]:u,p,changed,PADDING)))u.route=null;
 }
}
