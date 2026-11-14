import * as T from 'three';
import {makeUnitModel} from '../units/models.js';
import {makeBuildingModel} from './building-models.js';
import {ENTITIES} from './definitions.js';

// Render the game's own models once per type, never on every battle frame.
export function createUnitPortraits({renderPortrait,schedule=callback=>requestAnimationFrame(callback),cancelFrame=id=>cancelAnimationFrame(id),createVisibilityObserver=callback=>typeof IntersectionObserver==='undefined'?null:new IntersectionObserver(callback)}={}){
 const cache=new Map(),roots=new Set(),observed=new Set(),visible=new Set();let renderer=null,frame=0,disposed=false,failed=false;
 const observer=createVisibilityObserver(entries=>{if(disposed||failed)return;for(const entry of entries){if(!observed.has(entry.target))continue;if(entry.isIntersecting)visible.add(entry.target);else visible.delete(entry.target);}queue();});
 function render(id){
  if(!renderer){renderer=new T.WebGLRenderer({alpha:true,antialias:true});renderer.setSize(256,192);renderer.setPixelRatio(1);renderer.setClearColor(0,0);renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;}
  const model=ENTITIES[id].structure?makeBuildingModel(id,{level:1}):makeUnitModel(id,{battle:false}),scene=new T.Scene();
  try{
   scene.add(model.root,new T.HemisphereLight(0xe9f7ff,0x283c48,2));
   const light=new T.DirectionalLight(0xffedcd,3);light.position.set(4,8,6);scene.add(light);
   const rim=new T.DirectionalLight(0x8be9e5,2.2);rim.position.set(-5,3,-4);scene.add(rim);
   const bounds=new T.Box3().setFromObject(model.root),center=bounds.getCenter(new T.Vector3()),size=bounds.getSize(new T.Vector3());
   const radius=Math.max(size.length()/2,.5),camera=new T.OrthographicCamera(-1,1,1,-1,.01,radius*12);
   const direction=ENTITIES[id].category==='air'?new T.Vector3(1,1.8,1.3):ENTITIES[id].category==='naval'?new T.Vector3(1.5,1.3,1):new T.Vector3(1.5,1.05,2);
   camera.position.copy(center).add(direction.normalize().multiplyScalar(radius*5));camera.lookAt(center);camera.updateMatrixWorld();
   fitPortraitCamera(camera,bounds);
   renderer.render(scene,camera);return renderer.domElement.toDataURL('image/png');
  }finally{model.dispose();renderer.renderLists.dispose();}
 }
 function images(){
  for(const root of roots)if(root.isConnected===false)roots.delete(root);
  const current=[...roots].flatMap(root=>[...root.querySelectorAll('img[data-unit-portrait]')]).filter(img=>img.isConnected!==false),live=new Set(current);
  for(const img of observed)if(!live.has(img)||cache.has(img.dataset.unitPortrait)){observer?.unobserve(img);observed.delete(img);visible.delete(img);}
  for(const img of current){const src=cache.get(img.dataset.unitPortrait);if(src){if(img.getAttribute?.('src')!==src)img.src=src;}else if(observer&&ENTITIES[img.dataset.unitPortrait]&&!observed.has(img)){observed.add(img);observer.observe(img);}}
  return current;
 }
 function step(){
  frame=0;if(disposed||failed)return;const allImages=images(),pending=allImages.find(img=>!cache.has(img.dataset.unitPortrait)&&ENTITIES[img.dataset.unitPortrait]&&(!observer||visible.has(img)&&(!img.getClientRects||img.getClientRects().length>0)));
  if(!pending)return;const id=pending.dataset.unitPortrait;
  try{cache.set(id,(renderPortrait??render)(id));}catch(error){failed=true;observer?.disconnect();observed.clear();visible.clear();console.warn('Unit portraits unavailable',error);return;}
  images();queue();
 }
 function queue(){if(!frame&&!disposed&&!failed)frame=schedule(step);}
 function hydrate(root){if(disposed||failed)return;roots.add(root);images();queue();}
 return{hydrate,dispose(){disposed=true;cancelFrame(frame);observer?.disconnect();observed.clear();visible.clear();renderer?.dispose();renderer?.forceContextLoss();cache.clear();roots.clear();}};
}
export function unitPortraitMarkup(id){return ENTITIES[id]?`<img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1' height='1'/%3E" class="unit-portrait" data-unit-portrait="${id}" alt="${ENTITIES[id].name}" width="72" height="56">`:'';}

// Fit the projected silhouette instead of a bounding sphere, which wastes icon space.
export function fitPortraitCamera(camera,bounds,aspect=4/3){
 const projected=new T.Box3();
 for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y])for(const z of [bounds.min.z,bounds.max.z])projected.expandByPoint(new T.Vector3(x,y,z).applyMatrix4(camera.matrixWorldInverse));
 const center=projected.getCenter(new T.Vector3()),size=projected.getSize(new T.Vector3());
 const half=Math.max(size.y/2,size.x/(2*aspect),.01)*1.08;
 camera.left=center.x-half*aspect;camera.right=center.x+half*aspect;camera.top=center.y+half;camera.bottom=center.y-half;camera.updateProjectionMatrix();
}
