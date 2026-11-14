// A backdrop click cancels a dialog without activating anything beneath it.
// Require both ends outside so dragging a slider/text selection cannot dismiss it.
export function installDialogDismiss(document){
 let pressed=null;
 const outside=(dialog,event)=>{
  const r=dialog.getBoundingClientRect();
  return event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom;
 };
 const down=event=>{
  pressed=null;
  if(event.button!==0)return;
  const dialog=event.target?.closest?.('dialog[open]');
  if(dialog&&outside(dialog,event))pressed=dialog;
 };
 const click=event=>{
  const dialog=pressed;pressed=null;
  if(!dialog?.open||event.target!==dialog||!outside(dialog,event))return;
  event.preventDefault();event.stopImmediatePropagation();dialog.close();
 };
 const cancel=()=>{pressed=null;};
 document.addEventListener('pointerdown',down,true);
 document.addEventListener('click',click,true);
 document.addEventListener('pointercancel',cancel,true);
 return()=>{
  document.removeEventListener('pointerdown',down,true);
  document.removeEventListener('click',click,true);
  document.removeEventListener('pointercancel',cancel,true);
 };
}
