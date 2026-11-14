import * as T from 'three';
import {BaseBattle,executeCommand} from './rts/base-battle.js';
import {LEGACY_MAP_ID} from './rts/maps.js';
import {ENTITIES,UNIT_CAP} from './rts/definitions.js';
import {BattleView} from './units/battle-view.js';
import {SimulationWorkerClient} from './rts/simulation-worker-client.js';
import {serializeBattle} from './rts/serialization.js';

const $=id=>document.getElementById(id);
const MODES={idle:'驻守',combat:'交火',advance:'推进'},CAMERAS={local:'局部',overview:'全图'};
const STEP=.05,DURATION_MS=15000,WARMUP_MS=2000,MAX_STEPS_PER_FRAME=8;
const COMPOSITION={tank:20,scout:8,antiair:8,artillery:4,engineer:4,gunship:4,interceptor:4,frigate:4,patrol:4};
const selected=new Set(),stage=$('benchmark-stage'),output=$('benchmark-result');
let renderer,scene,camera,battle,sim,active=null,suite=null,lastResult=null;
let execution='worker',simulationWorker=null,workerEvents=[],workerMetrics=null,workerReceiptTimes=[];
let mode='idle',cameraMode='local',lastFrame=performance.now(),previewElapsed=0,downloadUrl=null,disposed=false;
let sun,lightTarget,initialCounts,initialPositions,ext,gl,pendingGPU=[],gpuDisjoint=false;
const round=n=>Number.isFinite(n)?Number(n.toFixed(3)):null;
const metrics=values=>{if(!values.length)return{samples:0,mean:null,p50:null,p95:null,p99:null,max:null};const sorted=[...values].sort((a,b)=>a-b),q=p=>sorted[Math.max(0,Math.ceil(sorted.length*p)-1)];return{samples:values.length,mean:round(values.reduce((a,b)=>a+b,0)/values.length),p50:round(q(.5)),p95:round(q(.95)),p99:round(q(.99)),max:round(sorted.at(-1))};};
const counts=()=>{let army=0,hq=0;for(const u of sim.units)if(u.hp>0){if(ENTITIES[u.kind].structure)hq++;else army++;}return{army,hq,total:army+hq};};
function setStatus(status,text){output.dataset.status=status;$('benchmark-status').textContent=text;}
function controlsDisabled(disabled){for(const id of ['benchmark-mode','benchmark-camera','benchmark-execution','benchmark-run','benchmark-suite'])$(id).disabled=disabled;$('benchmark-stop').disabled=!disabled;}
function writeResult(result){lastResult=result;output.textContent=JSON.stringify(result,null,2);$('benchmark-download').disabled=false;}

// These are fixture spawn positions, not production shortcuts used by the game.
// Every mode has identical stock Mk I profiles, and all later actions use game rules.
function createScenario(nextMode,nextCamera){
  mode=nextMode;cameraMode=nextCamera;
  sim=new BaseBattle({playerCount:32,mapId:LEGACY_MAP_ID,opening:'standard',ai:false});
  sim.units=sim.units.filter(u=>u.kind==='hq');
  for(const team of sim.teams){
    const home=sim.spawnLocations[team],other=sim.spawnLocations[team^1],mid=(home.x+other.x)/2,side=team%2?1:-1;
    let landIndex=0,seaIndex=0;
    for(const [kind,count]of Object.entries(COMPOSITION))for(let i=0;i<count;i++){
      const naval=ENTITIES[kind].mobility==='naval',index=naval?seaIndex++:landIndex++,column=index%(naval?4:8),row=Math.floor(index/(naval?4:8));
      const x=nextMode==='combat'?mid+side*((naval?4:3)+column*2):home.x+(column-(naval?1.5:3.5))*2.2;
      let z=naval?-17-row*4:-8+row*4.6;
      if(!naval&&ENTITIES[kind].mobility!=='air'&&Math.hypot(x-home.x,z-home.z)<ENTITIES.hq.radius+1.5)z+=z<home.z?-4.5:4.5;
      const u=sim.spawn(kind,team,sim.project(kind,{x,z}));u.hold=true;
      if(nextMode==='advance')executeCommand(sim,{type:'order',payload:{ids:[u.id],point:{x:mid+side*3+1.6,z:u.z}}},team);
    }
  }
  initialCounts=counts();initialPositions=new Map(sim.units.map(u=>[u.id,{x:u.x,z:u.z}]));
  if(initialCounts.army!==32*UNIT_CAP||initialCounts.hq!==32)throw new Error('压力场景初始兵力不符合 32 × 60 + 32 HQ');
  battle.reset(sim);battle.group.visible=true;setCamera();battle.update(sim,0,selected,camera);
  $('benchmark-mode').value=mode;$('benchmark-camera').value=cameraMode;
  $('benchmark-live').textContent=`${MODES[mode]} / ${CAMERAS[cameraMode]} · ${initialCounts.total} entities\n准备就绪 · 完整模型 ${battle.actors.size} / 70`;
}
function setCamera(){
  const w=sim.world,cx=(w.minX+w.maxX)/2,cz=(w.minZ+w.maxZ)/2;
  if(cameraMode==='overview'){
    const verticalFov=T.MathUtils.degToRad(camera.fov),height=(w.maxX-w.minX)/(2*Math.tan(verticalFov/2)*camera.aspect)*1.08;
    camera.position.set(cx,height,cz+height*.23);camera.lookAt(cx,0,cz);lightTarget.set(cx,0,cz);
  }else{
    const x=(sim.spawnLocations[14].x+sim.spawnLocations[15].x)/2;
    camera.position.set(x+9,39,45);camera.lookAt(x,0,1);lightTarget.set(x,0,1);
  }
  sun.position.set(lightTarget.x-25,65,lightTarget.z+30);sun.target.position.copy(lightTarget);sun.target.updateMatrixWorld();camera.updateMatrixWorld();
}
function resize(){
  const {width,height}=stage.getBoundingClientRect();if(!width||!height)return;
  if(active?.phase==='running')stop('窗口尺寸在采样中改变；本次结果无效。');
  renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix();if(sim)setCamera();
}
function cleanupGPU(){for(const item of pendingGPU)gl.deleteQuery(item.query);pendingGPU=[];}
function collectGPU(){
  if(!ext)return;
  if(gl.getParameter(ext.GPU_DISJOINT_EXT)){gpuDisjoint=true;cleanupGPU();return;}
  while(pendingGPU.length&&gl.getQueryParameter(pendingGPU[0].query,gl.QUERY_RESULT_AVAILABLE)){
    const {query,run}=pendingGPU.shift(),ms=gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6;gl.deleteQuery(query);run.gpu.push(ms);
  }
}
function render(measuredRun=null){
  renderer.info.reset();let query=null;
  if(measuredRun&&ext&&!gpuDisjoint&&pendingGPU.length<32){query=gl.createQuery();gl.beginQuery(ext.TIME_ELAPSED_EXT,query);}
  const start=performance.now();renderer.render(scene,camera);const cpu=performance.now()-start;
  if(query){gl.endQuery(ext.TIME_ELAPSED_EXT);pendingGPU.push({query,run:measuredRun});}
  return cpu;
}
function deviceInfo(){
  const debug=gl.getExtension('WEBGL_debug_renderer_info');
  return{userAgent:navigator.userAgent,hardwareConcurrency:navigator.hardwareConcurrency??null,deviceMemoryGiB:navigator.deviceMemory??null,gpu:debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),webglVersion:gl.getParameter(gl.VERSION),viewportCss:{width:stage.clientWidth,height:stage.clientHeight},drawingBuffer:{width:renderer.domElement.width,height:renderer.domElement.height},pixelRatio:renderer.getPixelRatio(),antialias:gl.getContextAttributes().antialias,shadows:'PCF 2048²',postprocessing:false,gpuTimerSupported:!!ext};
}
async function beginRun(options={}){
  if(active)throw new Error('已有采样正在运行');
  const nextMode=options.mode??$('benchmark-mode').value,nextCamera=options.camera??$('benchmark-camera').value;
  if(!Object.hasOwn(MODES,nextMode)||!Object.hasOwn(CAMERAS,nextCamera))throw new Error('无效场景或镜头');
  cleanupGPU();gpuDisjoint=false;simulationWorker?.dispose();simulationWorker=null;workerEvents=[];workerMetrics=null;workerReceiptTimes=[];execution=$('benchmark-execution').value;createScenario(nextMode,nextCamera);controlsDisabled(true);
  if(execution==='worker'){
    setStatus('loading','加载独立模拟线程…');
    simulationWorker=new SimulationWorkerClient({onSnapshot:(next,events,metrics)=>{sim=next;workerMetrics=metrics;workerEvents.push(...events);workerReceiptTimes.push(metrics.clientRestoreMs);},onError:fail});
    await simulationWorker.load(serializeBattle(sim),{team:null});
  }
  output.textContent=JSON.stringify({status:'warming',mode,camera:cameraMode,initial:initialCounts},null,2);
  setStatus('warming',`${MODES[mode]} / ${CAMERAS[cameraMode]} · 静态预热 2 秒…`);$('benchmark-progress').value=0;
  return new Promise(resolve=>{active={phase:'warming',resolve,warmupStart:performance.now(),startedAt:null,endedAt:null,lastSample:null,frames:[],main:[],ticks:[],simulationFrames:[],stepCounts:[],eventCollection:[],eventDispatch:[],gpuPolling:[],otherWork:[],view:[],render:[],gpu:[],calls:[],triangles:[],actors:[],strategic:[],projectiles:[],alive:[],rawEvents:0,dispatchedEvents:0,visibleEvents:0,maxDebt:0,debt:0,steps:0,shots:0,hits:0,longFrames:0,statsAt:0,execution,device:deviceInfo(),initial:{...initialCounts},mode,camera:cameraMode};});
}
async function run(options={}){if(suite)throw new Error('六场采样正在进行');return beginRun(options);}
async function runSuite(){
  if(active||suite)throw new Error('已有采样正在运行');
  const runSet={cancelled:false,results:[]};suite=runSet;
  for(const m of Object.keys(MODES))for(const c of Object.keys(CAMERAS)){
    if(runSet.cancelled)break;
    const result=await beginRun({mode:m,camera:c});runSet.results.push(result);
    if(!result.valid)runSet.cancelled=true;
  }
  suite=null;const result={fixture:'wanxiang-rts-webgl-32x60',kind:'suite',valid:!runSet.cancelled,completedRuns:runSet.results.length,results:runSet.results};
  writeResult(result);setStatus(runSet.cancelled?'cancelled':'completed',runSet.cancelled?'连续采样已停止。':'六场采样完成；每场独立初始兵力。');controlsDisabled(false);return result;
}
function finish(valid=true,reason=null){
  const r=active;if(!r)return;r.endedAt??=performance.now();const final=counts(),duration=(r.endedAt-(r.startedAt??r.endedAt))/1000;
  let displacement=0,moved=0;for(const u of sim.units){const p=initialPositions.get(u.id);if(!p||ENTITIES[u.kind].structure)continue;const d=Math.hypot(u.x-p.x,u.z-p.z);displacement+=d;if(d>.5)moved++;}
  const result={fixture:'wanxiang-rts-webgl-32x60',benchmarkRevision:4,mapId:LEGACY_MAP_ID,execution:r.execution,kind:'single',valid,reason,recordedAt:new Date().toISOString(),mode:r.mode,camera:r.camera,
    scope:'Single browser QA fixture (execution field distinguishes main-thread and independent Worker simulation). Not 32 network clients. Stock game profiles and real combat/navigation; no damage overrides, respawn, healing or production shortcuts during sampling.',
    device:r.device,scenario:{players:32,armyPerPlayer:60,compositionPerPlayer:COMPOSITION,initial:r.initial,final,fullActorCap:70,world:{...sim.world},simulationTickHz:20},
    timing:{warmupSeconds:2,requestedWallSeconds:15,measuredWallSeconds:round(duration),simulatedSeconds:round(sim.time),simulationSteps:r.steps,achievedSimulationHz:duration?round(r.steps/duration):null,backlogSeconds:round(Math.max(0,duration-sim.time)),maxBacklogSeconds:round(r.maxDebt),stepsPerFrame:metrics(r.stepCounts),stepsPerFrameSafetyLimit:r.execution==='worker'?0:MAX_STEPS_PER_FRAME,droppedSimulationTicks:0},
    frames:{count:r.frames.length,fps:duration?round(r.frames.length/duration):null,frameTimeMs:metrics(r.frames),over50ms:r.longFrames},
    cpu:{mainThreadWorkMs:metrics(r.main),simulationTickMs:r.execution==='worker'?{samples:workerMetrics?.ticks.count??0,mean:round(workerMetrics?.ticks.mean),p95:round(workerMetrics?.ticks.p95),max:round(workerMetrics?.ticks.max),thread:'worker'}:metrics(r.ticks),simulationPerFrameMs:metrics(r.simulationFrames),eventCollectionMs:metrics(r.eventCollection),eventDispatchMs:metrics(r.eventDispatch),gpuQueryPollingMs:metrics(r.gpuPolling),viewUpdateMs:metrics(r.view),renderSubmitMs:metrics(r.render),otherFrameWorkMs:metrics(r.otherWork)},
    worker:r.execution==='worker'?{...workerMetrics,clientRestore:metrics(workerReceiptTimes),snapshotHz:10,independentAuthority:true}:null,
    gpu:{available:!!ext&&!gpuDisjoint,disjoint:gpuDisjoint,renderMs:gpuDisjoint?metrics([]):metrics(r.gpu),pendingSamples:pendingGPU.length,unavailableReason:!ext?'EXT_disjoint_timer_query_webgl2 is not supported':gpuDisjoint?'GPU clock disjoint invalidated this run':null},
    rendering:{drawCallsPerFrame:metrics(r.calls),trianglesPerFrame:metrics(r.triangles),fullActors:metrics(r.actors),fullActorCapRespected:r.actors.every(n=>n<=70),strategicEntities:metrics(r.strategic),visibleProjectiles:metrics(r.projectiles),liveEntities:metrics(r.alive),rendererMemory:{...renderer.info.memory}},
    activity:{shots:r.shots,projectileImpacts:r.hits,rawSimulationEvents:r.rawEvents,dispatchedPresentationEvents:r.dispatchedEvents,visiblePresentationEvents:r.visibleEvents,coalescedPresentationEvents:r.rawEvents-r.dispatchedEvents,lostArmy:r.initial.army-final.army,lostHQ:r.initial.hq-final.hq,unitsMovedOverHalfMeter:moved,totalDisplacementMeters:round(displacement)},
    interpretation:'rAF intervals include browser scheduling, simulation and WebGL presentation; CPU work excludes waiting. simulationTickMs is per tick; all other CPU components are per rendered frame. All fixed simulation ticks and raw events are retained; the shared BattleView eventBatch coalesces transient presentation events once per displayed frame. Backlog includes the last frame work. GPU time uses asynchronous timer queries only when available. Combat naturally lowers live entity count. No claim of 60 FPS or network throughput is implied.'};
  active=null;cleanupGPU();writeResult(result);setStatus(valid?'completed':'cancelled',valid?`${MODES[r.mode]} / ${CAMERAS[r.camera]} 完成 · ${result.frames.fps} FPS · p95 ${result.frames.frameTimeMs.p95} ms`:`已停止 · ${reason}`);controlsDisabled(!!suite);r.resolve(result);
}
function stop(reason='手动停止；本次未完成 15 秒采样。'){if(suite)suite.cancelled=true;simulationWorker?.setRunning(false).catch(()=>{});if(active)finish(false,reason);}
function tickFrame(now){
  if(execution==='worker')return tickWorkerFrame(now);
  if(disposed)return;const callbackStart=performance.now(),dt=Math.max(0,(now-lastFrame)/1000);lastFrame=now;const pollStart=performance.now();collectGPU();const pollMs=performance.now()-pollStart;
  if(document.hidden)return;
  const r=active;
  if(!r){previewElapsed+=dt;if(previewElapsed>=.05){battle.update(sim,0,selected,camera);render();previewElapsed=0;}return;}
  if(r.phase==='warming'){
    battle.update(sim,Math.min(dt,.05),selected,camera);render();
    if(performance.now()-r.warmupStart>=WARMUP_MS){r.phase='running';r.startedAt=performance.now();r.lastSample=r.startedAt;setStatus('running',`${MODES[mode]} / ${CAMERAS[cameraMode]} · 正在采样 15 秒…`);}
    return;
  }
  if(r.phase==='draining'){if(!pendingGPU.length||performance.now()-r.drainStart>1000)finish();return;}
  const elapsed=callbackStart-r.lastSample;r.lastSample=callbackStart;r.frames.push(elapsed);if(elapsed>50)r.longFrames++;
  // No dt clamping or skipped ticks: overload remains explicit simulation debt.
  r.debt+=elapsed/1000;let steps=0,simulationMs=0,collectionMs=0;const frameEvents=[];
  while(r.debt+1e-9>=STEP&&steps<MAX_STEPS_PER_FRAME){const start=performance.now();sim.tick(STEP);const tickMs=performance.now()-start;r.ticks.push(tickMs);simulationMs+=tickMs;r.steps++;steps++;r.debt=Math.max(0,r.debt-STEP);const collectStart=performance.now();for(const e of sim.events){if(e.type==='shot')r.shots++;if(e.type==='impact')r.hits++;frameEvents.push(e);}collectionMs+=performance.now()-collectStart;}
  // Age previous-frame effects before making this frame's fresh flashes. At
  // low FPS, clamping this delta would stretch a 0.1 s flash across many seconds.
  const updateStart=performance.now();battle.update(sim,elapsed/1000,selected,camera);const viewMs=performance.now()-updateStart;r.view.push(viewMs);
  const dispatchStart=performance.now();let batch;
  if(battle.eventBatch)batch=battle.eventBatch(frameEvents);
  else{let visible=0;for(const event of frameEvents)if(battle.event(event)!==false)visible++;batch={raw:frameEvents.length,dispatched:frameEvents.length,visible};}
  const dispatchMs=performance.now()-dispatchStart,renderMs=render(r);r.render.push(renderMs);r.rawEvents+=frameEvents.length;r.dispatchedEvents+=batch?.dispatched??frameEvents.length;r.visibleEvents+=batch?.visible??0;
  r.simulationFrames.push(simulationMs);r.stepCounts.push(steps);r.eventCollection.push(collectionMs);r.eventDispatch.push(dispatchMs);r.gpuPolling.push(pollMs);
  const presentation=battle.presentation;r.calls.push(renderer.info.render.calls);r.triangles.push(renderer.info.render.triangles);r.actors.push(presentation.fullActors);r.strategic.push(presentation.strategicCount);r.projectiles.push(presentation.projectileCount);r.alive.push(presentation.visibleCount);
  const elapsedWall=performance.now()-r.startedAt;$('benchmark-progress').value=Math.min(15,elapsedWall/1000);
  if(elapsedWall-r.statsAt>300){r.statsAt=elapsedWall;$('benchmark-live').textContent=`${MODES[mode]} / ${CAMERAS[cameraMode]} · ${(elapsedWall/1000).toFixed(1)} / 15.0 s\n${(r.frames.length/(elapsedWall/1000)).toFixed(1)} FPS · 模拟 ${sim.time.toFixed(2)} s · 积压 ${Math.max(0,elapsedWall/1000-sim.time).toFixed(2)} s\n存活 ${presentation.visibleCount} / 1952 · 完整模型 ${presentation.fullActors} / 70 · draw calls ${renderer.info.render.calls}`;}
  const end=performance.now(),workMs=end-callbackStart;r.main.push(workMs);r.otherWork.push(Math.max(0,workMs-simulationMs-collectionMs-dispatchMs-pollMs-viewMs-renderMs));r.maxDebt=Math.max(r.maxDebt,(end-r.startedAt)/1000-sim.time);
  if(end-r.startedAt>=DURATION_MS){r.endedAt=end;r.phase='draining';r.drainStart=end;setStatus('running','采样完成，读取异步 GPU 计时…');}
}
function tickWorkerFrame(now){
  if(disposed)return;const callbackStart=performance.now(),dt=Math.max(0,(now-lastFrame)/1000);lastFrame=now;const pollStart=performance.now();collectGPU();const pollMs=performance.now()-pollStart;
  if(document.hidden||!sim)return;const r=active;
  if(!r){previewElapsed+=dt;if(previewElapsed>=.05){battle.update(sim,0,selected,camera);render();previewElapsed=0;}return;}
  if(r.phase==='warming'){
    battle.update(sim,Math.min(dt,.05),selected,camera);render();
    if(performance.now()-r.warmupStart>=WARMUP_MS){r.phase='starting';workerEvents=[];workerReceiptTimes=[];simulationWorker.setRunning(true).then(()=>{if(active!==r)return;r.phase='running';r.startedAt=performance.now();r.lastSample=r.startedAt;setStatus('running',`${MODES[mode]} / ${CAMERAS[cameraMode]} · 独立线程采样 15 秒…`);}).catch(fail);}return;
  }
  if(r.phase==='starting'||r.phase==='stopping')return;
  if(r.phase==='draining'){if(!pendingGPU.length||performance.now()-r.drainStart>1000)finish();return;}
  const elapsed=callbackStart-r.lastSample;r.lastSample=callbackStart;r.frames.push(elapsed);if(elapsed>50)r.longFrames++;
  const frameEvents=workerEvents;workerEvents=[];const updateStart=performance.now();battle.update(sim,elapsed/1000,selected,camera);const viewMs=performance.now()-updateStart;r.view.push(viewMs);
  const dispatchStart=performance.now(),batch=battle.eventBatch(frameEvents),dispatchMs=performance.now()-dispatchStart,renderMs=render(r);r.render.push(renderMs);r.rawEvents+=frameEvents.length;r.dispatchedEvents+=batch.dispatched;r.visibleEvents+=batch.visible;
  r.simulationFrames.push(0);r.stepCounts.push(0);r.eventCollection.push(0);r.eventDispatch.push(dispatchMs);r.gpuPolling.push(pollMs);
  const p=battle.presentation;r.calls.push(renderer.info.render.calls);r.triangles.push(renderer.info.render.triangles);r.actors.push(p.fullActors);r.strategic.push(p.strategicCount);r.projectiles.push(p.projectileCount);r.alive.push(p.visibleCount);
  r.steps=workerMetrics?.steps??0;r.shots=workerMetrics?.shots??0;r.hits=workerMetrics?.impacts??0;r.debt=workerMetrics?.backlogSeconds??0;
  const wall=performance.now()-r.startedAt;$('benchmark-progress').value=Math.min(15,wall/1000);
  if(wall-r.statsAt>300){r.statsAt=wall;$('benchmark-live').textContent=`${MODES[mode]} / ${CAMERAS[cameraMode]} · ${(wall/1000).toFixed(1)} / 15.0 s · Worker\n${(r.frames.length/(wall/1000)).toFixed(1)} FPS · 模拟 ${sim.time.toFixed(2)} s · 积压 ${r.debt.toFixed(2)} s\n存活 ${p.visibleCount} / 1952 · 完整模型 ${p.fullActors} / 70 · draw calls ${renderer.info.render.calls}`;}
  const end=performance.now(),workMs=end-callbackStart;r.main.push(workMs);r.otherWork.push(Math.max(0,workMs-dispatchMs-pollMs-viewMs-renderMs));r.maxDebt=Math.max(r.maxDebt,r.debt);
  if(end-r.startedAt>=DURATION_MS){r.phase='stopping';simulationWorker.setRunning(false).then(()=>{if(active!==r)return;r.endedAt=performance.now();r.steps=workerMetrics.steps;r.shots=workerMetrics.shots;r.hits=workerMetrics.impacts;r.debt=workerMetrics.backlogSeconds;r.maxDebt=Math.max(r.maxDebt,r.debt);r.phase='draining';r.drainStart=r.endedAt;setStatus('running','采样完成，读取工作线程与 GPU 计时…');}).catch(fail);}
}
function fail(error){console.error(error);if(active)stop(String(error.message??error));setStatus('error','压力测试发生错误');$('benchmark-error').hidden=false;$('benchmark-error').textContent=String(error.stack??error);if(!lastResult)output.textContent=JSON.stringify({status:'error',message:String(error.message??error)},null,2);}

try{
  renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.03;renderer.outputColorSpace=T.SRGBColorSpace;renderer.info.autoReset=false;
  stage.append(renderer.domElement);gl=renderer.getContext();ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
  scene=new T.Scene();scene.background=new T.Color('#b9c9b1');camera=new T.PerspectiveCamera(34,1,.1,12000);lightTarget=new T.Vector3();
  sun=new T.DirectionalLight('#fff4dd',2.7);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-55,right:55,top:55,bottom:-55,near:.5,far:180});sun.shadow.camera.updateProjectionMatrix();sun.shadow.bias=-.0002;sun.shadow.normalBias=.025;scene.add(sun,sun.target,new T.HemisphereLight('#daeff5','#94a27e',1.2));const rim=new T.DirectionalLight('#eaffee',1.5);rim.position.set(5,5,-6);scene.add(rim);
  battle=new BattleView(scene,{strategic:true,localTeam:null,maxActors:70});resize();
  const query=new URLSearchParams(location.search);mode=Object.hasOwn(MODES,query.get('mode'))?query.get('mode'):'idle';cameraMode=Object.hasOwn(CAMERAS,query.get('camera'))?query.get('camera'):'local';createScenario(mode,cameraMode);
  new ResizeObserver(resize).observe(stage);setStatus('ready','准备就绪 · 选择场景和镜头后开始采样');output.textContent=JSON.stringify({status:'ready',fixture:'32 teams × 60 army + 32 HQ',networkClients:false,mode,camera:cameraMode,gpuTimerSupported:!!ext},null,2);
  $('benchmark-run').onclick=()=>run().catch(fail);$('benchmark-suite').onclick=()=>runSuite().catch(fail);$('benchmark-stop').onclick=()=>stop();
  for(const id of ['benchmark-mode','benchmark-camera'])$(id).onchange=()=>{if(active)return;createScenario($('benchmark-mode').value,$('benchmark-camera').value);setStatus('ready','场景已重置；点击运行开始独立采样');};
  $('benchmark-download').onclick=()=>{if(!lastResult)return;if(downloadUrl)URL.revokeObjectURL(downloadUrl);downloadUrl=URL.createObjectURL(new Blob([JSON.stringify(lastResult,null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=downloadUrl;link.download=`wanxiang-32x60-${lastResult.kind==='suite'?'suite':`${lastResult.mode}-${lastResult.camera}`}.json`;link.click();};
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&active)stop('页面进入后台；本次帧率结果无效。');});renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();fail(new Error('WebGL 上下文丢失，请刷新压力测试页。'));});
  window.benchmark={run,runSuite,stop,getResult:()=>lastResult,getState:()=>({status:output.dataset.status,mode,camera:cameraMode,counts:counts(),presentation:{...battle.presentation}})};
  renderer.setAnimationLoop(now=>{try{tickFrame(now);}catch(error){renderer.setAnimationLoop(null);fail(error);}});
  if(query.get('autorun')==='1')run().catch(fail);else if(query.get('suite')==='1')runSuite().catch(fail);
}catch(error){fail(error);}
window.addEventListener('pagehide',()=>{disposed=true;simulationWorker?.dispose();stop('页面已关闭');renderer?.setAnimationLoop(null);if(gl)cleanupGPU();battle?.dispose();renderer?.dispose();if(downloadUrl)URL.revokeObjectURL(downloadUrl);});
