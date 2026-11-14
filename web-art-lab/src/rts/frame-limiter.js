export function createFrameLimiter(){
 let deadline=null,rate=0,previous=null;
 function reset(){deadline=previous=null;rate=0;}
 function shouldRender(now,maxFPS=0){
  if(!Number.isFinite(now)){reset();return false;}
  const nextRate=Number.isFinite(maxFPS)&&maxFPS>0?maxFPS:0;
  if(nextRate!==rate||previous!==null&&now<previous)reset();
  rate=nextRate;previous=now;
  if(!rate){deadline=null;return true;}
  const interval=1000/rate;
  if(deadline===null){deadline=now+interval;return true;}
  if(now+1e-6<deadline)return false;
  deadline+=Math.max(1,Math.floor((now-deadline+1e-6)/interval)+1)*interval;
  return true;
 }
 return{shouldRender,reset};
}
