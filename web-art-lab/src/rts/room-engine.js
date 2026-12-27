import {DEFAULT_MAP_ID,getMapDefinition,mapPlayerLimit} from './maps.js';
import {BaseBattle,executeCommand} from './base-battle.js';
import {transferResources} from './alliances.js';
import {AI_DIFFICULTIES} from './strategic-ai.js';
import {snapshotForTeam,snapshotForObserver} from './serialization.js';

export const MAX_OBSERVERS=8;
const nameOf=value=>typeof value==='string'?value.trim().slice(0,24)||'指挥官':'指挥官';
const randomHex=n=>Array.from(globalThis.crypto.getRandomValues(new Uint8Array(n)),v=>v.toString(16).padStart(2,'0')).join('');
const tokenOf=()=>randomHex(24);
const tokenEqual=(a,b)=>{if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;};
async function passwordDigest(password,salt){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:new TextEncoder().encode(salt),iterations:120000},key,256);return Array.from(new Uint8Array(bits),v=>v.toString(16).padStart(2,'0')).join('');}
export class APIError extends Error {constructor(status,message){super(message);this.status=status;}}
export function createRoomEngine({host='local',tickMs=50,reservationMs=120000,disconnectMs=5000,maxRooms=128,json=(res,status,data)=>res.reply(status,data),responses={clearScope(){},prune(){},send(req,res,status,make){return res.reply(status,make());}}}={}){
 function roomVictory(mapId,mode='hq'){
  if(mode==='hq'||mode==='straits'&&mapId==='four-continents')return mode;
  throw new APIError(400,'当前地图不支持所选的胜利条件');
 }
 function roomLayout(mapId,layout){
  if(layout==='encounter'&&mapId==='four-continents')return layout;
  if(layout&&layout!=='classic')throw new APIError(400,'地图不支持所选的战场布局');
  return 'classic';
 }
 const rooms=new Map();let tick=0;
 function publicRoom(room){return{id:room.id,roomName:room.roomName,visibility:room.visibility,passwordRequired:!!room.passwordHash,locked:room.locked,hostId:room.hostId,status:room.status,maxPlayers:room.maxPlayers,opening:room.opening,mapId:room.mapId,deployment:room.deployment,victoryMode:room.victoryMode,fogEnabled:room.fogEnabled,teamMode:room.teamMode,sharedControl:room.sharedControl,maxObservers:MAX_OBSERVERS,observers:room.observers.map(p=>({id:p.id,name:p.name,connected:p.connected,reservedUntil:p.connected?null:p.lastSeen+reservationMs})),aiCount:room.aiCount,aiDifficulty:room.aiDifficulty,aiPlayers:room.aiAllianceIds.map((allianceId,i)=>({id:`ai:${i}`,name:`电脑 ${i+1}`,team:room.players.length+i,allianceId,eliminated:!!room.sim?.eliminated.includes(room.players.length+i)})),tick:room.tick,players:room.players.map(p=>({id:p.id,name:p.name,team:p.team,allianceId:p.allianceId,ready:p.ready,connected:p.connected,eliminated:!!room.sim?.eliminated.includes(p.team),reservedUntil:p.connected?null:p.lastSeen+reservationMs})),playerCount:room.sim?.playerCount??room.players.length+room.aiCount,winnerTeam:room.sim?.winnerTeam??null,winnerAlliance:room.sim?.winnerAlliance??null};}
 function streamOptions(room,p,after,count){
  const last=p.sentVision;
  const resume=last&&last.team===p.team&&last.revision===after&&last.count===count&&
   last.cells&&last.cells===room.sim?.explored?.[p.team]&&after<room.revision;
  return {revision:room.revision,base:resume?after:null,offset:resume?count:0};
 }
 function initialOptions(room,p,body){
  const compact=room.mapId==='four-continents'&&body.grid==='runs';
  return {compact,vision:compact&&!p.observer&&body.vision==='rows'?streamOptions(room,p):null};
 }
 function stateFor(room,p,{includeToken=false,compact=false,vision=null}={}){
  const data={ok:true,room:publicRoom(room),playerTeam:p.team,observer:!!p.observer,revision:room.revision,nextSequence:p.lastSequence};
  if(includeToken)data.token=p.token;
  if(room.sim){
   const key=vision?'vision:'+p.team+':'+vision.base+':'+vision.offset:compact?'grid:'+p.team:p.team;
   if(!room.snapshots.has(key)){
    const events=room.eventLog.filter(e=>e.tick>(p.lastSnapshotTick??-1)).map(e=>e.event);
    const source={...room.sim,events};
    room.snapshots.set(key,p.observer?snapshotForObserver(source,{compact}):snapshotForTeam(source,p.team,{compact,vision}));
    p.lastSnapshotTick=room.tick;
   }
   data.snapshot=room.snapshots.get(key);
   const frame=data.snapshot.state.visionRows;
   if(frame)p.sentVision={team:p.team,revision:room.revision,count:frame.count,cells:room.sim.explored?.[p.team]};
   else delete p.sentVision;
  }
  return data;
 }
 function touch(room,p){const changed=!p.connected;p.connected=true;p.lastSeen=Date.now();room.lastActivity=p.lastSeen;if(changed)bump(room);}
 function authenticate(room,token){const p=[...room.players,...room.observers].find(p=>tokenEqual(p.token,token));if(!p)throw new APIError(401,'席位令牌无效');if(p.expired||Date.now()-p.lastSeen>reservationMs)throw new APIError(410,'席位保留时间已到');touch(room,p);return p;}
 const orderedPlayers=room=>[...room.players].sort((a,b)=>a.team-b.team);
 const unusedAlliance=used=>Array.from({length:32},(_,i)=>i).find(id=>!used.has(id));
 function chooseAlliance(room){if(room.teamMode==='custom')return unusedAlliance(new Set([...room.players.map(p=>p.allianceId),...room.aiAllianceIds]));const counts=[0,0];for(const p of room.players)counts[p.allianceId]++;return counts[0]<=counts[1]?0:1;}
 function syncLobbyAlliances(room){
  if(room.teamMode==='ffa'){orderedPlayers(room).forEach((p,i)=>p.allianceId=i);room.aiAllianceIds=Array.from({length:room.aiCount},(_,i)=>room.players.length+i);}
  else if(room.teamMode==='teams'){const counts=[0,0];for(const p of room.players)counts[p.allianceId]++;room.aiAllianceIds=Array.from({length:room.aiCount},()=>{const id=counts[0]<=counts[1]?0:1;counts[id]++;return id;});}
  else{const used=new Set([...room.players.map(p=>p.allianceId),...room.aiAllianceIds]);while(room.aiAllianceIds.length<room.aiCount){const id=unusedAlliance(used);room.aiAllianceIds.push(id);used.add(id);}}
 }
 function addPlayer(room,name){if(room.players.length+room.aiCount>=room.maxPlayers)throw new APIError(409,'房间已满（包含保留席位与 AI）');const used=new Set(room.players.map(p=>p.team)),team=Array.from({length:room.maxPlayers},(_,i)=>i).find(t=>!used.has(t));const p={id:tokenOf().slice(0,12),token:tokenOf(),name:nameOf(name),team,allianceId:room.teamMode==='ffa'?team:chooseAlliance(room),ready:room.players.length===0,connected:true,lastSeen:Date.now(),lastSequence:0,acks:new Map(),rate:30,rateAt:Date.now()};room.players.push(p);syncLobbyAlliances(room);bump(room);return p;}
 function addObserver(room,name){if(room.observers.length>=MAX_OBSERVERS)throw new APIError(409,'观战席位已满（最多 8 人，包含保留席位）');const p={id:tokenOf().slice(0,12),token:tokenOf(),name:nameOf(name),team:null,observer:true,connected:true,lastSeen:Date.now(),lastSequence:0};room.observers.push(p);bump(room);return p;}
 function bump(room){room.revision++;room.snapshots.clear();responses.clearScope(room.id);}
 function eliminate(room,p){for(const u of room.sim?.units??[])if(u.team===p.team&&u.kind==='hq')u.hp=0;room.sim?.checkResult();bump(room);}
 async function handle(req,res,url,body={}){
  if(!['GET','POST'].includes(req.method))throw new APIError(405,'请求方法错误');
  if(req.method==='GET'&&url.pathname==='/api/rts/health')return json(res,200,{ok:true,protocol:1,maxPlayers:32,maxObservers:MAX_OBSERVERS,tickMs,rooms:rooms.size,bind:host});
  if(req.method==='GET'&&url.pathname==='/api/rts/rooms')return json(res,200,{ok:true,rooms:[...rooms.values()].filter(r=>r.visibility==='public'&&r.players.some(p=>!p.expired)).map(r=>({id:r.id,roomName:r.roomName,hostName:r.players.find(p=>p.id===r.hostId)?.name??'指挥官',mapId:r.mapId,deployment:r.deployment,victoryMode:r.victoryMode,status:r.status,locked:r.locked,passwordRequired:!!r.passwordHash,maxPlayers:r.maxPlayers,playerCount:r.players.length+r.aiCount,aiCount:r.aiCount}))});
  if(req.method==='POST'&&url.pathname==='/api/rts/rooms'){
   if(rooms.size>=maxRooms)throw new APIError(503,'服务器房间已满');const deployment=roomLayout(body.mapId,body.deployment),limit=mapPlayerLimit(body.mapId??DEFAULT_MAP_ID,deployment),maxPlayers=body.maxPlayers??limit,aiCount=body.aiCount??0;if(!Number.isInteger(maxPlayers)||maxPlayers<2||maxPlayers>limit||!Number.isInteger(aiCount)||aiCount<0||aiCount>=maxPlayers)throw new APIError(400,`人数设置必须为 2—${limit}，AI 计入总人数`);
   const teamMode=body.teamMode??'ffa',sharedControl=body.sharedControl===undefined?false:body.sharedControl;if(!['ffa','teams','custom'].includes(teamMode)||typeof sharedControl!=='boolean')throw new APIError(400,'联盟或共享控制设置无效');
   const aiDifficulty=body.aiDifficulty===undefined?'normal':body.aiDifficulty;if(typeof aiDifficulty!=='string'||!Object.hasOwn(AI_DIFFICULTIES,aiDifficulty))throw new APIError(400,'人机难度无效');
   const mapId=body.mapId??DEFAULT_MAP_ID,fogEnabled=body.fogEnabled??true;if(!getMapDefinition(mapId)||typeof fogEnabled!=='boolean')throw new APIError(400,'地图或迷雾设置无效');
   const visibility=body.visibility??'public',password=body.password??'';if(!['public','private'].includes(visibility)||typeof password!=='string'||password.length>64)throw new APIError(400,'房间公开方式或密码无效');const passwordSalt=password?randomHex(16):'',passwordHash=password?await passwordDigest(password,passwordSalt):'';
   if(rooms.size>=maxRooms)throw new APIError(503,'服务器房间已满');let id;do{id=randomHex(4).toUpperCase();}while(rooms.has(id));const room={id,roomName:nameOf(body.roomName??`${nameOf(body.name)}的房间`),visibility,passwordSalt,passwordHash,locked:false,maxPlayers,requestedCapacity:maxPlayers,aiCount,aiDifficulty,aiAllianceIds:[],mapId,deployment,victoryMode:roomVictory(mapId,body.victoryMode),fogEnabled,teamMode,sharedControl,opening:body.opening==='outpost'?'outpost':'standard',players:[],observers:[],hostId:null,status:'lobby',sim:null,tick:0,revision:0,commands:[],eventLog:[],snapshots:new Map(),lastActivity:Date.now()};const p=addPlayer(room,body.name);room.hostId=p.id;rooms.set(id,room);return json(res,201,stateFor(room,p,{includeToken:true}));
  }
  const match=url.pathname.match(/^\/api\/rts\/rooms\/([A-Za-z0-9]+)\/(join|reconnect|ready|start|command|state|leave|configure|team|spectate)$/);if(!match)throw new APIError(404,'接口不存在');const room=rooms.get(match[1].toUpperCase());if(!room)throw new APIError(404,'房间不存在');const action=match[2];
  if(action==='state'&&req.method!=='GET'||action!=='state'&&req.method!=='POST')throw new APIError(405,'请求方法错误');
  if(action==='join'||action==='spectate'){if(room.locked)throw new APIError(409,'房间已锁定');if(room.passwordHash&&(typeof body.password!=='string'||body.password.length>64||!tokenEqual(await passwordDigest(body.password,room.passwordSalt),room.passwordHash)))throw new APIError(403,'房间密码错误');}
  if((action==='join'||action==='spectate')&&(room.locked||rooms.get(room.id)!==room))throw new APIError(409,'房间已锁定或关闭');
  if(action==='join'){if(room.status!=='lobby')throw new APIError(409,'战斗已经开始，仅已有席位可重连');const p=addPlayer(room,body.name);return json(res,201,stateFor(room,p,{includeToken:true}));}
  if(action==='spectate'){const p=addObserver(room,body.name);return json(res,201,stateFor(room,p,{includeToken:true,...initialOptions(room,p,body)}));}
  const p=authenticate(room,body.token??url.searchParams.get('token'));
  if(action==='reconnect')return json(res,200,stateFor(room,p,{includeToken:true,...initialOptions(room,p,body)}));
  if(action==='state'){const after=Number(url.searchParams.get('after'));if(after===room.revision)return json(res,200,{ok:true,revision:room.revision});const perspective=p.observer?'observer':`player:${p.id}:${p.team}:${p.lastSequence}`;
   const compact=room.mapId==='four-continents'&&url.searchParams.get('grid')==='runs';
   const vision=compact&&!p.observer&&url.searchParams.get('vision')==='rows'
    ?streamOptions(room,p,after,Number(url.searchParams.get('known')??-1)):null;
   const format=vision?':rows:'+vision.base+':'+vision.offset:compact?':runs':'';
   return responses.send(req,res,200,()=>stateFor(room,p,{compact,vision}),{scope:room.id,key:`${room.id}:${room.revision}:${perspective}${format}`});}
  if(p.observer&&action!=='leave')throw new APIError(403,'观战席位仅可观看战局，不能发送指令或修改房间');
  if(action==='configure'){
   if(p.id!==room.hostId)throw new APIError(403,'仅房主可以修改房间设置');if(room.status!=='lobby')throw new APIError(409,'战斗开始后不能修改联盟设置');
   const teamMode=body.teamMode??room.teamMode,sharedControl=body.sharedControl===undefined?room.sharedControl:body.sharedControl;if(!['ffa','teams','custom'].includes(teamMode)||typeof sharedControl!=='boolean')throw new APIError(400,'联盟或共享控制设置无效');
   const aiCount=body.aiCount===undefined?room.aiCount:body.aiCount,aiDifficulty=body.aiDifficulty===undefined?room.aiDifficulty:body.aiDifficulty;
   if(!Number.isInteger(aiCount)||aiCount<0||aiCount+room.players.length>room.requestedCapacity)throw new APIError(400,'真人与人机总数不能超过房间席位（含断线保留席位）');
   if(typeof aiDifficulty!=='string'||!Object.hasOwn(AI_DIFFICULTIES,aiDifficulty))throw new APIError(400,'人机难度无效');
   const mapId=body.mapId??room.mapId,fogEnabled=body.fogEnabled??room.fogEnabled,locked=body.locked??room.locked;if(!getMapDefinition(mapId)||typeof fogEnabled!=='boolean'||typeof locked!=='boolean')throw new APIError(400,'地图、迷雾或锁定设置无效');const deployment=roomLayout(mapId,body.deployment??(mapId===room.mapId?room.deployment:'classic'));
   const victoryMode=roomVictory(mapId,body.victoryMode===undefined&&mapId===room.mapId?room.victoryMode:body.victoryMode);
   const capacity=Math.min(room.requestedCapacity,mapPlayerLimit(mapId,deployment));
   if(room.players.length+aiCount>capacity)throw new APIError(400,`当前地图最多支持 ${capacity} 方，请先减少席位`);
   room.maxPlayers=capacity;
   const rulesChanged=victoryMode!==room.victoryMode||mapId!==room.mapId||deployment!==room.deployment||fogEnabled!==room.fogEnabled,lockChanged=locked!==room.locked;room.mapId=mapId;room.deployment=deployment;room.victoryMode=victoryMode;room.fogEnabled=fogEnabled;room.locked=locked;if(rulesChanged)for(const player of room.players)player.ready=player.id===room.hostId;
   const modeChanged=teamMode!==room.teamMode,presetChanged=body.teamMode==='teams'&&orderedPlayers(room).some((player,i)=>player.allianceId!==i%2);
   const countChanged=aiCount!==room.aiCount;
   if(rulesChanged||lockChanged||modeChanged||presetChanged||countChanged||aiDifficulty!==room.aiDifficulty||sharedControl!==room.sharedControl){room.teamMode=teamMode;room.sharedControl=sharedControl;room.aiCount=aiCount;room.aiDifficulty=aiDifficulty;room.aiAllianceIds.length=Math.min(room.aiAllianceIds.length,aiCount);if(modeChanged||presetChanged||countChanged){if((modeChanged||presetChanged)&&teamMode==='teams')orderedPlayers(room).forEach((player,i)=>player.allianceId=i%2);syncLobbyAlliances(room);}for(const player of room.players)player.ready=player.id===room.hostId;bump(room);}return json(res,200,stateFor(room,p));
  }
  if(action==='team'){
   if(room.status!=='lobby'||room.teamMode==='ffa')throw new APIError(409,'只能在分队或自定义房间准备阶段更换联盟');const targetId=body.playerId===undefined?p.id:body.playerId,target=room.players.find(player=>player.id===targetId),aiIndex=typeof targetId==='string'&&/^ai:(0|[1-9]\d*)$/.test(targetId)?Number(targetId.slice(3)):-1,isAI=Number.isInteger(aiIndex)&&aiIndex>=0&&aiIndex<room.aiCount;if(!target&&!isAI)throw new APIError(404,'玩家不存在');if(target!==p&&p.id!==room.hostId)throw new APIError(403,'仅房主可以为其他玩家或电脑分队');if(!Number.isInteger(body.allianceId)||body.allianceId<0||body.allianceId>=32)throw new APIError(400,'联盟必须是 0—31 的整数');
   if((isAI?room.aiAllianceIds[aiIndex]:target.allianceId)!==body.allianceId){if(isAI)room.aiAllianceIds[aiIndex]=body.allianceId;else target.allianceId=body.allianceId;room.teamMode='custom';for(const player of room.players)player.ready=player.id===room.hostId;bump(room);}return json(res,200,stateFor(room,p));
  }
  if(action==='ready'){if(room.status!=='lobby'||typeof body.ready!=='boolean')throw new APIError(409,'无法更改准备状态');p.ready=body.ready;bump(room);return json(res,200,stateFor(room,p));}
  if(action==='start'){
   if(p.id!==room.hostId)throw new APIError(403,'仅房主可以开始');if(room.status!=='lobby')throw new APIError(409,'战斗已经开始');if(room.players.length+room.aiCount<2||room.players.some(p=>!p.ready||!p.connected))throw new APIError(409,'至少两名玩家，且所有真人玩家需要连接并准备');
   if(room.players.length+room.aiCount>mapPlayerLimit(room.mapId,room.deployment))throw new APIError(409,'参战席位超出地图上限');
   const players=orderedPlayers(room),playerCount=room.players.length+room.aiCount,aiTeams=Array.from({length:room.aiCount},(_,i)=>room.players.length+i),allianceIds=room.teamMode==='ffa'?Array.from({length:playerCount},(_,i)=>i):[...players.map(player=>player.allianceId),...room.aiAllianceIds];if(new Set(allianceIds).size<2)throw new APIError(409,'至少需要两支敌对联盟才能开始');room.players=players;room.players.forEach((player,i)=>{player.team=i;player.allianceId=allianceIds[i];});room.aiAllianceIds=allianceIds.slice(room.players.length);room.sim=new BaseBattle({playerCount,mapId:room.mapId,deployment:room.deployment,victoryMode:room.victoryMode,fogEnabled:room.fogEnabled,opening:room.opening,ai:room.aiCount>0,aiTeams,aiDifficulty:room.aiDifficulty,allianceIds,sharedControl:room.sharedControl});room.status='running';bump(room);return json(res,200,stateFor(room,p,initialOptions(room,p,body)));
  }
  if(action==='leave'){
   p.connected=false;p.expired=true;if(p.observer){room.observers=room.observers.filter(v=>v!==p);bump(room);return json(res,200,{ok:true});}if(room.sim){eliminate(room,p);}else{room.players=room.players.filter(v=>v!==p);if(room.hostId===p.id)room.hostId=room.players[0]?.id??null;syncLobbyAlliances(room);bump(room);}if(!room.players.some(v=>!v.expired)){rooms.delete(room.id);responses.clearScope(room.id);for(const item of room.commands)item.resolve({ok:false,reason:'房间已关闭',sequence:item.sequence});}return json(res,200,{ok:true});
  }
  if(action==='command'){
   if(room.status!=='running'||!room.sim||room.sim.result)throw new APIError(409,'对局尚未开始或已经结束');const sequence=body.sequence;if(!Number.isSafeInteger(sequence)||sequence<1)throw new APIError(400,'命令序号无效');if(p.acks.has(sequence))return json(res,200,p.acks.get(sequence));if(sequence<=p.lastSequence)throw new APIError(409,'命令序号已过期');
   const now=Date.now();p.rate=Math.min(30,p.rate+(now-p.rateAt)*.02);p.rateAt=now;if(p.rate<1)throw new APIError(429,'指令过于频繁');p.rate--;p.lastSequence=sequence;
   const ack=await new Promise(resolve=>room.commands.push({p,sequence,command:body.command,resolve}));return json(res,200,ack);
  }
 }
 function advance(){
  tick++;const now=Date.now();responses.prune(now);for(const room of rooms.values()){
   for(const p of [...room.observers]){if(now-p.lastSeen>reservationMs){room.observers=room.observers.filter(v=>v!==p);p.expired=true;bump(room);}else if(p.connected&&now-p.lastSeen>disconnectMs){p.connected=false;bump(room);}}
   for(const p of room.players){if(p.expired)continue;if(now-p.lastSeen>reservationMs){p.expired=true;p.connected=false;if(room.sim)eliminate(room,p);else{room.players=room.players.filter(v=>v!==p);if(room.hostId===p.id)room.hostId=room.players[0]?.id??null;syncLobbyAlliances(room);}bump(room);}else if(p.connected&&now-p.lastSeen>disconnectMs){p.connected=false;bump(room);}}
   if(!room.players.some(p=>!p.expired)){rooms.delete(room.id);responses.clearScope(room.id);for(const item of room.commands)item.resolve({ok:false,reason:'房间席位已过期',sequence:item.sequence});continue;}
   if(!room.sim||room.status!=='running')continue;
   const pending=room.commands.splice(0),commandEvents=[];for(const item of pending){let result;const eventStart=room.sim.events.length;try{result=item.p.expired?{ok:false,reason:'席位已离开'}:item.command?.type==='transfer'?transferResources(room.sim,item.p.team,item.command.payload?.toTeam,item.command.payload?.amount):executeCommand(room.sim,item.command,item.p.team);}catch{result={ok:false,reason:'命令参数无效'};}commandEvents.push(...room.sim.events.slice(eventStart));const {unit,...safe}=result;const ack={...safe,sequence:item.sequence,tick:room.tick+1,time:room.sim.time};if(unit)ack.unitId=unit.id;item.p.acks.set(item.sequence,ack);while(item.p.acks.size>128)item.p.acks.delete(item.p.acks.keys().next().value);item.resolve(ack);}
   if(!room.sim.result)room.sim.tick(tickMs/1000);room.tick++;for(const event of [...commandEvents,...room.sim.events])room.eventLog.push({tick:room.tick,event});room.eventLog=room.eventLog.filter(e=>e.tick>room.tick-60);if(room.sim.result)room.status='finished';bump(room);
  }
 }
 return{rooms,handle,advance,get tick(){return tick;},close(){for(const room of rooms.values())for(const item of room.commands)item.resolve({ok:false,reason:'服务器关闭',sequence:item.sequence});rooms.clear();}};
}
