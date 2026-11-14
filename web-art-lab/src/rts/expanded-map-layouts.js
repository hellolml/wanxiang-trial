// Original, hand-drawn tactical geography. These polygons are deliberately
// simplified game shapes, not survey data or depictions of political borders.
const LAND=0,WATER=1,ROCK=2,BRIDGE=3;
const colors=(ground,groundAlt,water,rock,road,vegetation,accent)=>({ground,groundAlt,water,rock,road,vegetation,accent,lava:'#cf5b24'});
export const EXPANDED_MAPS=Object.freeze([
 {id:'shattered-gorges',name:'断脊峡谷',subtitle:'峡谷 · 多桥攻防',type:'多路隘口',biome:'desert',naval:true,recommendedPlayers:[4,16],width:448,depth:352,features:['双河谷','岩脊隘口','桥下航线'],description:'两条深谷与断续岩脊分隔战区。控制桥头可以封锁装甲推进，舰艇沿谷底水道穿行，航空兵越过岩脊切入后方。',palette:colors('#a78052','#be9a65','#285e70','#81533e','#cfb27b','#66724a','#dfb66d')},
 {id:'mirror-lake',name:'镜湖环城',subtitle:'环湖 · 内外夹击',type:'环湖争夺',biome:'temperate',naval:true,recommendedPlayers:[4,16],width:448,depth:400,features:['中央岛台','环形内湖','双向迂回'],description:'宽阔内湖包围中央岛台，环岸陆路与跨湖桥梁形成内外两条战线。控制中央资源后仍需防范沿湖包抄。',palette:colors('#597b54','#82996a','#245d73','#637866','#b6a37c','#355f48','#d8bb7b')},
 {id:'cloud-citadel',name:'云脊要塞',subtitle:'山地 · 层层突破',type:'高地要塞',biome:'snow',naval:false,recommendedPlayers:[4,24],width:480,depth:400,features:['双层岩墙','十字山口','中央据点'],description:'两层岩壁围住中央高台，地面部队必须通过山口与开凿通道。宽阔外围可绕行，空军可以跨越岩墙袭击阵地。',palette:colors('#819594','#b2bfba','#285467','#556573','#a6a395','#526861','#d9c48c')},
 {id:'jade-delta',name:'千汊三角洲',subtitle:'湿地 · 分流穿插',type:'河口水网',biome:'coastal',naval:true,recommendedPlayers:[4,24],width:512,depth:400,features:['分汊河道','多座河岛','登陆侧翼'],description:'河道在中下游分成多条水路，桥梁连接河岛和两岸。陆军需要分路推进，舰艇与两栖部队可沿支流绕后。',palette:colors('#466f57','#6d9470','#205e6d','#596e63','#b29f73','#315b42','#cbb375')},
 {id:'twin-straits',name:'双海峡',subtitle:'海峡 · 南北战线',type:'海峡对峙',biome:'coastal',naval:true,recommendedPlayers:[4,24],width:512,depth:384,features:['两条海峡','中央陆桥','沿海工业带'],description:'狭长中央岛带将海域分成南北海峡。争夺陆桥能缩短地面行军距离，舰队从两侧绕行并压制岸上设施。',palette:colors('#59775e','#8a9b70','#214f70','#62706e','#b7aa83','#3c6650','#d6b878')},
 {id:'outer-archipelago',name:'远洋岛链',subtitle:'岛链 · 广域海战',type:'多人岛链',biome:'coastal',naval:true,recommendedPlayers:[8,32],width:640,depth:480,features:['十二座主岛','跨海长桥','纵横航道'],description:'十二座主岛分布在广阔海域，海桥确保陆军有可达路线，舰队可从桥下截击。适合多方结盟、跨岛增援与侧翼登陆。',palette:colors('#5c805b','#8da374','#174d68','#586c70','#c1ae7c','#3d674e','#e0c084')},
 {id:'world-frontiers',name:'寰宇远征',subtitle:'世界轮廓 · 大陆会战',type:'世界大地图',biome:'coastal',naval:true,geography:'world',recommendedPlayers:[8,32],width:768,depth:512,features:['世界大陆轮廓','洲际战术海桥','多海域航线'],geographyNotice:'以世界大陆轮廓为基础的游戏化战场，洲际海桥连接多片大陆。',description:'沿可辨识的美洲、非洲、欧亚与大洋洲轮廓展开大规模会战。大陆腹地可建设纵深，跨海桥梁与广域航道提供不同的增援路线。',palette:colors('#57784c','#829663','#205674','#6c775e','#c6b083','#3b6446','#dabc76')},
 {id:'china-horizons',name:'九州山海',subtitle:'中国轮廓 · 山海纵深',type:'中国轮廓大地图',biome:'temperate',naval:true,geography:'china',recommendedPlayers:[8,32],width:640,depth:576,features:['中国整体轮廓','西部山脊','东部沿海与岛屿'],geographyNotice:'以中国轮廓为基础的游戏化战场，包含沿海岛屿与陆海通道。',description:'西部山脊与内陆通道形成防御纵深，东部沿海提供舰队发展空间，海桥连接游戏化岛屿。适合多人分区发展、协同推进与跨海突袭。',palette:colors('#687b4d','#9ca370','#255b73','#81735b','#cbb486','#466746','#dcc080')}
].map(map=>Object.freeze({...map,generation:2})));
const ellipse=(x,z,cx,cz,rx,rz)=>((x-cx)/rx)**2+((z-cz)/rz)**2<1;
export function insidePolygon(x,z,polygon){let inside=false;for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){const [ax,az]=polygon[i],[bx,bz]=polygon[j];if((az>z)!==(bz>z)&&x<(bx-ax)*(z-az)/(bz-az)+ax)inside=!inside;}return inside;}
export const WORLD_LAND_SHAPES=Object.freeze([
 [[-.92,-.64],[-.79,-.78],[-.58,-.76],[-.42,-.59],[-.36,-.38],[-.48,-.24],[-.54,-.05],[-.43,.07],[-.46,.17],[-.59,.03],[-.65,-.12],[-.81,-.26],[-.88,-.45]],
 [[-.52,.10],[-.38,.13],[-.29,.27],[-.30,.45],[-.39,.67],[-.44,.82],[-.51,.62],[-.55,.34]],
 [[-.34,-.84],[-.20,-.88],[-.14,-.68],[-.25,-.55],[-.35,-.67]],
 [[-.07,-.43],[.05,-.63],[.16,-.63],[.20,-.48],[.34,-.67],[.55,-.76],[.78,-.73],[.94,-.61],[.83,-.42],[.92,-.30],[.75,-.16],[.65,.02],[.59,.20],[.51,.03],[.45,-.12],[.36,.12],[.27,-.01],[.19,-.23],[.08,-.31],[-.03,-.26]],
 [[-.10,-.22],[.09,-.27],[.25,-.09],[.18,.13],[.11,.34],[.02,.56],[-.09,.44],[-.13,.15],[-.23,-.01]],
 [[.59,.47],[.74,.37],[.87,.45],[.89,.66],[.75,.75],[.59,.66]],
 [[.86,-.24],[.90,-.36],[.94,-.25],[.90,-.07],[.86,.02],[.84,-.07]],
 [[.18,.28],[.21,.35],[.19,.54],[.14,.58],[.13,.45]],
 [[.55,.26],[.75,.28],[.80,.35],[.63,.36]],
 [[.91,.72],[.94,.81],[.91,.90],[.87,.85]]
]);
export const CHINA_LAND_SHAPES=Object.freeze([
 [[-.89,-.20],[-.79,-.34],[-.75,-.56],[-.57,-.67],[-.42,-.52],[-.18,-.47],[-.08,-.37],[.11,-.41],[.23,-.50],[.38,-.50],[.42,-.70],[.60,-.84],[.80,-.78],[.75,-.58],[.64,-.47],[.60,-.30],[.76,-.28],[.79,-.16],[.64,-.04],[.57,.12],[.59,.25],[.51,.43],[.38,.52],[.27,.64],[.08,.59],[-.07,.65],[-.15,.47],[-.36,.39],[-.47,.48],[-.69,.31],[-.84,.09]],
 [[.55,.49],[.60,.43],[.65,.52],[.62,.65],[.57,.72],[.53,.61]],
 [[.14,.76],[.24,.72],[.30,.79],[.25,.87],[.15,.86]],
 [[.39,.87],[.42,.85],[.45,.91],[.41,.93]],
 [[.51,.80],[.54,.78],[.57,.82],[.54,.85]]
]);
export function expandedTerrain(id,x,z){
 if(Math.abs(x)>.96||Math.abs(z)>.96)return WATER;
 if(id==='world-frontiers'){
  if(!WORLD_LAND_SHAPES.some(p=>insidePolygon(x,z,p)))return WATER;
  if(Math.abs(x+.78+z*.10)<.028&&z>-.61&&z<-.15||Math.abs(x+.48+z*.10)<.025&&z>.23&&z<.63||ellipse(x,z,.41,-.29,.17,.045))return ROCK;
  return LAND;
 }
 if(id==='china-horizons'){
  if(!CHINA_LAND_SHAPES.some(p=>insidePolygon(x,z,p)))return WATER;
  if(Math.abs(z-.06-.14*Math.sin(x*9))<.055&&x<-.16||Math.abs(x+.12-.1*Math.sin(z*8))<.045&&z>-.2&&z<.40)return ROCK;
  if(Math.abs(z-.2-.08*Math.sin(x*7))<.018&&x>-.07&&x<.52)return WATER;
  return LAND;
 }
 if(id==='shattered-gorges'){
  if(Math.abs(Math.abs(x)-(.32+.07*Math.sin(z*6)))<.065)return WATER;
  if(Math.abs(Math.abs(x)-.50)<.08&&Math.abs(z)>.14&&Math.abs(z)<.77&&Math.abs(Math.abs(z)-.46)>.08)return ROCK;
  if(ellipse(x,z,0,0,.10,.21))return ROCK;
 }
 if(id==='mirror-lake'){
  const r=Math.hypot(x,z);if(r>.27&&r<.57)return WATER;
  if(r<.105||Math.abs(x)>.70&&Math.abs(z)>.62)return ROCK;
 }
 if(id==='cloud-citadel'){
  const r=Math.max(Math.abs(x),Math.abs(z));if((r>.30&&r<.41||r>.65&&r<.73)&&Math.abs(x)>.07&&Math.abs(z)>.07)return ROCK;
  if(ellipse(x,z,-.77,.76,.11,.12)||ellipse(x,z,.77,-.76,.11,.12))return WATER;
 }
 if(id==='jade-delta'){
  if(Math.abs(x-.18*Math.sin(z*4))<.08||z>-.45&&(Math.abs(x-(z+.5)*.57)<.055||Math.abs(x+(z+.5)*.57)<.055))return WATER;
  if(ellipse(x,z,-.63,-.53,.11,.16)||ellipse(x,z,.63,-.53,.11,.16))return ROCK;
 }
 if(id==='twin-straits'){
  if(Math.abs(z)<.30&&!ellipse(x,z,0,0,.50,.105))return WATER;
  if(Math.abs(Math.abs(x)-.60)<.075&&Math.abs(z)>.49&&Math.abs(z)<.76)return ROCK;
 }
 if(id==='outer-archipelago'){
  const land=[-.72,-.24,.24,.72].some((a,i)=>[-.61,0,.61].some((b,j)=>ellipse(x,z,a+(j%2?.015:-.015),b,.185-(i+j)%2*.012,.245-(i+j)%3*.01)));
  if(!land)return WATER;
  if(Math.abs(x)<.045&&Math.abs(z)<.055)return ROCK;
 }
 return LAND;
}
const d2=(a,b)=>(a.x-b.x)**2+(a.z-b.z)**2;
const segmentDistance=(p,s)=>{const dx=s.x2-s.x1,dz=s.z2-s.z1,l=dx*dx+dz*dz,t=Math.max(0,Math.min(1,((p.x-s.x1)*dx+(p.z-s.z1)*dz)/l));return Math.hypot(p.x-s.x1-t*dx,p.z-s.z1-t*dz);};
export function expandedDimensions(map,n){
 if(map.geography==='world')return n>16?{width:1024,depth:640}:n>8?{width:896,depth:576}:{width:map.width,depth:map.depth};
 if(map.geography==='china')return n>16?{width:896,depth:768}:n>8?{width:768,depth:640}:{width:map.width,depth:map.depth};
 return n>16?{width:768,depth:576}:n>8?{width:640,depth:512}:n>4?{width:Math.max(512,map.width),depth:Math.max(416,map.depth)}:{width:map.width,depth:map.depth};
}
function chooseSpawns(map,n,width,depth){
 const candidates=[];
 // First use natural land large enough for a whole headquarters pad. This
 // prevents multiplayer deployment from stamping square islands over a coast.
 for(const clearance of [24,16,8]){
  candidates.length=0;
  for(let z=-depth/2+32;z<=depth/2-32;z+=8)for(let x=-width/2+32;x<=width/2-32;x+=8){
   if([-clearance,0,clearance].every(dx=>[-clearance,0,clearance].every(dz=>expandedTerrain(map.id,(x+dx)/(width/2),(z+dz)/(depth/2))===LAND)))candidates.push({x,z,nearest:Infinity});
  }
  const seats=[],first={x:-width*.30,z:depth*.25};let next=candidates.reduce((a,b)=>!a||d2(b,first)<d2(a,first)?b:a,null);
  while(next&&seats.length<n){
   seats.push({x:next.x,z:next.z});let best=null;
   for(const c of candidates){c.nearest=Math.min(c.nearest,d2(c,next));if(c.nearest>=56**2&&(!best||c.nearest>best.nearest))best=c;}
   next=best;
  }
  if(seats.length===n)return seats;
 }
 throw new Error(`${map.id}: 无法生成互不重叠的 ${n} 个基地`);
}
export function createExpandedMapWorld(map,n,{buildableGround,terrainNear}){
 const {width,depth}=expandedDimensions(map,n),cellSize=4,cols=width/4,rows=depth/4;
 const world={mapId:map.id,topologyVersion:1,generation:2,biome:map.biome,type:map.type,naval:map.naval,minX:-width/2,maxX:width/2,minZ:-depth/2,maxZ:depth/2,cellSize,cols,rows,palette:{...map.palette},terrain:[],spawnLocations:chooseSpawns(map,n,width,depth),roads:[]};
 const seats=world.spawnLocations,reached=new Set([0]);
 while(reached.size<n){let edge=null;for(const a of reached)for(let b=0;b<n;b++)if(!reached.has(b)){const distance=d2(seats[a],seats[b]);if(!edge||distance<edge.distance)edge={a,b,distance};}const a=seats[edge.a],b=seats[edge.b];world.roads.push({x1:a.x,z1:a.z,x2:b.x,z2:b.z,width:12});reached.add(edge.b);}
 // A second route in small matches keeps the opening from becoming a single
 // bridge camp. Geography maps retain their silhouettes with narrow causeways.
 if(n<=4){const a=seats[0],b=seats[1],bend={x:Math.round((a.x+b.x)/8)*4,z:Math.round((Math.max(a.z,b.z)+Math.min(depth*.38,Math.abs(a.x-b.x)*.23))/4)*4};world.roads.push({x1:a.x,z1:a.z,x2:bend.x,z2:bend.z,width:12},{x1:bend.x,z1:bend.z,x2:b.x,z2:b.z,width:12});}
 const crossing=(x1,z1,x2,z2)=>world.roads.push({x1:x1*width/2,z1:z1*depth/2,x2:x2*width/2,z2:z2*depth/2,width:12});
 if(map.id==='shattered-gorges')for(const z of [-.6,0,.6])crossing(-.63,z,.63,z);
 if(map.id==='mirror-lake')crossing(-.65,0,.65,0);
 if(map.id==='china-horizons'){crossing(.39,.49,.59,.58);crossing(.21,.56,.22,.80);}
 // Rasterize small road/spawn bounds instead of checking 32 roads and seats for
 // every large-map cell. This caps generation cost with up to 43k terrain cells.
 for(let row=0;row<rows;row++)for(let col=0;col<cols;col++)world.terrain.push(expandedTerrain(map.id,(world.minX+(col+.5)*4)/(width/2),(world.minZ+(row+.5)*4)/(depth/2)));
 const visit=(minX,maxX,minZ,maxZ,fn)=>{for(let r=Math.max(0,Math.floor((minZ-world.minZ)/4));r<Math.min(rows,Math.ceil((maxZ-world.minZ)/4));r++)for(let c=Math.max(0,Math.floor((minX-world.minX)/4));c<Math.min(cols,Math.ceil((maxX-world.minX)/4));c++)fn(r*cols+c,{x:world.minX+(c+.5)*4,z:world.minZ+(r+.5)*4});};
 for(const road of world.roads)visit(Math.min(road.x1,road.x2)-7,Math.max(road.x1,road.x2)+7,Math.min(road.z1,road.z2)-7,Math.max(road.z1,road.z2)+7,(i,p)=>{if(segmentDistance(p,road)<=6)world.terrain[i]=world.terrain[i]===WATER||world.terrain[i]===BRIDGE?BRIDGE:LAND;});
 for(const s of seats)visit(s.x-24,s.x+24,s.z-24,s.z+24,i=>{world.terrain[i]=LAND;});
 world.oil=seats.map((p,id)=>({id,x:p.x,z:p.z+12,homeTeam:id}));
 world.oil.push(...seats.map((p,team)=>({id:n+team,x:p.x+14,z:p.z+12,homeTeam:team})));
 world.nodes=seats.map((p,team)=>({id:`crystal-${team}`,x:p.x+5,z:p.z+19,amount:2400,initialAmount:2400}));
 const possible=[];
 for(let z=world.minZ+6;z<world.maxZ-6;z+=8)for(let x=world.minX+6;x<world.maxX-6;x+=8){const p={x,z};if(seats.some(s=>d2(s,p)<36**2)||!buildableGround(world,p,3)||terrainNear(world,p,'bridge',10))continue;possible.push(p);}
 const targets=world.roads.map(r=>({x:(r.x1+r.x2)/2,z:(r.z1+r.z2)/2}));
 for(let i=0;i<Math.max(4,Math.ceil(n/2));i++){const target=targets[i%targets.length];let best=null,dist=Infinity;for(const p of possible){const d=d2(p,target);if(d<dist&&world.oil.every(o=>d2(p,o)>16**2)){best=p;dist=d;}}if(best)world.oil.push({id:world.oil.length,...best,contested:true});}
 return world;
}
