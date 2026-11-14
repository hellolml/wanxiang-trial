import {basePavingRects} from './base-paving.js';
import {startingCompound,hasCompactValleyCompound} from './valley-base-layout.js';
import {addValleyBridgeheadBanks} from './valley-bank-layout.js';
import {addValleyIndustrialLayout,isIndustrialCompoundCell} from './valley-industrial-layout.js';
import {hasValleySea,maritimeWaterDistance,maritimeIslandCore,addValleyIslandOil,createValleyHarbors,valleyHarborReserved} from './valley-maritime.js';
// The sample uses the same authoritative tile field as navigation and saves.
export const JADE_VALLEY={id:'jade-valley',generation:4,name:'青玉河谷',subtitle:'海陆空战场 · 登陆争夺六岛油田',description:'三路渡河与两岸基地保留，外围扩为连通外海，加入河口海湾、南北岛链与东西礁岛。六座海岛各有一口中立油井：运输工程车登陆或派两栖工程船，花费450建造抽取仪后每秒收入8，可升级至16/28；摧毁敌方抽取仪后可重新建设。舰队护航与封锁、空军越海支援；船坞需在可航水域旁建造。双席位对战含两岸中继站：地面驻守12秒占领，提供观察和脱战缓修。',width:768,depth:640,naval:true,palette:{ground:'#65834e',groundAlt:'#8b9e65',water:'#237f83',rock:'#65787b',road:'#b3a078',vegetation:'#375e49',accent:'#bb9755'}};
// Broad bends relax to straight, equal-width engineered bridge approaches.
export function jadeRiverProfile(z,world){const blend=Math.min(1,...[-112,0,112].map(q=>Math.abs(z-q)/32)),estuary=hasValleySea(world)?Math.min(1,Math.max(0,(Math.abs(z)-196)/40))**2*48:0;return {center:Math.sin(z*.034)*7*blend,halfWidth:((world?.layoutRevision??11)>=11?16+Math.sin(z*.047)*3*blend:24+Math.sin(z*.047)*4*blend)+estuary};}
export function jadeWaterDistance(world,point){const river=jadeRiverProfile(point.z,world),distance=Math.abs(point.x-river.center)-river.halfWidth;return hasValleySea(world)?maritimeWaterDistance(point,distance):distance;}
// Reserve a continuous loading/expansion yard, rather than an empty circular
// lawn. Woodland may approach its rear and west side while exits stay clear.
export function valleyWorkingYardClear(p,b,world){
 if(hasValleySea(world)&&valleyHarborReserved(world,p))return true;
 if(hasCompactValleyCompound(world)){
  // Stored support wings are blocked scenery inside the wider reservation;
  // nearby wooded cells may not invade the remaining clear working lanes.
  if(isIndustrialCompoundCell(world,p.x,p.z))return false;
  const x=p.x-b.x,z=p.z-b.z;
  return Math.hypot(x,z)<7.6||Math.hypot(x-15,z-9)<3.3||
   basePavingRects(world,b).some(r=>p.x>r.minX-1.5&&p.x<r.maxX+1.5&&p.z>r.minZ-1.5&&p.z<r.maxZ+1.5)||
   (x>3.5&&x<12.5&&z>9&&z<24);
 }
 if(world?.layoutRevision>=14&&world.spawnLocations.length<=8){
  // Reserve the actual paved lanes, building footings and production exit.
  // A large bounding rectangle would unnecessarily clear all the nearby forest.
  const x=p.x-b.x,z=p.z-b.z;
  return Math.hypot(x,z)<8||(world.layoutRevision>=15&&Math.hypot(x+7,z)<4.5)||Math.hypot(x-17,z-8)<3.5||
   basePavingRects(world,b).some(r=>p.x>r.minX-1.6&&p.x<r.maxX+1.6&&p.z>r.minZ-1.6&&p.z<r.maxZ+1.6)||
   (x>5&&x<15&&z>9&&z<26);
 }
 return Math.hypot(p.x-b.x,p.z-b.z)<12||(p.x>b.x-16&&p.x<b.x+20&&p.z>b.z-8&&p.z<b.z+29);
}
// Preserve a tank-width straight approach to each crossing even where the
// visible road bends around an outcrop. Woodland must not pinch that route.
const crossingApproachClear=(x,z)=>Math.abs(x)<164&&[-112,0,112].some(q=>Math.abs(z-q)<4);
export function createJadeValley(count){
 const w={mapId:JADE_VALLEY.id,topologyVersion:1,layoutRevision:18,naval:true,biome:'temperate',minX:-384,maxX:384,minZ:-320,maxZ:320,cellSize:4,cols:192,rows:160,palette:{...JADE_VALLEY.palette},terrain:[],spawnLocations:[],roads:[],oil:[],nodes:[]};
 for(let i=0;i<count;i++){
  const side=i%2?1:-1,rank=Math.floor(i/2),n=Math.ceil((count-(i%2))/2),rows=Math.min(8,n),r=rank%rows;
  // Small matches begin at bridgehead compounds; the rest of the full-size map
  // remains an expansion area. Large multiplayer layouts retain their seat spacing.
  const compact=count<=8,x=compact?side*44:side*(n>8?156+Math.floor(rank/rows)*64:188);
  const extent=n===2?112:n===3?144:156;
  let z=compact?(n===1?-112:Math.round((-extent+r*extent*2/(n-1))/4)*4):(n===1?side*24:Math.round((-168+r*336/(rows-1))/4)*4);
  // Crossings are approaches to the base, not roads through headquarters.
  // The same 14-metre setback applies to both banks; other rows keep spacing.
  if(compact){const crossing=[-112,0,112].find(v=>Math.abs(z-v)<26);if(crossing!==undefined)z=crossing+14;}
  w.spawnLocations.push({x,z});
 }
 w.harbors=createValleyHarbors(w,z=>jadeRiverProfile(z,w));
 for(const z of [-112,0,112]){const xs=[-224,-160,-96,-40,40,96,160,224],points=xs.map(x=>({x,z:z+(Math.abs(x)>40&&Math.abs(x)<224?Math.sin(x*.021)*(z===0?9:6):0)}));for(let i=1;i<points.length;i++)w.roads.push({x1:points[i-1].x,z1:points[i-1].z,x2:points[i].x,z2:points[i].z,width:z===0?10:7});}
 for(const x of count<=8?[-66,66]:[-188,188])w.roads.push({x1:x,z1:-160,x2:x,z2:160,width:7});
 // A service spur meets the oil pad's outer corner without crossing the pump
 // or factory exit. Infantry and vehicles retain the full open loading yard.
 if(count<=8)for(const b of w.spawnLocations){
  if(b.x<0)w.roads.push({x1:-66,z1:b.z+22,x2:b.x-10,z2:b.z+20,width:3.6});
  else w.roads.push({x1:b.x+13,z1:b.z+18.5,x2:66,z2:b.z+22,width:3.6});
 }
 for(let r=0;r<w.rows;r++)for(let c=0;c<w.cols;c++){
  const x=w.minX+(c+.5)*4,z=w.minZ+(r+.5)*4,river=jadeRiverProfile(z,w),riverDistance=Math.abs(x-river.center);let tile=jadeWaterDistance(w,{x,z})<0?1:0;
  const side=x<river.center?-1:1;
  // Alternating broad outcrops and open banks replace the uniform stone ribbon.
  const bankPulse=.5+.5*Math.sin(z*.061+side*1.45);
  const bankWidth=2+14*bankPulse*bankPulse+1.8*Math.sin(z*.19+side);
  if(tile===0&&bankPulse>.22&&riverDistance<river.halfWidth+bankWidth&&![-112,0,112].some(q=>Math.abs(z-q)<28))tile=2;
  if(tile===1&&riverDistance<river.halfWidth&&[-112,0,112].some(q=>Math.abs(z-q)<(q===0?8:q===112?8:4)))tile=3;
  const ridge=((Math.abs(x)-100)/36)**2+((Math.abs(z)-65)/26)**2;
  if(ridge<1+.12*Math.sin(x*.19+z*.11)+.09*Math.cos(z*.27))tile=2;
  if(count<=8&&tile===2&&w.roads.some(road=>{
   const dx=road.x2-road.x1,dz=road.z2-road.z1,length=dx*dx+dz*dz,t=Math.max(0,Math.min(1,((x-road.x1)*dx+(z-road.z1)*dz)/length));
   return Math.hypot(x-road.x1-t*dx,z-road.z1-t*dz)<road.width/2+3;
  }))tile=0;
  if(tile===0&&maritimeIslandCore({x,z}))tile=2;
  if(tile===2&&valleyHarborReserved(w,{x,z},2))tile=0;
  if(tile!==1&&tile!==3&&w.spawnLocations.some(p=>Math.abs(x-p.x)<26&&Math.abs(z-p.z)<26))tile=0;
  w.terrain.push(tile);
 }
 w.oil=w.spawnLocations.map((p,i)=>({id:i,...startingCompound(w,p).oil,homeTeam:i}));
 w.oil.push(...w.spawnLocations.map((p,i)=>({id:count+i,...startingCompound(w,p).expansionOil,homeTeam:i})));
 w.nodes=w.spawnLocations.map((p,i)=>({id:`crystal-${i}`,...startingCompound(w,p).mineral,amount:2400,initialAmount:2400}));
 for(const z of [-112,0,112])for(const x of [-56,56])w.oil.push({id:w.oil.length,x,z:z+24,contested:true});
 addValleyIslandOil(w);
 addValleyBridgeheadBanks(w,jadeRiverProfile,valleyWorkingYardClear);
 // Balanced small woodland pockets frame the bases while preserving roads,
 // the full build apron and every resource. Stored saves keep their old tiles.
 w.baseGroves=[];
 addValleyIndustrialLayout(w);
 const perBase=count<=4?4:count<=8?2:1;
 for(let seat=0;seat<count;seat++){let clusters=0;for(let j=0;j<(count>8?16:8)&&clusters<perBase;j++){
  const home=w.spawnLocations[seat],a=.38+j*Math.PI/(count>8?8:4),r=25;
  const x=Math.round((home.x+Math.cos(a)*r-2)/4)*4+2,z=Math.round((home.z+Math.sin(a)*r-2)/4)*4+2;
  const distance=road=>{const dx=road.x2-road.x1,dz=road.z2-road.z1,t=Math.max(0,Math.min(1,((x-road.x1)*dx+(z-road.z1)*dz)/(dx*dx+dz*dz)));return Math.hypot(x-road.x1-t*dx,z-road.z1-t*dz);};
  if(x<w.minX+8||x>w.maxX-8||z<w.minZ+8||z>w.maxZ-8||w.roads.some(road=>distance(road)<road.width/2+(count>8?4:8))||w.spawnLocations.some(p=>Math.hypot(x-p.x,z-p.z)<14)||[...w.oil,...w.nodes].some(p=>Math.hypot(x-p.x,z-p.z)<8))continue;
  const col=Math.floor((x-w.minX)/4),row=Math.floor((z-w.minZ)/4),index=row*w.cols+col;
  if(w.terrain[index]!==0)continue;const before=w.baseGroves.length;
  // Small, irregular woodland pockets replace lonely display trees. Every
  // blocked cell is checked against working pads, resources and real roads.
  for(const [dc,dr]of [[0,0],[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,1]]){
   const px=x+dc*4,pz=z+dr*4,cc=col+dc,rr=row+dr;
   if(cc<2||rr<2||cc>=w.cols-2||rr>=w.rows-2)continue;
   if((dc&&dr)&&Math.sin(seat*17+j*3+dc)<0)continue;
   const clearRoad=w.roads.every(road=>{const dx=road.x2-road.x1,dz=road.z2-road.z1,t=Math.max(0,Math.min(1,((px-road.x1)*dx+(pz-road.z1)*dz)/(dx*dx+dz*dz)));return Math.hypot(px-road.x1-t*dx,pz-road.z1-t*dz)>=road.width/2+(count<=8?2.5:4);});
   if(!clearRoad||crossingApproachClear(px,pz)||w.spawnLocations.some(p=>Math.hypot(px-p.x,pz-p.z)<14||[-2,2].some(dx=>[-2,2].some(dz=>valleyWorkingYardClear({x:px+dx,z:pz+dz},p,w))))||[...w.oil,...w.nodes].some(p=>Math.hypot(px-p.x,pz-p.z)<8))continue;
   const tile=rr*w.cols+cc;if(w.terrain[tile]!==0)continue;w.terrain[tile]=2;w.baseGroves.push({x:px,z:pz});
  }
  if(w.baseGroves.length-before>=3)clusters++;
 }}
 // Connected woodland lobes frame the bridgehead yard. The continuous working
 // apron and real road/resource buffers remain clear; trees can frame its back.
 // Large multiplayer starts retain their spacing and their compact groves.
 if(count<=8){
  const distance=(x,z,road)=>{const dx=road.x2-road.x1,dz=road.z2-road.z1,t=Math.max(0,Math.min(1,((x-road.x1)*dx+(z-road.z1)*dz)/(dx*dx+dz*dz)));return Math.hypot(x-road.x1-t*dx,z-road.z1-t*dz);};
  for(let row=2;row<w.rows-2;row++)for(let col=2;col<w.cols-2;col++){
   const index=row*w.cols+col;if(w.terrain[index]!==0)continue;
   const x=w.minX+(col+.5)*4,z=w.minZ+(row+.5)*4;
   const inside=w.spawnLocations.some(b=>[[-35,-5,14,18],[-34,25,13,20],[-11,1,8,12],[17,-4,10,10],[24,30,14,16],[17,-20,13,15],[14,34,10,14],[23,6,10,16],[-15,30,10,13]].some(([dx,dz,rx,rz])=>((x-b.x-dx)/rx)**2+((z-b.z-dz)/rz)**2<1+.16*Math.sin(x*.37+z*.29)));
   // Test cell corners too: a tree cell never trims the reserved yard boundary.
   if(!inside||crossingApproachClear(x,z)||w.spawnLocations.some(b=>[-2,2].some(dx=>[-2,2].some(dz=>valleyWorkingYardClear({x:x+dx,z:z+dz},b,w))))||[...w.oil,...w.nodes].some(p=>Math.hypot(x-p.x,z-p.z)<8)||w.roads.some(r=>distance(x,z,r)<r.width/2+2.5))continue;
   w.terrain[index]=2;w.baseGroves.push({x,z});
  }
 }
 // A few grove cells become visible supply/fence pockets. They keep their
 // blocked terrain and level footing; the environment skips tree crowns here.
 w.baseScenery=[];
 if(count<=8)for(const [seat,b]of w.spawnLocations.entries()){
  const candidates=w.baseGroves.filter(g=>!g.industrial&&Math.hypot(g.x-b.x,g.z-b.z)>10&&Math.hypot(g.x-b.x,g.z-b.z)<30)
   .sort((a,c)=>Math.hypot(a.x-b.x,a.z-b.z)-Math.hypot(c.x-b.x,c.z-b.z));
  for(const g of candidates){if(w.baseScenery.some(p=>Math.hypot(p.x-g.x,p.z-g.z)<7))continue;
   const local=w.baseScenery.filter(p=>p.seat===seat).length;
   w.baseScenery.push({...g,seat,kind:local===0?'supply':'fence'});if(local===1)break;
  }
 }
 return w;
}

// Revisioned crossing style preserves the elevation of older saved worlds.
export function valleyCrossingMetrics(world,z){const modern=world?.layoutRevision>=11;return{modern,span:modern?44:64,halfWidth:modern?(z===0?8:z===112?8:4):(z===0?12:8)};}

export const isValleyFord=(world,z)=>world?.mapId==='jade-valley'&&world.layoutRevision>=4&&Math.abs(z-112)<20;
