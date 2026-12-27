import {allianceLabel,allianceColor} from './alliances.js';
import {AI_DIFFICULTIES} from './strategic-ai.js';
import {serializeBattle,deserializeBattle} from './serialization.js';
import {NetworkClient,normalizeServerOrigin} from './network-client.js';
import {MAPS,DEFAULT_MAP_ID,getMapDefinition,mapPlayerLimit} from './maps.js';
import {mapSummary} from './map-picker.js';
import {createSaveSlots} from './save-slots.js';
import {MAX_IMPORT_BYTES} from './checkpoint.js';
import {createDownloadURLs} from './download-urls.js';
import {isAndroidClient} from './mobile-platform.js';
import {createAndroidRoomHost} from './android-room-host.js';
import {saveAndroidFile} from './android-bridge.js';
const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const PREFIX='wanxiang.rts06.save.';
const difficultyOptions=()=>Object.entries(AI_DIFFICULTIES).map(([id,config])=>`<option value="${id}" ${id==='normal'?'selected':''}>${config.name}</option>`).join('');
export function createSessionPanel({getSim,getSave=async()=>serializeBattle(getSim(),{storage:true}),getSaveRecord=null,getSaveText=null,restore,onNetwork,onLeave,toast,desktop=null,enableLAN=null,android=isAndroidClient()}){
 const downloadURLs=createDownloadURLs({desktop:!!desktop});
 const androidHost=android&&typeof createAndroidRoomHost==='function'?createAndroidRoomHost():null;
 let pendingTeamChange=false,refreshSequence=0,preparingHost=false,wasJoined=false;
 let client=null,room=null,localTeam=0,lastError=0,lastSaveOnline=null,selectedServer='',connecting=false,pendingConnection=null,disposed=false;
 document.body.insertAdjacentHTML('beforeend',`<dialog id="session-dialog" class="command-dialog"><header><div><small>万象 · 指挥中心</small><h2 id="session-title">作战存档</h2></div><button id="session-close" aria-label="关闭对局与联机">关闭</button></header><div class="session-tabs"><button data-session-tab="saves" aria-pressed="true">作战存档</button><button data-session-tab="rooms" aria-pressed="false">联机大厅</button></div><div class="session-columns"><section data-session-section="saves"><h3>单机存档</h3><p id="save-context">完整保存基地建设、部队状态与作战进度。</p><div id="save-slots"></div><div class="orders"><button id="save-export">导出当前存档</button><button id="save-import">导入存档</button></div><input type="file" accept="application/json,.json" id="save-file" hidden><p id="save-feedback" role="status"></p></section><section data-session-section="rooms"><h3>多人对战 · 最多 32 席位</h3><p>${android?'同一 Wi-Fi 下可直接创建房间或搜索房主。真人和人机共用席位，由房主分队。':desktop?'创建本机房间，或输入房主的服务器地址与房间码加入。':'所有玩家从同一个游戏服务器地址打开网页。'}房主开始后，由服务器统一计算战斗。</p><div id="lobby-connect"><div class="room-browser"><div class="room-browser-head"><div><small>作战集结</small><h3>多人大厅</h3></div><button id="room-new" class="primary">创建房间</button><button id="room-refresh">刷新房间</button></div><p id="room-service-status" role="status"></p><div id="room-list"></div><div id="room-hosts"></div></div><label>指挥官<input id="player-name" maxlength="20" value="指挥官"></label><div id="room-create-options" hidden><div class="room-create-heading"><h3>创建房间</h3><button id="room-create-cancel">取消</button></div><div class="room-options"><label>房间名称<input id="room-name" maxlength="24" placeholder="指挥官的房间"></label><label>公开方式<select id="room-visibility"><option value="public">公开房间</option><option value="private">私人房间 · 邀请加入</option></select></label></div><label>房间密码（可选）<input id="room-password" type="password" maxlength="64" autocomplete="new-password" placeholder="留空即可直接加入"></label><div class="room-options"><label>席位上限<select id="room-capacity">${Array.from({length:31},(_,i)=>`<option value="${i+2}" ${i===30?'selected':''}>${i+2}</option>`).join('')}</select></label><label>人机数量<select id="room-ai"><option value="0">无电脑</option>${Array.from({length:31},(_,i)=>`<option value="${i+1}">${i+1} 名</option>`).join('')}</select></label></div><details class="room-create-more"><summary>初始地图与规则</summary><div class="room-options"><label>人机难度<select id="room-create-difficulty">${difficultyOptions()}</select></label><p class="base-caption">真人与人机共用席位；开房后仍可增减人机、调整队伍。</p></div><div class="room-options"><label>作战地图<select id="room-map">${MAPS.map(m=>`<option value="${m.id}" ${m.id===DEFAULT_MAP_ID?'selected':''}>${m.name} · ${m.subtitle}</option>`).join('')}<option value="four-continents:encounter">沧溟四洲 · 东桥快速遭遇（2 至 4 方）</option></select></label><label id="room-victory-row" hidden>胜利条件<select id="room-victory"><option value="hq">摧毁敌方总部</option><option value="straits">摧毁总部或控海</option></select><small>控海需连续守住 4 座桥头站和 1 座礁站 120 秒。</small></label><label>战场视野<select id="room-fog"><option value="on">战争迷雾</option><option value="off">无迷雾 · 全图可见</option></select></label></div><div class="room-options"><label>阵营规则<select id="room-team-mode"><option value="ffa">各自为战</option><option value="teams">两队预设 · 交替分队</option><option value="custom">自定义 · 逐席位分队</option></select></label><label><input type="checkbox" id="room-shared-control"> 允许盟友指挥我的部队</label></div><p class="base-caption">地图随实际参战人数扩展，房间内所有玩家使用相同视野规则。</p></details><button id="room-create" class="primary wide">确认创建 · 进入房间</button></div><div class="room-code-join"><label>房间码<input id="room-code" placeholder="输入房间码" maxlength="16"></label><label>加入密码<input id="room-join-password" type="password" maxlength="64" autocomplete="current-password" placeholder="有密码时填写"></label><div class="orders"><button id="room-join">加入房间</button><button id="room-spectate">观战</button><button id="room-reconnect">断线重连</button></div></div></div><div id="lobby-current" hidden><div class="room-code"><small>房间码</small><strong id="room-id"></strong><button id="room-copy">复制</button></div><p id="room-status"></p><p id="room-invite-info" class="base-caption"></p><div class="room-preparation"><aside class="room-rules"><div id="room-map-preview" aria-label="当前房间地图"></div><div class="room-team-controls" id="room-team-controls"><label>作战地图<select id="room-current-map">${MAPS.map(m=>`<option value="${m.id}">${m.name}</option>`).join('')}<option value="four-continents:encounter">沧溟四洲 · 东桥快速遭遇</option></select></label><label id="room-current-victory-row" hidden>胜利条件<select id="room-current-victory"><option value="hq">摧毁敌方总部</option><option value="straits">摧毁总部或控海</option></select><small>控海需连续守住 4 座桥头站和 1 座礁站 120 秒。</small></label><label>战场视野<select id="room-current-fog"><option value="on">战争迷雾</option><option value="off">全图可见</option></select></label><label><input type="checkbox" id="room-current-locked"> 锁定房间，停止加入</label><label>阵营规则<select id="room-current-mode"><option value="ffa">各自为战</option><option value="teams">两队预设 · 交替分队</option><option value="custom">自定义 · 逐席位分队</option></select></label><label><input type="checkbox" id="room-current-shared"> 共享部队指挥权（仅移动与作战指令）</label><p>相同队伍共享视野和胜负。房主可分配所有真人及电脑，成员可选择自己的队伍；开战后锁定。</p></div><div class="room-ai-controls" id="room-ai-controls"><div><strong>人机与空位</strong><small id="room-vacancies"></small></div><div class="room-ai-actions"><button id="room-add-ai" class="secondary">＋ 添加人机</button><button id="room-remove-ai" class="secondary">移除末位人机</button><label>人机难度<select id="room-current-difficulty">${difficultyOptions()}</select></label></div><p class="base-caption">空位留给真人加入。人机统一使用所选难度；同队可由真人和人机组成。</p></div></aside><div class="room-seat-panel"><div id="room-players" aria-label="参战者与所属队伍"></div><p id="room-team-summary" role="status"></p><div class="room-transfer" id="room-transfer" hidden><label>支援盟友<select id="room-transfer-to"></select></label><label>赠送资金<input id="room-transfer-amount" type="number" min="1" max="10000" step="1" value="500"></label><button id="room-transfer-send">发送资金</button><p>资金直接从你的余额转给盟友，每笔 1—10,000。</p></div><div class="orders room-match-actions"><button id="room-ready">准备</button><button id="room-start" class="primary">房主开始</button><button id="room-retry">重新连接</button><button id="room-leave">离开房间</button></div></div></div></div><p id="network-feedback" role="status"></p></section></div></dialog>`);
 const serverControls=!!desktop||android;
 if(serverControls){
  $('#lobby-connect').insertAdjacentHTML('beforebegin',`<details class="desktop-lan"><summary>高级连接 · 指定服务器</summary><label>服务器地址<input id="desktop-server-address" type="url" placeholder="${android?'例如 http://192.168.1.8:19727':'留空为本机，或 http://192.168.1.8:19727'}" spellcheck="false" autocomplete="off"></label><div class="orders"><button id="desktop-server-apply">使用此服务器</button><button id="desktop-server-local" >使用本机</button></div><p id="desktop-server-info" class="base-caption" role="status"></p><button id="desktop-enable-lan" class="wide secondary" ${android?'hidden':''}>开启局域网房主</button><p id="desktop-lan-info" class="base-caption" role="status">${android?'仅直接连接远端房主时使用。本机创建房间无需填写地址。':'本机房主开启后，将共享地址和房间码发给其他玩家。他们可在此处输入地址加入，也可以使用浏览器。'}</p></details>`);
  $('#desktop-server-apply').onclick=()=>{try{applyServer();message('服务器已选择，可创建房间或输入房间码加入。');}catch(error){message(error.message);}};
  $('#desktop-server-local').onclick=()=>{try{applyServer('');message('已选择本机服务器。');}catch(error){message(error.message);}};
  $('#desktop-enable-lan').onclick=async()=>{if(android)return;const button=$('#desktop-enable-lan'),info=$('#desktop-lan-info');button.disabled=true;try{const result=await enableLAN();info.textContent=[result.message,...result.urls??[]].join('\n');button.textContent='局域网入口已开启';button.dataset.enabled='true';}catch(error){info.textContent=error.message;button.disabled=false;}};
 }
 function requireRemoteServer(value){const origin=normalizeServerOrigin(value);if(!android||androidHost&&!origin||origin&&origin===androidHost?.origin)return origin;if(!origin||['localhost','127.0.0.1','0.0.0.0','[::1]','wanxiang.local','appassets.androidplatform.net'].includes(new URL(origin).hostname))throw new Error('请输入电脑房主或独立服务器的局域网地址；当前预览缺少 Android 本机房主组件，请在新版应用内建房，或填写远端房主地址');return origin;}
 function updateServerControls(){if(!serverControls)return;const origin=client?.baseUrl??selectedServer,locked=!!client?.roomId||connecting||preparingHost;for(const id of ['desktop-server-address','desktop-server-apply','desktop-server-local'])$('#'+id).disabled=locked;$('#desktop-server-info').textContent=(origin?`远端服务器：${origin}`:android?'本机／局域网 · 无需填写 IP':'本机服务器 · 仅本机或已开启的局域网入口')+(client?.roomId?' · 离开房间后可切换':'');const lan=$('#desktop-enable-lan');lan.disabled=android||!!origin||lan.dataset.enabled==='true';}
 function applyServer(value=$('#desktop-server-address')?.value??''){if(connecting)throw new Error('连接处理中，请稍后再切换服务器');if(client?.roomId)throw new Error('请先离开当前房间，再切换服务器');const origin=requireRemoteServer(value);client?.setServer(origin);selectedServer=origin;if(serverControls)$('#desktop-server-address').value=origin;updateServerControls();}
 async function connectUsing(fn,{reconnect=false,hosting=false}={}){if(disposed)throw new Error('联机界面已关闭');if(loading||connecting||preparingHost)throw new Error('连接处理中，请稍候');preparingHost=true;updateServerControls();pendingConnection=(async()=>{try{if(reconnect&&android)requireRemoteServer(getClient().savedSession()?.baseUrl??client?.baseUrl);if(hosting&&androidHost&&!$('#desktop-server-address').value.trim()){const result=await androidHost.start();selectedServer=result.origin;$('#desktop-server-address').value=result.origin;$('#desktop-lan-info').textContent='局域网房主已开启。其他设备可搜索本机；也可分享地址：'+result.urls.join('、');}if(hosting&&desktop&&enableLAN&&!$('#desktop-server-address').value.trim())await enableLAN();if(!hosting&&!reconnect&&androidHost&&!$('#desktop-server-address').value.trim())throw new Error('请先刷新并选择局域网房主，再输入房间码加入');if(disposed)throw new Error('联机界面已关闭');if(!reconnect&&serverControls)applyServer();connecting=true;updateServerControls();await backupBeforeOnline();if(disposed)throw new Error('联机界面已关闭');return await fn();}finally{preparingHost=false;}})();try{return await pendingConnection;}finally{pendingConnection=null;connecting=false;if(serverControls&&client?.roomId)$('#desktop-server-address').value=client.baseUrl;updateServerControls();}}

 const message=s=>{$('#network-feedback').textContent=s;};
 function getClient(){if(client)return client;const instance=new NetworkClient({baseUrl:selectedServer,streamVision:true,onState:data=>{if(client!==instance)return;room=data.room;localTeam=data.playerTeam;renderRoom();if($('#session-dialog').open&&lastSaveOnline!==!!client?.roomId)drawSaves();if(data.snapshot)onNetwork(deserializeBattle(data.snapshot,{poll:instance}),localTeam,room);},onError:error=>{if(client!==instance)return;message('连接中断：'+error.message+'；席位将暂时保留。');if(Date.now()-lastError>15000){toast('联机连接中断，正在重试');lastError=Date.now();}}});client=instance;return instance;}
 const run=fn=>async()=>{try{message('正在处理…');await fn();message('');}catch(e){message(e.message);}};
 function renderRoom(){
  // Keep the edited select in place while its request is in flight. Rebuilding
  // rows here would briefly restore the old option and lose keyboard focus.
  if(pendingTeamChange)return;
  if(client?.roomId)selectedServer=client.baseUrl;updateServerControls();const joined=!!client?.roomId&&!!room;if(joined!==wasJoined){const scroller=$('#session-dialog .session-columns');if(scroller)scroller.scrollTop=0;wasJoined=joined;}
  if(desktop&&$('#desktop-return'))$('#desktop-return').textContent=joined?'退房并返回大厅':'返回大厅';$('#lobby-connect').hidden=joined;$('#lobby-current').hidden=!joined;if(!joined)return;
  const me=room.players.find(p=>p.team===localTeam),observer=localTeam===null,host=me?.id===room.hostId,editable=room.status==='lobby',mode=room.teamMode??'ffa';
  const computers=room.aiPlayers??Array.from({length:room.aiCount??0},(_,i)=>({id:`ai:${i}`,name:`电脑 ${i+1}`,team:room.players.length+i,allianceId:mode==='teams'?(room.players.length+i)%2:room.players.length+i,ready:true,connected:true}));
  const participants=[...room.players.map(p=>({...p,ai:false})),...computers.map(p=>({...p,ai:true}))],groups=new Set(participants.map(p=>p.allianceId??p.team)).size;
  $('#room-current-victory-row').hidden=room.mapId!=='four-continents';
  $('#room-current-victory').value=room.victoryMode??'hq';
  $('#room-id').textContent=room.id;$('#room-invite-info').textContent=androidHost?.origin===selectedServer?'本机局域网房间 · 房主保持游戏在前台；朋友连接同一 Wi-Fi，刷新大厅后加入。':'分享房间码给同一大厅的朋友。';$('#room-current-map').value=room.deployment==='encounter'?'four-continents:encounter':room.mapId??DEFAULT_MAP_ID;$('#room-current-fog').value=room.fogEnabled===false?'off':'on';$('#room-current-locked').checked=room.locked===true;for(const id of ['room-current-map','room-current-victory','room-current-fog','room-current-locked'])$('#'+id).disabled=room.hostId!==room.players.find(p=>p.team===localTeam)?.id||room.status!=='lobby';$('#room-status').textContent=`${getMapDefinition(room.mapId)?.name??'澄江油田'} · ${room.fogEnabled===false?'全图可见':'战争迷雾'}${room.victoryMode==='straits'?' · 控海胜利开启':''} · ${mode==='ffa'?'各自为战':mode==='teams'?'两队预设':'自定义分队'} · ${groups} 支队伍 · ${room.players.length} 人 + ${room.aiCount} 电脑 / ${room.maxPlayers} 席位 · ${editable?'等待准备':room.status==='running'?'对局进行中':room.status==='finished'?'对局结束':room.status} · ${(room.observers??[]).length} / 8 观战${observer?' · 你正在只读观战':''}`;
  const preview=mapSummary(room.mapId,Math.max(2,participants.length),room.deployment);
  const surface=$('#room-map-preview'),previewKey=[room.mapId,room.deployment,participants.length,room.fogEnabled].join('/');
  if(surface.dataset.previewKey!==previewKey){
   surface.dataset.previewKey=previewKey;
   surface.innerHTML=preview.preview+`<h3>${esc(preview.definition.name)}${room.deployment==='encounter'?' · 东桥快速遭遇':''}</h3><small>${esc(preview.caption)} · ${room.fogEnabled===false?'全图可见':'战争迷雾'}</small>`;
  }
  const seatMarkup=p=>{const id=p.allianceId??p.team,canEdit=editable&&!pendingTeamChange&&mode!=='ffa'&&(host||!p.ai&&p.team===localTeam);return`<div class="room-participant ${p.ai?'is-ai':''}"><i style="--team:${allianceColor(id)}"></i><span>${esc(p.name)}${!p.ai&&p.team===localTeam?'（你）':''}${p.id===room.hostId?' · 房主':''}${p.ai?' · 人机':''}</span><select aria-label="${esc(p.name)}的队伍" data-player-team="${esc(p.id)}" ${canEdit?'':'disabled'}>${Array.from({length:32},(_,alliance)=>`<option value="${alliance}" ${alliance===id?'selected':''}>${allianceLabel(alliance)}</option>`).join('')}</select><small>${p.eliminated?'已淘汰':p.ai?AI_DIFFICULTIES[room.aiDifficulty??'normal'].name:!p.connected?'断线保留':p.ready?'已准备':'未准备'}</small></div>`;};
  const squads=[...new Set(participants.map(p=>p.allianceId??p.team))].sort((a,b)=>a-b);
  $('#room-players').innerHTML=squads.map(id=>`<section class="room-squad"><h3><i style="--team:${allianceColor(id)}"></i>${allianceLabel(id)}<small>${participants.filter(p=>(p.allianceId??p.team)===id).length} 席位</small></h3>${participants.filter(p=>(p.allianceId??p.team)===id).map(seatMarkup).join('')}</section>`).join('');

  const vacancies=room.maxPlayers-participants.length;$('#room-vacancies').textContent=`${room.players.length} 真人 · ${computers.length} 人机 · ${vacancies} 空位`;$('#room-add-ai').disabled=!host||!editable||pendingTeamChange||vacancies<=0;$('#room-remove-ai').disabled=!host||!editable||pendingTeamChange||computers.length===0;$('#room-current-difficulty').value=room.aiDifficulty??'normal';$('#room-current-difficulty').disabled=!host||!editable||pendingTeamChange;
  $('#room-current-mode').value=mode;$('#room-current-shared').checked=!!room.sharedControl;$('#room-current-mode').disabled=$('#room-current-shared').disabled=!host||!editable||pendingTeamChange;
  $('#room-team-summary').textContent=editable&&participants.length>=2&&groups<2?'至少保留两支敌对队伍，才能开始作战。':mode==='ffa'?'每个参战者独立作战。选择自定义分队可配置队伍 1—32。':editable?'队伍编号相同即为盟友；修改分队后，其他玩家需要重新准备。':'分队已锁定；同队共享视野与最终胜负。';
  const allies=participants.filter(p=>p.team!==localTeam&&mode!=='ffa'&&p.allianceId===me?.allianceId&&!p.eliminated);$('#room-transfer').hidden=!allies.length||room.status!=='running'||!!me?.eliminated||observer;
  const target=$('#room-transfer-to').value;$('#room-transfer-to').innerHTML=allies.map(p=>`<option value="${p.team}">${esc(p.name)} · ${allianceLabel(p.allianceId)}</option>`).join('');if(allies.some(p=>String(p.team)===target))$('#room-transfer-to').value=target;
  $('#room-ready').hidden=observer;$('#room-start').hidden=observer;$('#room-ready').textContent=me?.ready?'取消准备':'准备';$('#room-ready').disabled=!editable||pendingTeamChange;$('#room-start').disabled=!editable||pendingTeamChange||!host||participants.length<2||groups<2||room.players.some(p=>!p.ready||!p.connected);
 }
 async function refreshRooms(){
  const sequence=++refreshSequence;$('#room-service-status').textContent='正在查找房间…';
  try{
   if(androidHost&&!selectedServer){const hosts=await androidHost.discover();if(sequence!==refreshSequence)return;$('#room-hosts').innerHTML=hosts.map((h,i)=>`<button data-room-host="${i}">${esc(h.name??'局域网房主')} · ${esc(h.origin)}</button>`).join('');for(const b of document.querySelectorAll('[data-room-host]'))b.onclick=()=>{const h=hosts[Number(b.dataset.roomHost)];$('#desktop-server-address').value=h.origin;applyServer();refreshRooms();};if(!hosts.length){$('#room-service-status').textContent='未发现局域网房主。可直接创建房间，让朋友连接同一 Wi-Fi 后刷新。';$('#room-list').innerHTML='';return;}$('#room-service-status').textContent='已发现局域网房主，请选择后查看房间。';return;}
   const data=await getClient().listRooms();if(sequence!==refreshSequence||disposed)return;
   $('#room-list').innerHTML=data.rooms.length?data.rooms.map(r=>`<button class="room-browser-row" data-browse-room="${esc(r.id)}" ${r.locked||r.status!=='lobby'||r.playerCount>=r.maxPlayers?'disabled':''}><span><b>${esc(r.roomName)}</b><small>${esc(getMapDefinition(r.mapId)?.name)}${r.deployment==='encounter'?' · 东桥快速遭遇':''}${r.victoryMode==='straits'?' · 控海':''} · ${esc(r.hostName)}</small></span><span>${r.playerCount}/${r.maxPlayers}${r.aiCount?` · 人机 ${r.aiCount}`:''}</span><span>${r.locked?'已锁定':r.status!=='lobby'?'战斗中':r.passwordRequired?'需要密码':'加入 ›'}</span></button>`).join(''):'<p class="room-empty">暂无公开房间。创建一个房间，邀请朋友或添加人机。</p>';
   $('#room-service-status').textContent=selectedServer?'已连接所选大厅服务':'本机大厅 · 房主创建后可在同一 Wi-Fi 中联机';
   for(const b of document.querySelectorAll('[data-browse-room]'))b.onclick=()=>{$('#room-code').value=b.dataset.browseRoom;$('#room-service-status').textContent='已选择房间；如有密码请填写，然后点击加入。';};
  }catch(error){if(sequence===refreshSequence)$('#room-service-status').textContent='大厅服务暂不可用。局域网可创建本机房间；指定服务器请使用高级连接。';}
 }
 $('#room-new').onclick=()=>{$('#room-create-options').hidden=false;};$('#room-create-cancel').onclick=()=>{$('#room-create-options').hidden=true;};$('#room-refresh').onclick=refreshRooms;
 function roomMapChoice(id){
  const [mapId,deployment='classic']=$(id).value.split(':');
  const victory=$(id==='#room-map'?'#room-victory':'#room-current-victory');
  return mapId==='four-continents'?{mapId,deployment,victoryMode:victory.value==='straits'?'straits':'hq'}:{mapId,deployment};
 }
 $('#room-map').onchange=()=>{
  const capacity=$('#room-capacity'),{mapId,deployment}=roomMapChoice('#room-map'),limit=mapPlayerLimit(mapId,deployment);
  $('#room-victory-row').hidden=mapId!=='four-continents';
  if(mapId!=='four-continents')$('#room-victory').value='hq';
  for(const option of capacity.options)option.disabled=Number(option.value)>limit;
  if(Number(capacity.value)>limit){capacity.value=String(limit);capacity.onchange();message(`地图最多支持 ${limit} 方，席位上限已同步调整`);}
 };
 $('#room-capacity').onchange=()=>{const capacity=Number($('#room-capacity').value),previous=Number($('#room-ai').value);$('#room-ai').innerHTML=Array.from({length:capacity},(_,i)=>`<option value="${i}">${i?`${i} 名`:'无电脑'}</option>`).join('');$('#room-ai').value=String(Math.min(previous,capacity-1));};
 async function changeTeams(operation){if(pendingTeamChange)throw new Error('房间设置正在同步，请稍候');pendingTeamChange=true;for(const control of document.querySelectorAll('#lobby-current select, #room-current-shared, #room-add-ai, #room-remove-ai, #room-ready, #room-start'))control.disabled=true;try{return await operation();}finally{pendingTeamChange=false;renderRoom();}}
 const configureTeams=run(()=>{const settings={teamMode:$('#room-current-mode').value,sharedControl:$('#room-current-shared').checked};return changeTeams(()=>client.configure(settings));});
 $('#room-add-ai').onclick=run(()=>changeTeams(()=>client.configure({aiCount:room.aiCount+1})));
 $('#room-remove-ai').onclick=run(()=>changeTeams(()=>client.configure({aiCount:room.aiCount-1})));
 $('#room-current-difficulty').onchange=e=>{const aiDifficulty=e.target.value;run(()=>changeTeams(()=>client.configure({aiDifficulty})))();};
 $('#room-current-map').onchange=$('#room-current-victory').onchange=$('#room-current-fog').onchange=$('#room-current-locked').onchange=run(()=>changeTeams(()=>client.configure({...roomMapChoice('#room-current-map'),fogEnabled:$('#room-current-fog').value!=='off',locked:$('#room-current-locked').checked})));
 $('#room-current-mode').onchange=configureTeams;$('#room-current-shared').onchange=configureTeams;
 $('#room-players').onchange=e=>{const select=e.target.closest('[data-player-team]');if(select){const id=Number(select.value),playerId=select.dataset.playerTeam;run(()=>changeTeams(()=>client.setTeam(id,playerId)))();}};
 $('#room-transfer-send').onclick=run(async()=>{await client.transfer(Number($('#room-transfer-to').value),Number($('#room-transfer-amount').value));toast('盟友已收到资金支援');});
 $('#room-create').onclick=run(()=>{return connectUsing(()=>getClient().create({roomName:$('#room-name').value||undefined,visibility:$('#room-visibility').value||'public',password:$('#room-password').value,name:$('#player-name').value,maxPlayers:Number($('#room-capacity').value),aiCount:Number($('#room-ai').value),aiDifficulty:$('#room-create-difficulty').value,opening:$('#base-opening').value,...roomMapChoice('#room-map'),fogEnabled:$('#room-fog').value!=='off',teamMode:$('#room-team-mode').value,sharedControl:$('#room-shared-control').checked}),{hosting:true});});
 $('#room-spectate').onclick=run(()=>connectUsing(()=>getClient().spectate({name:$('#player-name').value,roomId:$('#room-code').value.trim().toUpperCase(),password:$('#room-join-password').value})));
 $('#room-join').onclick=run(()=>connectUsing(()=>getClient().join({name:$('#player-name').value,roomId:$('#room-code').value.trim().toUpperCase(),password:$('#room-join-password').value})));
 $('#room-reconnect').onclick=run(()=>connectUsing(()=>getClient().reconnect(),{reconnect:true}));$('#room-ready').onclick=run(()=>client.ready(!room.players.find(p=>p.team===localTeam)?.ready));$('#room-start').onclick=run(async()=>{await client.start();$('#session-dialog').close();});
 async function leaveRoom({reset=true}={}){const leaving=client;client=null;room=null;let error;try{await leaving?.leave();}catch(e){error=e;}finally{renderRoom();drawSaves();if(reset)await onLeave();}if(error)toast('已离开本地席位；服务器连接不可用，远端席位会在保留时间结束后移除。');return{ok:true,serverConfirmed:!error};}
 $('#room-retry').onclick=run(()=>connectUsing(()=>getClient().reconnect(),{reconnect:true}));$('#room-leave').onclick=run(()=>leaveRoom());$('#room-copy').onclick=run(async()=>{await navigator.clipboard.writeText(room.id);toast('房间码已复制');});
 async function backupBeforeOnline(){if(!client?.roomId&&getSim()&&!await save('auto',true))throw new Error('单机备份失败，原对局已保留，请先导出或保存后重试。');}
 function readSlot(id){try{
  const record=JSON.parse(localStorage.getItem(PREFIX+id)??'null');if(!record)return null;
  // A partially restored/edited storage record must not make every save slot
  // inaccessible. Full battle validation remains in the explicit load path.
  if(!Number.isFinite(record.savedAt)||!Number.isFinite(new Date(record.savedAt).getTime())||!record.snapshot?.state||!Number.isFinite(record.snapshot.state.time)||record.snapshot.state.time<0)return{invalid:true};
  return record;
 }catch{return{invalid:true};}}
 const ids=[0,1,2,'auto'];
 let slots,saveRefresh=0,loading=false;
 try{if(globalThis.indexedDB)slots=createSaveSlots(globalThis.indexedDB);}catch{/* Private storage may be disabled. */}
 function drawSaves(){
  const joined=!!client?.roomId,hasLocal=!!getSim(),revision=++saveRefresh;
  $('#save-context').textContent=joined?'联机战局由房主服务器管理；离开房间后可读取单机存档。':hasLocal?'完整保存基地建设、部队状态与作战进度。':'读取已有战局，或导入导出的作战存档。开始单机对局后可以保存新的进度。';
  lastSaveOnline=joined;
  $('#save-export').disabled=joined||!hasLocal;$('#save-import').disabled=joined||loading;
  const render=headers=>{
   if(disposed||revision!==saveRefresh)return;
   $('#save-slots').innerHTML=ids.map((id,i)=>{
    const record=headers[i]??readSlot(id),summary=record?.snapshot?.state??record;
    const label=record?.invalid?'存档损坏 · 可覆盖保存':record?`${new Date(record.savedAt).toLocaleString()} · ${Math.floor(summary.time/60)} 分 · ${getMapDefinition(summary.mapId)?.name??'澄江油田'} · ${summary.fogEnabled===false?'全图可见':'战争迷雾'}`:'空存档';
    return `<div class="save-slot"><span><b>${id==='auto'?'自动存档':`存档 ${id+1}`}</b><small>${esc(label)}</small></span>${id!=='auto'?`<button data-save="${id}" ${joined||!hasLocal||loading?'disabled':''}>保存</button>`:''}<button data-load="${id}" ${!record||record.invalid||joined||loading?'disabled':''}>读取</button></div>`;
   }).join('');
   for(const b of document.querySelectorAll('[data-save]'))b.onclick=()=>save(b.dataset.save);
   for(const b of document.querySelectorAll('[data-load]'))b.onclick=()=>load(b.dataset.load);
  };
  if(!slots){render([]);return;}
  $('#save-slots').textContent='正在读取存档目录…';
  slots.headers(ids).then(render).catch(error=>{
   if(!disposed&&revision===saveRefresh){$('#save-feedback').textContent='存档库暂时不可用，仅显示旧存档。'+error.message;render([]);}
  });
 }
 async function save(id='auto',quiet=false){
  if(client?.roomId||!getSim()||loading)return false;
  try{
   const savedAt=Date.now(),state=getSim(),payload=getSaveRecord?await getSaveRecord(savedAt):JSON.stringify({savedAt,snapshot:await getSave()});
   const record=typeof payload==='string'?payload:payload?.record;
   if(typeof record!=='string'||!record.length)throw new Error('无效存档记录');
   if(slots){
    const header=payload.header??{savedAt,time:state.time,mapId:state.mapId??DEFAULT_MAP_ID,fogEnabled:state.fogEnabled};
    await slots.write(id,header,record);
   }else localStorage.setItem(PREFIX+id,record);
   if(!quiet)$('#save-feedback').textContent='存档已保存。';
   if(!quiet||$('#session-dialog').open)drawSaves();
   return true;
  }catch(e){
   const reason=e.name==='QuotaExceededError'?'存储空间不足，请导出存档或腾出空间。':e.message;
   $('#save-feedback').textContent='保存失败：'+reason;
   if(quiet&&!disposed)toast('自动备份失败，旧存档已保留。'+reason);
   return false;
  }
 }
 async function restoreRecord(read,fromFile){
  if(loading||client?.roomId||connecting||preparingHost)return;
  loading=true;drawSaves();
  $('#save-feedback').textContent='正在校验并恢复战局…';
  try{
   const record=await read();
   if(!record)throw new Error('存档不存在');
   if(disposed||client?.roomId||connecting||preparingHost)return;
   // Pass large JSON to the authority once. Only the accepted, filtered
   // presentation snapshot returns to the main thread.
   await restore(null,record);
   $('#save-feedback').textContent='';$('#session-dialog').close();
   toast(fromFile?'存档已导入':'存档已恢复，点击继续战斗');
  }catch(error){$('#save-feedback').textContent=(fromFile?'导入失败：':'读取失败：')+error.message;}
  finally{loading=false;if(!disposed&&$('#session-dialog').open)drawSaves();}
 }
 function load(id){
  return restoreRecord(async()=>{
   if(slots){
    try{const body=await slots.read(id);if(body)return body;}
    catch(error){if(!localStorage.getItem(PREFIX+id))throw error;toast('存档库读取失败，正在恢复本机的旧版备份');}
   }
   return localStorage.getItem(PREFIX+id);
  },false);
 }
 $('#save-export').onclick=async()=>{if(client?.roomId||!getSim())return;const button=$('#save-export');button.disabled=true;try{const blob=new Blob([getSaveText?await getSaveText():JSON.stringify(await getSave())],{type:'application/json'});if(android){if(!await saveAndroidFile(blob,'万象-军团-v0.32-存档.json'))throw new Error('无法打开 Android 保存窗口，请在万象军团应用内导出存档');$('#save-feedback').textContent='请选择存档保存位置';toast('请选择存档保存位置');}else{const url=downloadURLs.create(blob),a=document.createElement('a');a.href=url;a.download='万象-基地战07-存档.json';a.click();}}catch(e){$('#save-feedback').textContent=e.message;}finally{button.disabled=!!client?.roomId||!getSim();}};
 $('#save-import').onclick=()=>{if(!client?.roomId)$('#save-file').click();};
 $('#save-file').onchange=async e=>{
  const f=e.target.files[0];if(!f||client?.roomId)return;
  try{await restoreRecord(()=>{
   if(f.size>MAX_IMPORT_BYTES)throw new Error('存档文件超过 160 MB');
   return f.text();
  },true);}finally{e.target.value='';}
 };
 function focusSection(section='saves'){const focus=section==='rooms'?'rooms':'saves';$('#session-dialog').dataset.section=focus;$('#session-title').textContent=focus==='rooms'?'联机大厅':'作战存档';for(const node of document.querySelectorAll('[data-session-section]'))node.hidden=node.dataset.sessionSection!==focus;for(const button of document.querySelectorAll('[data-session-tab]'))button.setAttribute('aria-pressed',button.dataset.sessionTab===focus);}
 for(const button of document.querySelectorAll('[data-session-tab]'))button.onclick=()=>{drawSaves();renderRoom();focusSection(button.dataset.sessionTab);};
 $('#session-close').onclick=()=>$('#session-dialog').close();
 return{async settleConnection(){await pendingConnection?.catch(()=>{});},open(section='saves'){drawSaves();renderRoom();focusSection(section);if(!$('#session-dialog').open)$('#session-dialog').showModal();if(section==='rooms'&&!client?.roomId&&typeof NetworkClient.prototype.listRooms==='function')refreshRooms();},save,leave:leaveRoom,dispose(){disposed=true;refreshSequence++;androidHost?.dispose();const old=client;client=null;room=null;old?.disconnect();if(pendingConnection&&old)pendingConnection.finally(()=>old.leave()).catch(()=>{});downloadURLs.dispose();$('#session-dialog').close();},get online(){return !!client?.roomId;},get playing(){return !!room&&room.status!=='lobby';},get room(){return room;},command:(type,payload)=>client.command(type,payload)};
}
