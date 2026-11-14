import * as T from 'three';
import {consolidate} from '../geometry.js';

const FORWARD=new T.Vector3(0,0,1);
const FX_LIMIT=144,TRAIL_POINTS=18;
const colorFor=fx=>fx==='cryo'?'#a2edff':fx==='plasma'?'#ba8fff':fx==='pulse'?'#90f8e0':fx==='lightning'?'#b5edff':fx==='emp'?'#b4a1ff':fx==='torpedo'?'#d3f6ef':'#ffd28a';
const glow=(color,opacity=1)=>new T.MeshBasicMaterial({color,transparent:true,opacity,depthWrite:false,blending:T.AdditiveBlending});
const solid=color=>new T.MeshStandardMaterial({color,roughness:.45,metalness:.55});
const point=(p,y=1)=>new T.Vector3(p?.x??0,p?.y??y,p?.z??0);
function part(root,geometry,material,position=[0,0,0]){const m=new T.Mesh(geometry,material);m.position.set(...position);root.add(m);return m;}
function rod(root,radius,length,material,z=0){const m=part(root,new T.CylinderGeometry(radius,radius,length,8),material,[0,0,z]);m.rotation.x=Math.PI/2;return m;}
function nose(root,radius,length,material,z){const m=part(root,new T.ConeGeometry(radius,length,8),material,[0,0,z]);m.rotation.x=Math.PI/2;return m;}
function ring(root,radius,width,material,position=[0,0,0],horizontal=false){const m=part(root,new T.RingGeometry(radius-width,radius,32),material,position);if(horizontal)m.rotation.x=-Math.PI/2;return m;}
function dispose(root){const geometry=new Set(),material=new Set();root.traverse(o=>{if(o.geometry)geometry.add(o.geometry);if(o.material)for(const m of Array.isArray(o.material)?o.material:[o.material])material.add(m);});for(const g of geometry)g.dispose();for(const m of material)m.dispose();root.removeFromParent();}
function aim(root,direction){if(direction.lengthSq()>.000001)root.quaternion.setFromUnitVectors(FORWARD,direction.normalize());}

// Presentation follows simulation state: these objects never decide hits or damage.
export class WeaponEffects {
 constructor(parent,{poolProjectiles=false}={}){this.root=new T.Group();this.root.name='WeaponEffects';parent.add(this.root);this.effects=[];this.projectiles=new Map();this.launchOffsets=new Map();this.patches=new Map();this.time=0;this.effectDraws=0;this.frameEvents=0;this.limits={effects:FX_LIMIT,draws:Infinity,events:Infinity};this.poolProjectiles=poolProjectiles;this.projectilePool=new Map();this.pooledProjectiles=0;this.counters={created:0,reused:0,retired:0};}
 add(root,life,animate){this.root.add(root);const materials=new Map();let draws=0;root.traverse(o=>{if(o.isMesh||o.isLine||o.isPoints)draws++;if(o.material)for(const m of Array.isArray(o.material)?o.material:[o.material])materials.set(m,m.opacity);});this.effects.push({root,life,total:life,animate,materials,draws});this.effectDraws+=draws;this.trimBudget();return root;}
 trimBudget(){while(this.effects.length&&(this.effects.length>this.limits.effects||this.effectDraws>this.limits.draws)){const e=this.effects.shift();this.effectDraws-=e.draws;dispose(e.root);}}
 setBudget({effects=FX_LIMIT,draws=Infinity,events=Infinity}={}){this.limits={effects,draws,events};this.trimBudget();}
 clear(){this.effectDraws=0;this.frameEvents=0;for(const e of this.effects)dispose(e.root);for(const p of this.projectiles.values()){dispose(p.root);dispose(p.trail);}for(const p of this.patches.values())dispose(p.root);for(const list of this.projectilePool.values())for(const p of list){dispose(p.root);dispose(p.trail);}this.projectilePool.clear();this.pooledProjectiles=0;this.effects.length=0;this.projectiles.clear();this.launchOffsets.clear();this.patches.clear();}
 muzzle(from,to,fx){
  if(fx==='bomb'||fx==='torpedo')return;
  const root=new T.Group(),color=colorFor(fx),energy=['pulse','plasma','beam','emp','lightning'].includes(fx),size=fx==='bullet'?.12:energy?.2:.25;
  root.position.copy(from);aim(root,to.clone().sub(from));
  nose(root,size,size*2.6,glow(color,.82),size*.7);rod(root,size*.32,size*2.9,glow('#fff5d8'),size*.85);
  const halo=ring(root,size*1.25,size*.25,glow(color,.6));
  this.add(root,fx==='bullet'?.075:.13,(t)=>{root.scale.setScalar(1+t*.6);halo.rotation.z=t*2;});
 }
 beam(from,to,fx,repair=false){
  const root=new T.Group(),points=[from],lightning=fx==='lightning',color=repair?'#79f4b9':colorFor(fx);
  for(let j=1;j<9;j++){const p=from.clone().lerp(to,j/9);if(lightning){p.x+=Math.sin(j*7.1)*.18;p.y+=Math.cos(j*4.7)*.2;p.z+=Math.sin(j*4.1)*.17;}points.push(p);}points.push(to);
  const path=new T.CatmullRomCurve3(points);part(root,new T.TubeGeometry(path,lightning?24:2,repair?.021:lightning?.029:.045,5,false),glow(color,.9));
  if(!repair)part(root,new T.TubeGeometry(path,lightning?24:2,.095,5,false),glow(color,.2));
  if(!repair){const spark=part(root,new T.OctahedronGeometry(.14),glow('#f5faff'),to.toArray());spark.scale.y=1.5;}
  this.add(root,repair?.24:lightning?.2:.3);
 }
 flame(from,to,event={}){
  const root=new T.Group(),direction=to.clone().sub(from),length=event.range??direction.length(),cone=event.cone??Math.PI/3;root.position.copy(from);aim(root,direction);
  const flames=[];for(let lane=-2;lane<=2;lane++)for(let j=0;j<5;j++){const t=(j+.65)/5,angle=lane/2*cone*.46,r=.09+t*.42,position=new T.Vector3(Math.sin(angle)*t*length,Math.sin(j*3+lane)*r*.1,Math.cos(angle)*t*length),m=part(root,new T.IcosahedronGeometry(r,0),glow(j<1?'#fff1a3':j<3?'#ffbc51':'#f26e38',.5),position.toArray());m.rotation.y=angle;m.scale.set(.85,.65,1.65);flames.push({mesh:m,position,angle});}
  this.add(root,.36,(t)=>{flames.forEach(({mesh:m,position,angle},i)=>{m.rotation.z=t*5+i;m.scale.x=.85+Math.sin(t*20+i)*.12;m.position.copy(position);m.position.x+=Math.sin(angle)*t*.35;m.position.z+=Math.cos(angle)*t*.35;});});
 }
 emp(at){const root=new T.Group();root.position.copy(at);for(let i=0;i<3;i++){const r=ring(root,.5,.05,glow('#b9a7ff',.8),[0,i*.11,0],true);r.userData.offset=i*.25;}this.add(root,.65,t=>{root.children.forEach(r=>r.scale.setScalar(1+t*6+r.userData.offset));});}
 cryo(from,to){const root=new T.Group(),direction=to.clone().sub(from),clouds=[];root.position.copy(from);for(let i=0;i<10;i++){const t=(i+1)/10,p=direction.clone().multiplyScalar(t);p.x+=Math.sin(i*2.4)*t*.45;p.z+=Math.cos(i*2.4)*t*.45;const m=part(root,new T.OctahedronGeometry(.1+t*.18),glow(i%2?'#c7f7ff':'#71cbe9',.5),p.toArray());m.rotation.set(i*.4,i,i*.7);clouds.push(m);}this.add(root,.65,t=>clouds.forEach((m,i)=>{m.scale.setScalar(1+t*.9);m.rotation.y+=.02;m.position.y+=.003*Math.sin(i);}));}
 area(e,color,life=1){const root=new T.Group();root.position.copy(point(e,.08));const r=ring(root,e.radius??2,.08,glow(color,.6),[0,0,0],true);this.add(root,life,t=>{r.material.opacity=.55*(1-t);r.scale.setScalar(1+Math.sin(t*12)*.025);});}
 impact(e){
  const fx=e.fx,at=point(e,.65),root=new T.Group();root.position.copy(at);
  if(fx==='emp'){this.emp(at);return;}
  if(fx==='flame')return;
  const energy=fx==='plasma'||fx==='pulse'||fx==='lightning'||fx==='beam';
  const large=['arc','bomb','missile','destroy'].includes(fx),water=fx==='torpedo',blast=Math.max(.18,Math.min(e.blast??0,4)),size=large?.4+blast*.16:energy?.25+blast*.08:water?.48:.18;
  const flash=part(root,new T.IcosahedronGeometry(size,1),glow(energy?colorFor(fx):water?'#d8fff4':'#ffcd83',.8));
  flash.scale.set(1,water?1.8:1,1);
  const shock=ring(root,size*1.25,size*.1,glow(energy?colorFor(fx):water?'#dbfff5':'#e9b76e',.6),[0,.015,0],true);
  const debris=[];for(let i=0;i<(large?8:water?7:5);i++){const a=i*2.399,r=.06+(i%3)*.025,m=part(root,water?new T.ConeGeometry(r*1.5,.3,5):new T.BoxGeometry(r,.025,.18),glow(energy?colorFor(fx):water?'#d9f8ef':'#ffb65d',.85));const v=new T.Vector3(Math.cos(a)*(1+i%3),.7+(i%4)*.5,Math.sin(a)*(1+i%3));debris.push({mesh:m,v});}
  const smoke=[];if(large)for(let i=0;i<4;i++){const m=part(root,new T.DodecahedronGeometry(size*.9,0),new T.MeshBasicMaterial({color:'#6b685f',transparent:true,opacity:.27,depthWrite:false}),[Math.sin(i*4)*size*.6,.15+i*.13,Math.cos(i*4)*size*.6]);smoke.push(m);}
  this.add(root,large?.75:water?.65:.35,(t)=>{flash.scale.setScalar(Math.max(.02,1-t*1.3));if(water)flash.scale.y*=1.8;shock.scale.setScalar(1+t*(large?5:3));debris.forEach(({mesh:m,v})=>{m.position.copy(v).multiplyScalar(t*.9);m.position.y-=t*t*.65;m.rotation.x=t*7;});smoke.forEach((m,i)=>{m.position.y=.15+i*.13+t*(.9+i*.1);m.scale.setScalar(1+t*1.6);});});
 }
 event(e,from,to){const cost=e.fx==='flame'?28:e.fx==='cryo'?13:e.type==='impact'||e.type==='destroy'||e.type==='intercept'?18:6;if(this.frameEvents>=this.limits.events||this.effects.length>=this.limits.effects||this.effectDraws+cost>this.limits.draws)return false;this.frameEvents++;this.renderEvent(e,from,to);return true;}
 renderEvent(e,from,to){
  if(e.type==='strategicWarning'){this.area(e,'#ff7852',Math.max(1,(e.until??0)-this.time));return;}
  if(e.type==='scan'){this.area(e,'#82e9d5',3);return;}
  if(e.type==='shield'){this.area(e,'#82d7ff',Math.max(1,(e.until??0)-this.time));return;}
  if(e.type==='shieldHit'){this.area({...e,radius:.7},'#b0f4ff',.35);return;}
  if(e.type==='intercept'){const a=from??point(e.from),b=to??point(e.to);this.beam(a,b,'beam');this.impact({...e.to,fx:e.strategic?'missile':'pulse',blast:e.strategic?2:.3});return;}
  if(e.type==='destroy'){this.impact({...e,fx:'destroy',y:e.y??.65,blast:1.7});return;}
  if(e.type==='impact'){this.impact(e);return;}
  if(!from||!to)return;
  if(e.type==='shot')this.muzzle(from,to,e.fx);
  if(e.projectile!==undefined&&e.projectile!==null){if(e.type==='shot'&&e.from){const origin=point(e.from);this.launchOffsets.set(e.projectile,{offset:Object.freeze({x:from.x-origin.x,y:from.y-origin.y,z:from.z-origin.z}),elapsed:0});}return;}
  if(e.type==='repair'||e.type==='chain'||['beam','lightning'].includes(e.fx))this.beam(from,to,e.fx,e.type==='repair');
  else if(e.fx==='flame')this.flame(from,to,e);
  else if(e.fx==='emp')this.emp(to);
  else if(e.fx==='cryo')this.cryo(from,to);
 }
 projectileKey(p){return `${p.fx}:${(p.profile?.pierce??0)>1||p.source?.kind==='destroyer'?1:0}`;}
 retireProjectile(v){this.counters.retired++;if(this.poolProjectiles&&this.pooledProjectiles<48){v.root.removeFromParent();v.trail.removeFromParent();v.history.length=0;v.previous=null;v.trail.geometry.setDrawRange(0,0);if(!this.projectilePool.has(v.key))this.projectilePool.set(v.key,[]);this.projectilePool.get(v.key).push(v);this.pooledProjectiles++;}else{dispose(v.root);dispose(v.trail);}}
 createProjectile(p){
  const key=this.projectileKey(p),reused=this.projectilePool.get(key)?.pop();if(reused){this.pooledProjectiles--;this.counters.reused++;reused.root.name=`Projectile_${p.id}_${p.fx}`;reused.trail.name=`Trail_${p.id}`;reused.root.position.set(p.x,p.y??1,p.z);reused.root.quaternion.identity();reused.root.scale.setScalar(1);this.root.add(reused.root,reused.trail);this.projectiles.set(p.id,reused);return reused;}this.counters.created++;
  const root=new T.Group(),fx=p.fx,color=colorFor(fx),ap=(p.profile?.pierce??0)>1||p.source?.kind==='destroyer';root.name=`Projectile_${p.id}_${fx}`;
  let exhaust=null;
  if(fx==='missile'||fx==='torpedo'||fx==='bomb'){
   const bomb=fx==='bomb',torpedo=fx==='torpedo',r=bomb?.14:torpedo?.085:.07,len=bomb?.46:torpedo?.64:.5;
   const body=solid(bomb?'#41483e':torpedo?'#86a59e':'#d4d8bc');rod(root,r,len,body);nose(root,r,len*.42,solid(bomb?'#706847':torpedo?'#b4d5ce':'#8d573e'),len*.65);
   for(let i=0;i<4;i++){const fin=part(root,new T.BoxGeometry(.016,r*3.5,len*.28),body,[0,0,-len*.39]);fin.rotation.z=i*Math.PI/2;}
   if(!bomb&&!torpedo){exhaust=nose(root,.085,.48,glow('#ffbb66',.85),-.44);exhaust.rotation.x=-Math.PI/2;rod(root,.042,.28,glow('#fff3ce'),-.3);}
   if(torpedo)rod(root,.032,.32,glow('#b7f3e7',.65),-.44);
  }else if(fx==='plasma'){
   part(root,new T.IcosahedronGeometry(.2,1),glow('#a57dff',.32));part(root,new T.IcosahedronGeometry(.09,1),glow('#f0d7ff'));const halo=ring(root,.27,.025,glow('#c19cff',.75));halo.rotation.y=.7;
  }else if(fx==='pulse'){
   rod(root,.046,.32,glow('#f0ffe4'));rod(root,.105,.24,glow(color,.36));for(const z of [-.09,.09])ring(root,.12,.024,glow(color,.85),[0,0,z]);
  }else if(fx==='arc'){
   rod(root,.11,.39,solid('#394941'));nose(root,.11,.25,solid('#4d5548'),.31);for(const z of [-.13,-.06])rod(root,.117,.033,solid('#c7a165'),z);
  }else if(fx==='bullet'){
   rod(root,.025,.36,glow('#fff8c3'));rod(root,.05,.65,glow('#ffd183',.36),-.14);
  }else{
   rod(root,ap?.035:.075,ap?.65:.35,solid(ap?'#dce9d4':'#b8c6a7'));nose(root,ap?.042:.077,ap?.2:.19,solid('#e8d4a3'),ap?.4:.24);rod(root,ap?.024:.04,ap?.5:.29,glow('#fff2b3',.85),ap?-.5:-.3);
  }
  consolidate(root,new Set(exhaust?[exhaust]:[]));root.traverse(o=>{if(o.isMesh){o.castShadow=false;o.receiveShadow=false;}});root.position.copy(point(p));this.root.add(root);
  const trailGeometry=new T.BufferGeometry(),positions=new Float32Array(TRAIL_POINTS*3);trailGeometry.setAttribute('position',new T.BufferAttribute(positions,3));trailGeometry.setDrawRange(0,0);
  const trail=new T.Line(trailGeometry,new T.LineBasicMaterial({color:fx==='arc'?'#a1a28c':fx==='missile'?'#d8b998':color,transparent:true,opacity:fx==='arc'?.38:fx==='missile'?.55:.7,depthWrite:false}));trail.frustumCulled=false;trail.name=`Trail_${p.id}`;this.root.add(trail);
  let wake=null;if(fx==='torpedo'){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute([-.06,0,-.2,-.28,0,-1.1,.06,0,-.2,.28,0,-1.1,-.1,0,-.7,-.35,0,-1.65,.1,0,-.7,.35,0,-1.65],3));wake=new T.LineSegments(g,new T.LineBasicMaterial({color:'#d6fff3',transparent:true,opacity:.55,depthWrite:false}));trail.add(wake);}
  const visual={root,trail,positions,history:[],exhaust,wake,fx,key};this.projectiles.set(p.id,visual);return visual;
 }
 updateProjectiles(list,dt=0){
  const live=new Set(list.map(p=>p.id));for(const [id,v]of this.projectiles)if(!live.has(id)){this.retireProjectile(v);this.projectiles.delete(id);}for(const p of list){const v=this.projectiles.get(p.id)??this.createProjectile(p),position=point(p),launch=this.launchOffsets.get(p.id);
   // A brief presentation-only correction connects the true model muzzle to
   // the simulation's launch point, without modifying collision coordinates.
   if(launch){const age=Math.max(0,p.age??launch.elapsed),blend=Math.max(0,1-age/.08);if(blend>0)position.addScaledVector(launch.offset,blend);else this.launchOffsets.delete(p.id);launch.elapsed+=dt;}
   v.root.position.copy(position);
   const direction=new T.Vector3(p.vx??0,p.vy??0,p.vz??0);if(direction.lengthSq()<.000001&&v.previous)direction.subVectors(position,v.previous);if(direction.lengthSq()<.000001&&p.to)direction.subVectors(point(p.to),position);aim(v.root,direction);v.previous=position.clone();
   if(v.fx==='plasma')v.root.rotateZ(this.time*4);if(v.exhaust)v.exhaust.scale.setScalar(.83+Math.sin(this.time*43+p.id)*.18);
   if(v.fx==='torpedo'){position.y=.045;v.wake.position.copy(position);v.wake.rotation.y=Math.atan2(p.vx??0,p.vz??1);v.wake.material.opacity=.42+Math.sin(this.time*8)*.1;}
   if(!v.history.length||v.history[v.history.length-1].distanceToSquared(position)>.002){v.history.push(position);const limit=v.fx==='bullet'?4:v.fx==='pulse'?7:TRAIL_POINTS;if(v.history.length>limit)v.history.shift();}
   for(let i=0;i<v.history.length;i++)v.history[i].toArray(v.positions,i*3);v.trail.geometry.attributes.position.needsUpdate=true;v.trail.geometry.setDrawRange(0,v.history.length);
  }
  for(const id of this.launchOffsets.keys())if(!live.has(id))this.launchOffsets.delete(id);
 }
 createPatch(p){
  const root=new T.Group();root.name=`FirePatch_${p.id}`;root.position.set(p.x,p.y??.055,p.z);
  part(root,new T.CircleGeometry(1,28),new T.MeshBasicMaterial({color:'#65452e',transparent:true,opacity:.3,depthWrite:false,side:T.DoubleSide})).rotation.x=-Math.PI/2;
  const rim=ring(root,1,.09,glow('#dd7d36',.32),[0,.005,0],true),flames=[];
  for(let i=0;i<7;i++){const a=i*2.399,r=i===0?0:.25+(i%3)*.2,g=new T.Group();g.position.set(Math.cos(a)*r,.12,Math.sin(a)*r);part(g,new T.ConeGeometry(.16,.55,5),glow('#ff8a34',.45),[0,.19,0]);part(g,new T.ConeGeometry(.075,.3,5),glow('#ffdd7b',.65),[0,.13,0]);root.add(g);flames.push(g);}
  root.scale.setScalar(p.radius??1);this.root.add(root);const v={root,flames,rim};this.patches.set(p.id,v);return v;
 }
 updatePatches(list){
  const live=new Set();for(const p of list){live.add(p.id);const v=this.patches.get(p.id)??this.createPatch(p),fade=Math.min(1,Math.max(0,p.remaining)/.7);v.root.position.set(p.x,p.y??.055,p.z);v.root.scale.setScalar(p.radius??1);v.flames.forEach((g,i)=>{g.scale.set(.8+Math.sin(this.time*9+i)*.15,(.7+Math.sin(this.time*11+i*4)*.25)*fade,1);g.rotation.y=this.time*.8+i;});v.rim.material.opacity=(.25+Math.sin(this.time*5)*.06)*fade;}
  for(const [id,v]of this.patches)if(!live.has(id)){dispose(v.root);this.patches.delete(id);}
 }
 update(sim,dt){
  this.time+=dt;this.frameEvents=0;this.updateProjectiles(sim.projectiles??[],dt);this.updatePatches(sim.firePatches??[]);
  for(let i=this.effects.length-1;i>=0;i--){const e=this.effects[i];e.life-=dt;if(e.life<=0){this.effectDraws-=e.draws;dispose(e.root);this.effects.splice(i,1);continue;}const t=1-e.life/e.total;e.animate?.(t);for(const [m,opacity]of e.materials)m.opacity=opacity*(1-t);}
 }
}
