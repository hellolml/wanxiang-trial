import {JADE_VALLEY,createJadeValley,isValleyFord} from './jade-valley.js';
import {FOUR_CONTINENTS,createFourContinentsWorld} from './four-continents.js';
import {EXPANDED_MAPS,createExpandedMapWorld} from './expanded-map-layouts.js';
// One authoritative tile field drives terrain rendering, navigation, placement,
// minimaps, saves and multiplayer. Dimensions are metres; cell edges are shared.
export const TERRAIN=Object.freeze({LAND:0,WATER:1,ROCK:2,BRIDGE:3,LAVA:4});
const kinds=['land','water','rock','bridge','lava'];
const palette=(ground,groundAlt,water,rock,road,vegetation,accent,lava='#e77728')=>({ground,groundAlt,water,rock,road,vegetation,accent,lava});
export const MAPS=Object.freeze([
 JADE_VALLEY,
 FOUR_CONTINENTS,
 {id:'jade-plains',name:'翡翠平原',subtitle:'草原 · 多路扩张',description:'开阔草原与中央湖区，沿两翼扩张油田，桥头与坡口决定推进路线。',width:256,depth:224,palette:palette('#537449','#6b8d52','#1d666f','#64745e','#a89c74','#355e3c','#cfb064')},
 {id:'red-canyon',name:'赤沙峡谷',subtitle:'沙漠 · 隘口争夺',description:'赭红岩脊将沙原分成多条通道，争夺峡谷出口与高价值中立油田。',width:288,depth:224,palette:palette('#b28b55','#c9a36a','#236779','#884e35','#d7b980','#69704a','#dda957')},
 {id:'frost-frontier',name:'霜原边境',subtitle:'雪原 · 冰湖包抄',description:'蓝灰冻土与冰湖交错，绕过岩峰分兵包抄，空军可越过地面障碍。',width:256,depth:256,palette:palette('#889ea9','#b7c9ca','#24596f','#526e80','#88988e','#476b6b','#d6bd7c')},
 {id:'river-crossing',name:'九曲河湾',subtitle:'河流 · 桥梁控制',description:'纵贯战区的河道形成水陆双线，桥梁可供地面通行，舰船可从桥下通过。',width:320,depth:256,palette:palette('#4e7255','#749467','#236a78','#596b65','#a7956b','#315943','#d2b471')},
 {id:'azure-islands',name:'苍蓝群岛',subtitle:'群岛 · 海陆联动',description:'环海岛链与长桥连接各个基地，舰队争夺海域，登陆艇与航空部队切入侧翼。',width:320,depth:288,palette:palette('#62804f','#91a866','#18586e','#526868','#bfa775','#3a674c','#dac080')},
 {id:'ember-basin',name:'烬火盆地',subtitle:'火山 · 裂谷战线',description:'暗色玄武岩与熔岩裂谷限制地面推进，穿过安全通道争夺盆地资源。',width:288,depth:256,palette:palette('#594f49','#756452','#28616a','#343e48','#8c7863','#575d43','#d69d54','#cf5b24')},
 ...EXPANDED_MAPS
]);
export const MAP_DEFINITIONS=MAPS;
export const DEFAULT_MAP_ID='jade-valley';
export const LEGACY_MAP_ID='legacy-frontier';
export function getMapDefinition(id=DEFAULT_MAP_ID){return MAPS.find(map=>map.id===id)??null;}
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const segmentDistance=(p,s)=>{const dx=s.x2-s.x1,dz=s.z2-s.z1,l=dx*dx+dz*dz,t=l?clamp(((p.x-s.x1)*dx+(p.z-s.z1)*dz)/l,0,1):0;return Math.hypot(p.x-s.x1-t*dx,p.z-s.z1-t*dz);};
function naturalTerrain(id,x,z){
 if(Math.abs(x)>.94||Math.abs(z)>.94)return TERRAIN.WATER;
 if(id==='jade-plains'){if((x/.22)**2+(z/.44)**2<1)return TERRAIN.WATER;if(Math.abs(x)>.48&&Math.abs(x)<.6&&Math.abs(z)<.2)return TERRAIN.ROCK;}
 if(id==='red-canyon'){if(Math.abs(x)<.07&&z<-.68)return TERRAIN.WATER;if(Math.abs(Math.abs(x)-.32)<.085&&Math.abs(z)>.12&&Math.abs(z)<.8)return TERRAIN.ROCK;}
 if(id==='frost-frontier'){if(((x+.25)/.26)**2+((z+.22)/.18)**2<1||((x-.25)/.26)**2+((z-.22)/.18)**2<1)return TERRAIN.WATER;if(Math.abs(x+z)<.12&&Math.abs(x-z)>.55&&Math.abs(x-z)<1.3)return TERRAIN.ROCK;}
 if(id==='river-crossing'){if(Math.abs(x-.18*Math.sin(z*5))<.13)return TERRAIN.WATER;if(Math.abs(x)>.65&&Math.abs(z)<.15)return TERRAIN.ROCK;}
 if(id==='azure-islands'){const island=[[-.62,-.55],[0,-.58],[.62,-.55],[-.6,0],[0,0],[.6,0],[-.62,.55],[0,.58],[.62,.55]].some(([a,b])=>((x-a)/.23)**2+((z-b)/.22)**2<1);return island?TERRAIN.LAND:TERRAIN.WATER;}
 if(id==='ember-basin'){const r=Math.hypot(x*1.05,z);if(r>.36&&r<.49)return TERRAIN.LAVA;if(Math.abs(x)>.58&&Math.abs(x)<.69&&Math.abs(z)<.55)return TERRAIN.ROCK;}
 return TERRAIN.LAND;
}
export function mapPlayerLimit(mapId,deployment='classic'){return mapId===FOUR_CONTINENTS.id&&deployment==='encounter'?4:getMapDefinition(mapId)?.maxPlayers??32;}
export function createMapWorld(mapId=DEFAULT_MAP_ID,playerCount=2,deployment='classic'){
 const definition=getMapDefinition(mapId);if(!definition)throw new Error('未知地图');if(!Number.isInteger(playerCount)||playerCount<2||playerCount>32)throw new Error('玩家数量须为 2—32');
 if(mapId==='jade-valley')return createJadeValley(playerCount);
 if(mapId==='four-continents')return createFourContinentsWorld(playerCount,deployment);
 if(definition.generation===2)return createExpandedMapWorld(definition,playerCount,{buildableGround,terrainNear});
 const width=playerCount>16?512:playerCount>8?448:playerCount>4?Math.max(384,definition.width):definition.width,depth=playerCount>16?384:playerCount>8?352:playerCount>4?Math.max(288,definition.depth):definition.depth;
 const cellSize=4,cols=width/cellSize,rows=depth/cellSize,world={mapId,topologyVersion:1,minX:-width/2,maxX:width/2,minZ:-depth/2,maxZ:depth/2,cellSize,cols,rows,palette:{...definition.palette},terrain:[],spawnLocations:[],roads:[]};
 // Opposite corners for duels, then a 2-D evenly spaced grid, never a long row.
 const countX=playerCount===2?2:Math.ceil(Math.sqrt(playerCount*width/depth)),countZ=playerCount===2?2:Math.ceil(playerCount/countX),seats=[];
 if(playerCount===2)seats.push({x:-width*.32,z:depth*.3},{x:width*.32,z:-depth*.3});
 else for(let row=0;row<countZ;row++){const inRow=Math.min(countX,playerCount-row*countX);for(let col=0;col<inRow;col++)seats.push({x:-width*.37+(col+.5)*(width*.74/inRow),z:-depth*.36+(row+.5)*(depth*.72/countZ)});}
 world.spawnLocations=seats.map(p=>({x:Math.round(p.x/4)*4,z:Math.round(p.z/4)*4}));
 // Deterministic minimum spanning tree keeps every ground army connected while
 // retaining gaps, flanks and water lanes. Water crossings are raised bridges.
 const reached=new Set([0]);while(reached.size<seats.length){let edge=null;for(const a of reached)for(let b=0;b<seats.length;b++)if(!reached.has(b)){const pa=world.spawnLocations[a],pb=world.spawnLocations[b],d=Math.hypot(pa.x-pb.x,pa.z-pb.z);if(!edge||d<edge.d)edge={a,b,d};}const a=world.spawnLocations[edge.a],b=world.spawnLocations[edge.b];world.roads.push({x1:a.x,z1:a.z,x2:b.x,z2:b.z,width:12});reached.add(edge.b);}
 // A second flank to the central resource ring prevents one bridge becoming the
 // only route in a duel. It also creates different chokepoints for each terrain.
 if(playerCount===2){const a=world.spawnLocations[0],b=world.spawnLocations[1],v={x:width*.26,z:depth*.26};world.roads.push({x1:a.x,z1:a.z,x2:v.x,z2:v.z,width:12},{x1:v.x,z1:v.z,x2:b.x,z2:b.z,width:12});}
 for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
  const p={x:world.minX+(col+.5)*cellSize,z:world.minZ+(row+.5)*cellSize};let tile=naturalTerrain(mapId,p.x/(width/2),p.z/(depth/2));
  if(world.roads.some(road=>segmentDistance(p,road)<=road.width/2))tile=tile===TERRAIN.WATER?TERRAIN.BRIDGE:TERRAIN.LAND;
  if(world.spawnLocations.some(s=>Math.abs(p.x-s.x)<=24&&Math.abs(p.z-s.z)<=24))tile=TERRAIN.LAND;
  world.terrain.push(tile);
 }
 world.oil=world.spawnLocations.map((p,id)=>({id,x:p.x,z:p.z+12,homeTeam:id}));
 world.oil.push(...world.spawnLocations.map((p,team)=>({id:playerCount+team,x:p.x+14,z:p.z+12,homeTeam:team})));
 world.nodes=world.spawnLocations.map((p,team)=>({id:`crystal-${team}`,x:p.x+5,z:p.z+19,amount:2400,initialAmount:2400}));
 for(let i=0;i<Math.max(4,Math.ceil(playerCount/2));i++){const a=i*Math.PI*2/Math.max(4,Math.ceil(playerCount/2)),target={x:Math.cos(a)*width*.15,z:Math.sin(a)*depth*.15};let p=null,distance=Infinity;for(let z=world.minZ+6;z<world.maxZ-6;z+=4)for(let x=world.minX+6;x<world.maxX-6;x+=4){const q={x,z},d=Math.hypot(x-target.x,z-target.z);if(d<distance&&buildableGround(world,q,3)&&!terrainNear(world,q,'bridge',10)){p=q;distance=d;}}if(p&&world.oil.every(n=>Math.hypot(n.x-p.x,n.z-p.z)>12)&&world.spawnLocations.every(s=>Math.hypot(s.x-p.x,s.z-p.z)>28))world.oil.push({id:world.oil.length,...p,contested:true});}
 return world;
}
export function terrainAt(world,p){if(!world?.terrain)return p.z<(world?.coastZ??-11.5)?'water':'land';const col=Math.floor((p.x-world.minX)/world.cellSize),row=Math.floor((p.z-world.minZ)/world.cellSize);if(col<0||row<0||col>=world.cols||row>=world.rows)return 'outside';return kinds[world.terrain[row*world.cols+col]]??'rock';}
export const tilePassable=(tile,mobility)=>mobility==='air'||mobility==='flying'||(mobility==='naval'?tile===TERRAIN.WATER||tile===TERRAIN.BRIDGE:mobility==='hover'?tile===TERRAIN.LAND||tile===TERRAIN.WATER||tile===TERRAIN.BRIDGE:tile===TERRAIN.LAND||tile===TERRAIN.BRIDGE);
const cellPassable=(world,col,row,mobility)=>{
 const tile=world.terrain[row*world.cols+col];
 if(mobility==='naval'&&tile===TERRAIN.BRIDGE&&isValleyFord(world,world.minZ+(row+.5)*world.cellSize))return false;
 return tilePassable(tile,mobility);
};
const pointRectDistance2=(p,x,z,size)=>Math.max(x-p.x,0,p.x-x-size)**2+Math.max(z-p.z,0,p.z-z-size)**2;
export function terrainPassable(world,p,mobility='ground',radius=0){
 if(p.x-radius<world.minX+1||p.x+radius>world.maxX-1||p.z-radius<world.minZ+1||p.z+radius>world.maxZ-1)return false;
 if(mobility==='air'||mobility==='flying')return true;
 if(!world.terrain){const t=terrainAt(world,p);return mobility==='naval'?t==='water':mobility==='hover'||t==='land';}
 const cell=world.cellSize;
 for(let row=Math.floor((p.z-radius-world.minZ)/cell);row<=Math.floor((p.z+radius-world.minZ)/cell);row++)for(let col=Math.floor((p.x-radius-world.minX)/cell);col<=Math.floor((p.x+radius-world.minX)/cell);col++){
  if(cellPassable(world,col,row,mobility))continue;
  if(pointRectDistance2(p,world.minX+col*cell,world.minZ+row*cell,cell)<=radius*radius)return false;
 }
 return true;
}
export function nearestTerrainPoint(world,p,mobility='ground',maxRadius=Infinity,clearance=0){
 const result={x:clamp(p.x,world.minX+1,world.maxX-1),z:clamp(p.z,world.minZ+1,world.maxZ-1)};if(terrainPassable(world,result,mobility,clearance))return result;
 const step=world.cellSize??4,cx=Math.floor((result.x-world.minX)/step),cz=Math.floor((result.z-world.minZ)/step),limit=Math.min(Math.max(world.cols??0,world.rows??0),Math.ceil(maxRadius/step));
 for(let ring=1;ring<=limit;ring++){let best=null,bestD=Infinity;for(let dx=-ring;dx<=ring;dx++){const increment=Math.abs(dx)===ring?1:ring*2;for(let dz=-ring;dz<=ring;dz+=increment){const q={x:world.minX+(cx+dx+.5)*step,z:world.minZ+(cz+dz+.5)*step},d=Math.hypot(q.x-p.x,q.z-p.z);if(d<bestD&&d<=maxRadius&&terrainPassable(world,q,mobility,clearance)){best=q;bestD=d;}}}if(best)return best;}
 return result;
}
export function shorePoint(world,p,maxDistance=12){const water=nearestTerrainPoint(world,p,'naval',maxDistance);return terrainPassable(world,water,'naval')&&Math.hypot(water.x-p.x,water.z-p.z)<=maxDistance?water:null;}
function segmentTouchesRect(a,b,x,z,size,radius){
 const dx=b.x-a.x,dz=b.z-a.z;let lo=0,hi=1;
 for(const [origin,delta,min,max]of [[a.x,dx,x,x+size],[a.z,dz,z,z+size]]){if(Math.abs(delta)<1e-12){if(origin<min||origin>max){lo=2;break;}continue;}let near=(min-origin)/delta,far=(max-origin)/delta;if(near>far)[near,far]=[far,near];lo=Math.max(lo,near);hi=Math.min(hi,far);if(lo>hi)break;}
 if(lo<=hi&&hi>=0&&lo<=1)return true;
 const r2=radius*radius;if(pointRectDistance2(a,x,z,size)<=r2||pointRectDistance2(b,x,z,size)<=r2)return true;
 const length=dx*dx+dz*dz;if(!length)return false;
 for(const [cx,cz]of [[x,z],[x+size,z],[x,z+size],[x+size,z+size]]){const t=clamp(((cx-a.x)*dx+(cz-a.z)*dz)/length,0,1);if((a.x+t*dx-cx)**2+(a.z+t*dz-cz)**2<=r2)return true;}
 return false;
}
export function terrainLineClear(world,a,b,mobility='ground',radius=.35){
 if(!terrainPassable(world,a,mobility,radius)||!terrainPassable(world,b,mobility,radius))return false;if(mobility==='air'||mobility==='flying')return true;
 if(!world.terrain){const steps=Math.ceil(Math.hypot(b.x-a.x,b.z-a.z));for(let i=1;i<steps;i++)if(!terrainPassable(world,{x:a.x+(b.x-a.x)*i/steps,z:a.z+(b.z-a.z)*i/steps},mobility,radius))return false;return true;}
 // Exact swept-circle collision against tiles: fixed-distance samples miss a
 // brief corner grazing between samples and let a full-size tank clip a bridge.
 const cell=world.cellSize,minX=Math.floor((Math.min(a.x,b.x)-radius-world.minX)/cell),maxX=Math.floor((Math.max(a.x,b.x)+radius-world.minX)/cell),minZ=Math.floor((Math.min(a.z,b.z)-radius-world.minZ)/cell),maxZ=Math.floor((Math.max(a.z,b.z)+radius-world.minZ)/cell);
 const dx=b.x-a.x,dz=b.z-a.z;
 for(let row=minZ;row<=maxZ;row++){
  const bottom=world.minZ+row*cell-radius-1e-9,top=world.minZ+(row+1)*cell+radius+1e-9,first=dz?(bottom-a.z)/dz:0,last=dz?(top-a.z)/dz:1,from=Math.max(0,Math.min(first,last)),to=Math.min(1,Math.max(first,last));if(from>to+1e-9)continue;
  const left=Math.min(a.x+dx*from,a.x+dx*to)-radius,right=Math.max(a.x+dx*from,a.x+dx*to)+radius,start=Math.max(minX,Math.floor((left-world.minX-1e-9)/cell)),end=Math.min(maxX,Math.floor((right-world.minX+1e-9)/cell));
  for(let col=start;col<=end;col++)if(!cellPassable(world,col,row,mobility)&&segmentTouchesRect(a,b,world.minX+col*cell,world.minZ+row*cell,cell,radius))return false;
 }
 return true;
}

export function terrainConnected(world,start,end,mobility='ground',cache=new Map()){
 if(!world?.terrain||mobility==='air'||mobility==='flying')return true;
 let record=cache.get(mobility);
 if(!record||record.world!==world||record.terrain!==world.terrain||record.version!==world.topologyVersion||record.cols!==world.cols||record.rows!==world.rows||record.cellSize!==world.cellSize||record.minX!==world.minX||record.minZ!==world.minZ||record.mapId!==world.mapId||record.layoutRevision!==world.layoutRevision){
  const total=world.cols*world.rows,labels=new Int32Array(total),queue=new Int32Array(total);let region=0;
  for(let index=0;index<total;index++)if(!cellPassable(world,index%world.cols,Math.floor(index/world.cols),mobility))labels[index]=-1;
  for(let index=0;index<total;index++){
   if(labels[index])continue;
   region++;labels[index]=region;queue[0]=index;let head=0,tail=1;
   while(head<tail){const current=queue[head++],column=current%world.cols;
    if(column&&labels[current-1]===0){labels[current-1]=region;queue[tail++]=current-1;}
    if(column+1<world.cols&&labels[current+1]===0){labels[current+1]=region;queue[tail++]=current+1;}
    if(current>=world.cols&&labels[current-world.cols]===0){labels[current-world.cols]=region;queue[tail++]=current-world.cols;}
    if(current+world.cols<total&&labels[current+world.cols]===0){labels[current+world.cols]=region;queue[tail++]=current+world.cols;}
   }
  }
  record={world,terrain:world.terrain,version:world.topologyVersion,cols:world.cols,rows:world.rows,cellSize:world.cellSize,minX:world.minX,minZ:world.minZ,mapId:world.mapId,layoutRevision:world.layoutRevision,labels};cache.set(mobility,record);
 }
 const label=point=>{const column=Math.floor((point.x-world.minX)/world.cellSize),row=Math.floor((point.z-world.minZ)/world.cellSize);return column>=0&&column<world.cols&&row>=0&&row<world.rows?record.labels[row*world.cols+column]:0;},first=label(start),last=label(end);
 return first<=0||last<=0||first===last;
}

export function buildableGround(world,p,radius=3){if(!terrainPassable(world,p,'ground',radius)||terrainAt(world,p)!=='land')return false;for(let i=0;i<8;i++){const angle=i*Math.PI/4;if(terrainAt(world,{x:p.x+Math.cos(angle)*radius,z:p.z+Math.sin(angle)*radius})!=='land')return false;}return true;}

export function terrainNear(world,p,type,radius){if(!world?.terrain)return false;const cell=world.cellSize;for(let row=Math.max(0,Math.floor((p.z-radius-world.minZ)/cell));row<Math.min(world.rows,Math.ceil((p.z+radius-world.minZ)/cell));row++)for(let col=Math.max(0,Math.floor((p.x-radius-world.minX)/cell));col<Math.min(world.cols,Math.ceil((p.x+radius-world.minX)/cell));col++){if(kinds[world.terrain[row*world.cols+col]]!==type)continue;const x=world.minX+col*cell,z=world.minZ+row*cell,dx=Math.max(x-p.x,0,p.x-x-cell),dz=Math.max(z-p.z,0,p.z-z-cell);if(Math.hypot(dx,dz)<radius)return true;}return false;}
