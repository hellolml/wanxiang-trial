const crossingZ=[-112,0,112];
const roadDistance=(p,r)=>{
 const dx=r.x2-r.x1,dz=r.z2-r.z1,l2=dx*dx+dz*dz,t=l2?Math.max(0,Math.min(1,((p.x-r.x1)*dx+(p.z-r.z1)*dz)/l2)):0;
 return Math.hypot(p.x-r.x1-t*dx,p.z-r.z1-t*dz);
};

// The old crossing exclusion cleared a 56-metre-long stretch of each bank.
// Reclaim the shoulder beyond the actual road, without placing a decorative
// obstacle on land that the simulation still considers traversable.
export function addValleyBridgeheadBanks(world,riverProfile,workingYardClear){
 const banks=[],cell=world.cellSize,resources=[...world.oil,...world.nodes];
 for(let row=2;row<world.rows-2;row++)for(let col=2;col<world.cols-2;col++){
  const index=row*world.cols+col;
  if(![0,2].includes(world.terrain[index]))continue;
  const x=world.minX+(col+.5)*cell,z=world.minZ+(row+.5)*cell,river=riverProfile(z,world);
  const crossing=crossingZ.find(q=>Math.abs(z-q)<32);
  if(crossing===undefined)continue;
  const side=x<river.center?-1:1,fromWater=Math.abs(x-river.center)-river.halfWidth;
  const half=crossing===-112?4:8;
  // Unequal lobes form broad rock shoulders and smaller open coves, rather than
  // another straight ribbon. Road clearance is checked against its real bends.
  const width=4+10*(.5+.5*Math.sin(z*.21+side*.8))**.45;
  if(Math.abs(z-crossing)<half+5||fromWater<0||fromWater>width)continue;
  const corners=[[-.5,-.5],[-.5,.5],[.5,-.5],[.5,.5]].map(([dx,dz])=>({x:x+dx*cell,z:z+dz*cell}));
  if(corners.some(p=>{const r=riverProfile(p.z,world);return Math.abs(p.x-r.center)<r.halfWidth-1;}))continue;
  if(world.spawnLocations.some(b=>corners.some(p=>workingYardClear(p,b,world)))
   ||resources.some(p=>Math.hypot(p.x-x,p.z-z)<8)
   ||world.roads.some(r=>roadDistance({x,z},r)<r.width/2+3))continue;
  world.terrain[index]=2;banks.push({x,z,crossing});
 }
 world.bridgeheadBanks=banks;
 return banks;
}

const fields=new WeakMap();
// Shared grid vertices must receive the same height from both neighbouring
// cells. Store only authored rock-bank cells; old saved worlds keep their shape.
export function touchesBridgeheadBank(world,x,z){
 if(!world?.bridgeheadBanks?.length)return false;
 let field=fields.get(world);
 if(!field){field=new Set(world.bridgeheadBanks.map(p=>`${Math.floor((p.x-world.minX)/world.cellSize)},${Math.floor((p.z-world.minZ)/world.cellSize)}`));fields.set(world,field);}
 for(const dx of [-.0001,.0001])for(const dz of [-.0001,.0001]){
  const c=Math.floor((x+dx-world.minX)/world.cellSize),r=Math.floor((z+dz-world.minZ)/world.cellSize);
  if(field.has(`${c},${r}`))return true;
 }
 return false;
}
