import {createFrameLimiter} from './frame-limiter.js';

const budgets=Object.freeze({
 desktop:Object.freeze({actors:16,closeActors:24,triangles:300000,closeTriangles:600000,tacticalActors:160,tacticalTriangles:900000,effects:32,effectDraws:160,effectEvents:12,projectiles:24}),
 performance:Object.freeze({resourceHeight:126,tacticalHeight:67,tacticalShadows:false,actors:7,closeActors:10,triangles:90000,closeTriangles:150000,tacticalActors:32,tacticalTriangles:128000,effects:12,effectDraws:48,effectEvents:6,projectiles:12}),
 balanced:Object.freeze({resourceHeight:186,tacticalHeight:91,actors:12,closeActors:16,triangles:180000,closeTriangles:300000,tacticalActors:56,tacticalTriangles:240000,effects:20,effectDraws:80,effectEvents:8,projectiles:16}),
 high:Object.freeze({resourceHeight:260,actors:16,closeActors:24,triangles:300000,closeTriangles:600000,tacticalActors:120,tacticalTriangles:640000,effects:28,effectDraws:112,effectEvents:10,projectiles:24}),
 crowdedPerformance:Object.freeze({resourceHeight:126,tacticalHeight:58,tacticalShadows:false,actors:4,closeActors:6,triangles:60000,closeTriangles:96000,tacticalActors:18,tacticalTriangles:68000,effects:8,effectDraws:32,effectEvents:4,projectiles:8}),
 crowdedBalanced:Object.freeze({resourceHeight:186,tacticalHeight:79,tacticalShadows:false,actors:7,closeActors:10,triangles:100000,closeTriangles:160000,tacticalActors:32,tacticalTriangles:128000,effects:12,effectDraws:48,effectEvents:6,projectiles:12}),
 crowdedHigh:Object.freeze({resourceHeight:260,tacticalHeight:97,actors:12,closeActors:16,triangles:180000,closeTriangles:300000,tacticalActors:64,tacticalTriangles:280000,effects:20,effectDraws:80,effectEvents:8,projectiles:16})
});

export function battleRenderBudget({mobile=false,quality='balanced',crowded=false}={}){
 if(!mobile)return budgets.desktop;
 const name=['performance','balanced','high'].includes(quality)?quality:'balanced';
 return budgets[crowded?'crowded'+name[0].toUpperCase()+name.slice(1):name];
}

// Keep the saved preference intact. Under sustained load, pixels alone
// cannot buy back the vertex work of forests or hundreds of units.
export function battleModelQuality(quality,scale=1){
 if(scale<.75)return 'performance';
 if(scale<.95&&quality==='high')return 'balanced';
 return quality;
}

export function battleFrameLimit(maxFPS,mobile=false,mode='gallery',{active=true,interactive=false}={}){
 return mobile?Math.min(maxFPS,mode==='rts'?active||interactive?30:10:Infinity):0;
}

export function createShadowCadence(){
 const limiter=createFrameLimiter();
 return{reset:limiter.reset,shouldUpdate(now,{mobile=false,mode='gallery',enabled=true}={}){
  if(!enabled){limiter.reset();return false;}
  return limiter.shouldRender(now,mobile&&mode==='rts'?12:0);
 }};
}
