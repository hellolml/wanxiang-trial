import {marchMarkup} from './march-view.js';
import {straitReadout,straitRule} from './strait-victory.js';
import {hudIcon} from './reference-hud.js';
import {campaignProgress} from './campaign.js';
import {areAllied} from './alliances.js';
import {ENTITIES} from './definitions.js';

/** Shared command-HUD markup. IDs are stable command bindings, not a second UI. */
export function buildDockMarkup(groups, activeGroup, buildingCount) {
 return `<div id="base-build-menu" hidden>
  <div class="dock-heading"><span class="dock-kicker">建设指令</span><span>${buildingCount} 类设施</span><details id="base-inventory"><summary>基地总览</summary><div class="inventory-popover"><div class="section-label"><span>己方设施</span><small>点击选择</small></div><div id="base-owned"></div><div class="section-label"><span>己方部队</span><small>包括运输舱内</small></div><select id="base-unit-select" aria-label="选择己方部队"></select></div></details></div>
  <div class="build-tabs" aria-label="建筑类别">${Object.entries(groups).map(([key,name])=>`<button data-build-group="${key}" aria-pressed="${key===activeGroup}">${name}</button>`).join('')}</div>
  <div id="build-list" aria-label="可建造设施"></div>
  <div id="blueprint-actions" hidden><p id="placement-help"></p><section id="port-focus" hidden aria-label="船坞选址"><select id="port-objective" aria-label="推荐港址偏好"><option value="launch">尽快出船</option><option value="best">就近支援</option><option value="north">支援北礁</option><option value="south">支援南礁</option></select><button id="port-preview" type="button">定位</button><button id="port-next" type="button" title="预览下一处港址，不会自动开工">换一处</button><small id="port-estimate" aria-live="polite" title="工程车出发起算，假设完工即造巡逻艇，未计排队与交战"></small></section><div><button id="build-suggested" class="primary">推荐位置开工</button><button id="cancel-placement" class="secondary">取消 Esc</button></div></div>
 </div>`;
}
export function selectionDockMarkup() {
 return `<div id="rts-inspector" hidden><div id="rts-selection"></div><section id="construction-status" hidden aria-label="建筑施工状态"><div class="construction-heading"><strong id="construction-phase"></strong><span id="construction-percent"></span></div><progress id="construction-bar" max="1" value="0" aria-label="建筑施工进度"></progress><p id="construction-progress"></p><button id="construction-assign" data-command="assignBuilder" data-payload="{}">指派工程车</button><small class="command-reason"></small></section><div class="inspector-tabs" aria-label="选择面板"><button data-inspector-tab="production" aria-pressed="true">生产单位</button><button data-inspector-tab="upgrade" aria-pressed="false">建筑升级</button></div><div id="rts-command-scroll" tabindex="0" aria-label="选中目标的生产、升级和战术指令"><details id="rts-orders"><summary>战术指令与编队</summary><div class="orders advanced-orders"><button data-order-mode="move">移动 <kbd>M</kbd></button><button data-order-mode="attackMove">攻击移动 <kbd>A</kbd></button><button data-order-mode="patrol">巡逻 <kbd>P</kbd></button><button data-order-mode="guard">护卫 <kbd>G</kbd></button><button data-order-mode="follow">跟随 <kbd>F</kbd></button><button id="queue-orders" aria-pressed="false" title="开启后追加指令，电脑也可按住 Shift">连续下令</button></div><div class="rts-bottom"><div class="orders"><button id="base-all" title="选择所有己方作战部队">全选 <kbd>F2</kbd></button><button id="base-attack" title="选择目的地，沿途自动交战">进攻 <kbd>A</kbd></button><button id="base-stop" title="停止移动并自动还击">驻守 <kbd>S</kbd></button></div></div><p id="unit-order-status" role="status">选择部队下令</p>${marchMarkup()}<details class="control-groups"><summary>编队 · 数字键选取 / Ctrl + 数字保存</summary><label><input id="group-save-mode" type="checkbox"> 将当前选择保存到编队</label><div>${Array.from({length:10},(_,i)=>`<button data-control-group="${(i+1)%10}" title="编队 ${(i+1)%10}">${(i+1)%10}<small>空</small></button>`).join('')}</div></details></details><div id="rts-production"></div><div id="rts-progress"></div><div id="rts-tactics"></div></div></div>`;
}
export function battlefieldMarkup() {
 return `<div id="base-hud" hidden aria-label="战局资源"><div class="resource-pill">${hudIcon("coin")}<small>资金</small><strong id="base-money"></strong></div><div class="resource-pill">${hudIcon("income")}<small>收入</small><strong id="base-income"></strong></div><div class="resource-pill">${hudIcon("army")}<small>部队</small><strong id="base-pop"></strong></div><div id="frontline-status" class="resource-pill" hidden title="地面部队在中继站范围内驻守12秒占领；提供局部观察及脱战缓修，无收入奖励">${hudIcon("flag")}<small>据点</small><strong id="frontline-count"></strong></div><div class="base-time"><small id="base-status"></small><strong id="base-time"></strong></div></div>
 <div id="strait-alert" hidden role="status"></div>
 <div id="strait-actions" hidden aria-label="就近工程与打捞"></div>
 <div id="base-toolbar" hidden><button id="base-start" class="battle-pause">开始作战</button><details id="battle-options"><summary aria-label="更多战局选项">战局菜单</summary><div class="battle-options-popover"><b>战局管理</b><button id="battle-lobby" title="保存本局并返回大厅；联机时离开房间">返回大厅</button><button id="battle-help" aria-controls="base-objective" aria-expanded="false">作战指引</button><button id="base-session">作战存档 / 联机房间</button><button id="base-graphics">画质与音效设置</button><button id="base-audio" aria-pressed="false">音效：关</button><div class="section-label"><span>下一局配置</span></div><label class="opening-label">初始基地<select id="base-opening" aria-label="开局配置"><option value="outpost">前哨 · 油井与工厂</option><option value="standard">标准 · 总部与工程车</option></select></label><label class="opening-label">电脑参战者<select id="base-opponent" aria-label="电脑参战者">${Array.from({length:32},(_,i)=>`<option value="${i}"${i===1?' selected':''}>${i?`${i} 名电脑`:"建设演练"}</option>`).join('')}</select></label><button id="base-reset" class="secondary">应用配置并重新开局</button><p id="base-boundary" class="base-boundary"></p></div></details></div>
 <div id="base-map-panel" hidden><div class="minimap-heading"><span>战术地图</span><small>点击定位</small></div><canvas id="base-minimap" width="320" height="192" aria-label="战术地图，点击移动视角"></canvas><div class="map-actions"><button id="base-home">总部 <kbd>H</kbd></button><button id="base-overview">全图</button></div></div>
 <div id="base-objective" hidden data-expanded="false"><span class="objective-chapter" id="objective-chapter">澄江前线 · 基地作战</span><b id="objective-title">建立你的军团</b><span id="objective-help"></span><small id="hq-health"></small></div>
 <details id="campaign-objectives" hidden><summary id="campaign-objectives-title">任务目标</summary><div id="campaign-objectives-body"></div></details><div id="battle-controls-hint" hidden><b id="battle-metrics" hidden></b><span>左键点选 / 框选</span><span>右键移动 / 攻击敌人</span><span>Shift 连续下令 · A 攻击移动</span><span>中键平移 · 滚轮缩放</span></div><div id="order-prompt" hidden></div>`;
}

/** Contextual onboarding follows real match state, including practice and defeat. */
export function missionGuidance(sim, team, selected = null) {
 const campaign=campaignProgress(sim);if(campaign)return{title:campaign.name+(campaign.status==='won'?' · 任务完成':campaign.status==='lost'?' · 任务失败':''),hint:campaign.status==='running'?campaign.objectives.map(o=>`${o.done?'✓':'◇'} ${o.label} ${Math.min(o.current,o.target)}/${o.target}`).join(' · ')+(campaign.nextWaveIn!=null?` · 下一波 ${Math.ceil(campaign.nextWaveIn)} 秒`:''):campaign.hint};
 const alive=(sim.units??[]).filter(unit=>unit.team===team&&unit.hp>0);
 const core=alive.find(unit=>unit.kind==='hq');
 if(sim.result)return {title:areAllied(sim,sim.winnerTeam,team)?'联军胜利':sim.result==='draw'?'本局平局':'战斗结束',hint:straitReadout(sim,team)||'可在战局菜单保存记录，或返回大厅开始新的对局。'};
 if(!core)return {title:'总部失守',hint:'核心总部被摧毁，本局已出局；可以返回大厅重新部署。'};
 if(sim.time-core.lastHitAt<3)return {title:'总部正在遭受攻击',hint:'按 H 返回总部，调集部队保卫基地。'};
 if(!alive.some(unit=>unit.kind==='extractor'))return {title:'01 · 建立资源收入',hint:'左侧「建造」选择「经济」→ 石油抽取仪，再点击油井施工。'};
 if(!alive.some(unit=>unit.kind==='factory'))return {title:'02 · 建造兵工厂',hint:'左侧「建造」选择「生产」→ 陆军工厂；工程车会前往施工。'};
 if(sim.straitVictory)return {title:straitReadout(sim,team),hint:straitRule};
 if(selected?.kind==='factory')return {title:'03 · 扩编你的军团',hint:'右侧详情点击兵种加入生产队列；右键地面可设置工厂集结点。'};
 if(alive.filter(unit=>!ENTITIES[unit.kind]?.structure&&!ENTITIES[unit.kind]?.builder&&!ENTITIES[unit.kind]?.mineRate&&!unit.buildRemaining).length<6)return {title:'03 · 生产作战部队',hint:'点击陆军工厂，打开右侧详情使用生产指令。框选部队后，右键下令。'};
 const training=(!sim.networkView||sim.workerView)&&(sim.ai===false||sim.aiTeams?.length===0);
 return {title:training?'自由建设 · 组合你的军团':'04 · 摧毁敌方总部',hint:training?'升级总部解锁高级设施；研究、改装与不同兵种可以协同作战。':'F2 选择部队，按 A 再点目的地攻击移动；途中占领更多油井。'};
}
