import {allianceLabel,allianceColor,resizeDeploymentAlliances,buildDeploymentAllianceIds} from './alliances.js';
import {CAMPAIGNS} from './campaign.js';
import {isAndroidClient} from './mobile-platform.js';
import './command-lobby.css';
import {hudIcon} from './hud-icons.js';
import {DEFAULT_MAP_ID,mapPlayerLimit} from './maps.js';
import {createMapPicker} from './map-picker.js';

const mark='<svg viewBox="0 0 44 44" aria-hidden="true"><path d="m22 2 5 13 13 7-13 7-5 13-5-13L4 22l13-7z"/><path d="m22 11 6 11-6 11-6-11z"/></svg>';
export function createCommandLobby({onRoute,onStart,onResume,onHero,onQuit,onPrepare=()=>{},canResume=()=>false,getCampaign=()=>null,native=false,heroAvailable=true,toast=()=>{},android=isAndroidClient(),yieldFrame=()=>new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)))}){
 document.body.insertAdjacentHTML('beforeend',`<section id="command-lobby" aria-label="万象军团大厅" hidden>
 <header class="lobby-masthead"><div class="lobby-brand">${mark}<div>万象军团<small>JADE LEGION</small></div></div><div class="commander-id"><i></i> 本地指挥官<button data-lobby-route="settings" aria-label="打开军团设置">设置</button></div></header>
 <div class="lobby-scene-title"><span class="lobby-kicker">JADE LEGION / COMMAND BASE</span><h2>军团指挥基地</h2><p>集结 · 扩张 · 制胜</p></div>
 <div class="lobby-copy"><span class="lobby-kicker">前线指挥部</span><h1>集结，准备出击</h1><p class="lobby-tagline">从这里，指挥你的部队，迈向下一个战场。</p>
 <div class="lobby-entry-actions"><button id="lobby-start" class="lobby-primary">${hudIcon("tank")}<span>自定义对战<small>本地或联机 · 自由配置</small></span></button><button id="lobby-campaign" class="lobby-online">${hudIcon("flag")}<span>战役任务<small>目标关卡 · 指挥推进</small></span></button></div>
 <div class="lobby-auxiliary"><button id="lobby-practice">${hudIcon("build")}<span>训练场<small>无电脑 · 练习建造与生产</small></span></button></div><button id="lobby-hero" class="lobby-legacy" ${heroAvailable?'':'hidden'}>其他模式 · 经典冒险 ↗</button>
 </div><div class="lobby-recent"><span class="lobby-kicker">作战进度</span><button id="lobby-resume" class="lobby-resume" hidden>继续当前战局 →</button><button data-lobby-route="saves" class="lobby-records-link">查看作战存档 →</button></div><div class="lobby-art-note">大厅场景插画 · 战场实时 3D</div>
 <nav class="lobby-navigation" aria-label="大厅导航"><button data-lobby-route="lobby" aria-current="page">${hudIcon("home")}大厅</button><button data-lobby-route="gallery">${hudIcon("tank")}军备图鉴</button><button data-lobby-route="arsenal">${hudIcon("build")}基地科技</button><button data-lobby-route="saves">${hudIcon("map")}作战记录</button><button id="lobby-quit" ${native?'':'hidden'}>退出</button></nav>
 </section><dialog id="custom-battle-dialog" class="command-dialog mode-choice-dialog" aria-labelledby="custom-battle-title"><header><h2 id="custom-battle-title">自定义对战</h2><button id="custom-battle-close">关闭</button></header><div class="mode-choice-body"><p>选择对战方式。地图、部队与作战规则共用，真人与人机可自由分队。</p><div class="battle-route-cards"><button id="custom-local">${hudIcon("tank")}<b>本地对战</b><span>无需联网，与电脑交战</span></button><button id="custom-create">${hudIcon("flag")}<b>创建联机房间</b><span>配置真人、人机与队伍</span></button><button id="custom-join">${hudIcon("map")}<b>加入联机房间</b><span>选择公开房间或输入房间码</span></button></div></div></dialog>
 <dialog id="campaign-dialog" class="command-dialog mode-choice-dialog" aria-labelledby="campaign-title"><header><h2 id="campaign-title">战役任务</h2><button id="campaign-close">关闭</button></header><div class="mode-choice-body"><p>任务使用固定战场、目标与增援规则。选择任务后查看部署说明，再进入战场。</p><div class="campaign-route-cards">${CAMPAIGNS.map((c,i)=>`<button id="campaign-select-${c.id}"><small>0${i+1} · ${c.subtitle}</small><h3>${c.name}</h3><p>${c.description}</p><ul>${c.objectives.map(t=>`<li>${t}</li>`).join('')}</ul><span id="campaign-status-${c.id}">待挑战 · 查看任务部署 →</span></button>`).join('')}</div><button id="campaign-resume" class="secondary" hidden>继续当前战局 →</button></div></dialog>
 <dialog id="deployment-dialog" class="command-dialog deployment-dialog" aria-labelledby="deployment-title"><header><div><small>万象军团 · 作战部署</small><h2 id="deployment-title">选择战场</h2></div><button id="deployment-cancel">取消</button></header><div class="deployment-body"><div class="deployment-mode" hidden><label>作战类型<select id="deployment-mode"><option value="skirmish">遭遇战 · 自由对抗</option>${CAMPAIGNS.map(c=>`<option value="${c.id}">任务 · ${c.name}</option>`).join('')}</select></label><div id="deployment-mission-info" hidden></div></div><section class="deployment-maps"><div class="deployment-section-heading"><span>战区图册</span><small>预览与实际战场布局一致</small></div><div id="deployment-maps" class="deployment-map-grid" role="radiogroup" aria-label="选择战场地图"></div></section><aside class="deployment-options"><div id="deployment-map-detail" class="deployment-map-detail"></div><div id="deployment-layout-row" hidden><label class="deployment-opponents-label">战场布局<select id="deployment-layout"><option value="classic">四洲战略 · 2 至 16 方</option><option value="encounter">东桥快速遭遇 · 2 至 4 方</option></select></label><label class="deployment-opponents-label" id="deployment-victory-row">胜利条件<select id="deployment-victory"><option value="hq">摧毁敌方总部</option><option value="straits">摧毁总部或控制海峡</option></select></label><p id="deployment-victory-hint" hidden>同盟控制 4 座桥头站和 1 座礁站，持续 120 秒获胜。争夺中的站点不计数，失去优势后重新计时。</p><p id="deployment-bank-hint" hidden></p></div><label class="deployment-opponents-label">电脑参战者<select id="deployment-opponents"><option value="0">无电脑 · 建设练习</option>${Array.from({length:31},(_,i)=>`<option value="${i+1}">${i+1} 名电脑 · ${i+2} 席位</option>`).join('')}</select></label><label class="deployment-opponents-label">电脑难度<select id="deployment-difficulty"><option value="easy">休闲 · 较慢发展</option><option value="normal" selected>标准 · 侦察与反制</option><option value="hard">强敌 · 积极扩张与协同</option></select></label><label class="deployment-opponents-label">交战关系<select id="deployment-teams"><option value="ffa">各自为战</option><option value="teams">两队预设 · 交替分队</option><option value="custom">自定义 · 逐席位分队</option></select></label><details id="deployment-alliance-config" class="deployment-team-config" open><summary>参战阵营 <small id="deployment-team-summary"></small></summary><p>相同队伍共享视野、互不攻击，并共同获胜。</p><div id="deployment-team-seats" class="deployment-team-seats"></div><p id="deployment-team-warning" role="status"></p></details><label class="deployment-fog"><input type="checkbox" id="deployment-fog" checked><span><b>战争迷雾</b><small id="deployment-fog-description">侦察探索地图，敌军只在视野内可见</small></span><i aria-hidden="true"></i></label><div class="deployment-legend"><span><i class="map-legend-home"></i>出生基地</span><span><i class="map-legend-oil"></i>油井资源</span><span><i class="map-legend-bridge"></i>通行桥梁</span></div><p class="deployment-tip">占领资源点，建立生产线，选择陆路突破或海空包抄。</p></aside></div><footer class="deployment-footer"><p id="deployment-existing" hidden>新对局会替换当前战局。旧进度先备份到自动存档，需长期保留时请保存到手动档位。</p><button id="deployment-confirm" class="lobby-primary">部署军团 · 进入战场 <span aria-hidden="true">›</span></button><p id="deployment-feedback" role="status"></p></footer></dialog>`);
 const $=id=>document.getElementById(id),root=$('command-lobby'),dialog=$('deployment-dialog');let picker=null,busy=false,deploying=false,plannedPractice=false,plannedAlliances=[0,1];
 async function run(action){if(busy)return;busy=true;root.setAttribute('aria-busy','true');try{await action();}catch(error){toast(error.message);$('deployment-feedback').textContent=error.message;}finally{busy=false;root.removeAttribute('aria-busy');}}
 root.querySelectorAll('[data-lobby-route]').forEach(button=>button.onclick=()=>run(()=>onRoute(button.dataset.lobbyRoute)));
 function deploy(practice,campaignId='skirmish'){
  picker??=createMapPicker({container:$('deployment-maps'),detail:$('deployment-map-detail'),onChange:limitSeats});
  plannedPractice=practice;$('deployment-victory').value='hq';picker.select(DEFAULT_MAP_ID);$('deployment-title').textContent=practice?'训练场 · 建设练习':campaignId==='skirmish'?'本地对战 · 作战部署':'战役任务 · 作战部署';$('deployment-opponents').value=practice?'0':'1';$('deployment-opponents').disabled=practice;$('deployment-existing').hidden=!canResume();$('deployment-feedback').textContent='';picker.setPlayerCount(2);$('deployment-mode').value=campaignId;$('deployment-mode').disabled=practice;updateMission();dialog.showModal();}
 function updateMission(){const mission=CAMPAIGNS.find(c=>c.id===$('deployment-mode').value);$('deployment-mission-info').hidden=!mission;$('deployment-mode').parentElement.hidden=true;$('deployment-mode').parentElement.parentElement.hidden=!mission;$('deployment-opponents').disabled=plannedPractice||!!mission;$('deployment-teams').disabled=plannedPractice||!!mission;$('deployment-difficulty').disabled=!!mission;$('deployment-fog').disabled=!!mission;if(mission){$('deployment-opponents').value='1';$('deployment-teams').value='ffa';$('deployment-difficulty').value=mission.difficulty;picker.setPlayerCount(2);picker.select(mission.mapId);$('deployment-fog').checked=true;$('deployment-mission-info').innerHTML=`<b>${mission.subtitle}</b><p>${mission.description}</p><ol>${mission.objectives.map(t=>`<li>${t}</li>`).join('')}</ol>`;}for(const button of $('deployment-maps').querySelectorAll('button'))button.disabled=!!mission;updateTeams();}
 function limitSeats(id){
  const select=$('deployment-opponents'),layout=$('deployment-layout');
  if(dialog.open)onPrepare(id);
  $('deployment-layout-row').hidden=id!=='four-continents';
  if(id!=='four-continents'){layout.value='classic';$('deployment-victory').value='hq';}
  const limit=mapPlayerLimit(id,layout.value);
  for(const option of select.options)option.disabled=Number(option.value)>=limit;
  const adjusted=Number(select.value)>=limit;
  if(adjusted)select.value=String(limit-1);
  updateTeams();
  picker.setPlayerCount(Math.max(2,Number(select.value)+1),layout.value);
  $('deployment-feedback').textContent=adjusted?`地图最多支持 ${limit} 方，已调整为 ${limit-1} 名电脑参战者。`:'';
 }
 function updateTeams(){
  const count=Number($('deployment-opponents').value),mode=$('deployment-teams').value,locked=plannedPractice||CAMPAIGNS.some(c=>c.id===$('deployment-mode').value);$('deployment-alliance-config').hidden=locked||count===0;
  plannedAlliances=locked?[0,1]:mode==='custom'?resizeDeploymentAlliances(plannedAlliances,count):buildDeploymentAllianceIds(count,mode);
  const victory=$('deployment-victory'),banks=$('deployment-bank-hint');
  $('deployment-victory-row').hidden=locked||!count;
  if(locked||!count)victory.value='hq';
  $('deployment-victory-hint').hidden=victory.value!=='straits';
  banks.hidden=locked||count<2||$('deployment-layout').value!=='encounter';
  if(!banks.hidden)banks.textContent=plannedAlliances[0]!==plannedAlliances[2]?'1 号和 3 号在同岸且互为敌军。选择两队预设可隔桥对抗。':
    count===3&&plannedAlliances[1]!==plannedAlliances[3]?'2 号和 4 号在同岸且互为敌军。':'同岸为盟友，双方隔东桥对抗。';
  $('deployment-team-summary').textContent=`${count+1} 席位 · ${new Set(plannedAlliances).size} 支队伍`;
  $('deployment-team-seats').innerHTML=Array.from({length:count+1},(_,i)=>`<label class="deployment-team-seat"><span><i style="--alliance:${allianceColor(plannedAlliances[i])}"></i>${i===0?'你 · 指挥官':`电脑 ${i}`}</span><select aria-label="${i===0?'你':`电脑 ${i}`}的队伍" data-deployment-team="${i}" ${mode==='ffa'||locked?'disabled':''}>${Array.from({length:32},(_,id)=>`<option value="${id}" ${id===plannedAlliances[i]?'selected':''}>${allianceLabel(id)}</option>`).join('')}</select></label>`).join('');
  const invalid=!locked&&count>0&&new Set(plannedAlliances).size<2;$('deployment-team-warning').textContent=invalid?'至少保留两支敌对队伍才能开始作战。':mode==='ffa'?'自由混战中每个席位独立；选择自定义可逐一分队。':'可选择队伍 1—32；手动修改后保留为自定义分队。';$('deployment-team-warning').classList.toggle('invalid',invalid);$('deployment-confirm').disabled=invalid;
 }
 $('deployment-victory').onchange=updateTeams;
 $('deployment-teams').onchange=updateTeams;
 $('deployment-team-seats').onchange=e=>{const select=e.target.closest('[data-deployment-team]');if(!select)return;const seat=Number(select.dataset.deploymentTeam),id=Number(select.value);if(!Number.isInteger(seat)||seat<0||seat>=plannedAlliances.length||!Number.isInteger(id)||id<0||id>=32)return;plannedAlliances[seat]=id;$('deployment-teams').value='custom';updateTeams();};
 $('deployment-mode').onchange=updateMission;
 $('lobby-campaign').onclick=()=>{refreshCampaigns();$('campaign-dialog').showModal();};
 $('lobby-start').onclick=()=>$('custom-battle-dialog').showModal();
 $('custom-battle-close').onclick=()=>$('custom-battle-dialog').close();
 $('campaign-close').onclick=()=>$('campaign-dialog').close();
 $('campaign-resume').onclick=()=>run(async()=>{await onResume();$('campaign-dialog').close();});
 $('custom-local').onclick=()=>{$('custom-battle-dialog').close();deploy(false);};
 for(const [id,section] of [['custom-create','create'],['custom-join','join']])$(id).onclick=()=>run(async()=>{await onRoute('rooms',section);$('custom-battle-dialog').close();});
 for(const c of CAMPAIGNS)$('campaign-select-'+c.id).onclick=()=>{$('campaign-dialog').close();deploy(false,c.id);};
 $('deployment-cancel').onclick=()=>{if(!deploying)dialog.close();};dialog.oncancel=event=>{if(deploying)event.preventDefault();};
 $('deployment-confirm').onclick=()=>run(async()=>{
  const options={practice:plannedPractice,fresh:true,opponents:Number($('deployment-opponents').value),mapId:picker.value,deployment:$('deployment-layout').value,fogEnabled:$('deployment-fog').checked,difficulty:$('deployment-difficulty').value,teamMode:$('deployment-teams').value,allianceIds:buildDeploymentAllianceIds(Number($('deployment-opponents').value),$('deployment-teams').value,plannedAlliances),campaignId:CAMPAIGNS.some(c=>c.id===$('deployment-mode').value)?$('deployment-mode').value:null};
  if(options.mapId==='four-continents'&&!options.campaignId&&!plannedPractice&&options.opponents>0&&$('deployment-victory').value==='straits')options.victoryMode='straits';
  const button=$('deployment-confirm'),label=button.innerHTML,disabled=button.disabled,controls=[...dialog.querySelectorAll('button,select,input')].map(control=>[control,control.disabled]);
  deploying=true;dialog.setAttribute('aria-busy','true');for(const [control]of controls)control.disabled=true;button.disabled=true;button.innerHTML='正在部署…';$('deployment-feedback').textContent='正在生成战场地形与部队，请稍候。';
  try{await yieldFrame();const ok=await onStart(options);if(!ok)throw new Error('战局暂未能开始，请重试。');dialog.close();$('deployment-feedback').textContent='';}
  finally{deploying=false;dialog.removeAttribute('aria-busy');for(const [control,previous]of controls)control.disabled=previous;button.disabled=disabled;button.innerHTML=label;}
 });
 $('lobby-practice').onclick=()=>deploy(true);
 $('deployment-layout').onchange=()=>limitSeats(picker.value);
 $('deployment-opponents').onchange=()=>{picker.setPlayerCount(Math.max(2,Number($('deployment-opponents').value)+1));updateTeams();};
 $('deployment-fog').onchange=()=>{$('deployment-fog-description').textContent=$('deployment-fog').checked?'侦察探索地图，敌军只在视野内可见':'全图公开：地形、资源与敌方部队始终可见';};
 function refreshCampaigns(){
  const current=getCampaign();let cleared=[];
  try{cleared=JSON.parse(localStorage.getItem('wanxiang.rts.campaign-cleared')??'[]');if(!Array.isArray(cleared))cleared=[];cleared=cleared.filter(id=>CAMPAIGNS.some(c=>c.id===id));if(current?.status==='won'&&!cleared.includes(current.id)){cleared.push(current.id);localStorage.setItem('wanxiang.rts.campaign-cleared',JSON.stringify(cleared));}}catch{cleared=[];}
  for(const c of CAMPAIGNS)$('campaign-status-'+c.id).textContent=current?.id===c.id&&current.status==='running'?'进行中 · 查看任务部署 →':cleared.includes(c.id)?'已完成 · 再次挑战 →':'待挑战 · 查看任务部署 →';
  $('campaign-resume').hidden=!current||current.status!=='running'||!canResume();
 }
 $('lobby-resume').onclick=()=>run(onResume);$('lobby-hero').onclick=()=>run(onHero);$('lobby-quit').onclick=()=>run(onQuit);
 return{show(visible){root.hidden=!visible;document.body.classList.toggle('lobby-active',visible);$('lobby-resume').hidden=!canResume();if(visible)refreshCampaigns();if(visible)$('lobby-start').focus({preventScroll:true});},close:()=>{dialog.close();$('custom-battle-dialog').close();$('campaign-dialog').close();}};
}
