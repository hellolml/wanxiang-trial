export function createAdaptiveResolution(){
 let scale=1,lastChange=null,stableSince=null,windowStart=null,frames=0,elapsedTotal=0,costTotal=0;
 function clearWindow(){windowStart=null;frames=elapsedTotal=costTotal=0;}
 function reset(){scale=1;lastChange=stableSince=null;clearWindow();}
 function sample(now,{enabled=false,elapsedMs=0,costMs=0}={}){
  if(!enabled||!Number.isFinite(now)||!Number.isFinite(elapsedMs)||!Number.isFinite(costMs)||elapsedMs<=0||elapsedMs>250||costMs<0){clearWindow();stableSince=null;lastChange=Number.isFinite(now)?now:null;return false;}
  if(lastChange===null||now<lastChange){lastChange=now;stableSince=null;clearWindow();}
  windowStart??=now;frames++;elapsedTotal+=elapsedMs;costTotal+=costMs;if(now-windowStart<2000||frames<30)return false;
  const elapsed=elapsedTotal/frames,cost=costTotal/frames,start=windowStart;clearWindow();let next=scale;
  if(elapsed>38||cost>24){stableSince=null;if(now-lastChange>=6000)next=Math.max(.6,Math.round((scale-.15)*100)/100);}
  else if(elapsed<34.5&&cost<14){stableSince??=start;if(now-stableSince>=20000&&now-lastChange>=20000)next=Math.min(1,Math.round((scale+.05)*100)/100);}
  else stableSince=null;
  if(next===scale)return false;scale=next;lastChange=now;return true;
 }
 return{reset,sample,get scale(){return scale;}};
}
