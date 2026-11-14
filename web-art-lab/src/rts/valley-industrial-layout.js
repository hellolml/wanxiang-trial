// Industrial support wings are scenery, rather than a second set of factories.
// Their exact stored cells are also real ground obstacles in the navigation map.
// Keep this module independent of Three.js so the server shares the same layout.
import {valleyHarborReserved} from './valley-maritime.js';
const proposals=[
 {kind:'service-wing',offsets:[[-10,-4],[-6,-4]],harborAlternatives:[[[-10,-16],[-6,-16]]],width:7.25,depth:3.35},
 {kind:'utility-bank',offsets:[[14,0],[14,4]],harborAlternatives:[[[-2,28],[-2,32]],[[-2,-24],[-2,-20]]],width:3.35,depth:7.25},
 {kind:'fuel-yard',offsets:[[-14,12]],alternatives:[[[-14,2]],[[-14,20]]],width:3.35,depth:3.35},
];
const rectDistance=(p,c,half)=>Math.hypot(Math.max(Math.abs(p.x-c.x)-half,0),Math.max(Math.abs(p.z-c.z)-half,0));
const roadDistance=(p,r)=>{const dx=r.x2-r.x1,dz=r.z2-r.z1,l=dx*dx+dz*dz,t=l?Math.max(0,Math.min(1,((p.x-r.x1)*dx+(p.z-r.z1)*dz)/l)):0;return Math.hypot(p.x-r.x1-dx*t,p.z-r.z1-dz*t);};
export function isIndustrialCompoundCell(world,x,z){
 const half=(world.cellSize??4)/2;
 return (world.industrialCompound??[]).some(p=>p.cells.some(c=>Math.abs(x-c.x)<=half+.00001&&Math.abs(z-c.z)<=half+.00001));
}
export function industrialCompoundClearance(world,x,z){
 const half=(world.cellSize??4)/2;let distance=Infinity;
 for(const p of world.industrialCompound??[])for(const c of p.cells){
  const dx=Math.abs(x-c.x)-half,dz=Math.abs(z-c.z)-half;
  distance=Math.min(distance,Math.hypot(Math.max(dx,0),Math.max(dz,0))+Math.min(Math.max(dx,dz),0));
 }
 return distance;
}
export function addValleyIndustrialLayout(world){
 if(world.mapId!=='jade-valley'||world.layoutRevision<16||world.spawnLocations.length>8)return [];
 if(world.industrialCompound)return world.industrialCompound;
 const cell=world.cellSize,half=cell/2,markers=[];
 world.baseGroves??=[];
 for(const [seat,base]of world.spawnLocations.entries())for(const proposal of proposals)for(const offsets of[proposal.offsets,...(proposal.alternatives??[]),...(world.layoutRevision>=17?proposal.harborAlternatives??[]:[])]){
  const cells=offsets.map(([dx,dz])=>{
   const col=Math.round((base.x+dx-world.minX)/cell-.5),row=Math.round((base.z+dz-world.minZ)/cell-.5);
   return {x:world.minX+(col+.5)*cell,z:world.minZ+(row+.5)*cell,col,row,index:row*world.cols+col};
  });
  if(cells.some(c=>c.col<2||c.row<2||c.col>=world.cols-2||c.row>=world.rows-2||![0,2].includes(world.terrain[c.index])))continue;
  // Check the full obstacle rectangle, not its centre. The nearest part of a
  // blocked cell remains outside building foundations and resource harvest pads.
  if(cells.some(c=>valleyHarborReserved(world,c,half+.5)||world.spawnLocations.some(b=>rectDistance(b,c,half)<3.25)
   ||[...(world.oil??[])].some(p=>rectDistance(p,c,half)<2.8)
   ||[...(world.nodes??[])].some(p=>rectDistance(p,c,half)<2.5)
   ||(world.roads??[]).some(r=>roadDistance(c,r)<r.width/2+half+.3)))continue;
  const marker={id:`industrial-${seat}-${proposal.kind}`,seat,kind:proposal.kind,x:cells.reduce((n,c)=>n+c.x,0)/cells.length,z:cells.reduce((n,c)=>n+c.z,0)/cells.length,width:proposal.width,depth:proposal.depth,cells};
  for(const c of cells){world.terrain[c.index]=2;if(!world.baseGroves.some(g=>g.x===c.x&&g.z===c.z))world.baseGroves.push({x:c.x,z:c.z,industrial:true});}
  markers.push(marker);
  break;
 }
 world.industrialCompound=markers;
 return markers;
}
