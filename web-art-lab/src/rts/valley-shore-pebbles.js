import {jadeRiverProfile} from './jade-valley.js';
import {terrainAt} from './maps.js';
import {terrainSurfaceElevation} from './terrain-elevation.js';
import {roadDistance} from './valley-vegetation.js';
import {isIndustrialCompoundCell} from './valley-industrial-layout.js';
const hash=n=>{const f=Math.sin(n*127.1+17.9)*43758.5453;return f-Math.floor(f);};
// Low stones occur in broken gravel pockets, not a straight fence at every cell.
// The entire footprint remains on existing open land; these are surface detail,
// smaller than wheel height, and do not add any collision or hidden restriction.
export function valleyShorePebbles(world){
 if(world.mapId!=='jade-valley'||world.layoutRevision<14)return [];
 const result=[],resources=[...world.oil,...world.nodes];
 for(let i=0;i<440&&result.length<1200;i++)for(const side of [-1,1])for(let stone=0;stone<5;stone++){
  const seed=i*37+side*103+stone*773,z=world.minZ+7+(i+hash(i*37+side*103))*(world.maxZ-world.minZ-14)/440+(hash(seed+3)-.5)*1.7;
  if(Math.sin(z*.27+side*.8)+Math.cos(z*.11)<-.2)continue;
  const river=jadeRiverProfile(z,world),x=river.center+side*(river.halfWidth+1.25+hash(seed+13)*2.3);
  const radius=.20+hash(seed+31)*.22,angle=hash(seed+41)*Math.PI*2;
  if(resources.some(p=>Math.hypot(p.x-x,p.z-z)<5)||world.roads.some(r=>roadDistance({x,z},r)<r.width/2+1.4))continue;
  const footprint=radius*1.4;
  if(Array.from({length:32},(_,k)=>({x:x+Math.cos(k*Math.PI/16)*footprint,z:z+Math.sin(k*Math.PI/16)*footprint})).some(p=>terrainAt(world,p)!=='land'||isIndustrialCompoundCell(world,p.x,p.z)))continue;
  const y=terrainSurfaceElevation(world,{x,z});if(y>.15)continue;
  if(result.length<1200)result.push({x,z,y:.025+y,radius,angle,height:Math.min(.145,radius*(.30+hash(seed+59)*.17))});
 }
 return result;
}
