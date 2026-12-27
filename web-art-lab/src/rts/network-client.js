// Fetch polling is intentionally used: it works through a Vite proxy and needs no
// transport dependency, while all simulation and command validation stay on server.
export function normalizeServerOrigin(value='') {
 if(typeof value!=='string')throw new Error('服务器地址必须是 http:// 或 https:// 开头的地址');
 const input=value.trim();if(!input)return '';
 let url;try{url=new URL(input);}catch{throw new Error('请输入完整服务器地址，例如 http://192.168.1.8:19727');}
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.pathname!=='/'||url.search||url.hash||!/^https?:\/\/[^/?#\\\s]+\/?$/i.test(input))throw new Error('服务器地址只能包含协议、主机和端口，不能包含账号、路径或参数');
 return url.origin;
}
export class NetworkClient {
 constructor({baseUrl='',streamVision=false,onState=()=>{},onError=()=>{},pollMs=200,storage=globalThis.localStorage,fetchImpl=globalThis.fetch,requestTimeoutMs=10000}={}){this.streamVision=streamVision;this.visionAck=null;this.baseUrl=normalizeServerOrigin(baseUrl);this.onState=onState;this.onError=onError;this.pollMs=pollMs;this.storage=storage;this.fetchImpl=fetchImpl.bind(globalThis);this.requestTimeoutMs=requestTimeoutMs;this.roomId=null;this.token=null;this.playerTeam=null;this.observer=false;this.sequence=0;this.running=false;this.timer=null;this.lastRevision=-1;}
 setServer(baseUrl){if(this.roomId)throw new Error('请先离开当前房间，再切换服务器');this.baseUrl=normalizeServerOrigin(baseUrl);this.disconnect();this.lastRevision=-1;}
 async request(path,body,baseUrl=this.baseUrl){baseUrl=normalizeServerOrigin(baseUrl);const res=await this.fetchImpl(`${baseUrl}/api/rts${path}`,{method:body===undefined?'GET':'POST',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(this.requestTimeoutMs),headers:body===undefined?{}:{'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});const data=await res.json();if(!res.ok||data.ok===false){const error=new Error(data.reason??`HTTP ${res.status}`);error.status=res.status;error.data=data;throw error;}return data;}
 credentials(extra={}){return{roomId:this.roomId,token:this.token,...extra};}
 remember(){try{this.storage?.setItem('wanxiang.rts.session',JSON.stringify({roomId:this.roomId,token:this.token,baseUrl:this.baseUrl,sequence:this.sequence,observer:this.observer}));}catch{}}
 savedSession(){try{return JSON.parse(this.storage?.getItem('wanxiang.rts.session')??'null');}catch{return null;}}
 formats(){return this.streamVision?{grid:'runs',vision:'rows'}:{};}
 receive(data){
  if(data.observer!==undefined)this.observer=data.observer;
  if(data.room)this.room=data.room;
  if(data.playerTeam!==undefined)this.playerTeam=data.playerTeam;
  if(data.snapshot||data.room){
   // Delivery includes validation and installation by the live renderer.
   // Never acknowledge a packet that failed to install.
   this.onState({...data,room:this.room,playerTeam:this.playerTeam,observer:this.observer});
   this.lastRevision=data.revision??this.lastRevision;
   const frame=data.snapshot?.state?.visionRows;
   this.visionAck=frame&&frame.revision===this.lastRevision?frame.count:null;
  }
  return data;
 }
 async attach(data){this.lastRevision=-1;this.visionAck=null;this.roomId=data.room.id;this.token=data.token??this.token;this.playerTeam=data.playerTeam;this.observer=data.observer===true;this.sequence=data.nextSequence??this.sequence;this.remember();this.receive(data);this.beginPolling();return data;}
 async create({roomName,visibility='public',password='',name='指挥官',maxPlayers,opening='standard',aiCount=0,aiDifficulty='normal',mapId,deployment,victoryMode,fogEnabled=true,teamMode='ffa',sharedControl=false}={}){return this.attach(await this.request('/rooms',{roomName,visibility,password,name,maxPlayers,opening,aiCount,aiDifficulty,mapId,deployment,victoryMode,fogEnabled,teamMode,sharedControl}));}
 async listRooms(){return this.request('/rooms');}
 async join({roomId,name='指挥官',password=''}={}){return this.attach(await this.request(`/rooms/${encodeURIComponent(roomId)}/join`,{name,password}));}
 async spectate({roomId,name='观战者',password=''}={}){return this.attach(await this.request(`/rooms/${encodeURIComponent(roomId)}/spectate`,{name,password,...this.formats()}));}
 async reconnect(session=this.savedSession()){if(!session?.roomId||!session.token)throw new Error('没有可恢复的联机席位');const baseUrl=normalizeServerOrigin(session.baseUrl??this.baseUrl);if(this.roomId&&(baseUrl!==this.baseUrl||session.roomId!==this.roomId||session.token!==this.token))throw new Error('请先离开当前房间，再切换服务器或席位');const data=await this.request(`/rooms/${encodeURIComponent(session.roomId)}/reconnect`,{token:session.token,...this.formats()},baseUrl);this.baseUrl=baseUrl;this.token=session.token;this.sequence=session.sequence??this.sequence;return this.attach(data);}
 async configure(options={}){return this.receive(await this.request(`/rooms/${encodeURIComponent(this.roomId)}/configure`,this.credentials(options)));}
 async setTeam(allianceId,playerId){return this.receive(await this.request(`/rooms/${encodeURIComponent(this.roomId)}/team`,this.credentials({allianceId,playerId})));}
 async transfer(toTeam,amount){return this.command('transfer',{toTeam,amount});}
 async ready(ready=true){return this.receive(await this.request(`/rooms/${encodeURIComponent(this.roomId)}/ready`,this.credentials({ready})));}
 async start(){return this.receive(await this.request(`/rooms/${encodeURIComponent(this.roomId)}/start`,this.credentials(this.formats())));}
 async command(type,payload={}){const sequence=++this.sequence;this.remember();return this.request(`/rooms/${encodeURIComponent(this.roomId)}/command`,this.credentials({sequence,command:{type,payload}}));}
 beginPolling(){this.running=true;clearTimeout(this.timer);this.timer=setTimeout(()=>this.poll(),this.pollMs);}
 async poll(){
  if(!this.running)return;
  const roomId=this.roomId,token=this.token,after=this.lastRevision;
  const compact=this.room?.mapId==='four-continents';
  const vision=compact&&this.streamVision&&!this.observer?'&vision=rows&known='+(this.visionAck??-1):'';
  try{
   const data=await this.request(`/rooms/${encodeURIComponent(roomId)}/state?token=${encodeURIComponent(token)}&after=${after}${compact?'&grid=runs':''}${vision}`);
   if(!this.running||this.roomId!==roomId||this.token!==token)return;
   if(this.lastRevision===after||data.revision>this.lastRevision)this.receive(data);
  }catch(error){
   if(!this.running||this.roomId!==roomId||this.token!==token)return;
   if(vision){this.lastRevision=-1;this.visionAck=null;}
   this.onError(error);
   if(error.status===401||error.status===404||error.status===410){this.running=false;return;}
  }
  if(this.running)this.timer=setTimeout(()=>this.poll(),this.pollMs);
 }
 async leave(){this.running=false;clearTimeout(this.timer);try{if(this.roomId&&this.token)await this.request(`/rooms/${encodeURIComponent(this.roomId)}/leave`,this.credentials());}finally{this.roomId=null;this.token=null;this.playerTeam=null;this.observer=false;this.room=null;this.sequence=0;this.lastRevision=-1;try{this.storage?.removeItem('wanxiang.rts.session');}catch{}}}
 disconnect(){this.running=false;this.lastRevision=-1;this.visionAck=null;clearTimeout(this.timer);}
}
