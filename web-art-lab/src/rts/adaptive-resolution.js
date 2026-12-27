export function createAdaptiveResolution(){
 let scale=1,lastChange=null,stableSince=null,windowStart=null,frames=0,elapsedTotal=0,costTotal=0;
 let slowSince=null,slowFrames=0;
 function clearWindow(){windowStart=null;frames=elapsedTotal=costTotal=0;}
 function clearSlow(){slowSince=null;slowFrames=0;}
 function reset(){scale=1;lastChange=stableSince=null;clearWindow();clearSlow();}
 function change(now,delta){
  const next=Math.max(.6,Math.min(1,Math.round((scale+delta)*100)/100));
  if(next===scale)return false;
  scale=next;lastChange=now;clearWindow();clearSlow();return true;
 }
 function sample(now,{enabled=false,elapsedMs=0,costMs=0}={}){
  if(!enabled||!Number.isFinite(now)||!Number.isFinite(elapsedMs)||!Number.isFinite(costMs)||elapsedMs<=0||costMs<0){
   clearWindow();clearSlow();stableSince=null;lastChange=Number.isFinite(now)?now:null;return false;
  }
  if(lastChange===null||now<lastChange){lastChange=now;stableSince=null;clearWindow();clearSlow();}
  // A very slow phone can miss the normal 30-frame window indefinitely.
  // Require both a run of slow frames and elapsed time so loading a shader
  // or returning from the background cannot trigger a drop on its own.
  if(elapsedMs>=75||costMs>=50){
   stableSince=null;slowSince??=now;slowFrames++;
   if(slowFrames>=6&&now-slowSince>=1500&&now-lastChange>=2000)return change(now,-.15);
  }else clearSlow();
  if(elapsedMs>250){clearWindow();return false;}
  windowStart??=now;frames++;elapsedTotal+=elapsedMs;costTotal+=costMs;
  if(now-windowStart<2000||frames<30)return false;
  const elapsed=elapsedTotal/frames,cost=costTotal/frames,start=windowStart;clearWindow();
  if(elapsed>38||cost>24){
   stableSince=null;
   if(now-lastChange>=6000)return change(now,-.15);
  }else if(elapsed<34.5&&cost<14){
   stableSince??=start;
   if(now-stableSince>=20000&&now-lastChange>=20000)return change(now,.05);
  }else stableSince=null;
  return false;
 }
 return{reset,sample,get scale(){return scale;}};
}
