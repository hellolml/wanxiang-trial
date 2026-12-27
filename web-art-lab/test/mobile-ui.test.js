import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {hudIcon} from '../src/rts/reference-hud.js';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/rts/mobile-ui.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace('export function createMobileUI','function createMobileUI');
function fixture({mobile=true,battle=true}={}){
 const elements=new Map(),listeners=new Map(),classes=new Set([...(mobile?['mobile-client']:[]),...(battle?['rts-active']:[])]);let observer,insertions=0,modal=false;
 const element=id=>{if(!elements.has(id))elements.set(id,{id,hidden:false,dataset:{},style:{},attrs:{},removed:false,clicks:0,insertAdjacentHTML(){},contains(){return false;},setAttribute(k,v){this.attrs[k]=v;},click(){this.clicks++;this.onclick?.();},remove(){this.removed=true;},querySelector(){return element(id+':button');}});return elements.get(id);};
 const buttons=['build','command','map','library','details'].map(name=>{const b=element(name);b.dataset.mobileDrawer=name;return b;});
 element('#blueprint-actions').hidden=true;
 const root={dataset:{},classList:{contains:name=>classes.has(name),add:name=>classes.add(name),remove:name=>classes.delete(name)},insertAdjacentHTML(){insertions++;},querySelector:element,querySelectorAll:()=>buttons};
 const document={body:root,querySelector:()=>modal?{}:null,addEventListener(type,fn){listeners.set(type,fn);},removeEventListener(type){listeners.delete(type);}};
 const context={hudIcon,document,setTimeout:()=>1,clearTimeout(){},MutationObserver:class{constructor(fn){this.fn=fn;observer=this;}observe(){}disconnect(){this.disconnected=true;}}};vm.createContext(context);vm.runInContext(source,context);const ui=context.createMobileUI();
 return{ui,root,classes,element,buttons,emit:(type,detail)=>listeners.get(type)?.({detail}),changed:()=>observer.fn(),get observer(){return observer;},get insertions(){return insertions;},set modal(value){modal=value;},listeners};
}
test('mobile port choices and previews only forward selection until a build is confirmed',()=>{
 const f=fixture(),button=f.element('#mobile-port-next'),select=f.element('#mobile-port-objective');
 const send=(count,pending=false)=>f.emit('wanxiang:mobile-selection',{mode:'build',buildName:'船坞',buildFeedback:{pending,port:{preference:'best',count,estimate:'约 40 秒出艇 · 1/'+count}}});
 f.element('#port-objective').onchange=()=>{};
 send(3);
 assert.equal(f.element('#mobile-port-focus').hidden,false);
 assert.equal(f.element('#mobile-port-estimate').textContent,'约 40 秒出艇 · 1/3');
 assert.equal(select.value,'best');
 select.onchange({target:{value:'south'}});
 assert.equal(f.element('#port-objective').value,'south');
 assert.equal(button.disabled,false);
 button.click();
 assert.equal(f.element('#port-next').clicks,1);
 assert.equal(f.element('#build-suggested').clicks,0);
 send(1);
 assert.equal(button.disabled,true);
 send(4,true);
 assert.ok(select.disabled&&button.disabled&&f.element('#mobile-port-preview').disabled);
 f.emit('wanxiang:mobile-selection',{mode:'build',buildName:'兵营'});
 assert.equal(f.element('#mobile-port-focus').hidden,true);
});
test('desktop shares optional side panels and reveals factory commands only when selection changes',()=>{const f=fixture({mobile:false});assert.equal(f.insertions,1);assert.ok(f.classes.has('rts-side-controls'));f.emit('wanxiang:mobile-selection',{id:2,structure:true,count:1,name:'陆军工厂'});assert.equal(f.root.dataset.mobileDrawer,'command');f.element('command').click();assert.equal(f.root.dataset.mobileDrawer,undefined);f.emit('wanxiang:mobile-selection',{id:2,structure:true,count:1,name:'陆军工厂'});assert.equal(f.root.dataset.mobileDrawer,undefined,'background refresh does not reopen a dismissed drawer');f.emit('wanxiang:mobile-selection',{id:3,structure:false,count:1,name:'轻型坦克',prompt:'点地面移动 · 点敌军追击'});assert.equal(f.element('#mobile-selection-hint').textContent,'右键移动 · 右键攻击');f.ui.dispose();assert.equal(f.classes.has('rts-side-controls'),false);assert.equal(f.listeners.size,0);});
test('mobile drawers are mutually exclusive and structure selection reveals real command panel',()=>{
 const f=fixture();f.element('build').click();assert.equal(f.root.dataset.mobileDrawer,'build');assert.equal(f.element('build').attrs['aria-expanded'],'true');
 f.emit('wanxiang:mobile-close-drawers');assert.equal(f.root.dataset.mobileDrawer,undefined);assert.equal(f.element('build').attrs['aria-expanded'],'false');
 f.emit('wanxiang:mobile-selection',{id:1,structure:false});assert.equal(f.root.dataset.mobileDrawer,undefined);
 f.emit('wanxiang:mobile-selection',{id:2,structure:true,reveal:true,count:1,name:'陆军工厂'});assert.equal(f.root.dataset.mobileDrawer,'command');
 f.element('map').click();assert.equal(f.root.dataset.mobileDrawer,undefined);assert.equal(f.element('#base-overview').clicks,1);assert.equal(f.element('command').attrs['aria-expanded'],'false');
 f.ui.dispose();assert.equal(f.listeners.size,0);assert.equal(f.observer.disconnected,true);assert.equal(f.element('#mobile-battle-bar').removed,true);
});
test('placement keeps a touch-accessible recommended location and mode changes clear stale drawers',()=>{
 const f=fixture();assert.equal(f.element('#mobile-placement').hidden,true);f.element('#blueprint-actions').hidden=false;f.changed();assert.equal(f.element('#mobile-placement').hidden,false);
 f.element('#mobile-build-suggested').click();assert.equal(f.element('#build-suggested').clicks,1);
 f.element('build').click();f.classes.delete('rts-active');f.changed();assert.equal(f.root.dataset.mobileDrawer,undefined);assert.equal(f.element('#mobile-placement').hidden,true);
 f.element('library').click();assert.equal(f.root.dataset.mobileDrawer,'library');f.classes.add('rts-active');f.changed();assert.equal(f.root.dataset.mobileDrawer,undefined);f.element('#mobile-home').click();assert.equal(f.element('#base-home').clicks,1);
});
test('selection count, add mode and immediate command availability update without reopening a drawer',()=>{
 const f=fixture();f.emit('wanxiang:mobile-selection',{id:2,name:'2 类部队',count:6,movable:true,prompt:'点地面移动 · 点敌军接敌',add:true,reveal:false});assert.equal(f.root.dataset.mobileDrawer,undefined);assert.equal(f.element('#mobile-selection-count').textContent,'6');assert.equal(f.element('#mobile-stop').disabled,false);assert.equal(f.element('#mobile-resume').disabled,false);assert.equal(f.element('#mobile-add-select').attrs['aria-pressed'],'true');assert.equal(f.element('#mobile-cancel').disabled,false);
 f.emit('wanxiang:mobile-selection',{count:0,add:false,box:false,movable:false,prompt:'长按拖动框选 · 双击同类'});assert.equal(f.element('#mobile-selection-count').textContent,'未选中单位');assert.equal(f.element('#mobile-stop').disabled,true);assert.equal(f.element('#mobile-cancel').disabled,true);
 f.emit('wanxiang:mobile-selection',{count:0,prompt:'轻点地面建造 · 拖动巡视'});assert.equal(f.element('#mobile-cancel').disabled,false,'construction cancellation is available even without selected units');
});
test('vehicle taps and same-type selection leave the battlefield clear, while factories reveal production',()=>{
 const f=fixture();
 f.emit('wanxiang:mobile-selection',{id:2,structure:true,reveal:true,count:1,name:'陆军工厂'});
 assert.equal(f.root.dataset.mobileDrawer,'command');
 f.emit('wanxiang:mobile-selection',{id:3,structure:false,reveal:true,count:1,name:'轻型坦克',movable:true});
 assert.equal(f.root.dataset.mobileDrawer,undefined,'selecting a vehicle closes the factory drawer');
 assert.equal(f.element('command').attrs['aria-expanded'],'false');
 assert.equal(f.element('#mobile-selection-count').textContent,'1');
 f.emit('wanxiang:mobile-selection',{id:3,structure:false,reveal:true,count:4,name:'轻型坦克',movable:true});
 assert.equal(f.root.dataset.mobileDrawer,undefined,'double-tap group selection cannot cover the next ground order');
 assert.equal(f.element('#mobile-selection-count').textContent,'4');
 f.element('command').click();assert.equal(f.root.dataset.mobileDrawer,'command','the explicit details button remains available');
 f.emit('wanxiang:mobile-selection',{id:3,structure:false,reveal:false,count:4,name:'轻型坦克',movable:true});
 assert.equal(f.root.dataset.mobileDrawer,'command','background status refresh preserves manually opened details');
 f.ui.dispose();
});
test('movement, engagement and rally orders have distinct on-map feedback with coordinates from the actual touch',()=>{
 const f=fixture();for(const [kind,text]of [['move','移动'],['attack','接敌'],['rally','集结']]){f.emit('wanxiang:mobile-order',{kind,x:213,y:176});const marker=f.element('#mobile-order-marker');assert.equal(marker.hidden,false);assert.equal(marker.dataset.kind,kind);assert.equal(marker.style.left,'213px');assert.equal(marker.style.top,'176px');assert.equal(marker.querySelector('span').textContent,text);}f.ui.dispose();assert.equal(f.element('#mobile-order-marker').removed,true);
});

test('both platforms can hide side controls and restore them without a selection event reopening panels',()=>{
 for(const mobile of [true,false]){const f=fixture({mobile}),toggle=f.element('#mobile-controls-toggle');f.element('build').click();toggle.click();assert.equal(f.element('#mobile-battle-bar').hidden,true);assert.equal(f.root.dataset.mobileDrawer,undefined);assert.equal(toggle.attrs['aria-expanded'],'false');assert.equal(toggle.attrs['aria-label'],'显示两侧操作栏');assert.equal(f.element('#mobile-controls-label').textContent,'指挥');assert.equal(toggle.hidden,false,'the recovery button must stay available');
 f.emit('wanxiang:mobile-selection',{id:2,structure:true,reveal:true,count:1,name:'陆军工厂'});assert.equal(f.root.dataset.mobileDrawer,undefined);assert.equal(f.element('#mobile-selection-count').textContent,'1','hidden controls still track selection');f.element('#blueprint-actions').hidden=false;f.changed();assert.equal(f.element('#mobile-placement').hidden,false,'pending placement remains cancellable when controls are hidden');
 f.classes.delete('rts-active');f.changed();f.classes.add('rts-active');f.changed();assert.equal(f.element('#mobile-battle-bar').hidden,true,'a lobby roundtrip preserves the chosen visibility');toggle.click();assert.equal(f.element('#mobile-battle-bar').hidden,false);assert.equal(toggle.attrs['aria-expanded'],'true');assert.equal(f.element('#mobile-placement').hidden,false);f.element('command').click();assert.equal(f.root.dataset.mobileDrawer,'command');f.ui.dispose();assert.equal(toggle.removed,true);assert.equal(f.root.dataset.battleControlsHidden,undefined);}
});

test('Escape dismisses shared drawers without swallowing the controller cancellation key or closing a modal underneath',()=>{
 for(const mobile of [true,false]){const f=fixture({mobile});f.element('build').click();let consumed=false;const event={code:'Escape',preventDefault(){consumed=true;},stopPropagation(){consumed=true;}};f.listeners.get('keydown')(event);assert.equal(f.root.dataset.mobileDrawer,undefined);assert.equal(f.element('build').attrs['aria-expanded'],'false');assert.equal(consumed,false,'controller must still receive Escape to cancel a pending target');f.element('command').click();f.listeners.get('keydown')({code:'KeyA'});assert.equal(f.root.dataset.mobileDrawer,'command');f.modal=true;f.listeners.get('keydown')(event);assert.equal(f.root.dataset.mobileDrawer,'command','a native dialog owns Escape before an underlying drawer');f.modal=false;f.listeners.get('keydown')(event);assert.equal(f.root.dataset.mobileDrawer,undefined);f.ui.dispose();assert.equal(f.listeners.has('keydown'),false);}
});

test('observer side controls remain read-only while map, zoom and visibility are available',()=>{
 for(const mobile of [true,false]){const f=fixture({mobile});f.element('build').click();f.emit('wanxiang:mobile-selection',{observer:true,count:0,prompt:'只读观战 · 地图巡视 · + / − 缩放'});assert.equal(f.root.dataset.mobileDrawer,undefined);assert.equal(f.element('#mobile-selection-count').textContent,'只读观战');for(const id of ['mobile-all','mobile-same-type','mobile-resume','mobile-stop','mobile-box-select','mobile-add-select','mobile-cancel','mobile-home'])assert.equal(f.element('#'+id).disabled,true,id);assert.equal(f.element('build').disabled,true);assert.equal(f.element('command').disabled,true);f.element('build').click();f.element('command').click();assert.equal(f.root.dataset.mobileDrawer,undefined);
 f.element('map').click();assert.equal(f.root.dataset.mobileDrawer,undefined);assert.equal(f.element('#base-overview').clicks,1);f.emit('wanxiang:mobile-selection',{observer:true,count:0});assert.equal(f.root.dataset.mobileDrawer,undefined);for(const id of ['battle-zoom-slider','mobile-controls-toggle'])assert.notEqual(f.element('#'+id).disabled,true,id);
 f.emit('wanxiang:mobile-selection',{observer:false,id:3,count:1,movable:true});assert.equal(f.element('build').disabled,false);assert.equal(f.element('command').disabled,false);assert.equal(f.element('#mobile-all').disabled,false);assert.equal(f.element('#mobile-resume').disabled,false);f.ui.dispose();}
});

test('outside taps dismiss drawers and details menus without consuming battlefield input',()=>{
 const f=fixture();const menu={open:true,contains:target=>target.insideMenu};
 const original=f.root.querySelectorAll;f.root.querySelectorAll=s=>s==='details[open]'?[menu]:original(s);
 f.element('build').click();
 const fire=closest=>f.listeners.get('pointerdown')({target:{closest},preventDefault(){assert.fail('must preserve gameplay input');}});
 fire(s=>s==='.roster');assert.equal(f.root.dataset.mobileDrawer,'build');
 fire(()=>false);assert.equal(f.root.dataset.mobileDrawer,undefined);assert.equal(menu.open,false);
 f.element('command').click();fire(s=>s==='[data-mobile-drawer],dialog');assert.equal(f.root.dataset.mobileDrawer,'command');
 f.ui.dispose();assert.equal(f.listeners.has('pointerdown'),false);
});

test('opening a modal clears the underlying command drawer',()=>{const f=fixture();f.element('command').click();f.modal=true;f.listeners.get('click')();assert.equal(f.root.dataset.mobileDrawer,undefined);f.ui.dispose();});

test('a pending blueprint never reveals an old headquarters drawer or hides placement controls',()=>{
 for(const mobile of[true,false]){
  const f=fixture({mobile});f.element('#blueprint-actions').hidden=false;f.changed();
  const pending={id:1,count:1,structure:true,mode:'build',buildName:'海军船坞',buildCost:550,prompt:'轻点地面建造 · 拖动巡视',reveal:true};
  f.element('build').click();f.emit('wanxiang:mobile-selection',pending);assert.equal(f.root.dataset.mobileDrawer,undefined);assert.equal(f.element('#mobile-placement').hidden,false);
  assert.match(f.element('#mobile-placement-name').textContent,/海军船坞 · 550/);
  f.emit('wanxiang:mobile-selection',pending);assert.equal(f.root.dataset.mobileDrawer,undefined);
  f.emit('wanxiang:mobile-selection',{...pending,mode:'target',buildName:null});assert.equal(f.root.dataset.mobileDrawer,undefined);
  f.emit('wanxiang:mobile-selection',{id:1,count:1,structure:true});assert.equal(f.root.dataset.mobileDrawer,'command');
  f.ui.dispose();
 }
});

test('visible placement feedback explains invalid ground, pending submission and recovery on both platforms',()=>{
 for(const mobile of[true,false]){
  const f=fixture({mobile}),detail={mode:'build',buildName:'海军船坞',buildCost:550};
  f.emit('wanxiang:mobile-selection',{...detail,buildFeedback:{state:'invalid',message:'船坞必须建在距离可航水域 12 米内的陆岸',pending:false}});
  assert.equal(f.element('#mobile-placement').dataset.state,'invalid');assert.match(f.element('#mobile-placement-reason').textContent,/可航水域/);
  f.element('#build-suggested').disabled=true;f.emit('wanxiang:mobile-selection',{...detail,buildFeedback:{state:'pending',message:'船坞建造指令提交中，请稍候',pending:true}});
  assert.equal(f.element('#mobile-build-suggested').disabled,true);assert.equal(f.element('#mobile-build-suggested').textContent,'提交中…');assert.equal(f.element('#mobile-placement-cancel').disabled,undefined,'cancellation stays available');assert.equal(f.element('#mobile-placement-cancel').textContent,'退出选址');assert.match(f.element('#mobile-placement-cancel').title,/不会撤销/);
  f.element('#build-suggested').disabled=false;f.emit('wanxiang:mobile-selection',{...detail,buildFeedback:{state:'valid',message:'位置可建造',pending:false}});
  assert.equal(f.element('#mobile-build-suggested').disabled,false);assert.equal(f.element('#mobile-placement').dataset.state,'valid');assert.equal(f.root.dataset.mobileDrawer,undefined);f.ui.dispose();
 }
});
