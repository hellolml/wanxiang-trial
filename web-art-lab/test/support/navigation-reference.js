// A small deterministic navigation grid used only when a building blocks a direct route.
// Other units are handled by local separation, so moving formations do not invalidate paths.
export function clearRoute(a,b,obstacles,padding=.6){const dx=b.x-a.x,dz=b.z-a.z,l2=dx*dx+dz*dz;return obstacles.every(o=>{const t=l2?Math.max(0,Math.min(1,((o.x-a.x)*dx+(o.z-a.z)*dz)/l2)):0;return Math.hypot(a.x+t*dx-o.x,a.z+t*dz-o.z)>o.radius+padding;});}
export function findRoute(start,goal,obstacles,isAccessible){
 const step=1.5,key=(x,z)=>`${x},${z}`,point=(x,z)=>({x:x*step,z:z*step});
 const valid=(x,z)=>{const p=point(x,z);return isAccessible(p)&&obstacles.every(o=>Math.hypot(o.x-p.x,o.z-p.z)>o.radius+.65);};
 function nearest(p){const x=Math.round(p.x/step),z=Math.round(p.z/step);for(let radius=0;radius<=7;radius++){const options=[];for(let dx=-radius;dx<=radius;dx++)for(let dz=-radius;dz<=radius;dz++){if(Math.max(Math.abs(dx),Math.abs(dz))!==radius||!valid(x+dx,z+dz))continue;options.push({x:x+dx,z:z+dz});}if(options.length)return options.sort((a,b)=>Math.hypot(a.x*step-p.x,a.z*step-p.z)-Math.hypot(b.x*step-p.x,b.z*step-p.z))[0];}return null;}
 const a=nearest(start),b=nearest(goal);if(!a||!b)return[];const heuristic=n=>Math.hypot(n.x-b.x,n.z-b.z),first={...a,g:0,parent:null};first.f=heuristic(first);const open=[first],best=new Map([[key(a.x,a.z),0]]),closed=new Set();let visits=0;
 while(open.length&&visits++<2200){open.sort((a,b)=>a.f-b.f);const n=open.shift(),k=key(n.x,n.z);if(closed.has(k))continue;closed.add(k);if(n.x===b.x&&n.z===b.z){const path=[];let at=n;while(at){path.push(point(at.x,at.z));at=at.parent;}return path.reverse();}
  for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){if(!dx&&!dz)continue;const x=n.x+dx,z=n.z+dz;if(!valid(x,z)||(dx&&dz&&(!valid(n.x+dx,n.z)||!valid(n.x,n.z+dz))))continue;const nextKey=key(x,z),g=n.g+Math.hypot(dx,dz);if(closed.has(nextKey)||g>=(best.get(nextKey)??Infinity))continue;best.set(nextKey,g);const next={x,z,g,parent:n};next.f=g+heuristic(next);open.push(next);}
 }
 return[];
}
