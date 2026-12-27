import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {assembly,freeScenery} from './strait-mesh.js';
import {sampleFourContinents} from './four-continents.js';

export const SHIELD_SITE=Object.freeze({x:861,z:-1399});

// Decorative only. No reveal trigger, interaction, log, game state or bonus.
// Stream the reduced Blender relief once its patch of snow is in sight.
export function shieldOutcrop(p,surface){
 const root=new T.Group();
 root.name='SnowOutcrop';
 root.position.set(p.x,surface?.groundHeight?.(p.x,p.z)??sampleFourContinents(p.x,p.z).naturalHeight,p.z);
 const base=assembly();
 for(const [x,z,r] of [[-.48,-.61,.97],[.51,-.46,.84],[1.23,.06,.51],[-1.43,.28,.53],[.6,.59,.33],[-.94,.63,.36],[.27,.81,.18]]){
  base.add(new T.DodecahedronGeometry(1,0),'#716955',[x,r*.21,z],[r,.43-x,.15],[r,r*.8,r*.86]);
  base.oval('#d5dadd',[x-.06,r*.8,z-.06],[r*.81,r*.25,r*.72],null,9);
 }
 root.add(base.finish('SnowCrust'));
 if(typeof document!=='undefined'){
  new GLTFLoader().loadAsync('./maps/four-continents/jade-shield.glb').then(({scene})=>{
   if(!root.parent?.parent){freeScenery(scene);return;}
   const model=scene.getObjectByName('JadeShield');
   if(!model){freeScenery(scene);return;}
   scene.rotation.set(.43,Math.PI-.19,0,'YXZ');
   scene.position.set(0,1.12,.02);scene.scale.setScalar(1.78);
   model.castShadow=model.receiveShadow=true;
   model.raycast=()=>{};
   root.add(scene);
  }).catch(()=>{ /* The outcrop still renders if the optional prop is absent. */ });
 }
 return {root};
}
