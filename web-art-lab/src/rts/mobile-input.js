// Pointer-only touch routing: mouse/pen events continue to OrbitControls and
// the desktop RTS handlers. Two fingers define opposite selection corners;
// after the first release, remaining fingers only finish that gesture.
export function createRTSTouchInput({view,isActive,pointForEvent=e=>({x:e.clientX,y:e.clientY}),isBoxMode=()=>false,canLongPress=()=>true,canTwoFingerBox=()=>true,onTap=()=>{},onLongPress=()=>{},onBox=()=>{},onBoxPreview=()=>{},onCamera=()=>{},onPreview=()=>{},onReset=()=>{},schedule=setTimeout,unschedule=clearTimeout,longPressDelay=420,dragThreshold=9}){
 const pointers=new Map(),listeners=[];
 let start=null,startTime=null,previous=null,moved=false,multi=false,multiBox=false,multiDone=false,longFired=false,longTimer=null,disposed=false;
 const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
 const eventTime=e=>Number.isFinite(e.timeStamp)&&e.timeStamp>=0?e.timeStamp:null;
 const cancelTimer=()=>{if(longTimer!==null){unschedule(longTimer);longTimer=null;}};
 const pair=()=>[...pointers.values()].slice(0,2);
 function reset(){cancelTimer();const ids=[...pointers.keys()],hadGesture=!!start||ids.length>0;pointers.clear();start=previous=null;startTime=null;moved=multi=multiBox=multiDone=longFired=false;for(const id of ids){try{if(view.hasPointerCapture?.(id))view.releasePointerCapture(id);}catch{}}onReset({hadGesture});}
 function consume(e){e.preventDefault();e.stopImmediatePropagation();}
 function recoverQueuedHold(e){
  const time=eventTime(e);
  // Rendering can delay both input and the timer. Recover only a still-pending,
  // single-finger hold, using the same event clock as pointerdown.
  if(longTimer===null||longFired||moved||multi||pointers.size!==1||startTime===null||time===null||time-startTime<longPressDelay||isBoxMode()||!canLongPress())return;
  cancelTimer();longFired=true;onLongPress(start);onBoxPreview(start,previous);
 }
 function down(e){
  if(disposed||e.pointerType!=='touch'||!isActive())return;
  consume(e);const p=pointForEvent(e);pointers.set(e.pointerId,p);try{view.setPointerCapture(e.pointerId);}catch{}
  if(pointers.size===1&&!multi){start=previous=p;startTime=eventTime(e);moved=false;longFired=false;onPreview(p);if(!isBoxMode()&&canLongPress())longTimer=schedule(()=>{longTimer=null;if(!isActive()){reset();return;}if(pointers.size===1&&!moved&&!multi){longFired=true;onLongPress(p);onBoxPreview(start,previous);}},longPressDelay);}
  else{cancelTimer();moved=true;longFired=false;multiBox=!multi&&pointers.size===2&&canTwoFingerBox();multi=true;if(multiBox)onBoxPreview(...pair());else onBoxPreview(null,null);}
 }
 function move(e){
  if(e.pointerType!=='touch'||!pointers.has(e.pointerId))return;
  consume(e);if(!isActive()){reset();return;}const p=pointForEvent(e);pointers.set(e.pointerId,p);
  if(multi){if(multiBox&&!multiDone&&pointers.size===2){if(canTwoFingerBox())onBoxPreview(...pair());else{multiBox=false;onBoxPreview(null,null);}}return;}
  if(!moved&&distance(start,p)>dragThreshold){
   // The last sample in a coalesced move may arrive long after a fast drag
   // actually started. Use its first significant sample to avoid boxing it.
   const firstMove=e.getCoalescedEvents?.().find(sample=>distance(start,pointForEvent(sample))>dragThreshold)??e;
   recoverQueuedHold(firstMove);moved=true;cancelTimer();
  }
  if(longFired||moved&&isBoxMode())onBoxPreview(start,p);
  else if(moved)onCamera({from:previous,to:p,scale:1});
  else onPreview(p);
  previous=p;
 }
 function up(e){
  if(e.pointerType!=='touch'||!pointers.has(e.pointerId))return;
  consume(e);const p=pointForEvent(e),valid=isActive();pointers.set(e.pointerId,p);if(valid&&!multi)recoverQueuedHold(e);cancelTimer();
  const corners=multi&&valid&&multiBox&&!multiDone&&pointers.size===2&&canTwoFingerBox()?pair():null;
  if(multi)multiDone=true;pointers.delete(e.pointerId);try{if(view.hasPointerCapture?.(e.pointerId))view.releasePointerCapture(e.pointerId);}catch{}
  if(multi){onBoxPreview(null,null);if(!pointers.size)reset();if(corners)onBox(...corners);return;}
  const origin=start,dragged=moved||!!origin&&distance(origin,p)>dragThreshold,held=longFired,boxed=isBoxMode();
  reset();if(!valid||!origin)return;
  if(held||boxed&&dragged)onBox(origin,p);else if(!dragged)onTap(p);
 }
 function abort(e){if(e.pointerType==='touch'&&pointers.has(e.pointerId)){consume(e);reset();}}
 for(const [type,handler]of [['pointerdown',down],['pointermove',move],['pointerup',up],['pointercancel',abort],['lostpointercapture',abort]]){view.addEventListener(type,handler,{capture:true,passive:false});listeners.push([type,handler]);}
 return {reset,get active(){return pointers.size>0;},dispose(){if(disposed)return;disposed=true;reset();for(const [type,handler]of listeners)view.removeEventListener(type,handler,true);}};
}
