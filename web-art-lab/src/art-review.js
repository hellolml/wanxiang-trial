import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {makeBuildingModel} from './rts/building-models.js';
import {makeUnitModel} from './units/models.js';
import {addBroadleafTree,addShoreReeds} from './rts/tactical-landscape.js';
import {terrainMaterial} from './rts/terrain-materials.js';
const scene=new T.Scene();scene.background=new T.Color('#203d47');
const renderer=new T.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.toneMapping=T.ACESFilmicToneMapping;document.body.append(renderer.domElement);
const camera=new T.PerspectiveCamera(38,1,.1,150);camera.position.set(20,23,28);
const controls=new OrbitControls(camera,renderer.domElement);controls.target.set(0,0,0);controls.maxPolarAngle=Math.PI*.45;controls.minDistance=15;controls.maxDistance=50;controls.update();
scene.add(new T.HemisphereLight('#d6f2ff','#4b5940',2));const sun=new T.DirectionalLight('#fff0cd',3);sun.position.set(-8,18,10);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-20,right:20,top:20,bottom:-20,far:60});sun.shadow.normalBias=.035;scene.add(sun);
const root=new T.Group();scene.add(root);
const m={trunk:new T.MeshStandardMaterial({color:'#4c4940'}),leaf:new T.MeshStandardMaterial({color:'#427955',roughness:1}),leafTip:new T.MeshStandardMaterial({color:'#81a260',roughness:1})};
const shape=(name,g,mat,pos,scale=[1,1,1],rotation=0)=>{const mesh=new T.Mesh(g,mat);mesh.name=name;mesh.position.set(...pos);mesh.scale.set(...scale);mesh.rotation.y=rotation;mesh.castShadow=true;mesh.receiveShadow=true;root.add(mesh);};
const ground=terrainMaterial('ReviewMeadow','#72905b');ground.map.repeat.set(3,3);ground.normalMap.repeat.set(3,3);
shape('Ground',new T.BoxGeometry(28,.25,23),ground,[0,-.22,0]);
const paving=terrainMaterial('ReviewPaving','#969b85',{pattern:'paving'});paving.map.repeat.set(4,3);paving.normalMap.repeat.set(4,3);shape('BaseApron',new T.BoxGeometry(17,.12,13),paving,[-2,-.03,1]);
const water=terrainMaterial('ReviewWater','#257c91',{pattern:'water',roughness:.35,metalness:.15});shape('River',new T.BoxGeometry(4,.12,23),water,[12,-.14,0]);
for(let i=0;i<8;i++){const z=-9+i*2.6;addShoreReeds(shape,m,{x:10,z,dx:1,dz:0},i/8);shape('BankRock',new T.IcosahedronGeometry(.5,1),paving,[9.9,.02,z],[1,.5,.7],i);}
for(const [x,z,s] of [[-11,-7,.2],[-8,-8,.6],[-11,0,.9],[-10,7,.45],[5,-8,.7],[8,-7,.35]])addBroadleafTree(shape,m,x,z,s);
const models=[];
for(const [kind,x,z] of [['hq',1,-3],['factory',-5,-3],['extractor',-6,4]]){const model=makeBuildingModel(kind);model.root.position.set(x,0,z);root.add(model.root);models.push(model);}
for(const [x,z] of [[0,4],[4,3]]){const model=makeUnitModel('tank',{battle:true});model.root.position.set(x,0,z);model.root.rotation.y=-.3;root.add(model.root);models.push(model);}
function resize(){renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();}addEventListener('resize',resize);resize();
renderer.setAnimationLoop(t=>{for(const model of models)model.update(t/1000,false,0);renderer.render(scene,camera);});
