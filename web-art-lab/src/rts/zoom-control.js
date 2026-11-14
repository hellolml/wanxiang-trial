/** Slider increases toward the near view. Log distance gives uniform perceived zoom. */
export function zoomDistance(value,min,max){
 if(!Number.isFinite(min)||!Number.isFinite(max)||min<=0||max<min)throw new RangeError('Invalid camera zoom bounds');
 const t=Math.max(0,Math.min(1,Number.isFinite(value)?value:0));return max*Math.pow(min/max,t);
}
export function zoomPosition(distance,min,max){
 if(!Number.isFinite(min)||!Number.isFinite(max)||min<=0||max<min)throw new RangeError('Invalid camera zoom bounds');
 if(max===min)return 0;return Math.max(0,Math.min(1,Math.log(Math.max(min,Math.min(max,distance))/max)/Math.log(min/max)));
}

/** Direct track scrubbing, including touches that start away from the thumb. */
export function installZoomScrub(document,isActive,onInput){
 let drag=null;
 const update=e=>{
  const {input}=drag,r=input.getBoundingClientRect();
  if(r.width<=0)return;
  const t=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width));
  input.value=String(Math.round(Number(input.min)+t*(Number(input.max)-Number(input.min))));
  onInput({target:input});
 };
 const down=e=>{
  if(e.target?.id!=='battle-zoom-slider'||e.button!==0||drag||!isActive())return;
  e.preventDefault();e.stopPropagation();
  drag={input:e.target,id:e.pointerId};
  e.target.setPointerCapture?.(e.pointerId);update(e);
 };
 const move=e=>{if(!drag||drag.id!==e.pointerId)return;if(!isActive()){end();return;}e.preventDefault();update(e);};
 const end=()=>{if(!drag)return;const {input,id}=drag;drag=null;if(input.hasPointerCapture?.(id))input.releasePointerCapture(id);};
 const up=e=>{if(drag?.id===e.pointerId){if(isActive())update(e);end();}};
 const cancel=e=>{if(drag?.id===e.pointerId)end();};
 const visibility=()=>{if(document.hidden)end();};
 const window=document.defaultView;
 document.addEventListener('pointerdown',down,true);
 document.addEventListener('pointermove',move,{capture:true,passive:false});
 document.addEventListener('pointerup',up,true);
 document.addEventListener('pointercancel',cancel,true);
 document.addEventListener('lostpointercapture',cancel,true);
 document.addEventListener('visibilitychange',visibility);
 window?.addEventListener('blur',end);window?.addEventListener('pagehide',end);
 return()=>{end();document.removeEventListener('pointerdown',down,true);document.removeEventListener('pointermove',move,true);document.removeEventListener('pointerup',up,true);document.removeEventListener('pointercancel',cancel,true);document.removeEventListener('lostpointercapture',cancel,true);document.removeEventListener('visibilitychange',visibility);window?.removeEventListener('blur',end);window?.removeEventListener('pagehide',end);};
}
