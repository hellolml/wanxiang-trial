import * as T from 'three';
import {ENTITIES} from './definitions.js';
import {terrainAt} from './maps.js';
import {SURFACE_HULLS, swellGLSL} from './four-continents-waves.js';

const lifetime = 2.45;
const maxSamples = 42;
const maxStamps = 3 * maxSamples + 1;
const capacity = 32 * maxStamps;

function makeFoam() {
 const quad = new T.PlaneGeometry(2,2);
 const geometry = new T.InstancedBufferGeometry();
 geometry.setIndex(quad.index);
 geometry.setAttribute('position',quad.attributes.position);
 for (const name of ['originDir','sizeGain']) {
  geometry.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(4*capacity),4).setUsage(T.DynamicDrawUsage));
 }
 geometry.instanceCount = 0;
 const material = new T.ShaderMaterial({
  transparent:true, depthWrite:false,
  uniforms:{clock:{value:0}, wave:{value:new T.Vector4()}, bounds:{value:new T.Vector4()}, bathymetry:{value:null}},
  vertexShader:`
   uniform vec4 wave, bounds;
   uniform sampler2D bathymetry;
   ${swellGLSL}
   attribute vec4 originDir, sizeGain;
   varying vec2 local, sea, gainKind;
   void main() {
    vec2 f = originDir.zw;
    local = position.xy;
    vec2 p = local * sizeGain.xy;
    sea = originDir.xy + vec2(-f.y,f.x)*p.x + f*p.y;
    gainKind = sizeGain.zw;
    float y=0.;
    if(wave.w>.01) {
     float depth=20.*texture2D(bathymetry,(sea-bounds.xy)/bounds.zw).b;
     y=swellAt(sea,wave.xy,wave.z,wave.w,depth).x;
    }
    gl_Position = projectionMatrix * modelViewMatrix * vec4(sea.x,y+.028,sea.y,1.);
   }
  `,
  fragmentShader:`
   uniform float clock;
   varying vec2 local, sea, gainKind;
   float rnd(vec2 p) {
    vec3 a = fract(p.xyx * vec3(.1031,.103,.0973));
    a += dot(a, a.yzx + 33.33);
    return fract((a.x+a.y)*a.z);
   }
   float foam(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f *= f*(3.-2.*f);
    return mix(mix(rnd(i),rnd(i+vec2(1.,0.)),f.x),
               mix(rnd(i+vec2(0.,1.)),rnd(i+1.),f.x),f.y);
   }
   void main() {
    vec2 uv = mat2(.8,.6,-.6,.8)*sea*6.6 + clock*vec2(.47,-.71);
    float fine = 1.-smoothstep(.25,1.5,length(fwidth(uv)));
    vec2 eddy = mat2(.38,-.925,.925,.38)*uv;
    float curl = foam(eddy*.46-clock*.49);
    float n = .42*foam(uv+curl*1.6)+.33*foam(eddy*2.3+clock*.77)+.25*foam(uv*5.2);
    n = mix(.5,n,fine);
    float edge, froth;
    if (gainKind.y < .5) {
     // A thin curling bow wave, separating into two broken shoulders.
     float t = .5-.5*local.y;
     float width = sqrt(max(0.,t-.045))*.77;
     float d = abs(local.x) - width + (n-.5)*.24;
     float ridge = 1.-smoothstep(.025,.19,abs(d));
     float wash = 1.-smoothstep(.04,.32,abs(d+.16));
     edge = (ridge+.48*wash) * smoothstep(.0,.072,t) * (1.-smoothstep(.70,1.,t));
     froth = .26+.88*smoothstep(.14,.70,n);
    } else {
     // Elliptical screw wash and thin diverging crests. Every stamp fades
     // to zero before its boundary, even during a hard turn.
     float r = length(local) + (curl-.45)*.23;
     edge = (1.-smoothstep(.09,.98,r)) * (1.-smoothstep(.76,1.,r));
     froth = .19+smoothstep(.24,.74,n);
     if (gainKind.y>1.5) froth *= .3+.95*smoothstep(.24,.75,curl);
    }
    float alpha = clamp(edge*froth*gainKind.x,0.,.93);
    vec3 tint = mix(vec3(.047,.52,.67),vec3(.96,1.,1.),smoothstep(.31,.73,n+edge*.14));
    gl_FragColor = vec4(tint,alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }
  `,
 });
 const mesh = new T.Mesh(geometry,material);
 mesh.name = 'FourContinentsWakes';
 mesh.frustumCulled = false;
 mesh.renderOrder = 1;
 mesh.visible = false;
 return mesh;
}

export class FourContinentsWakes {
 constructor(parent) {
  this.mesh = makeFoam();
  parent.add(this.mesh);
  this.tracks = new Map();
  this.time = 0;
  this.frame = 0;
  this.probe = {x:0,z:0};
 }

 dispose() {
  this.mesh.removeFromParent();
  this.mesh.geometry.dispose();
  this.mesh.material.dispose();
  this.tracks.clear();
 }

 // Reject an entire stamp when its footprint crosses into a hidden fog cell.
 // This also clips old swirls when vision recedes behind a moving scout.
 stamp(x,z,fx,fz,w,h,gain,kind) {
  const g = this.mesh.geometry;
  if (gain < .009 || g.instanceCount >= capacity) return;
  if (this.inSight) {
   const dx = Math.abs(fz)*w + Math.abs(fx)*h;
   const dz = Math.abs(fx)*w + Math.abs(fz)*h;
   for (let i=Math.floor((x-dx)/4); i<=Math.floor((x+dx)/4); i++) {
    for (let j=Math.floor((z-dz)/4); j<=Math.floor((z+dz)/4); j++) {
     this.probe.x = i*4+2;
     this.probe.z = j*4+2;
     if (!this.inSight(this.probe)) return;
    }
   }
  }
  const i = g.instanceCount++;
  g.attributes.originDir.setXYZW(i,x,z,fx,fz);
  g.attributes.sizeGain.setXYZW(i,w,h,gain,kind);
 }

 // Only consume interpolated, already-visible entities. Never reconstruct
 // motion across teleports, re-entry into sight, or a camera cut.
 update(visible,dt,{world,height=0,onScreen,inSight,surface}={}) {
  const g = this.mesh.geometry;
  g.instanceCount = 0;
  this.mesh.visible = false;
  this.inSight = inSight;
  if (height>=190) { this.tracks.clear(); return; }
  const sideGain=1-T.MathUtils.smoothstep(height,60,104);
  const fade=1-T.MathUtils.smoothstep(height,98,190);
  this.time += dt;
  this.frame++;
  for (const u of visible) {
   const hull = SURFACE_HULLS.get(u.kind);
   if (!hull || u.hp<=0 || u.embarkedIn || u.buildRemaining>0 || (onScreen && !onScreen(u,18))) continue;
   if (world?.terrain) {
    const tile = terrainAt(world,u);
    if (tile!=='water' && (tile!=='bridge' || u.kind==='amphibious_builder')) continue;
   }
   if (inSight && !inSight(u)) continue;
   let s = this.tracks.get(u.id);
   const speed = ENTITIES[u.kind].speed;
   const distance = s ? Math.hypot(u.x-s.x,u.z-s.z) : 0;
   if (!s || s.kind!==u.kind || distance>Math.max(2,speed*dt*2) || dt>.65) {
    s = {kind:u.kind,x:u.x,z:u.z,fx:0,fz:1,energy:0,elapsed:0,carry:0,samples:[]};
    this.tracks.set(u.id,s);
   }
   s.frame = this.frame;
   s.heading=u.heading??0;
   // Keep every visible hull's water contact even when the foam buffer
   // fills. Reset skipped trails so they never jump on re-entry.
   if(g.instanceCount+maxStamps>capacity) {
    s.x=u.x; s.z=u.z; s.energy=s.elapsed=s.carry=0;
    s.samples.length=0;
   } else this.advance(u,s,hull,speed,dt,sideGain,fade);
  }
  for (const [id,s] of this.tracks) if (s.frame!==this.frame) this.tracks.delete(id);
  if (!g.instanceCount) return;
  this.mesh.visible = true;
  const uniforms=this.mesh.material.uniforms;
  uniforms.clock.value=this.time;
  if(surface) {
   uniforms.wave.value.set(surface.origin.value.x,surface.origin.value.y,surface.clock.value,surface.detail.value);
   uniforms.bounds.value.copy(surface.bounds.value);
   uniforms.bathymetry.value=surface.bathymetry.value;
  } else uniforms.wave.value.w=0;
  for (const attr of [g.attributes.originDir,g.attributes.sizeGain]) {
   attr.clearUpdateRanges();
   attr.addUpdateRange(0,4*g.instanceCount);
   attr.needsUpdate = true;
  }
 }

 advance(u,s,[beam,bow,stern],speed,dt,sideGain,fade) {
  const dx = u.x-s.x, dz = u.z-s.z;
  const distance = Math.hypot(dx,dz);
  s.elapsed = Math.min(.35,s.elapsed+dt);
  if (distance>.001 && s.elapsed>0) {
   // Render frames can repeat one simulation tick. Use time accumulated
   // between position changes for speed, and distance for emission density.
   const power = Math.min(1,distance/(speed*s.elapsed));
   s.energy += (power-s.energy)*(1-Math.exp(-s.elapsed*12));
   s.fx = dx/distance;
   s.fz = dz/distance;
   const step = Math.max(.38,beam*1.06);
   for (let d=step-s.carry;d<=distance;d+=step) {
    const t = d/distance;
    s.samples.push({
     x:s.x+s.fx*(d-stern*.89),z:s.z+s.fz*(d-stern*.89),fx:s.fx,fz:s.fz,
     born:this.time-(1-t)*s.elapsed, power:s.energy,
    });
   }
   s.carry = (s.carry+distance)%step;
   s.x = u.x;
   s.z = u.z;
   s.elapsed = 0;
  } else if (s.elapsed>.09) {
   s.energy *= Math.exp(-dt*5);
  }
  const breath = Math.sqrt(s.energy)*fade;
  const offset = (bow-stern)*.5;
  this.stamp(u.x+s.fx*offset,u.z+s.fz*offset,s.fx,s.fz,beam*2.65,(bow+stern)*.59,breath*.88,0);
  const points = s.samples;
  while (points.length>maxSamples || (points.length && this.time-points[0].born>=lifetime)) points.shift();
  for (let i=0;i<points.length;i++) {
   const p = points[i];
   const age = this.time-p.born;
   const gain = fade*Math.sqrt(p.power)*(1-age/lifetime)**1.6;
   // Old foam drifts with the wind. Faster slender hulls leave narrower,
   // broken shoulders, while broad, slow ships push a heavier centre wash.
   const swell=Math.sin(p.x*.57+p.z*.32-this.time*1.16);
   const drift=age*age*(.033+.021*swell);
   const x=p.x+drift, z=p.z+drift*.54;
   const width = beam*(.93+age*(.77+.18*swell));
   this.stamp(x,z,p.fx,p.fz,width,.57+age*.19,gain*(.43+.56*beam),1);
   if (sideGain<=0 || age>2) continue;
   const spread=beam*1.54+age*(beam+.16*speed*p.power+.084*swell);
   for (const sign of [-1,1]) {
    const breakUp=.81+.19*Math.sin(p.x*1.32-p.z*1.81+sign*1.43+age*1.8);
    this.stamp(x-sign*p.fz*spread,z+sign*p.fx*spread,
     p.fx*.96+sign*p.fz*.28,p.fz*.96-sign*p.fx*.28,
     beam*(.54+age*.5),.66+age*.14,gain*.51*sideGain*breakUp,2);
   }
  }
 }
}
