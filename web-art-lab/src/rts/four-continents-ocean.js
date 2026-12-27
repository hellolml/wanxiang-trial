import * as T from 'three';
import {finishScenery} from './four-continents-build.js';
import {TERRAIN} from './maps.js';
import {bindSpanShadows, waterContactSteps, packWaterContacts, CONTACT_TILE, CONTACT_BORDER} from './four-continents-water-contact.js';
import {createSeaReflection} from './four-continents-reflection.js';
import {periodicHash} from './four-continents-noise.js';
import {swellGLSL} from './four-continents-waves.js';

// Pack periodic wind slopes, broken foam and a network of refracted light in
// one small mipmapped atlas. The same data drifts at different scales below.
function* waterAtlas() {
 const n=256, pixels=new Uint8Array(n*n*4), height=new Float32Array(n*n);
 const rnd=periodicHash(4.2,43758.5453);
 const cubic=t=>t*t*(3-2*t);
 function noise(x,y,p) {
  const u=x*p,v=y*p,a=Math.floor(u),b=Math.floor(v),s=cubic(u-a),t=cubic(v-b);
  return (rnd(a,b,p)*(1-s)+rnd(a+1,b,p)*s)*(1-t)+(rnd(a,b+1,p)*(1-s)+rnd(a+1,b+1,p)*s)*t;
 }
 for(let j=0;j<n;j++) for(let i=0;i<n;i++) {
  if(!i&&j%8===0)yield;
  const x=i/n,y=j/n,k=i+j*n;
  const broad=noise(x,y,8), fine=noise(x,y,35);
  height[k]=.54*broad+.28*noise(x,y,17)+.13*fine+.05*noise(x,y,68);
  pixels[k*4+2]=255*(.34*noise(x,y,14)+.34*fine+.21*noise(x,y,61)+.11*noise(x,y,115));
  const u=x*13+.41*broad,v=y*13+.45*noise(x,y,11);
  let first=10,second=10;
  for(let b=Math.floor(v)-1;b<=Math.floor(v)+1;b++) for(let a=Math.floor(u)-1;a<=Math.floor(u)+1;a++){
   const d=(a+.15+.7*rnd(a,b,13)-u)**2+(b+.15+.7*rnd(b+4,a+5,13)-v)**2;
   if(d<first){second=first; first=d;}else second=Math.min(d,second);
  }
  const edge=Math.sqrt(second)-Math.sqrt(first);
  pixels[k*4+3]=255*Math.exp(-edge*16);
 }
 const encode=s=>Math.max(0,Math.min(255,127.5+1470*s));
 for(let y=0;y<n;y++) for(let x=0;x<n;x++){
  const k=y*n+x;
  pixels[k*4]=encode(height[y*n+(x+1)%n]-height[y*n+(x+n-1)%n]);
  pixels[k*4+1]=encode(height[((y+1)%n)*n+x]-height[((y+n-1)%n)*n+x]);
 }
 const tex=new T.DataTexture(pixels,n,n,T.RGBAFormat);
 tex.name='CangmingWindAndCaustics';
 tex.wrapS=tex.wrapT=T.RepeatWrapping;
 tex.generateMipmaps=true;
 tex.minFilter=T.LinearMipmapLinearFilter;
 tex.magFilter=T.LinearFilter;
 tex.needsUpdate=true;
 return tex;
}

// A single continuous grid follows the camera, with ~1m spacing around its
// focus. Its outer skirt extends beyond the far horizon. Keep all waves in
// world space so the water does not swim under the camera while panning.
function seaGrid(segments) {
 const geometry=new T.PlaneGeometry(2,2,segments,segments).rotateX(-Math.PI/2);
 const p=geometry.attributes.position;
 const expand=v=>v*(87+210*v*v+11200*v**10);
 for(let i=0;i<p.count;i++) p.setXYZ(i,expand(p.getX(i)),0,expand(p.getZ(i)));
 return geometry;
}

// For a close view over the interior, leave just the background plane. Test
// the four rays at sea level, allowing three extra cells for eroded banks,
// the wave crests, and any difference between the terrain and the nav grid.
function canSeeSea(camera,world,ray) {
 if (!world.terrain || !camera.isPerspectiveCamera || camera.position.y>185) return true;
 let left=Infinity, right=-Infinity, top=Infinity, bottom=-Infinity;
 for (let i=0;i<4;i++) {
  ray.set(i&1?1:-1,i&2?1:-1,.5).unproject(camera).sub(camera.position);
  if (ray.y>=0) return true;
  ray.multiplyScalar(-camera.position.y/ray.y).add(camera.position);
  left=Math.min(left,ray.x); right=Math.max(right,ray.x);
  top=Math.min(top,ray.z); bottom=Math.max(bottom,ray.z);
 }
 const {cellSize,cols,rows,minX,minZ,terrain}=world;
 const x0=Math.floor((left-minX)/cellSize)-3, x1=Math.floor((right-minX)/cellSize)+3;
 const z0=Math.floor((top-minZ)/cellSize)-3, z1=Math.floor((bottom-minZ)/cellSize)+3;
 if (x0<0 || x1>=cols || z0<0 || z1>=rows) return true;
 for(let z=z0;z<=z1;z++) for(let i=z*cols+x0;i<=z*cols+x1;i++){
  if (terrain[i]===TERRAIN.WATER || terrain[i]===TERRAIN.BRIDGE) return true;
 }
 return false;
}

const common=/* glsl */`
 uniform vec4 bounds;
 uniform sampler2D bathymetry;
 uniform float clock;
 uniform float detail;
 varying vec3 seaPosition;
 varying vec2 swellSlope;
 varying vec4 mirrorClip;
 vec2 mapUV(vec2 p){return (p-bounds.xy)/bounds.zw;}
 float waterDepth(vec2 uv){
  vec2 edge=min(uv,1.-uv);
  return mix(20.,20.*texture2D(bathymetry,clamp(uv,0.,1.)).b,step(0.,min(edge.x,edge.y)));
 }
`;

const vertexShader=common+/* glsl */`
 #include <fog_pars_vertex>
 uniform vec2 origin;
 ${swellGLSL}
 void main(){
  vec2 p=position.xz+origin;
  float level=0.;
  swellSlope=vec2(0.);
  if(detail>.01){
   float depth=waterDepth(mapUV(p));
   vec3 swell=swellAt(p,origin,clock,detail,depth);
   level=swell.x;
   swellSlope=swell.yz;
  }
  seaPosition=vec3(p.x,level,p.y);
  mirrorClip=projectionMatrix*viewMatrix*vec4(p.x,0.,p.y,1.);
  vec4 mvPosition=viewMatrix*vec4(seaPosition,1.);
  gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
 }
`;

const fragmentShader=common+/* glsl */`
 #include <fog_pars_fragment>
 uniform sampler2D atlas;
 uniform sampler2D contact;
 uniform sampler2D contactIndex;
 uniform sampler2D seabed;
 uniform sampler2D reflection;
 uniform vec3 staticShift;
 uniform sampler2D shipReflection;
 uniform float reflected;
 uniform float shipGain;
 uniform vec3 sunlight;

 vec3 readContact(vec2 p, float pixel){
  const float tile=${CONTACT_TILE}.0, pad=${CONTACT_BORDER}.0;
  if(pixel>=12. || any(lessThan(p,vec2(0.))) || any(greaterThanEqual(p,bounds.zw))) return vec3(0.);
  vec2 page=floor(p/tile);
  vec2 address=round(texelFetch(contactIndex,ivec2(page),0).rg*255.);
  if(address.x+address.y==0.) return vec3(0.);
  vec2 coord=address*(tile+2.*pad)+pad+(p-page*tile);
  float lod=clamp(log2(max(1.,.7*pixel)),0.,2.);
  vec2 texel=1./vec2(textureSize(contact,0));
  vec2 tc=coord*texel;
  vec2 rg=textureLod(contact,tc,lod).rg*(1.-smoothstep(5.,12.,pixel));
  // Compare the upwind and downwind samples within the tile's padded border.
  float exposure=0.;
  if(rg.r>.005 && pixel<3.){
   vec2 stepWind=vec2(1.35,.84)*texel;
   exposure=textureLod(contact,tc+stepWind,0.).r-textureLod(contact,tc-stepWind,0.).r;
   exposure*=1.-smoothstep(1.,3.,pixel);
  }
  return vec3(rg,exposure);
 }

 void main(){
  vec2 p=seaPosition.xz, uv=mapUV(p);
  vec3 V=normalize(cameraPosition-seaPosition);
  float distanceToEye=distance(cameraPosition,seaPosition);
  float near=detail*(1.-smoothstep(110.,680.,distanceToEye));
  float mid=1.-smoothstep(680.,2700.,distanceToEye);
  float depth=waterDepth(uv);
  float pixel=length(fwidth(p));
  mat2 wind=mat2(.86,.51,-.51,.86);
  mat2 crosswind=mat2(-.42,.91,-.91,-.42);
  vec2 q=wind*p;
  q+=.53*sin(q.yx*vec2(.088,.137)+clock*.14);
  vec4 a=texture2D(atlas,q*vec2(.008,.019)+clock*vec2(-.012,.007));
  vec4 b=texture2D(atlas,crosswind*p*vec2(.027,.046)+clock*vec2(.009,-.018)+a.rg*.018);
  vec4 c=texture2D(atlas,q*vec2(.083,.175)+clock*vec2(-.026,.015)+b.rg*.024);
  vec2 chop=(a.rg-.5)*vec2(.18,.28)*mid+(b.rg-.5)*vec2(.245,.19)*near+(c.rg-.5)*.17*near;
  vec3 N=normalize(vec3(chop.x-swellSlope.x,1.,chop.y-swellSlope.y));
  float nv=clamp(dot(N,V),0.,1.);
  float fresnel=.027+.973*pow(1.-nv,4.5);
  vec3 interaction=readContact(p-bounds.xy,pixel);
  float shade=interaction.g;
  float openWater=smoothstep(.3,4.5,depth);
  // Broad changes in current and suspended sand bend the shelf colours.
  // Keep the deep channel dark so individual ships remain legible.
  vec2 drift=crosswind*p*vec2(.00034,.00063);
  vec4 current=texture2D(atlas,drift+clock*vec2(.00029,-.00014));
  vec3 deep=vec3(.007,.058,.119)+vec3(.002,.033,.035)*(current.b-.5);
  vec3 shelf=vec3(.014,.191,.258);
  vec3 shallow=vec3(.065,.407,.355);
  float optical=depth*(1.+(current.b-.5)*.24);
  vec3 water=mix(shallow,shelf,smoothstep(.22,5.8,optical));
  water=mix(water,deep,smoothstep(2.8,18.9,optical));
  water*=1.+(current.b-.5)*.28+(a.b-.5)*.22*mid+(b.b-.5)*.15*near;
  float transmittance=exp(-depth*.45/max(.64,nv));
  if(depth<11.) {
   vec2 indexOffset=(chop*2.3-.22*V.xz)*min(depth,3.2)*near;
   vec3 bed=texture2D(seabed,clamp(uv+indexOffset/bounds.zw,0.,1.)).rgb;
   // Warm sand shows through at the waterline. Red is absorbed first.
   vec3 tint=exp(-vec3(.72,.14,.072)*depth);
   vec2 focus=q*.049+chop*.039+clock*vec2(.011,-.013);
   float line=texture2D(atlas,focus).a;
   float split=texture2D(atlas,crosswind*p*.072-chop*.055+clock*vec2(-.016,.008)).a;
   float caustic=(line+split+2.2*line*split)*near*smoothstep(.05,.65,depth)*(1.-smoothstep(3.,7.,depth))*(.35+.64*a.b);
   vec3 floorCol=bed*tint*(.93+caustic*.97+(b.b-.5)*.21);
   water=mix(water,floorCol+vec3(.016,.137,.16),.78*transmittance);
  }

  vec3 sky=mix(vec3(.18,.39,.55),vec3(.57,.78,.89),1.-nv);
  water=mix(water,sky,clamp(.65*fresnel+.046+.17*chop.y,0.,.96));
  water*=1.-.51*shade;
  if(reflected>0. || shipGain>0.){
   vec2 r=mirrorClip.xy/mirrorClip.w*.5+.5;
   r+=(chop-swellSlope)*vec2(.098,.153)*(.57+.65*(1.-nv));
   vec4 object=vec4(0.);
   if(reflected>0.) {
    vec2 delta=(staticShift.xy-mirrorClip.xy*(staticShift.z/mirrorClip.w))/(mirrorClip.w+staticShift.z);
    object=texture2D(reflection,r+delta*.5)*reflected;
   }
   if(shipGain>0.){
    vec4 hull=texture2D(shipReflection,r)*shipGain;
    object=object*(1.-hull.a)+hull;
   }
   vec2 border=min(r,1.-r);
   float blend=smoothstep(.0,.028,min(border.x,border.y))*(.28+.55*fresnel+.11*(1.-nv));
   water=water*(1.-object.a*blend)+object.rgb*blend*vec3(.58,.79,.85);
  }

  vec3 H=normalize(sunlight+V);
  float nh=clamp(dot(H,N),0.,1.);
  float sparkle=pow(nh,147.)*.045+pow(nh,810.)*.52;
  float glitter=(.19+.81*smoothstep(.38,.71,c.b))*(.23+.77*near);
  water+=vec3(1.,.942,.78)*sparkle*glitter*(1.-shade)*(.16+.84*openWater)*mid;
  // Broken surf travels toward decreasing depth. High-frequency cells are
  // washed out by the atlas mip chain as the player pulls back.
  float foam=0.;
  float edge=interaction.r;
  if(depth<3.4 || edge>.005){
   vec4 spray=texture2D(atlas,p*.28+clock*vec2(.015,-.036)+chop*.11);
   float grains=mix(.48,spray.b,1.-smoothstep(.14,.42,pixel));
   float flecks=.36*c.b+.28*b.b+.36*grains;
   float froth=smoothstep(.33,.68,flecks+.08*spray.a);
   float phase=depth*5.35+clock*1.57+3.6*(a.b-.5)+1.45*(b.b-.5)+seaPosition.y*3.;
   float wavefront=sin(phase)*.5+.5;
   float width=max(.05,fwidth(phase));
   float breaker=smoothstep(.72,1.07,wavefront+flecks*.37-.14);
   breaker*=1.-smoothstep(.75,2.1,width);
   float wash=1.-smoothstep(.025,.21+near*.09,depth+.13*(grains-.5));
   float breakers=(1.-smoothstep(.16,1.93,depth)) * breaker * (.13+.89*froth);
   float receding=wash*(.14+.45*froth+.17*wavefront);
   float surf=mix(.30*(1.-smoothstep(.0,1.36,depth)),max(breakers,receding),mid);
   // A wave travels across the object, not around the distance contours.
   float crest=sin(dot(p,vec2(.53,.33))-clock*2.48+5.*(b.b-.5)+1.1*spray.a);
   float windward=smoothstep(-.45,.52,interaction.b);
   float splash=smoothstep(.34,1.03,edge+.34*crest+(flecks-.5)*2.+.25*(windward-.5));
   float impact=edge*(.07+.78*splash)*(.14+.9*froth)*(.26+.74*smoothstep(.31,.65,a.b));
   impact*=mix(.43,1.23,windward);
   foam=max(surf,impact);
  }
  float whitecaps=smoothstep(.739,.89,b.b+.27*(a.b-.5)+.07*chop.x);
  foam=max(foam,openWater*whitecaps*near*smoothstep(.40,.69,c.b)*.33);
  water=mix(water,vec3(.82,.948,.944)*(1.-shade*.29),clamp(foam,0.,.96));
  float haze=1.-exp(-pow(distanceToEye*.000128,2.));
  water=mix(water,vec3(.332,.527,.70),haze);
  // Fade into damp sand at the swash line. Fully cover the seabed before
  // the terrain renderer starts dropping tiles deeper than four metres.
  float alpha=mix(1.,.46,transmittance*(1.-fresnel)*(1.-smoothstep(1.,3.7,depth)));
  float film=smoothstep(.018,.22,depth+seaPosition.y*.33+(b.b-.5)*.035);
  gl_FragColor=vec4(water,max(alpha,foam)*film);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
 }
`;

export function buildOcean(...args){return finishScenery(buildOceanSteps(...args));}
export function* buildOceanSteps(world, textures, rocks, bridges, platforms, marineFog=false) {
 const mirror=createSeaReflection(bridges,platforms);
 const {atlas:contact,pages}=packWaterContacts(yield* waterContactSteps(world,rocks));
 yield;
 const atlas=yield* waterAtlas();
 const uniforms={
  bounds:{value:new T.Vector4(world.minX,world.minZ,world.maxX-world.minX,world.maxZ-world.minZ)},
  origin:{value:new T.Vector2()},
  clock:{value:0}, detail:{value:0},
  bathymetry:{value:textures.depthTex}, seabed:{value:textures.albedoTex},
  atlas:{value:atlas}, contact:{value:contact}, contactIndex:{value:pages},
  reflection:{value:null}, reflected:{value:0}, shipReflection:{value:null}, shipGain:{value:0},
  staticShift:{value:mirror.staticShift},
  sunlight:{value:new T.Vector3(-25,48,-22).normalize()},
 };
 if(marineFog)Object.assign(uniforms,T.UniformsUtils.clone(T.UniformsLib.fog));
 const material=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,fog:marineFog,transparent:true,depthWrite:false});
 const close=seaGrid(148), medium=seaGrid(80), far=new T.PlaneGeometry(22600,22600).rotateX(-Math.PI/2);
 const mesh=new T.Mesh(far,material);
 mesh.name='FourContinentsOcean';
 // The vertices move in the shader, so the geometry's sorting centre stays
 // at the map origin. Always draw water before selection rings and wakes.
 mesh.renderOrder=-1;
 mesh.frustumCulled=false;
 const focus=new T.Vector3(), ray=new T.Vector3();
 const surface={...uniforms,sampleHeight:textures.sampleHeight,reflectHarbor:mirror.reflectHarbor};
 let actors=null, tracks=null, economical=false;
 function updateCamera(camera, units, low=false, visibleTracks=null, seconds=performance.now()*.001) {
  actors=units;
  tracks=visibleTracks;
  economical=low;
  uniforms.clock.value=seconds;
  const h=Math.abs(camera.position.y);
  surface.hullMotion=1-T.MathUtils.smoothstep(h,103,185);
  uniforms.detail.value=1-T.MathUtils.smoothstep(h,low?75:165,low?185:470);
  camera.getWorldDirection(focus);
  focus.multiplyScalar(h/Math.max(.1,-focus.y)).add(camera.position);
  const waves=uniforms.detail.value>0 && canSeeSea(camera,world,ray);
  mesh.geometry=waves ? (low || h>200 ? medium : close) : far;
  uniforms.origin.value.set(focus.x,focus.z);
  return surface;
 }
 mesh.onBeforeRender=(renderer,scene,camera)=>{
  const texture=mirror.update(renderer,camera,focus,actors,economical || mesh.geometry===far,tracks);
  uniforms.reflection.value=texture;
  uniforms.reflected.value=texture ? 1-T.MathUtils.smoothstep(camera.position.y,145,260) : 0;
  uniforms.shipReflection.value=mirror.shipTexture;
  uniforms.shipGain.value=mirror.shipTexture ? 1-T.MathUtils.smoothstep(camera.position.y,53,103) : 0;
 };
 material.addEventListener('dispose',()=>{
  mirror.dispose();
  contact.dispose();
  pages.dispose();
  atlas.dispose();
  textures.depthTex.dispose();
  for (const geometry of [close,medium,far]) if(geometry!==mesh.geometry) geometry.dispose();
 });
 return {mesh,updateCamera,updateShadows:bindSpanShadows(world,contact,pages)};
}
