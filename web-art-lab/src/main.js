import {BattleMusic} from './rts/battle-music.js';
import {installAudioVisibility} from './rts/audio-lifecycle.js';
import {createFrameLimiter} from './rts/frame-limiter.js';
import {battleFrameLimit,battleModelQuality,createShadowCadence} from './rts/battle-render-budget.js';
import {createAdaptiveResolution} from './rts/adaptive-resolution.js';
import {PerformanceDiagnostics} from './rts/performance-diagnostics.js';
import {exportPerformanceReport} from './rts/performance-report.js';
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {createSceneTarget,createEdgePass,resizeEdgePass,sceneTextureType,createMobileOutput,selectBattleOutput} from './rts/render-quality.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { V,mesh } from './geometry.js';
import { makeCourtyard } from './environment.js';
import {makeHarbor} from './harbor.js';
import { UNITS,BY_ID,CATEGORIES,DOMAIN_NAMES,PRESETS,FAMILIES,ROSTER_COUNTS } from './units/catalog.js';
import { makeUnitModel } from './units/models.js';
import { TrainingBattle,BUDGET,MAX_UNITS,armyCost,domain } from './units/combat.js';
import { BattleView } from './units/battle-view.js';
import {GalleryPreview} from './units/gallery-preview.js';
import {createBaseMode} from './rts/controller.js';
import {getMapDefinition} from './rts/maps.js';
import {createWeaponLab} from './units/weapon-lab-ui.js';
import {REFITS,statsFor} from './rts/definitions.js';
import {createArsenalMode} from './rts/arsenal-ui.js';
import {createLegionSettings,loadSettings,saveSettings,applyRenderSettings,renderProfile,MOBILE_GRAPHICS_PROFILES} from './rts/legion-settings.js';
import {createDownloadURLs} from './rts/download-urls.js';
import {desktopInitialMode} from './rts/desktop-bridge.js';
import {createMobileUI} from './rts/mobile-ui.js';

export function createGameRuntime({commandLobby,desktopBridge,desktop,mobile,android,toast}){
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const downloadURLs=createDownloadURLs({desktop:!!desktop});
let graphicsDisposed=false,mobileUI=null;
const view=$('#viewport'),status=$('#render-status');let legionSettings=loadSettings();try{saveSettings(legionSettings);}catch{}
let renderer;
try {renderer=new T.WebGLRenderer({antialias:!mobile,alpha:false,powerPreference:mobile?'low-power':'high-performance'});}
catch(e){$('#loader p').textContent='无法启动 WebGL 2，请换用支持硬件加速的浏览器。';throw e;}
renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.03;renderer.outputColorSpace=T.SRGBColorSpace;
view.append(renderer.domElement);
const scene=new T.Scene();scene.background=new T.Color('#233842');scene.fog=new T.Fog('#233842',22,55);
const camera=new T.PerspectiveCamera(34,1,.1,300);camera.position.set(9.4,7.5,11.8);
const controls=new OrbitControls(camera,renderer.domElement);controls.target.set(0,.4,0);controls.enableDamping=true;controls.dampingFactor=.07;controls.minDistance=6;controls.maxDistance=22;controls.maxPolarAngle=Math.PI*.46;controls.minPolarAngle=.2;controls.enablePan=false;controls.autoRotateSpeed=.5;controls.update();
const sun=new T.DirectionalLight('#fff4dd',2.7);sun.position.set(-4,9,5);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-7;sun.shadow.camera.right=7;sun.shadow.camera.top=7;sun.shadow.camera.bottom=-7;sun.shadow.camera.near=.5;sun.shadow.camera.far=25;sun.shadow.bias=-.0002;sun.shadow.normalBias=.025;sun.shadow.radius=3;scene.add(sun);
const fill=new T.HemisphereLight('#daeff5','#94a27e',1.2);scene.add(fill);
const rim=new T.DirectionalLight('#eaffee',1.5);rim.position.set(5,5,-6);scene.add(rim);
const hdrSupported=sceneTextureType(renderer)===T.HalfFloatType;let env=null;
if(hdrSupported){const pmrem=new T.PMREMGenerator(renderer),room=new RoomEnvironment();env=pmrem.fromScene(room,.05);scene.environment=env.texture;room.dispose();pmrem.dispose();}scene.environmentIntensity=.38;
const floor=mesh(scene,new T.PlaneGeometry(200,200),new T.MeshStandardMaterial({color:'#233842',roughness:1}),[0,-.75,0],[-Math.PI/2,0,0]);floor.castShadow=false;
let yard=null,dock=null;
function galleryBackdrop(active,kind){
 const naval=active==='gallery'&&BY_ID[kind].category==='naval';
 const ground=active==='arsenal'||active==='gallery'&&!naval;
 if(ground&&!yard){yard=makeCourtyard();scene.add(yard.root);}
 if(naval&&!dock){dock=makeHarbor({gallery:true});scene.add(dock.root);}
 if(yard)yard.root.visible=ground;
 if(dock)dock.root.visible=naval;
}
const composer=new EffectComposer(renderer,createSceneTarget(renderer,{samples:mobile?0:4}));composer.addPass(new RenderPass(scene,camera));
const ao=new GTAOPass(scene,camera,800,600);ao.output=GTAOPass.OUTPUT.Default;ao.blendIntensity=.65;ao.updateGtaoMaterial({radius:.28,distanceExponent:1.7,thickness:1,scale:1});composer.addPass(ao);
const bloom=new UnrealBloomPass(new T.Vector2(800,600),.17,.25,1.4);bloom.enabled=false;composer.addPass(bloom);
const outputPass=new OutputPass(),edgePass=createEdgePass(),mobileOutput=mobile?createMobileOutput(edgePass):null;
composer.addPass(outputPass);composer.addPass(edgePass);if(mobileOutput)composer.addPass(mobileOutput);
let litMap=null,lastShadowExtent=0,pendingRenderScale=false;
let qualityApplied=null;
let mode='gallery',unitId='tank',unitLevel=1,category='all',family='all',tier='all',paint='jade',night=false,model='new',old=null,loadingOld=null,moving=false,phase=0,recoil=0,lastFire=-10,shots=0,selectionEpoch=0,abilityUntil=0;
const frameLimiter=createFrameLimiter(),shadowCadence=createShadowCadence(),adaptiveResolution=createAdaptiveResolution(),diagnostics=new PerformanceDiagnostics({getContext:()=>renderer.getContext()});let last=performance.now(),lastRenderInteraction=0;
function markRenderInteraction(){lastRenderInteraction=performance.now();}
const renderInteractionEvents=['pointerdown','pointermove','wheel','keydown','input'];
if(mobile)for(const type of renderInteractionEvents)window.addEventListener(type,markRenderInteraction,{passive:true});
function resetFrameTime(){last=performance.now();frameLimiter.reset();diagnostics.suspend();}
document.addEventListener('visibilitychange',resetFrameTime);
const modelCache=new Map();let unitModel,labMode,arsenalMode,settingsPanel;
const flash=new T.PointLight('#baffde',0,5);scene.add(flash);
const galleryPreview=new GalleryPreview(scene,(start)=>{recoil=1;abilityUntil=Math.max(abilityUntil,phase+1);flash.position.copy(start);flash.intensity=8;});
const colors={jade:['#287b73','青玉'],sand:['#ae8c54','沙金'],ink:['#41657e','墨蓝'],red:['#ae5847','朱砂']};
let sizedWidth=0,sizedHeight=0;
function resize(){
 const {width,height}=view.getBoundingClientRect();
 if(!width||!height)return;
 const profile=renderProfile(legionSettings,devicePixelRatio,mobile,{width,height},{mode,renderScale:adaptiveResolution.scale});
 if(renderer.getPixelRatio()!==profile.pixelRatio){
  renderer.setPixelRatio(profile.pixelRatio);
  composer.setPixelRatio(profile.pixelRatio);
 }
 // setPixelRatio already resized both buffers. A second canvas reset at
 // the same CSS size discards WebView's freshly allocated drawing surface.
 if(width!==sizedWidth||height!==sizedHeight){
  renderer.setSize(width,height);
  composer.setSize(width,height);
  sizedWidth=width;sizedHeight=height;
 }
 camera.userData.viewportHeight=height;
 camera.userData.renderHeight=renderer.domElement.height;
 resizeEdgePass(renderer,edgePass);
 camera.aspect=width/height;
 camera.updateProjectionMatrix();
}
const resizeObserver=new ResizeObserver(resize);resizeObserver.observe(view);resize();
const icons={naval:'m3 16 4 9h19l4-9zM8 16V9h14v7M13 9V4h4v5M2 27q4-3 8 0t8 0t8 0',ground:'M3 20h25M5 16h22l-2-7H10l-4 4H3v5m13-9V5h9m-18 16a3 3 0 1 0 0 .1m16-.1a3 3 0 1 0 0 .1',support:'M3 20h25M5 16h22l-2-7H10l-4 4H3v5m12-8V2m-4 4h8m-12 15a3 3 0 1 0 0 .1m16-.1a3 3 0 1 0 0 .1',air:'m16 2 3 9 11 7-1 3-10-3-1 5h-4l-1-5-10 3-1-3 11-7z',mech:'m9 8 7-4 7 4v8l-7 4-7-4zm0 3L3 8v13m20-10 6-3v13M12 18 9 25m11-7 3 7'};
function icon(u){return `<svg viewBox="0 0 32 28" aria-hidden="true"><path d="${icons[u.category]}"/></svg>`;}
function renderRoster(){const query=$('#search').value.trim().toLowerCase();const list=UNITS.filter(u=>(category==='all'||u.category===category)&&(family==='all'||u.family===family)&&(tier==='all'||u.tier===Number(tier))&&`${u.name}${u.subtitle}${u.role}${FAMILIES[u.family]}`.toLowerCase().includes(query));$('#unit-count').textContent=`${list.length} / ${UNITS.length}`;$('#roster-list').innerHTML=list.map(u=>`<button class="unit-card" data-unit="${u.id}" aria-pressed="${u.id===unitId}" aria-label="${u.name} ${u.subtitle}">${icon(u)}<span><b>${u.name}</b><small>${u.subtitle}</small></span><em>T${u.tier}</em></button>`).join('')||'<p class="empty-roster">没有匹配的兵种。<br>试试其他名字或分类。</p>';$$('[data-unit]').forEach(b=>b.onclick=()=>selectUnit(b.dataset.unit));}
function renderFamilyFilter(){const available=UNITS.filter(u=>category==='all'||u.category===category),keys=[...new Set(available.map(u=>u.family))];if(!keys.includes(family))family='all';$('#family-filter').innerHTML=`<option value="all">所有类型 · ${available.length}</option>`+keys.map(k=>`<option value="${k}">${FAMILIES[k]} · ${available.filter(u=>u.family===k).length}</option>`).join('');$('#family-filter').value=family;}
$('#categories').innerHTML=Object.entries(CATEGORIES).map(([key,label])=>`<button data-category="${key}" aria-label="${label}" aria-pressed="${key==='all'}">${label}<small>${ROSTER_COUNTS[key]}</small></button>`).join('');
$$('[data-category]').forEach(b=>b.onclick=()=>{category=b.dataset.category;family='all';$$('[data-category]').forEach(x=>x.setAttribute('aria-pressed',x===b));renderFamilyFilter();renderRoster();});$('#search').oninput=renderRoster;
$('#family-filter').onchange=e=>{family=e.target.value;renderRoster();};$('#tier-filter').onchange=e=>{tier=e.target.value;renderRoster();};renderFamilyFilter();
function showUnitInfo(){const d=statsFor({kind:unitId,level:unitLevel});$('#unit-eyebrow').textContent=`${CATEGORIES[d.category]} · T${d.tier}${d.tier===3?' 实验型':''}`;$('#unit-name').innerHTML=`${d.name}<span>${d.subtitle}</span>`;$('#unit-desc').textContent=d.desc;$('#stat-cost').textContent=d.cost;$('#stat-hp').textContent=d.hp;$('#stat-range').textContent=d.minRange?`${d.minRange}–${d.range}`:d.range;$('#unit-family').textContent=`${FAMILIES[d.family]} · ${d.mobility==='hover'?'水陆通行':DOMAIN_NAMES[domain(d.id)]}`;$('#unit-role').textContent=d.role;$('#unit-targets').textContent=d.targets.map(x=>DOMAIN_NAMES[x]).join(' / ')||(d.repair?'受损友军':d.builder?'建筑工地':'晶矿');$('#unit-strong').textContent=d.strong;$('#unit-weak').textContent=d.weak;$('#unit-combo').textContent=d.combo;$('#detail-list').innerHTML=[...d.details,...(d.shield?[`能量盾 ${d.shield} · 脱战每秒恢复 ${d.shieldRegen}`]:[]),...(d.charge?[`蓄能 ${d.charge} 秒`]:[]),...(d.burst?[`每次齐射 ${d.burst} 发`]:[])].map(s=>`<li>${s}</li>`).join('');$('#comparison').hidden=unitId!=='tank'||unitLevel!==1;$('#mark-controls').hidden=!REFITS[unitId];$$('[data-mark]').forEach(b=>b.setAttribute('aria-pressed',Number(b.dataset.mark)===unitLevel));$('#mark-description').textContent=unitLevel===1?'出厂装备；工厂科技与个体改装分别计算。':REFITS[unitId]?.notes[unitLevel-2]??'';$('#add-unit').textContent=`加入 ${d.name} · ${d.cost}`;$('#fire').innerHTML=`${d.carrier?'航空整备演示':d.transportSlots?'装卸演示':d.repair?'维修演示':d.builder?'施工动作':d.mineRate?'采集动作':'武器试射'} <kbd>Space</kbd>`;}
function selectUnit(id,level=1){$('.inspector').scrollTop=0;unitId=id;unitLevel=level;selectionEpoch++;model='new';moving=false;recoil=0;abilityUntil=0;clearFX();if(old)old.visible=false;if(unitModel)unitModel.root.visible=false;
 const cacheKey=`${id}:${level}`;if(!modelCache.has(cacheKey)){const m=makeUnitModel(id,{level});m.root.rotation.y=-.2;scene.add(m.root);modelCache.set(cacheKey,m);}unitModel=modelCache.get(cacheKey);modelCache.delete(cacheKey);modelCache.set(cacheKey,unitModel);while(modelCache.size>8){const [staleKey,stale]=modelCache.entries().next().value;stale.root.removeFromParent();stale.dispose();modelCache.delete(staleKey);}unitModel.root.visible=mode==='gallery';galleryBackdrop(mode,id);setLight(night);unitModel.palette.teal.color.set(colors[paint][0]);
 $('#move').setAttribute('aria-pressed','false');$('#move').textContent='行动预览';$$('[data-model]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.model==='new'));$('#fire').disabled=false;$('#move').disabled=false;$('#export').disabled=false;$('#model-note').textContent='独立造型与动作 · 可导出 GLB 模型';status.textContent=`${BY_ID[id].name} · Mk ${['I','II','III'][level-1]} · 实时三维模型`;showUnitInfo();renderRoster();if(mode==='lab')labMode?.select(id,level);}
$$('[data-mark]').forEach(b=>b.onclick=()=>selectUnit(unitId,Number(b.dataset.mark)));
function resetCamera(){if(mode==='rts'){baseMode.home();return;}if(mode==='battle'||mode==='lab'){camera.position.set(mode==='lab'?20:34,mode==='lab'?25:40,mode==='lab'?28:40);controls.target.set(0,0,0);controls.minDistance=16;controls.maxDistance=72;}else {camera.position.set(10.7,8.1,13.6);controls.target.set(0,.5,0);controls.minDistance=6;controls.maxDistance=24;}controls.update();$('#closeup').setAttribute('aria-pressed','false');$('#closeup').textContent='模型特写 ↗';}
$('#reset').onclick=()=>{resetCamera();toast('已恢复默认视角');};
$('#closeup').onclick=()=>{const close=$('#closeup').getAttribute('aria-pressed')!=='true';if(close){camera.position.set(6.4,4.8,8);controls.target.set(0,BY_ID[unitId].category==='air'?1.6:1.1,0);}else resetCamera();controls.update();$('#closeup').setAttribute('aria-pressed',close);$('#closeup').textContent=close?'返回全景 ↙':'模型特写 ↗';};
$('#auto').onclick=()=>{controls.autoRotate=!controls.autoRotate;$('#auto').setAttribute('aria-pressed',controls.autoRotate);};
$('#fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await $('.stage').requestFullscreen();}catch{toast('当前浏览器不支持全屏。');}};
// The valley reference uses sunlit warm structures and cooler skylight. Keep
// other biomes on their existing exposure rather than bleaching snow/desert.
function applyRTSSceneryLighting(world){
 const valley=world?.mapId==='jade-valley';
 sun.intensity=valley?3:2.25;fill.intensity=valley?.72:.48;rim.intensity=valley?.28:.24;
 scene.environmentIntensity=valley?.20:.16;renderer.toneMappingExposure=valley?1.05:.97;
 if(valley)fill.groundColor.set('#655d46');
}
function setLight(value){night=value;$('#day').setAttribute('aria-pressed',!value);$('#night').setAttribute('aria-pressed',value);const dark=value&&['gallery','arsenal'].includes(mode);scene.background.set(mode==='rts'?'#152c35':dark?'#283f44':'#233842');floor.visible=mode!=='rts';scene.fog.color.copy(scene.background);floor.material.color.copy(scene.background);sun.color.set(dark?'#a1c7e0':'#fff4dd');sun.intensity=mode==='rts'?2.25:dark?1.35:2.2;fill.intensity=mode==='rts'?.48:dark?.7:.85;fill.groundColor.set(dark?'#384848':'#566756');rim.intensity=mode==='rts'?.24:dark?.85:.65;scene.environmentIntensity=mode==='rts'?.16:dark?.24:.38;renderer.toneMappingExposure=mode==='rts'?.97:dark?1.05:1.03;if(mode==='rts')applyRTSSceneryLighting(baseMode.world);bloom.enabled=dark;yard?.lamps.forEach(l=>l.intensity=dark?3:0);$('#scene-name').textContent=mode==='lab'?'武器实验场':mode==='battle'?(sim?.map==='harbor'?'澄江滨海演练场':'澄江演练场'):BY_ID[unitId].category==='naval'?'澄江船坞':dark?'暮色前庭':'澄江前庭';$('#scene-number').textContent=mode==='lab'?'LAB':mode==='battle'?'RTS':dark?'02':'01';$('.stage').classList.toggle('night',dark);applyGraphicsSettings();}
$('#day').onclick=()=>setLight(false);$('#night').onclick=()=>setLight(true);
function setPaint(key){paint=key;unitModel.palette.teal.color.set(colors[key][0]);$('#paint-name').textContent=colors[key][1];$$('[data-color]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.color===key));if(old)old.traverse(o=>{if(o.isMesh&&o.material.name.includes('Team_'))o.material.color.set(colors[key][0]);});}
$$('[data-color]').forEach(b=>b.onclick=()=>setPaint(b.dataset.color));
async function getOld(){if(old)return old;if(!loadingOld)loadingOld=new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/tank-v025.glb`).then(g=>{const original=g.scene,bounds=new T.Box3().setFromObject(original),size=bounds.getSize(V()),center=bounds.getCenter(V()),scale=3.5/size.x;original.scale.setScalar(scale);original.position.set(-center.x*scale,-bounds.min.y*scale,-center.z*scale);old=new T.Group();old.add(original);old.rotation.y=Math.PI-.2;old.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});old.visible=false;scene.add(old);setPaint(paint);return old;}).catch(e=>{loadingOld=null;throw e;});return loadingOld;}
$$('[data-model]').forEach(b=>b.onclick=async()=>{const epoch=selectionEpoch,requested=b.dataset.model;$$('[data-model]').forEach(x=>x.disabled=true);try{if(requested==='old')await getOld();if(epoch!==selectionEpoch||unitId!=='tank'||mode!=='gallery')return;model=requested;clearFX();unitModel.root.visible=model==='new';if(old)old.visible=model==='old';$$('[data-model]').forEach(x=>x.setAttribute('aria-pressed',x.dataset.model===model));$('#model-note').textContent=model==='new'?'独立造型与动作 · 可导出 GLB 模型':'v0.25 原模型 · 同一相机与灯光';for(const id of ['fire','move','export'])$('#'+id).disabled=model==='old';status.textContent=model==='old'?'原模型 · Three.js 同场景':'苍雷 · 实时三维模型';}catch(e){console.error(e);toast('原模型加载失败，请重试。');}finally{$$('[data-model]').forEach(x=>x.disabled=false);}});
$('#move').onclick=()=>{moving=!moving;$('#move').setAttribute('aria-pressed',moving);$('#move').textContent=moving?'停止动作':'行动预览';};
function clearFX(){galleryPreview.clear();flash.intensity=0;abilityUntil=0;recoil=0;lastFire=-10;}
function shoot(time=performance.now()/1000){if(mode!=='gallery'||model!=='new'||time-lastFire<.6)return;lastFire=time;shots++;abilityUntil=phase+2;const d=statsFor({kind:unitId,level:unitLevel});
 if(d.carrier){toast(`${d.name} · 航空升降平台演示`);return;}
 if(d.transportSlots){toast(`${d.name} · 装卸跳板演示`);return;}
 galleryPreview.fire(unitModel,unitId,unitLevel,d);
 toast(`${d.name} · ${d.repair?'维修光束':d.builder?'施工焊接':d.mineRate?'钻头切削':d.role+'武器'}演示`);
}
$('#fire').onclick=()=>shoot();
$('#export').onclick=async()=>{const b=$('#export'),current=unitModel,id=unitId;b.disabled=true;try{const data=await new GLTFExporter().parseAsync(current.root,{binary:true,onlyVisible:true});const url=downloadURLs.create(new Blob([data],{type:'model/gltf-binary'}),2000);const a=document.createElement('a');a.href=url;a.download=`Wanxiang-${id}-Mk${unitLevel}-Base05.glb`;a.click();toast(`${BY_ID[id].name} GLB 已导出。`);}catch(e){console.error(e);toast('导出失败，请重试。');}finally{b.disabled=model==='old';}};

let battleView=null,sim=null,playerArmy=[...PRESETS.combined.player],enemyArmy=[...PRESETS.combined.enemy],preset='combined',running=false,startedBattle=false,accumulator=0,selected=new Set();
function renderArmy(){const cost=armyCost(playerArmy);$('#budget-label').textContent=`${cost} / ${BUDGET} · ${playerArmy.length}/${MAX_UNITS}`;$('#army-list').innerHTML=playerArmy.map((id,i)=>`<button data-remove="${i}" aria-label="移除第 ${i+1} 位 ${BY_ID[id].name}" ${startedBattle?'disabled':''}>${BY_ID[id].name} ×</button>`).join('')||'<small>从兵种列表选择并加入编队。</small>';$$('[data-remove]').forEach(b=>b.onclick=()=>{playerArmy.splice(Number(b.dataset.remove),1);resetBattle(false);});$('#add-unit').disabled=startedBattle;$('#map-label').textContent=sim?.map==='harbor'?'滨海 · 舰船限水域，悬浮可水陆通行':'陆地 · 加入舰船后自动切为滨海';$('#enemy-army').textContent=`敌方 ${armyCost(enemyArmy)} 晶矿：${enemyArmy.map(id=>BY_ID[id].name).join('、')}`;$$('[data-preset]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.preset===preset));$('#start-battle').textContent=sim?.result?'本轮结束':running?'暂停':startedBattle?'继续':'开始对抗';$('#start-battle').disabled=!!sim?.result;}
function resetBattle(notify=true){running=false;startedBattle=false;accumulator=0;if(!battleView)battleView=new BattleView(scene);sim=new TrainingBattle(playerArmy,enemyArmy,{map:PRESETS[preset].map});battleView.reset(sim);battleView.group.visible=mode==='battle';selected=new Set(sim.units.filter(u=>u.team===0).map(u=>u.id));renderArmy();updateBattleHUD();setLight(night);if(notify)toast('双方已回到起始位置，可以调整编队。');}
function updateBattleHUD(){if(!sim)return;const live=[0,1].map(team=>sim.units.filter(u=>u.team===team&&u.hp>0).length);const states={player:'我方获胜',enemy:'敌方获胜',draw:'双方无作战单位',stalemate:'僵局 · 剩余单位无法互相攻击',timeout:'演练到时'};$('#battle-state').textContent=sim.result?states[sim.result]:running?`交战 ${Math.floor(sim.time)} 秒`:startedBattle?'演练暂停':'编队准备';$('#battle-score').textContent=`我方 ${live[0]} / 敌方 ${live[1]} · 已选 ${selected.size}`;$('#battle-income').textContent=`已卸矿 ${Math.floor(sim.banked[0])}`;}
function toggleBattle(){if(sim.result){toast('本轮已结束，请重置后重新编队。');return;}if(!playerArmy.some(id=>BY_ID[id].damage>0)){toast('请至少加入一支有攻击能力的作战单位。');return;}running=!running;startedBattle=true;renderArmy();updateBattleHUD();}
$('#presets').innerHTML=Object.entries(PRESETS).map(([k,v])=>`<button data-preset="${k}" aria-pressed="${k===preset}">${v.name}</button>`).join('');$$('[data-preset]').forEach(b=>b.onclick=()=>{preset=b.dataset.preset;playerArmy=[...PRESETS[preset].player];enemyArmy=[...PRESETS[preset].enemy];resetBattle();});
$('#add-unit').onclick=()=>{if(startedBattle)return;if(playerArmy.length>=MAX_UNITS){toast('训练场每方最多 12 支单位。');return;}if(armyCost(playerArmy)+BY_ID[unitId].cost>BUDGET){toast('晶矿预算不足，可先移除部分单位。');return;}playerArmy.push(unitId);resetBattle(false);toast(`${BY_ID[unitId].name} 已加入编队`);};
$('#start-battle').onclick=toggleBattle;$('#reset-battle').onclick=()=>resetBattle();
function selectAll(){if(!sim)return;selected=new Set(sim.units.filter(u=>u.team===0&&u.hp>0).map(u=>u.id));updateBattleHUD();}
$('#select-all').onclick=selectAll;$('#attack-order').onclick=()=>{sim.resume([...selected]);toast('所选单位恢复自动交战');};$('#stop-order').onclick=()=>{sim.stop([...selected]);toast('所选单位停止移动，就地还击');};
function setMode(next){if(mode==='rts'&&next!=='rts')diagnostics.stop();resetFrameTime();mobileUI?.closeDrawers();camera.near=next==='rts'?1:.1;camera.updateProjectionMatrix();litMap=null;lastShadowExtent=0;controls.minAzimuthAngle=-Infinity;controls.maxAzimuthAngle=Infinity;controls.minPolarAngle=.2;controls.maxPolarAngle=Math.PI*.46;commandLobby?.show(next==='lobby');document.body.dataset.mode=next;desktopBridge?.reportRoute(next);settingsPanel?.close();$('#session-dialog')?.close();$('.training-menu').open=false;if(!unitModel&&['gallery','battle','lab'].includes(next)||next==='battle'&&unitLevel!==1)selectUnit(unitId,1);$('.inspector').scrollTop=0;mode=next;arsenalMode?.activate(mode==='arsenal');$('.roster-layout').classList.toggle('arsenal-layout',mode==='arsenal');$('#mode-arsenal').setAttribute('aria-pressed',mode==='arsenal');for(const id of ['header-saves','header-rooms','header-settings'])$('#'+id).setAttribute('aria-pressed','false');labMode?.activate(mode==='lab',unitId,unitLevel);$('#mode-lab').setAttribute('aria-pressed',mode==='lab');$('.roster-layout').classList.toggle('lab-layout',mode==='lab');selectionEpoch++;running=false;clearFX();controls.autoRotate=false;$('#auto').setAttribute('aria-pressed','false');controls.enableRotate=['gallery','arsenal'].includes(mode);controls.enablePan=!['gallery','arsenal'].includes(mode);controls.screenSpacePanning=false;controls.mouseButtons.MIDDLE=mode!=='gallery'?T.MOUSE.PAN:T.MOUSE.DOLLY;controls.mouseButtons.RIGHT=null;$('.roster-layout').classList.toggle('battle-layout',mode==='battle');if(unitModel)unitModel.root.visible=mode==='gallery'&&model==='new';if(old)old.visible=mode==='gallery'&&model==='old';galleryBackdrop(mode,unitId);if(mode==='battle'&&!sim)resetBattle(false);if(battleView)battleView.group.visible=mode==='battle';$('#gallery-tools').hidden=mode!=='gallery';$('#combat-tools').hidden=mode!=='battle';$('#battle-banner').hidden=mode!=='battle';$('#mode-gallery').setAttribute('aria-pressed',mode==='gallery');$('#mode-battle').setAttribute('aria-pressed',mode==='battle');$('.stage').classList.toggle('battle-mode',!['gallery','arsenal'].includes(mode));$('#scene-help').textContent=mode==='battle'?'框选 · 右键移动 · 中键平移 · 滚轮缩放':'拖动旋转 · 滚轮缩放';$('#stage-caption').textContent=mode==='battle'?'战术训练 / 编队对抗':'军团档案 / 兵种检阅';$('#footer-mode').textContent=mode==='battle'?'1800 晶矿预算 · 每方最多 12 支':`${UNITS.length} 种兵种 · 实时 3D`;scene.fog.near=mode==='battle'?90:22;scene.fog.far=mode==='battle'?145:55;const shadowSize=mode==='battle'?25:7;sun.shadow.camera.left=-shadowSize;sun.shadow.camera.right=shadowSize;sun.shadow.camera.top=shadowSize;sun.shadow.camera.bottom=-shadowSize;sun.shadow.camera.far=mode==='battle'?80:25;sun.shadow.camera.updateProjectionMatrix();sun.target.position.set(0,0,0);sun.target.updateMatrixWorld();sun.position.set(mode==='battle'?-14:-4,mode==='battle'?30:9,mode==='battle'?15:5);ao.enabled=['gallery','arsenal'].includes(mode);setLight(night);$('.roster-layout').classList.toggle('rts-layout',mode==='rts');$('#mode-rts').setAttribute('aria-pressed',mode==='rts');baseMode.activate(mode==='rts');if(mode==='rts'){scene.fog.near=145;scene.fog.far=260;sun.position.set(-25,48,-22);sun.shadow.camera.left=-55;sun.shadow.camera.right=55;sun.shadow.camera.top=55;sun.shadow.camera.bottom=-55;sun.shadow.camera.far=180;sun.shadow.camera.updateProjectionMatrix();$('#scene-help').textContent=mobile?'双指框选 · 单指巡视 · 滑杆缩放':'点选 / 框选 · 右键下令 · 中键平移';$('#stage-caption').textContent=(getMapDefinition(baseMode.mapId)?.name??'澄江油田')+' / 基地对战';$('#scene-name').textContent=getMapDefinition(baseMode.mapId)?.name??'澄江油田';$('#scene-number').textContent='RTS';$('#footer-mode').textContent='占油井 → 建工厂 → 造部队 → 摧毁总部';}if(mode==='lab'){scene.fog.near=90;scene.fog.far=145;$('#scene-number').textContent='LAB';$('#scene-name').textContent='武器实验场';$('#scene-help').textContent='真实弹道 · 移动靶 · 护盾靶';$('#stage-caption').textContent='武器实验 / 实际战斗规则';$('#footer-mode').textContent='50 种兵种 × 三级装备 · 实际伤害与能力测试';}if(mode==='arsenal'){arsenalMode?.activate(true);$('#scene-help').textContent='拖动旋转 · 查看升级形态';$('#stage-caption').textContent='基地科技 / 设施档案';$('#footer-mode').textContent='经济 → 生产 → 科技 → 防御 · 21 类基地设施';}resetCamera();applyGraphicsSettings();if(sim)renderArmy();}
const baseMode=createBaseMode({scene,camera,controls,view,toast,isActive:()=>mode==='rts',onEnter:()=>setMode('rts'),onLobby:()=>setMode('lobby'),desktop,enableLAN:()=>desktopBridge.enableLAN(),mobile,getQuality:()=>mobile?battleModelQuality(legionSettings.quality,adaptiveResolution.scale):legionSettings.quality});
labMode=createWeaponLab({scene,camera,onLevel:level=>selectUnit(unitId,level),toast});
arsenalMode=createArsenalMode({scene,onSelect:d=>{$('#scene-name').textContent=d.base.name;$('#scene-number').textContent='T'+d.level;status.textContent=d.base.name+' · T'+d.level;},onUnit:id=>{selectUnit(id);setMode('gallery');}});
function applyGraphicsSettings(preserveScale=false){
 pendingRenderScale=false;
 if(!preserveScale)adaptiveResolution.reset();
 applyRenderSettings(legionSettings,{renderer,composer,sun,ao,bloom,edgePass,mode,renderScale:adaptiveResolution.scale,night,deviceRatio:devicePixelRatio,mobile,hdrSupported,viewport:view.getBoundingClientRect(),onResize:resize,metrics:$('#metrics')});
 selectBattleOutput(outputPass,edgePass,mobileOutput,mode,legionSettings.quality,composer.renderTarget1.samples);
 renderer.shadowMap.autoUpdate=!mobile||mode!=='rts';
 shadowCadence.reset();
 if($('#battle-metrics'))$('#battle-metrics').hidden=!legionSettings.metrics;
 qualityApplied?.();
 qualityApplied=null;
}
async function changeSettings(value){
 await applyAudioSettings(value,true);
 const changed=legionSettings.quality!==value.quality;
 legionSettings=value;
 if(changed&&mobile&&mode==='rts'&&!document.hidden){
  // The settings dialog serializes edits. Commit its resize with a draw,
  // then let the panel read the actual buffer size for its status text.
  adaptiveResolution.reset();
  pendingRenderScale=true;
  frameLimiter.reset();
  await new Promise(resolve=>{qualityApplied=resolve;});
 }else applyGraphicsSettings(!changed);
 saveSettings(value);
}
const battleMusic=new BattleMusic();
const disposeAudioVisibility=installAudioVisibility(document,[baseMode,labMode,battleMusic]);
async function applyAudioSettings(value,activate=false){const options={enabled:value.audio,volume:value.volume,activate};await Promise.all([baseMode.configureAudio(options),labMode.configureAudio(options),battleMusic.configure({enabled:value.music,volume:value.musicVolume,activate})]);}
settingsPanel=createLegionSettings({mobile,getDiagnosticsState:()=>diagnostics.state,onStartDiagnostics:()=>{if(mode!=='rts'||!baseMode.hasMatch)throw new Error('请先进入战场，再开始性能采样');diagnostics.start();},onExportDiagnostics:async()=>{diagnostics.stop();const gl=renderer.getContext(),report=diagnostics.report({build:import.meta.env.VITE_WANXIANG_VERSION??(import.meta.env.DEV?'development':'unversioned-web'),userAgent:navigator.userAgent,webglVersion:gl.getParameter(gl.VERSION),devicePixelRatio,...baseMode.diagnosticInfo});return exportPerformanceReport(report,{nativeRequired:android,downloadURLs});},getSettings:()=>legionSettings,getRenderInfo:()=>({method:composer.renderTarget1.samples>=2?`MSAA ${composer.renderTarget1.samples}×`:mobileOutput?.enabled?'边缘抗锯齿':'FXAA',ratio:renderer.getPixelRatio(),width:renderer.domElement.width,height:renderer.domElement.height}),getAudioInfo:()=>baseMode.audioInfo,onPreviewAudio:profile=>baseMode.previewAudio(profile),onPreviewMusic:()=>battleMusic.preview(),onChange:changeSettings,toast});
applyAudioSettings(legionSettings).catch(()=>{});function unlockUserAudio(){if(!document.hidden&&legionSettings.audio&&(baseMode.audioInfo?.state!=='running'||labMode.audioInfo?.state!=='running'))applyAudioSettings(legionSettings,true).catch(error=>toast(error.message));}window.addEventListener('pointerdown',unlockUserAudio,{passive:true});window.addEventListener('keydown',unlockUserAudio);
function unlockBattleMusic(){if(!document.hidden&&legionSettings.music&&(battleMusic.info.state==='locked'||battleMusic.info.state==='suspended'))void battleMusic.unlock();}
window.addEventListener('pointerdown',unlockBattleMusic,{passive:true});window.addEventListener('keydown',unlockBattleMusic);
async function openSettings(){$('.training-menu').open=false;await baseMode.pause();settingsPanel.open();$('#header-settings').setAttribute('aria-pressed','true');}
async function openSession(section){$('.training-menu').open=false;settingsPanel.close();await baseMode.openSession(section);$('#header-'+section).setAttribute('aria-pressed','true');}
$('#header-saves').onclick=()=>openSession('saves');$('#header-rooms').onclick=()=>openSession('rooms');$('#base-graphics').onclick=()=>settingsPanel.open();$('#header-settings').onclick=openSettings;$('#mode-arsenal').onclick=()=>setMode('arsenal');
for(const id of ['base-audio','lab-audio']){$('#'+id).onclick=openSettings;$('#'+id).textContent='音效设置';}
$('#session-dialog').addEventListener('close',()=>{for(const id of ['header-saves','header-rooms'])$('#'+id).setAttribute('aria-pressed','false');});$('#legion-settings').addEventListener('close',()=>$('#header-settings').setAttribute('aria-pressed','false'));

$('.brand-sub').textContent='军团指挥中心';$('.brand').setAttribute('aria-label','返回万象大厅');
async function routeToLobby(){await baseMode.prepareReturn();setMode('lobby');}
async function routeFromLobby(next,intent){if(next==='lobby')return routeToLobby();if(['saves','rooms','settings'].includes(next)){if(next==='settings')await openSettings();else {await openSession(next);if(next==='rooms'&&intent){if(intent==='create')document.getElementById('room-new')?.click();const target=document.getElementById(intent==='create'?'room-name':'room-code');target?.scrollIntoView({block:'center'});target?.focus({preventScroll:true});}}return;}await baseMode.prepareReturn();setMode(next);}
async function startFromLobby(options={}){if(options.opponents!==undefined)$('#base-opponent').value=String(options.opponents);const ok=await baseMode.start(options);if(ok){commandLobby?.close();setMode('rts');view.focus({preventScroll:true});}else throw new Error('战局暂未能开始，请检查已有对局或重试。');return ok;}
$('.brand').onclick=e=>{e.preventDefault();routeToLobby().catch(error=>toast(error.message));};
$('.header').insertAdjacentHTML('beforeend','<button id="desktop-return">返回大厅</button>');$('#desktop-return').onclick=()=>routeToLobby().catch(error=>toast(error.message));
$('.prototype-note').textContent='50 种部队 · 21 类设施 · 最多 32 人自由对抗';
mobileUI=createMobileUI();

$('#mode-lab').onclick=()=>setMode('lab');
$('#mode-rts').onclick=()=>routeToLobby().catch(error=>toast(error.message));
$('#mode-gallery').onclick=()=>setMode('gallery');$('#mode-battle').onclick=()=>setMode('battle');
const raycaster=new T.Raycaster(),groundPlane=new T.Plane(V(0,1,0),0);let drag=null;
const coords=e=>{const r=view.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top,w:r.width,h:r.height};};
view.addEventListener('contextmenu',e=>{if(mode==='battle')e.preventDefault();});
view.addEventListener('pointerdown',e=>{if(mode!=='battle')return;view.focus();const p=coords(e);drag={...p,button:e.button,shift:e.shiftKey};view.setPointerCapture(e.pointerId);});
view.addEventListener('pointermove',e=>{if(!drag||drag.button!==0||mode!=='battle')return;const p=coords(e),b=$('#selection-box');b.hidden=false;b.style.left=`${Math.min(drag.x,p.x)}px`;b.style.top=`${Math.min(drag.y,p.y)}px`;b.style.width=`${Math.abs(p.x-drag.x)}px`;b.style.height=`${Math.abs(p.y-drag.y)}px`;});
view.addEventListener('pointerup',e=>{if(!drag||mode!=='battle')return;const p=coords(e),start=drag;drag=null;$('#selection-box').hidden=true;if(e.button===2||(e.button===0&&e.ctrlKey)){raycaster.setFromCamera(new T.Vector2(p.x/p.w*2-1,1-p.y/p.h*2),camera);const point=V();if(raycaster.ray.intersectPlane(groundPlane,point)){sim.order([...selected],point);toast(`移动命令 · ${selected.size} 支单位`);}return;}if(start.button!==0)return;
 const candidates=sim.units.filter(u=>u.team===0&&u.hp>0).map(u=>{const v=V(u.x,domain(u.kind)==='air'?2.6:.8,u.z).project(camera);return{id:u.id,x:(v.x+1)*p.w/2,y:(1-v.y)*p.h/2};});const boxSelect=Math.hypot(p.x-start.x,p.y-start.y)>6;let ids;
 if(boxSelect)ids=candidates.filter(u=>u.x>=Math.min(p.x,start.x)&&u.x<=Math.max(p.x,start.x)&&u.y>=Math.min(p.y,start.y)&&u.y<=Math.max(p.y,start.y)).map(u=>u.id);
 else {const hit=candidates.sort((a,b)=>Math.hypot(a.x-p.x,a.y-p.y)-Math.hypot(b.x-p.x,b.y-p.y))[0];ids=hit&&Math.hypot(hit.x-p.x,hit.y-p.y)<24?[hit.id]:[];}
 selected=new Set(start.shift?[...selected,...ids]:ids);updateBattleHUD();});
view.addEventListener('pointercancel',()=>{drag=null;$('#selection-box').hidden=true;});
window.addEventListener('keydown',e=>{if(['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName))return;if(mode==='battle'){if(e.code==='F2'){e.preventDefault();selectAll();}if(e.code==='KeyA')sim.resume([...selected]);if(e.code==='KeyS')sim.stop([...selected]);if(e.code==='Space'&&!e.repeat&&document.activeElement?.tagName!=='BUTTON'){e.preventDefault();toggleBattle();}}else if(mode==='gallery'&&e.code==='Space'&&!e.repeat&&!['BUTTON','SUMMARY'].includes(document.activeElement?.tagName)){e.preventDefault();shoot();}});
renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();status.textContent='渲染已中断，请刷新页面';});
if(desktop?.entry==='practice')$('#base-opponent').value='0';
setMode(desktopInitialMode(desktop));
const entryReady=desktopBridge?baseMode.ready().then(()=>{if(desktop.entry==='rts'||desktop.entry==='practice')return startFromLobby({practice:desktop.entry==='practice',fresh:false});if(desktop.entry==='rooms'||desktop.entry==='saves')return openSession(desktop.entry);if(desktop.entry==='settings')return openSettings();}):Promise.resolve();
let firstFrameReady;const firstFrame=new Promise(resolve=>{firstFrameReady=resolve;});
let frames=0,frameWindow=0,started=false;renderer.info.autoReset=false;
function visibleTriangles(){let n=0;scene.traverseVisible(o=>{if(o.isMesh)n+=(o.geometry.index?.count??o.geometry.getAttribute('position').count)/3*(o.isInstancedMesh?o.count:1);});return n;}
renderer.setAnimationLoop(now=>{if(document.hidden){last=now;frameLimiter.reset();return;}battleMusic.setBattle(mode==='rts'&&baseMode.musicActive||mode==='battle'&&running&&!sim?.result);if(mode==='lobby'&&started){last=now;frameLimiter.reset();return;}const battleActive=baseMode.running||baseMode.online,fps=battleFrameLimit(MOBILE_GRAPHICS_PROFILES[legionSettings.quality].maxFPS,mobile,mode,{active:battleActive,interactive:now-lastRenderInteraction<1200});if(!frameLimiter.shouldRender(now,fps))return;const frameStart=performance.now(),elapsed=(now-last)/1000,dt=Math.min(elapsed,.05);last=now;phase+=dt;
 // Resetting the canvas erases the frame awaiting presentation. Resize
 // before the next draw, never after submitting a finished frame.
 if(pendingRenderScale)applyGraphicsSettings(true);
 const diagnosticInfo=diagnostics.recording&&mode==='rts'?baseMode.diagnosticInfo:null,diagnosticFrame=diagnosticInfo?diagnostics.beginFrame(now,{platform:android?'Android':mobile?'mobile-preview':'desktop',mapId:diagnosticInfo.mapId,sessionGeneration:diagnosticInfo.sessionGeneration,online:diagnosticInfo.online,active:battleActive,quality:legionSettings.quality,width:renderer.domElement.width,height:renderer.domElement.height,pixelRatio:renderer.getPixelRatio(),renderScale:adaptiveResolution.scale,samples:composer.renderTarget1.samples,shadowSize:sun.shadow.mapSize.x,shadows:renderer.shadowMap.enabled,frameCap:fps},frameStart):null;
 if(mode==='gallery'){unitModel.update(phase,moving||phase<abilityUntil,recoil,{charging:galleryPreview.charging,aviationPreview:!!BY_ID[unitId].carrier&&phase<abilityUntil,unloading:!!BY_ID[unitId].transportSlots&&phase<abilityUntil});recoil=Math.max(0,recoil-dt*4);}
 else if(mode==='arsenal'){arsenalMode.update(phase);}
 else if(mode==='rts'){baseMode.update(dt,elapsed,diagnosticFrame?diagnostics:null);const target=controls.target,map=baseMode.world;if(map?.mapId&&litMap!==map.mapId){litMap=map.mapId;scene.background.set(map.palette.water).multiplyScalar(.4);scene.fog.color.copy(scene.background);fill.groundColor.set(map.palette.ground).multiplyScalar(.65);sun.color.set(map.mapId==='frost-frontier'?'#e7f3ff':'#fff1d7');applyRTSSceneryLighting(map);}const shadowExtent=Math.max(22,Math.min(52,camera.position.distanceTo(target)*.56));if(Math.abs(shadowExtent-lastShadowExtent)>.6){lastShadowExtent=shadowExtent;sun.shadow.camera.left=-shadowExtent;sun.shadow.camera.right=shadowExtent;sun.shadow.camera.top=shadowExtent;sun.shadow.camera.bottom=-shadowExtent;sun.shadow.camera.updateProjectionMatrix();}sun.position.set(target.x-25,target.y+48,target.z-22);sun.target.position.copy(target);sun.target.updateMatrixWorld();scene.fog.near=Math.max(145,camera.position.distanceTo(target)*1.7);scene.fog.far=scene.fog.near*1.9;}
 else if(mode==='lab'){labMode.update(dt);}
 else if(sim){if(running){accumulator+=dt;while(accumulator>=1/30){sim.tick(1/30);sim.events.forEach(e=>battleView.event(e));accumulator-=1/30;if(sim.result){running=false;renderArmy();break;}}}selected=new Set([...selected].filter(id=>sim.units.some(u=>u.id===id&&u.hp>0)));battleView.update(sim,dt,selected,camera);}
 flash.intensity=Math.max(0,flash.intensity-dt*85);
 galleryPreview.update(dt);
 controls.update();if(mobile&&mode==='rts')renderer.shadowMap.needsUpdate=shadowCadence.shouldUpdate(now,{mobile,mode,enabled:renderer.shadowMap.enabled});if(diagnosticFrame)diagnostics.markPhase('sceneMs');renderer.info.reset();const submitStart=diagnosticFrame?performance.now():0;if(diagnosticFrame)diagnostics.beginGpu(diagnosticFrame);try{composer.render();}finally{if(diagnosticFrame)diagnostics.endGpu();}const submitMs=diagnosticFrame?performance.now()-submitStart:0;if(!started){started=true;$('#loader').classList.add('done');$('#loader').setAttribute('aria-hidden','true');document.documentElement.dataset.ready='true';firstFrameReady();}
 pendingRenderScale=adaptiveResolution.sample(now,{
  enabled:mobile&&mode==='rts'&&battleActive,elapsedMs:elapsed*1000,costMs:performance.now()-frameStart,
 });
 if(diagnosticFrame)diagnostics.endFrame(diagnosticFrame,{cpuMs:performance.now()-frameStart,submitMs,drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,worker:baseMode.workerMetrics,entities:diagnosticInfo.totalEntities,visibleEntities:diagnosticInfo.visibleEntities,fullActors:diagnosticInfo.fullActors,tacticalActors:diagnosticInfo.tacticalActors,tacticalTriangles:diagnosticInfo.tacticalTriangles,projectiles:diagnosticInfo.projectileCount});
 frames++;frameWindow+=elapsed;if(frameWindow>1){$('#metrics').textContent=`${Math.round(frames/frameWindow)} FPS`;if($('#battle-metrics'))$('#battle-metrics').textContent=$('#metrics').textContent;frames=0;frameWindow=0;if(mode==='battle')updateBattleHUD();}
});
function cleanupGraphics(){qualityApplied?.();qualityApplied=null;if(mobile)for(const type of renderInteractionEvents)window.removeEventListener(type,markRenderInteraction);if(graphicsDisposed)return;graphicsDisposed=true;diagnostics.dispose();disposeAudioVisibility();battleMusic.dispose();window.removeEventListener('pointerdown',unlockBattleMusic);window.removeEventListener('keydown',unlockBattleMusic);window.removeEventListener('pointerdown',unlockUserAudio);window.removeEventListener('keydown',unlockUserAudio);document.removeEventListener('visibilitychange',resetFrameTime);downloadURLs.dispose();clearFX();renderer.setAnimationLoop(null);resizeObserver.disconnect();controls.dispose();for(const pass of composer.passes)pass.dispose?.();composer.dispose();env?.dispose();renderer.dispose();}
async function disposeRuntime(){mobileUI?.dispose();running=false;renderer.setAnimationLoop(null);await baseMode.dispose();await labMode.dispose();arsenalMode.dispose();settingsPanel.dispose();battleView?.dispose();battleView=null;for(const cached of modelCache.values()){cached.root.removeFromParent();cached.dispose();}modelCache.clear();cleanupGraphics();const geometries=new Set(),materials=new Set(),textures=new Set();scene.traverse(object=>{if(object.geometry)geometries.add(object.geometry);for(const material of Array.isArray(object.material)?object.material:object.material?[object.material]:[]){materials.add(material);for(const value of Object.values(material))if(value?.isTexture)textures.add(value);}});for(const geometry of geometries)geometry.dispose();for(const material of materials)material.dispose();for(const texture of textures)texture.dispose();scene.clear();}
window.addEventListener('pagehide',cleanupGraphics);
return {
 baseMode,routeFromLobby,startFromLobby,routeToLobby,
 ready:Promise.all([entryReady,firstFrame]),dispose:disposeRuntime,
 get mode(){return mode;},
 closeDrawers(){const open=!!document.body.dataset.mobileDrawer;mobileUI.closeDrawers();return open;},
 async pauseAudio(){running=false;if(sim)renderArmy();await applyAudioSettings({...legionSettings,audio:false,music:false});},
 resumeAudio:()=>applyAudioSettings(legionSettings,true)
};
}
