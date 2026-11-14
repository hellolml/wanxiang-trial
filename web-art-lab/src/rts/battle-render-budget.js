import {createFrameLimiter} from './frame-limiter.js';

const budgets=Object.freeze({
 desktop:Object.freeze({actors:16,closeActors:24,triangles:300000,closeTriangles:600000,tacticalActors:160,tacticalTriangles:900000,effects:32,effectDraws:160,effectEvents:12,projectiles:24}),
 performance:Object.freeze({actors:8,closeActors:12,triangles:100000,closeTriangles:180000,tacticalActors:48,tacticalTriangles:160000,effects:12,effectDraws:48,effectEvents:6,projectiles:12}),
 balanced:Object.freeze({actors:12,closeActors:16,triangles:180000,closeTriangles:300000,tacticalActors:80,tacticalTriangles:360000,effects:20,effectDraws:80,effectEvents:8,projectiles:16}),
 high:Object.freeze({actors:16,closeActors:24,triangles:300000,closeTriangles:600000,tacticalActors:120,tacticalTriangles:640000,effects:28,effectDraws:112,effectEvents:10,projectiles:24}),
 crowdedPerformance:Object.freeze({actors:6,closeActors:8,triangles:80000,closeTriangles:120000,tacticalActors:32,tacticalTriangles:100000,effects:8,effectDraws:32,effectEvents:4,projectiles:8}),
 crowdedBalanced:Object.freeze({actors:8,closeActors:12,triangles:120000,closeTriangles:180000,tacticalActors:48,tacticalTriangles:200000,effects:12,effectDraws:48,effectEvents:6,projectiles:12}),
 crowdedHigh:Object.freeze({actors:12,closeActors:16,triangles:180000,closeTriangles:300000,tacticalActors:80,tacticalTriangles:360000,effects:20,effectDraws:80,effectEvents:8,projectiles:16})
});

export function battleRenderBudget({mobile=false,quality='balanced',crowded=false}={}){
 if(!mobile)return budgets.desktop;
 const name=['performance','balanced','high'].includes(quality)?quality:'balanced';
 return budgets[crowded?'crowded'+name[0].toUpperCase()+name.slice(1):name];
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
