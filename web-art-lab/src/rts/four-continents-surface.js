import {BRIDGES, BRIDGE_GAP_HALF_LENGTH, bridgeSurface, FOUR_CONTINENTS, OFFSHORE_PLATFORMS, sampleFourContinents} from './four-continents.js';
import {terrainAt} from './maps.js';

// Rendering only. A world can be frozen or shared by successive network
// snapshots. Never serialize the tile buffers or use them for orders/combat.
const samplers = new WeakMap();
export const visibleGround = world => samplers.get(world);

export function bindVisibleGround(world, height) {
 samplers.set(world, height);
 return () => {
  if (samplers.get(world) === height) samplers.delete(world);
 };
}

// PlaneGeometry uses the NE–SW diagonal. Sampling its two triangles rather
// than bilinear filtering matters at the beach and the lip of a ramp.
export function tileSampler(world, tiles, columns, rows, segX, segZ, fallback) {
 const dx = (world.maxX-world.minX) / (columns*segX);
 const dz = (world.maxZ-world.minZ) / (rows*segZ);
 function height(x,z) {
  const u=(x-world.minX)/dx, v=(z-world.minZ)/dz;
  const tx=Math.floor(u/segX), tz=Math.floor(v/segZ);
  if(tx<0 || tz<0 || tx>=columns || tz>=rows) return fallback(x,z);
  const pos=tiles.get(tz*columns+tx);
  if(!pos) return fallback(x,z);
  const ix=Math.floor(u), iz=Math.floor(v), a=u-ix, b=v-iz;
  const stride=segX+1, k=(iz-tz*segZ)*stride+(ix-tx*segX);
  const east=pos.getY(k+1), south=pos.getY(k+stride);
  if(a+b<=1) return pos.getY(k)*(1-a-b)+east*a+south*b;
  return pos.getY(k+stride+1)*(a+b-1)+east*(1-b)+south*(1-a);
 }
 return Object.assign(height,{dx,dz});
}

// Grade the hardstand and drill/ore beds only. Preserve sand, cliffs and
// terrain outside the work site. This also covers non-classic deployments.
export function gradingSites(world) {
 const sites=world.spawnLocations.map(s=>({x:s.x-2.5,z:s.z+3.5,rx:15,rz:12,h:FOUR_CONTINENTS.plainsHeight}));
 for(const p of [...world.oil,...world.nodes]){
  if(p.offshore) continue;
  const h=sampleFourContinents(p.x,p.z).height;
  const r=p.tier==='home'?5.5:10;
  sites.push({x:p.x,z:p.z,rx:r,rz:r,fill:p.tier==='expansion'&&h<3,h:h>12?FOUR_CONTINENTS.highGroundHeight:FOUR_CONTINENTS.plainsHeight});
 }
 return sites;
}

export function gradeAt(sites,x,z,h) {
 for(const s of sites){
  const d=s.fill ? Math.hypot(x-s.x,z-s.z)-s.rx : Math.max(Math.abs(x-s.x)-s.rx,Math.abs(z-s.z)-s.rz);
  if(d>=5)continue;
  // The encounter well above the eastern inlet is on a sloping bank.
  // Fill only the dry apron, fading to zero before the waterline.
  const bank=s.fill&&h<s.h;
  if(!bank&&Math.abs(h-s.h)>.4)continue;
  const t=Math.max(d*.2,0);
  h+=(s.h-h)*(1-t*t*(3-2*t))*(bank?ease((h-.15)/.67):1);
 }
 return h;
}

const spans=BRIDGES.filter(b=>b.full).map(b=>{
 const dx=b.x2-b.x1,dz=b.z2-b.z1,len=Math.hypot(dx,dz);
 return {x:(b.x1+b.x2)/2,z:(b.z1+b.z2)/2,ux:dx/len,uz:dz/len};
});

// The baked surface below the octagons is seabed. A destroyed bridge
// has no central deck even though its original axis remains on the map.
export function platformSurface(x,z){
 for(const p of OFFSHORE_PLATFORMS){
  const dx=x-p.x,dz=z-p.z;
  if(dx*dx+dz*dz>225)continue;
  const c=Math.cos(p.rampAngle),s=Math.sin(p.rampAngle);
  const a=Math.abs(c*dx+s*dz),b=Math.abs(c*dz-s*dx);
  if(Math.max(a,b,(a+b)*Math.SQRT1_2)<=15*Math.cos(Math.PI/8))return FOUR_CONTINENTS.plainsHeight;
 }
 return 0;
}

function raisedSurface(world,x,z,h){
 let deck=bridgeSurface(x,z);
 if(deck!==null && world.terrain)for(const span of spans){
  const u=x-span.x,v=z-span.z;
  if(Math.abs(u*span.ux+v*span.uz)<BRIDGE_GAP_HALF_LENGTH &&
     Math.abs(u*span.uz-v*span.ux)<11 && terrainAt(world,span)==='water')deck=null;
 }
 return Math.max(0,h,deck??0,h<FOUR_CONTINENTS.plainsHeight?platformSurface(x,z):0);
}

// A little spatial filtering eases the transition between terraces even
// when the camera is moved by keyboard or teleported by the minimap.
function cameraFloor(world,x,z){
 const height=visibleGround(world);
 const h=height?height(x,z):sampleFourContinents(x,z).naturalHeight;
 return raisedSurface(world,x,z,h);
}
const ease=x=>{const t=Math.max(0,Math.min(1,x));return t*t*(3-2*t);};
export function continentCameraLift(world,eye,focus,distance,near) {
 if(distance>230) return 0;
 const x=focus.x,z=focus.z,r=4;
 const centre=cameraFloor(world,x,z);
 const around=cameraFloor(world,x+r,z)+cameraFloor(world,x-r,z)
             +cameraFloor(world,x,z+r)+cameraFloor(world,x,z-r);
 const mean=(4*centre+around)/8;
 // Leave the original base framing and the strategic overview unchanged.
 const target=mean*ease((mean-2.45)/5)*(1-ease((distance-85)/145));
 const dy=eye.y-focus.y;
 let lift=target;
 // Protect the eye and near plane even with the focus on the low side
 // of a steep cliff. The hard constraint is independent of frame rate.
 if(dy<130){
  const clearance=Math.max(6,near*3);
  lift=Math.max(lift,cameraFloor(world,eye.x,eye.z)+clearance-dy);
  const roof=visibleGround(world)?.clearance;
  if(roof)lift=Math.max(lift,roof(eye.x,eye.z)+Math.max(3.6,near*3.6)-dy);
  for(const t of [.4,.65,.85]){
   const rise=cameraFloor(world,x+(eye.x-x)*t,z+(eye.z-z)*t);
   lift=Math.max(lift,rise+(clearance-dy)*t);
  }
 }
 return Math.max(0,lift);
}

// Return the first crossing, including on a ramp facing away from the eye.
// A fixed iteration from y=0 can jump between the beach and the plateau.
export function pickContinentGround(world,ray,point) {
 const sample=visibleGround(world);
 if(!sample || ray.direction.y>=-1e-5) return null;
 const eye=ray.origin, dx=ray.direction.x/ray.direction.y,dz=ray.direction.z/ray.direction.y;
 function gap(y){
  const x=eye.x+(y-eye.y)*dx, z=eye.z+(y-eye.y)*dz;
  if(x<world.minX||x>world.maxX||z<world.minZ||z>world.maxZ)return y;
  return y-raisedSurface(world,x,z,sample(x,z));
 }
 let hi=Math.min(eye.y,125),lo=hi;
 if(hi<0)return null;
 const step=Math.max(.5,Math.min(2,1.6/Math.max(.01,Math.hypot(dx,dz))));
 while(lo>0&&gap(lo)>0){hi=lo;lo=Math.max(0,lo-step);}
 for(let i=0;i<12;i++){
  const mid=(hi+lo)*.5;
  if(gap(mid)>0)hi=mid;else lo=mid;
 }
 const h=(lo+hi)*.5;
 return point.set(eye.x+(h-eye.y)*dx,h,eye.z+(h-eye.y)*dz);
}
