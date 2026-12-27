// Review tools and desktop battles build synchronously. The mobile path
// runs exactly the same deterministic steps, with time for input and the
// HUD between slices. A cancelled build has never entered the renderer.
export function finishScenery(steps){
 let part;
 do{part=steps.next();}while(!part.done);
 return part.value;
}

const yieldToUI=()=>new Promise(resolve=>setTimeout(resolve,0));
export async function loadScenery(steps,active,{clock=()=>performance.now(),pause=yieldToUI}={}){
 while(active()){
  const start=clock();
  do{
   const part=steps.next();
   if(part.done)return part.value;
  }while(clock()-start<16);
  await pause();
 }
 steps.return();
 return null;
}
