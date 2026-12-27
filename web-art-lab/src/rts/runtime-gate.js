// Choosing a battlefield may fetch modules. A real route (or a deployment)
// is the only operation allowed to create the renderer and native game state.
export function createRuntimeGate(load,mount){
 let modules=null,opening=null,current=null,closed=false;
 function prepare(){
  if(closed)return Promise.reject(new Error('游戏已退出'));
  modules??=Promise.resolve().then(load).catch(error=>{modules=null;throw error;});
  return modules;
 }
 function open(){
  if(closed)return Promise.reject(new Error('游戏已退出'));
  if(current)return Promise.resolve(current);
  opening??=prepare().then(module=>{
   if(closed)throw new Error('游戏已退出');
   current=mount(module);
   return current;
  }).finally(()=>{opening=null;});
  return opening;
 }
 async function dispose(){
  if(closed)return;
  closed=true;
  await current?.dispose();
 }
 return {get current(){return current;},prepare,open,dispose};
}
