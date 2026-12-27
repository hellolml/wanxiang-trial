import * as T from 'three';
import {BRIDGES, OFFSHORE_PLATFORMS} from './four-continents.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {SURFACE_HULLS} from './four-continents-waves.js';

// Only the reflection silhouettes need an extra pass. Mirror their vertices
// below the waterline and leave the map, UI, fog and the water itself out.
function mirrorMaterial() {
 return new T.ShaderMaterial({
  vertexColors:true,
  side:T.BackSide,
  vertexShader: /* glsl */`
   varying vec3 radiance;
   varying float height;
   void main() {
    vec4 p=vec4(position,1.);
    vec3 n=normal;
    vec3 tint=color.rgb;
    #ifdef USE_INSTANCING
     p=instanceMatrix*p;
     n=mat3(instanceMatrix)*n;
    #endif
    #ifdef USE_INSTANCING_COLOR
     tint*=instanceColor;
    #endif
    p=modelMatrix*p;
    height=p.y;
    p.y=-p.y;
    vec3 up=normalize(mat3(modelMatrix)*n);
    float lighting=.27+.59*max(0.,dot(up,normalize(vec3(-25.,48.,-22.))));
    radiance=clamp(tint,vec3(.035,.05,.055),vec3(.64,.70,.71))*lighting;
    gl_Position=projectionMatrix*viewMatrix*p;
   }`,
  fragmentShader: /* glsl */`
   varying vec3 radiance;
   varying float height;
   void main() {
    if (height < .01) discard;
    gl_FragColor=vec4(radiance,1.);
   }`,
 });
}

// Anchors on both sides of each bridge include the full length of the ramps.
function nearBridge(x,z,radius) {
 return BRIDGES.some(b=>{
  const dx=b.x2-b.x1, dz=b.z2-b.z1;
  const t=T.MathUtils.clamp(((x-b.x1)*dx+(z-b.z1)*dz)/(dx*dx+dz*dz),0,1);
  return (x-b.x1-dx*t)**2+(z-b.z1-dz*t)**2 < (radius+45)**2;
 });
}

// Boat detail is sub-pixel in the mirror. Keep only the waterline, a
// tapered bow and the bridge, batched for all visible hulls.
function hullGeometry() {
 const hull=new T.CylinderGeometry(1,.81,.82,8).translate(0,.25,0);
 const p=hull.attributes.position;
 for(let i=0;i<p.count;i++){
  const z=p.getZ(i);
  p.setX(i,p.getX(i)*(z>.5 ? .75 : 1));
  p.setZ(i,z<-.69?-.94:z);
 }
 hull.computeVertexNormals();
 const cabin=new T.BoxGeometry(1.08,.87,.56).translate(0,1.08,-.13);
 const geometry=mergeGeometries([hull,cabin]);
 hull.dispose();
 cabin.dispose();
 return geometry;
}

export function createSeaReflection(bridges, platforms) {
 const scene=new T.Scene(), boats=new T.Scene();
 const material=mirrorMaterial();
 const sources=[],harbors=[];
 const clear=new T.Color(), color=new T.Color();
 const lastView=new T.Matrix4(), currentView=new T.Matrix4();
 const lastEye=new T.Vector3(), staticShift=new T.Vector3();
 const staticWidth=512, staticHeight=320;
 const frustum=new T.Frustum(), sphere=new T.Sphere();
 const local=new T.Matrix4(), world=new T.Matrix4();
 const mirrorY=new T.Matrix4().makeScale(1,-1,1);
 const position=new T.Vector3(), scale=new T.Vector3(), rotation=new T.Quaternion();
 const up=new T.Vector3(0,1,0);
 const silhouettes=new T.InstancedMesh(hullGeometry(),material,64);
 silhouettes.name='ReflectedHulls';
 silhouettes.instanceMatrix.setUsage(T.DynamicDrawUsage);
 silhouettes.frustumCulled=false;
 silhouettes.setColorAt(0,color.set('#43554d'));
 for(let i=1;i<silhouettes.count;i++) silhouettes.setColorAt(i,color);
 boats.add(silhouettes);
 let target=null, shipTarget=null, cached=null, shipTexture=null, lastSpans;

 function register(group){
  group.traverse(source=>{
   if(!source.isMesh || !source.material?.isMeshStandardMaterial&&group!==bridges&&group!==platforms || source.name==='BridgeApproaches' || source.name==='BridgeWingwalls') return;
   const copy=source.isInstancedMesh
    ? new T.InstancedMesh(source.geometry,material,source.count)
    : new T.Mesh(source.geometry,material);
   if(!source.geometry.boundingSphere) source.geometry.computeBoundingSphere();
   copy.name=source.name;
   copy.matrixAutoUpdate=false;
   copy.frustumCulled=false;
   scene.add(copy);
   if(source.isInstancedMesh) copy.instanceMatrix.setUsage(T.DynamicDrawUsage);
   const indices=source.isInstancedMesh ? new Int32Array(source.count).fill(-1) : null;
   sources.push({source,copy,group,indices,bounds:[],transform:null});
  });
 }

 register(bridges);register(platforms);
 let lastCoast=0;
 function reflectHarbor(group){
  if(harbors.includes(group))return;
  harbors.push(group);register(group);
 }

 // Cull in reflected world space. Never modify the main scene's instance
 // buffers or their order. A small margin covers refraction at screen edges.
 function visible(geometry,matrix) {
  sphere.copy(geometry.boundingSphere).applyMatrix4(matrix);
  sphere.radius+=2;
  return frustum.intersectsSphere(sphere);
 }
 function collectStatic(span,rig) {
  let any=false;
  for(const entry of sources){
   const {source,copy,group,bounds,indices}=entry;
   copy.visible=false;
   if(!(group===bridges?span:rig) || !group.visible || !source.visible) continue;
   copy.matrix.copy(source.matrixWorld);
   copy.matrixWorldNeedsUpdate=true;
   if(source.isInstancedMesh) {
    // The bridge has thousands of stationary fittings. Transform each
    // sphere only once, then pan with sphere/plane tests alone.
    if(!entry.transform?.equals(source.matrixWorld) || entry.version!==source.instanceMatrix.version ||
       entry.tintVersion!==source.instanceColor?.version){
     entry.transform=source.matrixWorld.clone();
     entry.version=source.instanceMatrix.version;
     entry.tintVersion=source.instanceColor?.version;
     indices.fill(-1);
     for(let i=0;i<source.count;i++){
      source.getMatrixAt(i,local);
      world.multiplyMatrices(source.matrixWorld,local);
      const bound=bounds[i]??=new T.Sphere();
      bound.copy(source.geometry.boundingSphere).applyMatrix4(world);
      bound.radius+=2;
     }
    }
    let count=0, dirty=false;
    for(let i=0;i<source.count;i++){
     if(!frustum.intersectsSphere(bounds[i])) continue;
     if(indices[count]!==i) {
      indices[count]=i;
      dirty=true;
      source.getMatrixAt(i,local);
      copy.setMatrixAt(count,local);
      if(source.instanceColor) {
       source.getColorAt(i,color);
       copy.setColorAt(count,color);
      }
     }
     count++;
    }
    copy.count=count;
    if(!count) continue;
    if(dirty) {
     updateRange(copy.instanceMatrix,count);
     if(copy.instanceColor) updateRange(copy.instanceColor,count);
    }
   } else if(!visible(source.geometry,source.matrixWorld)) continue;
   copy.visible=true;
   any=true;
  }
  return any;
 }

 function updateRange(attribute,count) {
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0,count*attribute.itemSize);
  attribute.needsUpdate=true;
 }

 // The wake tracks have already passed the team's visibility and water checks.
 // Keep the simplified silhouette through model LOD changes, never through fog.
 function collectShips(actors,tracks) {
  let count=0;
  for(const [id,s] of tracks??actors){
   const hull=SURFACE_HULLS.get(s.kind);
   if(!hull) continue;
   const root=actors?.get(id)?.model.root;
   if(root) {
    if(!root.visible) continue;
    root.matrixWorld.decompose(position,rotation,scale);
   } else {
    position.set(s.x,-.08,s.z);
    rotation.setFromAxisAngle(up,s.heading);
   }
   sphere.center.copy(position);
   sphere.radius=3;
   if(!frustum.intersectsSphere(sphere)) continue;
   const [beam,bow,stern]=hull;
   scale.set(beam,beam,(bow+stern)*.5);
   silhouettes.setMatrixAt(count,world.compose(position,rotation,scale));
   if(++count===silhouettes.instanceMatrix.count) break;
  }
  silhouettes.count=count;
  if(count) updateRange(silhouettes.instanceMatrix,count);
  return count>0;
 }

 function makeTarget(width,height) {
  const buffer=new T.WebGLRenderTarget(width,height,{depthBuffer:true,stencilBuffer:false});
  buffer.texture.name='CangmingReflection';
  return buffer;
 }
 function paint(renderer,camera,layer,buffer) {
  const old=renderer.getRenderTarget(), alpha=renderer.getClearAlpha();
  const infoReset=renderer.info.autoReset;
  renderer.getClearColor(clear);
  try {
   renderer.info.autoReset=false;
   renderer.setRenderTarget(buffer);
   renderer.setClearColor(0,0);
   renderer.state.buffers.depth.setMask(true);
   if(!renderer.autoClear) renderer.clear();
   renderer.render(layer,camera);
  } finally {
   renderer.setRenderTarget(old);
   renderer.setClearColor(clear,alpha);
   renderer.info.autoReset=infoReset;
  }
  return buffer.texture;
 }

 // Reproject at sea level for a lateral pan of at most one mirror texel.
 // Refresh on zoom, rotation or a larger *accumulated* pan. The shift only
 // applies to stationary architecture, never to ships entering/leaving fog.
 function canReuse(camera,distance) {
  if(!cached || camera.position.y!==lastEye.y) return false;
  const lens=camera.projectionMatrix.elements;
  const pixel=2*distance/Math.max(staticHeight*lens[5],staticWidth*lens[0]);
  if(camera.position.distanceToSquared(lastEye)>pixel*pixel) return false;
  const a=lastView.elements,b=currentView.elements;
  for(let i=0;i<12;i++) if(Math.abs(a[i]-b[i])>1e-8) return false;
  staticShift.set(a[12]-b[12],a[13]-b[13],a[15]-b[15]);
  return true;
 }

 function update(renderer,camera,focus,actors,low,tracks) {
  shipTexture=null;
  staticShift.set(0,0,0);
  if(low || camera.position.y>=260 || !camera.isPerspectiveCamera || renderer.xr.isPresenting) return null;
  const distance=camera.position.distanceTo(focus);
  const reach=Math.min(560,distance*Math.max(1,camera.aspect*.68));
  const span=nearBridge(focus.x,focus.z,reach);
  let coast=0;
  for(let i=0;i<harbors.length;i++)if(harbors[i].visible)coast|=1<<i;
  const rig=!!coast||OFFSHORE_PLATFORMS.some(p=>(p.x-focus.x)**2+(p.z-focus.z)**2<(reach+24)**2);
  const ships=camera.position.y<103 && (tracks??actors)?.size;
  if(!span && !rig && !ships) return null;
  currentView.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mirrorY);
  const unchanged=lastCoast===coast&&lastSpans===bridges.userData.spanRevision;
  const reuse=unchanged&&canReuse(camera,distance);
  if(reuse && !ships) return cached;
  frustum.setFromProjectionMatrix(currentView);
  if(ships && collectShips(actors,tracks)){
   shipTarget??=makeTarget(384,240);
   shipTexture=paint(renderer,camera,boats,shipTarget);
  }
  if(!span && !rig) return null;
  if(reuse || unchanged&&currentView.equals(lastView)) return cached;
  lastSpans=bridges.userData.spanRevision;lastCoast=coast;
  cached=null;
  if(collectStatic(span,rig)){
   target??=makeTarget(staticWidth,staticHeight);
   cached=paint(renderer,camera,scene,target);
  }
  lastView.copy(currentView);
  lastEye.copy(camera.position);
  return cached;
 }
 return {
  update,
  reflectHarbor,
  staticShift,
  get shipTexture(){return shipTexture;},
  dispose(){
   target?.dispose();
   shipTarget?.dispose();
   for(const {copy} of sources) if(copy.isInstancedMesh) copy.dispose();
   silhouettes.geometry.dispose();
   silhouettes.dispose();
   material.dispose();
   scene.clear();
   boats.clear();
  },
 };
}
