import * as T from 'three';

const colorFor=fx=>fx==='cryo'?'#a2edff':fx==='plasma'?'#ba8fff':fx==='pulse'?'#90f8e0':fx==='beam'?'#f0dd99':fx==='lightning'?'#b5edff':fx==='emp'?'#b4a1ff':fx==='torpedo'?'#d3f6ef':'#ffd28a';
const matrix=new T.Matrix4(),rotation=new T.Quaternion(),position=new T.Vector3(),size=new T.Vector3(),color=new T.Color();
const point=(p,y=.95)=>({x:p.x,y:p.y??y,z:p.z});
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));

// Far combat remains visible in three fixed draw calls, independent of event count.
// All buffers are reused; no per-shot geometry, materials or scene nodes are created.
export class StrategicEffects {
 constructor(parent){
  this.root=new T.Group();this.root.name='StrategicCombatEffects';parent.add(this.root);this.events=[];this.revision=0;this.scale=1;this.time=0;this.limits={flares:256,lines:512,rings:96,events:128};
  const material=new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.85,depthWrite:false,blending:T.AdditiveBlending});
  this.flares=new T.InstancedMesh(new T.OctahedronGeometry(1,0),material,this.limits.flares);this.flares.name='BatchedCombatFlashes';
  const ring=new T.RingGeometry(.88,1,24);ring.rotateX(-Math.PI/2);this.rings=new T.InstancedMesh(ring,material.clone(),this.limits.rings);this.rings.name='BatchedCombatAreas';
  this.linePositions=new Float32Array(this.limits.lines*6);this.lineColors=new Float32Array(this.limits.lines*6);const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.BufferAttribute(this.linePositions,3).setUsage(T.DynamicDrawUsage));geometry.setAttribute('color',new T.BufferAttribute(this.lineColors,3).setUsage(T.DynamicDrawUsage));geometry.setDrawRange(0,0);
  this.lines=new T.LineSegments(geometry,new T.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.9,depthWrite:false,blending:T.AdditiveBlending}));this.lines.name='BatchedCombatTrajectories';
  for(const mesh of [this.flares,this.rings]){mesh.count=0;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.frustumCulled=false;}this.lines.frustumCulled=false;this.root.add(this.flares,this.rings,this.lines);
 }
 event(e,from,to){
  const start=from??e.from,end=to??e.to,at=Number.isFinite(e.x)?e:end??start;if(!at||!Number.isFinite(at.x)||!Number.isFinite(at.z))return false;
  const area=['strategicWarning','scan','shield','shieldHit'].includes(e.type),line=!!(start&&end&&(e.type==='repair'||e.type==='chain'||e.type==='intercept'||['beam','lightning','flame','cryo'].includes(e.fx)));
  if(!area&&!line&&!['shot','impact','destroy'].includes(e.type))return false;
  const life=area?(e.presentationLife??(e.type==='scan'?3:e.type==='shieldHit'?.35:1)):e.type==='destroy'?.65:e.type==='impact'?.4:.16;
  const effect={kind:area?'ring':line?'line':'flash',from:start?point(start):null,to:end?point(end):null,at:point(e.type==='shot'&&start?start:at),remaining:life,life,color:e.type==='repair'?'#79f4b9':e.type==='strategicWarning'?'#ff7852':e.type==='scan'?'#82e9d5':area?'#82d7ff':colorFor(e.fx),radius:area?(e.radius??(e.type==='shieldHit'?.7:2)):e.type==='destroy'?1.4:e.type==='impact'?.55+Math.min(e.blast??0,4)*.18:.28,underwater:e.fx==='torpedo',type:e.type};
  // Repeated automatic fire in the same small cell refreshes one readable cue.
  const key=`${effect.kind}:${e.type}:${Math.floor(effect.at.x/3)}:${Math.floor(effect.at.z/3)}:${e.fx??''}`;effect.key=key;const existing=this.events.findIndex(item=>item.key===key);if(existing>=0)this.events[existing]=effect;else{if(this.events.length>=this.limits.events)this.events.shift();this.events.push(effect);}this.revision++;return true;
 }
 addInstance(mesh,index,p,r,tint,brightness=1){if(index>=mesh.instanceMatrix.count)return index;position.set(p.x,p.y??.95,p.z);size.setScalar(r);matrix.compose(position,rotation,size);mesh.setMatrixAt(index,matrix);color.set(tint).multiplyScalar(brightness);mesh.setColorAt(index,color);return index+1;}
 addLine(index,a,b,tint,brightness=1){if(index>=this.limits.lines)return index;const offset=index*6;this.linePositions.set([a.x,a.y??.95,a.z,b.x,b.y??.95,b.z],offset);color.set(tint).multiplyScalar(brightness);for(let i=0;i<2;i++){this.lineColors[offset+i*3]=color.r;this.lineColors[offset+i*3+1]=color.g;this.lineColors[offset+i*3+2]=color.b;}return index+1;}
 update({projectiles=[],firePatches=[]}={},dt=0,visible=()=>true,cameraHeight=44){
  this.time+=dt;this.scale=clamp(cameraHeight/180,1,12);let flares=0,lines=0,rings=0;
  for(let i=this.events.length-1;i>=0;i--){const e=this.events[i];e.remaining-=dt;if(e.remaining<=0||!visible(e.at,e.underwater)||e.from&&!visible(e.from,e.underwater)||e.to&&!visible(e.to,e.underwater)){this.events.splice(i,1);continue;}const fraction=e.remaining/e.life;
   if(e.kind==='ring')rings=this.addInstance(this.rings,rings,e.at,e.radius*(1+(1-fraction)*.14),e.color,.35+.65*fraction);
   else if(e.kind==='line')lines=this.addLine(lines,e.from,e.to,e.color,.3+.7*fraction);
   else flares=this.addInstance(this.flares,flares,e.at,e.radius*this.scale*(.7+.3*fraction),e.color,fraction);
  }
  for(const p of projectiles){if(flares>=this.limits.flares||lines>=this.limits.lines)break;const length=Math.min(4*this.scale,Math.max(.6,Math.hypot(p.vx??0,p.vy??0,p.vz??0)*.055)),speed=Math.hypot(p.vx??0,p.vy??0,p.vz??0)||1,tail={x:p.x-(p.vx??0)/speed*length,y:(p.y??.95)-(p.vy??0)/speed*length,z:p.z-(p.vz??1)/speed*length};lines=this.addLine(lines,tail,p,colorFor(p.fx));flares=this.addInstance(this.flares,flares,p,(p.fx==='missile'?.12:.08)*this.scale,colorFor(p.fx));}
  for(const p of firePatches){if(rings>=this.limits.rings)break;rings=this.addInstance(this.rings,rings,{x:p.x,y:(p.y??.055)+.905,z:p.z},p.radius??1,'#e79242',clamp((p.remaining??1)/.7,.1,1));}
  for(const mesh of [this.flares,this.rings]){mesh.count=mesh===this.flares?flares:rings;mesh.visible=mesh.count>0;mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;}this.lines.geometry.setDrawRange(0,lines*2);this.lines.geometry.attributes.position.needsUpdate=true;this.lines.geometry.attributes.color.needsUpdate=true;this.lines.visible=lines>0;this.counts={flares,lines,rings,events:this.events.length};
 }
 clear(){this.events.length=0;this.flares.count=0;this.rings.count=0;this.lines.geometry.setDrawRange(0,0);this.counts={flares:0,lines:0,rings:0,events:0};}
 dispose(){this.clear();for(const object of [this.flares,this.rings,this.lines]){if(object.isInstancedMesh)object.dispose();object.geometry.dispose();object.material.dispose();}this.root.removeFromParent();}
}
