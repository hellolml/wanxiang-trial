import {hudIcon} from './reference-hud.js';
import './mobile-ui.css';

/** Shared side controls operate the same authoritative keyboard/touch handlers. */
const mobileIcon=path=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
export function createMobileUI({root=document.body}={}){
 const mobile=root.classList.contains('mobile-client');root.classList.add('rts-side-controls');
 root.insertAdjacentHTML('beforeend',`<nav id="mobile-battle-bar" aria-label="战场两侧指挥栏">
 <div class="mobile-selection-readout" role="status"><button data-mobile-drawer="command" aria-controls="rts-inspector" aria-expanded="false" aria-label="查看已选部队详情">${hudIcon("tank")}<strong id="mobile-selection-count">未选中单位</strong></button><small id="mobile-selection-hint">${mobile?'双指框选 · 双击同类':'左键框选 · 中键平移 · 滚轮缩放'}</small></div>
 <div class="mobile-selection-summary" aria-label="部队指令"><button id="mobile-same-type" title="选择画面内同类部队" disabled>同类</button><button id="mobile-patrol" disabled title="指定巡逻位置 · P">巡逻</button><button id="mobile-stop" title="停止当前指令 · S" disabled>停止</button><button id="mobile-box-select" class="touch-only" aria-pressed="false" title="下一次单指拖动框选；也可直接使用双指">框选</button><button id="mobile-add-select" class="touch-only" aria-pressed="false" title="保留现有选择，继续增加或移除单位">加选</button><button data-mobile-drawer="command" aria-controls="rts-inspector" aria-expanded="false" title="生产、升级、战术与编队">详情</button><details class="mobile-tactics"><summary>更多指令</summary><button id="mobile-resume" disabled title="向目标推进，沿途接敌 · A">攻击移动</button><button id="mobile-guard" disabled title="选择友军或建筑进行护卫 · G">护卫</button><button id="mobile-cancel" disabled title="取消目标指令并清除选择">清除选择</button></details></div>
 <div class="mobile-navigation-tools" aria-label="基地与视角"><button id="mobile-all" title="选择全部己方部队 · F2">全军</button><button data-mobile-drawer="build" aria-controls="base-build-menu" aria-expanded="false" title="建造设施 · 海军船坞位于生产分类">${hudIcon('build')}<span class="navigation-caption">建造</span></button><button data-mobile-drawer="map" aria-controls="base-map-panel" aria-expanded="false">${hudIcon('map')}<span class="navigation-caption">地图</span></button><button id="mobile-home" title="回到总部 · H">${hudIcon('home')}<span class="navigation-caption">总部</span></button></div>
 <div class="battle-zoom"><button id="battle-zoom-out" aria-label="缩小地图" title="缩小地图">−</button><label for="battle-zoom-slider">战场视距 <output id="battle-zoom-label">战术</output></label><input id="battle-zoom-slider" type="range" min="0" max="1000" value="500" aria-label="战场视距：左远景，右近景"><div><span>远景</span><span>近景</span></div><button id="battle-zoom-in" aria-label="放大地图" title="放大地图">+</button></div></nav><button id="mobile-controls-toggle" aria-controls="mobile-battle-bar" aria-expanded="true" aria-label="隐藏两侧操作栏" title="隐藏两侧操作栏">${mobileIcon('m9 7-5 5 5 5m6-10 5 5-5 5')}<span id="mobile-controls-label">收起</span></button>
 <nav id="mobile-library-bar" aria-label="触屏检阅菜单"><button data-mobile-drawer="library" aria-expanded="false">展开目录</button><button data-mobile-drawer="details" aria-expanded="false">装备与详情</button></nav>
 <div id="mobile-placement" hidden><span><b id="mobile-placement-name">建造选址</b><span id="mobile-port-focus" hidden><select id="mobile-port-objective" aria-label="推荐港址偏好"></select><button id="mobile-port-preview">定位</button><button id="mobile-port-next">换一处</button><small id="mobile-port-estimate"></small></span><small id="mobile-placement-reason" role="status" aria-live="polite" aria-atomic="true">${mobile?'轻点地面建造 · 拖动巡视':'左键选择建造位置 · Esc 取消'}</small></span><button id="mobile-build-suggested">推荐位置</button><button id="mobile-placement-cancel">取消建造</button></div>
 <div id="mobile-touch-help" role="status"><b>双指框选，指尖调兵</b><br>两个触点决定方框，抬指完成选择<br>单指拖动巡视，左侧滑杆调节视距<br>轻点选兵，双击同类；点地面移动<button aria-label="关闭触屏提示">知道了</button></div>
 <div id="mobile-order-marker" hidden aria-hidden="true"><span></span></div>`);
 const commandIcons={'mobile-all':'M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v6H4zM14 15h6v6h-6z','mobile-same-type':'M4 6h10v10H4zM10 3h10v10','mobile-stop':'M6 6h12v12H6z','mobile-patrol':'M4 9a8 8 0 0 1 14-3l2 3M20 3v6h-6M20 15a8 8 0 0 1-14 3l-2-3M4 21v-6h6','mobile-guard':'M12 3l8 4v6q-1 5-8 9-7-4-8-9V7z','mobile-resume':'M4 20L20 4M12 4h8v8','mobile-cancel':'M6 6l12 12M6 18L18 6','mobile-box-select':'M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5','mobile-add-select':'M12 4v16M4 12h16'};
 for(const [id,path] of Object.entries(commandIcons)){const button=root.querySelector('#'+id);button.insertAdjacentHTML('afterbegin',mobileIcon(path));}
 const query=s=>root.querySelector(s),bars=[query('#mobile-battle-bar'),query('#mobile-library-bar')],toggle=query('#mobile-controls-toggle'),placement=query('#mobile-placement'),help=query('#mobile-touch-help'),marker=query('#mobile-order-marker');
 const buttons=Array.from(root.querySelectorAll('[data-mobile-drawer]'));let previousBattle=root.classList.contains('rts-active'),markerTimer,controlsHidden=false,lastSelection='';
 function closeDrawers(){delete root.dataset.mobileDrawer;for(const button of buttons)button.setAttribute('aria-expanded','false');}
 function openDrawer(name){root.dataset.mobileDrawer=name;for(const button of buttons)button.setAttribute('aria-expanded',String(button.dataset.mobileDrawer===name));}
 for(const button of buttons)button.onclick=()=>{if(button.disabled)return;if(button.dataset.mobileDrawer==='map'){query('#base-overview')?.click();closeDrawers();return;}root.dataset.mobileDrawer===button.dataset.mobileDrawer?closeDrawers():openDrawer(button.dataset.mobileDrawer);};
 const onSelection=e=>{
  const d=e.detail??{},count=d.count??0,observer=!!d.observer,pending=d.mode==='build'||d.mode==='target',key=`${d.id??''}:${count}:${observer}:${d.mode??''}`,changed=key!==lastSelection;lastSelection=key;
  query('#mobile-selection-count').textContent=observer?'只读观战':count?String(count):'未选中单位';
  query('#mobile-selection-hint').textContent=mobile?(d.prompt??'双指框选 · 双击同类'):(d.prompt??'左键框选 · 中键平移 · 滚轮缩放').replace('双指框选 · 双击同类','左键框选 · 中键平移 · 滚轮缩放').replaceAll('轻点','左键').replace('点地面移动 · 点敌军追击','右键移动 · 右键攻击').replace('点地面设置集结点','右键设置集结点');
  query('#mobile-same-type').disabled=observer||!count||!!d.structure;query('#mobile-stop').disabled=query('#mobile-resume').disabled=observer||!d.movable;
  root.dataset.selectionKind=observer?'observer':count?(d.structure?'structure':'units'):(d.add||d.box||/目标|建造/.test(d.prompt??'')?'pending':'none');
  query('#mobile-patrol').disabled=query('#mobile-guard').disabled=observer||!d.movable;
  query('#mobile-cancel').disabled=observer||!count&&!d.add&&!d.box&&!/目标|建造/.test(d.prompt??'');
  for(const id of ['mobile-all','mobile-box-select','mobile-add-select','mobile-home'])query('#'+id).disabled=observer;
  for(const button of buttons)if(['build','command'].includes(button.dataset.mobileDrawer))button.disabled=observer;
  query('#mobile-add-select').setAttribute('aria-pressed',String(!observer&&!!d.add));query('#mobile-box-select').setAttribute('aria-pressed',String(!observer&&!!d.box));
  query('#mobile-placement-name').textContent=d.mode==='build'&&d.buildName?`${d.buildName} · ${d.buildCost}`:'建造选址';
  const feedback=d.buildFeedback;placement.dataset.state=feedback?.state??'choose';
  const port=feedback?.port,choice=query('#mobile-port-objective');
  query('#mobile-port-focus').hidden=!port;
  if(port){
   if(!choice.options?.length)choice.innerHTML=query('#port-objective').innerHTML;
   choice.value=port.preference;choice.disabled=query('#mobile-port-preview').disabled=!!feedback.pending||observer;
   query('#mobile-port-next').disabled=choice.disabled||!(port.count>1);
   query('#mobile-port-estimate').textContent=port.estimate;
  }
  const message=feedback?.message??(mobile?'轻点地面建造 · 拖动巡视':'左键选择建造位置 · Esc 取消'),reason=query('#mobile-placement-reason');if(reason.textContent!==message)reason.textContent=message;
  const suggested=query('#mobile-build-suggested');suggested.disabled=observer||!!feedback?.pending||query('#build-suggested')?.disabled===true;suggested.textContent=feedback?.pending?'提交中…':'推荐位置';suggested.title=feedback?.pending?message:query('#build-suggested')?.title??'';
  const cancel=query('#mobile-placement-cancel');cancel.textContent=feedback?.pending?'退出选址':'取消建造';cancel.title=feedback?.pending?'已提交的建造不会撤销，仅退出选址':'';
  if(observer){if(['build','command'].includes(root.dataset.mobileDrawer))closeDrawers();}
  else if(pending)closeDrawers();
  else if(!controlsHidden&&(d.reveal||changed)){if(d.structure)openDrawer('command');else closeDrawers();}
 };
 const onOrder=e=>{const d=e.detail;if(!d||!Number.isFinite(d.x)||!Number.isFinite(d.y))return;clearTimeout(markerTimer);marker.hidden=false;marker.dataset.kind=d.kind;marker.style.left=d.x+'px';marker.style.top=d.y+'px';marker.querySelector('span').textContent=d.kind==='attack'?'接敌':d.kind==='rally'?'集结':d.kind==='guard'?'护卫':d.kind==='reclaim'?'打捞':'移动';markerTimer=setTimeout(()=>{marker.hidden=true;},1100);};
 const onPointerDown=e=>{
  const target=e.target;
  if(!target?.closest)return;
  const name=root.dataset.mobileDrawer;
  const panels={build:'.roster',command:'.inspector',map:'#base-map-panel',library:'.roster',details:'.inspector'};
  if(name&&!target.closest('[data-mobile-drawer],dialog')&&!target.closest(panels[name]??'[data-mobile-drawer]'))closeDrawers();
  const helpPanel=query('#base-objective');if(helpPanel&&!helpPanel.contains(target)&&!target.closest('#battle-help')){helpPanel.dataset.expanded='false';query('#battle-help')?.setAttribute('aria-expanded','false');}for(const menu of root.querySelectorAll('details[open]'))if(!menu.contains(target))menu.open=false;
 };
 const onModalClick=()=>{if(document.querySelector?.('dialog[open]'))closeDrawers();};
 const onClose=()=>closeDrawers();
 const onKeyDown=e=>{if((e.code==='Escape'||e.key==='Escape')&&root.dataset.mobileDrawer&&!document.querySelector?.('dialog[open]'))closeDrawers();};
 const onBodyChange=()=>{const battle=root.classList.contains('rts-active');if(previousBattle!==battle){closeDrawers();previousBattle=battle;marker.hidden=true;lastSelection='';}placement.hidden=!battle||query('#blueprint-actions')?.hidden!==false;};
 toggle.onclick=()=>{controlsHidden=!controlsHidden;bars[0].hidden=controlsHidden;root.dataset.battleControlsHidden=String(controlsHidden);toggle.setAttribute('aria-expanded',String(!controlsHidden));toggle.setAttribute('aria-label',controlsHidden?'显示两侧操作栏':'隐藏两侧操作栏');toggle.setAttribute('title',controlsHidden?'显示两侧操作栏':'隐藏两侧操作栏');query('#mobile-controls-label').textContent=controlsHidden?'指挥':'收起';closeDrawers();onBodyChange();};
 document.addEventListener('wanxiang:mobile-close-drawers',onClose);document.addEventListener('wanxiang:mobile-selection',onSelection);document.addEventListener('wanxiang:mobile-order',onOrder);document.addEventListener('keydown',onKeyDown);document.addEventListener('pointerdown',onPointerDown,true);document.addEventListener('click',onModalClick);
 query('#mobile-port-objective').onchange=e=>{const select=query('#port-objective');select.value=e.target.value;select.onchange();};
 query('#mobile-port-preview').onclick=()=>query('#port-preview')?.click();
 query('#mobile-port-next').onclick=()=>query('#port-next')?.click();
 query('#mobile-home').onclick=()=>{closeDrawers();query('#base-home')?.click();};query('#mobile-build-suggested').onclick=()=>query('#build-suggested')?.click();query('#mobile-placement-cancel').onclick=()=>query('#cancel-placement')?.click();help.querySelector('button').onclick=()=>{help.hidden=true;};
 const observer=new MutationObserver(onBodyChange);observer.observe(root,{attributes:true,attributeFilter:['class']});const blueprint=query('#blueprint-actions');if(blueprint)observer.observe(blueprint,{attributes:true,attributeFilter:['hidden']});onBodyChange();
 return{closeDrawers,dispose(){clearTimeout(markerTimer);observer.disconnect();document.removeEventListener('wanxiang:mobile-close-drawers',onClose);document.removeEventListener('wanxiang:mobile-selection',onSelection);document.removeEventListener('wanxiang:mobile-order',onOrder);document.removeEventListener('keydown',onKeyDown);document.removeEventListener('pointerdown',onPointerDown,true);document.removeEventListener('click',onModalClick);closeDrawers();bars.forEach(bar=>bar.remove());toggle.remove();placement.remove();help.remove();marker.remove();root.classList.remove('rts-side-controls');delete root.dataset.battleControlsHidden;delete root.dataset.selectionKind;}};
}
