import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {makeUnitModel} from './units/models.js';
const scene=new T.Scene();scene.background=new T.Color('#263c45');
const renderer=new T.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1;document.body.append(renderer.domElement);
const camera=new T.PerspectiveCamera(35,1,.1,100);const controls=new OrbitControls(camera,renderer.domElement);controls.target.set(0,.8,0);controls.maxPolarAngle=Math.PI*.48;controls.minDistance=6;controls.maxDistance=25;
function gameView(){camera.position.set(9,13,16);controls.target.set(0,.8,0);controls.update();}gameView();
scene.add(new T.HemisphereLight('#e3f3ff','#46524b',1.8));const sun=new T.DirectionalLight('#ffedcf',3);sun.position.set(-7,12,9);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-12,right:12,top:12,bottom:-12,far:40});sun.shadow.normalBias=.025;scene.add(sun);
const floor=new T.Mesh(new T.PlaneGeometry(100,100),new T.MeshStandardMaterial({color:'#708079',roughness:.95}));floor.rotation.x=-Math.PI/2;floor.position.y=-.03;floor.receiveShadow=true;scene.add(floor);
const current=makeUnitModel('tank',{battle:true});current.root.position.x=-3.5;scene.add(current.root);
const status=document.querySelector('#status');let candidate, painted=false,originals=[];
new GLTFLoader().load('./vendor/ithappy-military-free/Tank_006.glb',gltf=>{
 candidate=gltf.scene;candidate.updateMatrixWorld(true);const bounds=new T.Box3().setFromObject(candidate),size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3());const holder=new T.Group();const oldSize=new T.Box3().setFromObject(current.root).getSize(new T.Vector3());const scale=Math.max(oldSize.x,oldSize.z)/Math.max(size.x,size.z);candidate.scale.multiplyScalar(scale);candidate.position.set(-center.x*scale,-bounds.min.y*scale,-center.z*scale);holder.add(candidate);holder.position.x=3.5;scene.add(holder);
 candidate.traverse(o=>{if(!o.isMesh)return;o.castShadow=o.receiveShadow=true;o.material=Array.isArray(o.material)?o.material.map(m=>m.clone()):o.material.clone();for(const m of Array.isArray(o.material)?o.material:[o.material])originals.push([m,m.color.clone()]);});
 status.innerHTML='本地模型加载成功 · 拖动旋转／滚轮缩放 · <a href="https://ithappystudios.com/free/military-free/" target="_blank" rel="noopener">ITHappy／资产来源</a> · 左侧已接入正式战斗；右侧保留原始资产';
},undefined,error=>{status.textContent='模型加载失败：'+error.message;});
document.querySelector('#paint').onclick=()=>{painted=!painted;for(const [m,c] of originals){if(m.name==='Color'||m.name==='Picture_2')m.color.copy(painted?new T.Color('#3a9c87'):c);}document.querySelector('#paint').textContent=painted?'恢复原始颜色':'统一阵营颜色';};document.querySelector('#view').onclick=gameView;
function resize(){renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();}addEventListener('resize',resize);resize();renderer.setAnimationLoop(t=>{current.update(t/1000,false,0);controls.update();renderer.render(scene,camera);});
