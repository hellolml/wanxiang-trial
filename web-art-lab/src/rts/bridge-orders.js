import {CROSSINGS,CROSSING_RULES,closedSpan} from './strait-works.js';
import {archipelagoRegion} from './archipelago-navigation.js';
import {statsFor} from './definitions.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const charts=new WeakMap();

// Each closed crossing connects two actual ground components. Searching this
// three-edge graph handles simultaneous closures without mutating the map or
// mistaking an island or an ordinary blocked road for a repairable route.
function chart(sim){
 let edges=charts.get(sim.world);
 if(edges)return edges;
 edges=[];
 for(const [i,state]of sim.crossings.entries()){
  if(!closedSpan(state))continue;
  const span=CROSSINGS[i];
  const banks=span.stations.map(id=>sim.frontlineSites.find(s=>s.id===id));
  if(banks.some(p=>!p))continue;
  const [a,b]=banks.map(p=>archipelagoRegion(sim.world,p,'ground'));
  if(a<0||b<0||a===b)continue;
  edges.push({span,from:a,to:b,bank:banks[0],side:-1},{span,from:b,to:a,bank:banks[1],side:1});
 }
 charts.set(sim.world,edges);
 return edges;
}

export function bridgeOnRoute(sim,u,goal){
 if(!sim.crossings?.some(closedSpan)||statsFor(u).mobility!=='ground')return null;
 const start=archipelagoRegion(sim.world,u,'ground'),end=archipelagoRegion(sim.world,goal,'ground');
 if(start===end||start<0||end<0)return null;
 const edges=chart(sim),visited=new Set([start]),pending=[{at:start,first:null}];
 for(const {at,first}of pending)for(const edge of edges){
  if(edge.from!==at||visited.has(edge.to))continue;
  if(edge.to===end)return first??edge;
  visited.add(edge.to);pending.push({at:edge.to,first:first??edge});
 }
 return null;
}

function stagingPoint(sim,u,{span,bank,side}){
 // Approach from inland, hold on the near side, and reverse out of the
 // damaged centre. Never march across the gap to get to a waiting point.
 const along=((u.x-span.x)*span.dx+(u.z-span.z)*span.dz)*side;
 let p;
 if(distance(u,span)<52){
  const back=side*(58+(u.id%6)*2.5);
  p={x:span.x+back*span.dx,z:span.z+back*span.dz};
 }else if(along>distance(span,bank)+45){
  const offset=side*(18+(u.id%5)*3);
  p={x:bank.x+offset*span.dx,z:bank.z+offset*span.dz};
 }
 if(!p)return;
 const goal=sim.project(u.kind,p);
 if(archipelagoRegion(sim.world,goal,'ground')===archipelagoRegion(sim.world,u,'ground'))return goal;
}

export function beginBridgeWait(sim,u,point){
 const edge=bridgeOnRoute(sim,u,point);
 if(!edge)return false;
 const order=u.orderQueue[0],id=edge.span.id;
 order.bridgeWait={id,since:sim.time,stage:stagingPoint(sim,u,edge)};
 u.goal=null;u.route=null;u.routeKey=null;u.moving=false;
 sim.events.push({type:'bridgeWait',source:u.id,team:u.team,id});
 return true;
}

export function holdAtBridge(sim,u,order,dt){
 const waiting=order.bridgeWait;
 if(!waiting)return false;
 const state=sim.crossings?.find(s=>s.id===waiting.id);
 if(!closedSpan(state)||sim.time-waiting.since>CROSSING_RULES.closure+1){
  delete order.bridgeWait;
  u.route=null;u.routeKey=null;u.goal=null;
  sim.events.push({type:'bridgeResume',source:u.id,team:u.team,id:waiting.id});
  return false;
 }
 if(waiting.stage){
  u.goal=waiting.stage;
  if(sim.move(u,waiting.stage,dt,1)||u.route?.length===0){
   delete waiting.stage;u.goal=null;u.route=null;u.routeKey=null;
  }
 }
 return true;
}
