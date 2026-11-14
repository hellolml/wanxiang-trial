import * as T from 'three';
import {WeaponEffects} from './weapon-effects.js';

const physical=new Set(['bullet','shell','dual','pulse','plasma','missile','arc','bomb','torpedo']);
const support=new Set(['repair','build','drill']);
const xyz=v=>({x:v.x,y:v.y,z:v.z});

// A self-contained weapon demonstration. It shares rendering with battles but
// has no combat dependencies, targets, damage, or changes to unit statistics.
export class GalleryPreview {
 constructor(scene,onLaunch=()=>{}){this.fx=new WeaponEffects(scene);this.onLaunch=onLaunch;this.pendingShots=[];this.projectiles=[];this.firePatches=[];this.time=0;this.nextId=1;}
 get charging(){return this.pendingShots.some(job=>job.chargeUntil>this.time);}
 clear(){this.pendingShots.length=0;this.projectiles.length=0;this.firePatches.length=0;this.fx.clear();}
 fire(model,kind,level,stats){
  if(!model?.root)return;
  const profile=Object.freeze({...stats,firePatch:stats.firePatch&&typeof stats.firePatch==='object'?Object.freeze({...stats.firePatch}):stats.firePatch});
  const count=Math.max(1,Math.min(24,profile.burst??1)),interval=profile.salvoDelay??(profile.fx==='missile'?.15:0),charge=Math.max(0,profile.charge??0);
  for(let shot=0;shot<count;shot++)this.pendingShots.push({model,kind,level,profile,shot,launchAt:this.time+charge+shot*interval,chargeUntil:this.time+charge});
  // The first uncharged round responds immediately to the fire control.
  this.launchReady();this.fx.update(this,0);
 }
 launchReady(){const ready=this.pendingShots.filter(job=>job.launchAt<=this.time+1e-8);this.pendingShots=this.pendingShots.filter(job=>job.launchAt>this.time+1e-8);for(const job of ready)this.launch(job);}
 launch(job){
  const {model,kind,level,profile:d,shot}=job,fx=d.fx??'shell';model.root.updateMatrixWorld(true);
  const muzzle=model.muzzles?.[shot%(model.muzzles?.length||1)]??model.root,from=muzzle.getWorldPosition(new T.Vector3()),direction=new T.Vector3(0,0,1).applyQuaternion(muzzle.getWorldQuaternion(new T.Quaternion()));
  direction.y=0;if(direction.lengthSq()<.001)direction.set(0,0,1);direction.normalize();const side=new T.Vector3(direction.z,0,-direction.x);
  const distance=fx==='arc'?5.8:fx==='missile'?5.4:fx==='torpedo'?5:fx==='bullet'?4.2:4.6,to=from.clone().addScaledVector(direction,distance);
  if(fx==='arc'||fx==='bomb')to.y=.16;else if(fx==='torpedo')to.y=.04;
  const event={type:'shot',source:`gallery:${kind}`,fx,shot,from:xyz(from),to:xyz(to),cone:d.cone,range:Math.min(d.range??4.5,4.5)};
  this.onLaunch(from.clone(),fx);
  if(support.has(fx)){
   for(let i=0;i<Math.max(1,d.repairTargets??1);i++){const target=to.clone().addScaledVector(side,(i-(Math.max(1,d.repairTargets??1)-1)/2)*.9);this.fx.event({...event,type:'repair',fx:'repair',to:xyz(target)},from,target);}return;
  }
  if(!physical.has(fx)){
   this.fx.event(event,from,to);
   if(fx==='lightning'){let previous=to;for(let i=0;i<(d.chain??0);i++){const next=previous.clone().addScaledVector(side,i%2?-.95:1.15).addScaledVector(direction,.55);next.y=Math.max(.3,to.y+Math.sin(i+1)*.25);this.fx.event({type:'chain',fx:'lightning',from:xyz(previous),to:xyz(next)},previous,next);previous=next;}}
   if(fx==='flame'&&d.firePatch){const patch=typeof d.firePatch==='object'?d.firePatch:{duration:d.firePatch},total=patch.duration??2.5;this.firePatches.push({id:this.nextId++,x:to.x,z:to.z,radius:Math.min(1.25,patch.radius??1),remaining:total,total});}
   return;
  }
  const duration=fx==='bullet'?.5:fx==='arc'?1.1:fx==='bomb'?.95:fx==='missile'?1:fx==='torpedo'?1.05:fx==='plasma'?.85:.65;
  const p={id:this.nextId++,fx,profile:d,source:{kind,level},from:xyz(from),to:xyz(to),age:0,duration,x:from.x,y:from.y,z:from.z,vx:direction.x*distance/duration,vy:(to.y-from.y)/duration,vz:direction.z*distance/duration,side:xyz(side),arcHeight:fx==='arc'?2.3:fx==='missile'?.55:0};
  this.projectiles.push(p);this.fx.event({...event,projectile:p.id},from,to);
 }
 positionAt(p,t){const position=new T.Vector3().lerpVectors(p.from,p.to,t);
  if(p.fx==='arc')position.y+=4*p.arcHeight*t*(1-t);
  else if(p.fx==='missile'){const bend=Math.sin(Math.PI*t);position.y+=bend*p.arcHeight;position.addScaledVector(p.side,bend*Math.sin(p.id*2.4)*.35);}
  else if(p.fx==='bomb')position.y=p.from.y+(p.to.y-p.from.y)*t*t;
  else if(p.fx==='torpedo')position.y=T.MathUtils.lerp(p.from.y,p.to.y,Math.min(1,t*4));
  return position;
 }
 update(dt){
  if(!Number.isFinite(dt)||dt<0)return;this.time+=dt;
  for(const patch of this.firePatches)patch.remaining-=dt;this.firePatches=this.firePatches.filter(p=>p.remaining>0);
  const alive=[];for(const p of this.projectiles){p.age+=dt;const t=Math.min(1,p.age/p.duration),position=this.positionAt(p,t);Object.assign(p,xyz(position));
   const a=Math.max(0,t-.001),b=Math.min(1,t+.001),velocity=this.positionAt(p,b).sub(this.positionAt(p,a)).multiplyScalar(1/((b-a)*p.duration));p.vx=velocity.x;p.vy=velocity.y;p.vz=velocity.z;
   if(t>=1)this.fx.event({type:'impact',fx:p.fx,x:p.x,y:p.y,z:p.z,blast:p.profile.blast??0});else alive.push(p);
  }
  this.projectiles=alive;this.launchReady();this.fx.update(this,dt);
 }
}
