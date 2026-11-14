import {terrainAt} from './maps.js';
import {industrialCompoundClearance} from './valley-industrial-layout.js';

// Recompose the existing budget into asymmetric families of rocks. Satellite
// stones come from nearby sites, rather than multiplying scenery instances.
export function composeFieldBoulders(world,placements,heightAt){
 if(world.layoutRevision<16||world.mapId!=='jade-valley')return placements;
 const rocks=placements.filter(p=>p.kind==='Rock_Medium_1'&&p.height>=.8),used=new Set();
 const resources=[...(world.oil??[]),...(world.nodes??[])];
 const fits=p=>{
  const radius=p.width/2;
  if(industrialCompoundClearance(world,p.x,p.z)<=radius+.25)return false;
  if(resources.some(q=>Math.hypot(p.x-q.x,p.z-q.z)<radius+5))return false;
  for(const road of world.roads??[]){
   const dx=road.x2-road.x1,dz=road.z2-road.z1,t=Math.max(0,Math.min(1,((p.x-road.x1)*dx+(p.z-road.z1)*dz)/(dx*dx+dz*dz||1)));
   if(Math.hypot(p.x-road.x1-t*dx,p.z-road.z1-t*dz)<road.width/2+radius+.25)return false;
  }
  return terrainAt(world,p)==='rock'&&Array.from({length:16},(_,i)=>({x:p.x+Math.cos(i*Math.PI/8)*radius,z:p.z+Math.sin(i*Math.PI/8)*radius})).every(q=>terrainAt(world,q)==='rock');
 };
 let family=0;
 for(const anchor of rocks){
  if(used.has(anchor))continue;
  const neighbors=rocks.filter(p=>p!==anchor&&!used.has(p)&&Math.hypot(p.x-anchor.x,p.z-anchor.z)<8.1).sort((a,b)=>Math.hypot(a.x-anchor.x,a.z-anchor.z)-Math.hypot(b.x-anchor.x,b.z-anchor.z));
  if(!neighbors.length)continue;
  const angle=anchor.angle,main={...anchor,x:anchor.x+Math.cos(angle)*.24,z:anchor.z+Math.sin(angle)*.24};
  if(!fits(main))continue;
  let attached=0;
  for(const stone of neighbors){
   if(attached>=2)break;
   const side=attached===0?1:-1,a=angle+side*(.9+attached*.8),width=anchor.width*(attached===0?.50:.36),r=anchor.width*.28+width*.18;
   const next={...stone,x:main.x+Math.cos(a)*r,z:main.z+Math.sin(a)*r,width,height:anchor.height*(attached===0?.56:.38),angle:angle+side*1.37};
   if(!fits(next))continue;
   next.y=heightAt(next.x,next.z)-.16;
   Object.assign(stone,next,{rockFamily:family,rockRole:'satellite'});used.add(stone);attached++;
  }
  if(attached){main.y=heightAt(main.x,main.z)-.24;Object.assign(anchor,main,{rockFamily:family,rockRole:'anchor'});used.add(anchor);family++;}
 }
 return placements;
}
