import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
const scene=new T.Scene();scene.background=new T.Color('#9cb9b9');scene.fog=new T.Fog('#9cb9b9',70,140);
const renderer=new T.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.toneMapping=T.ACESFilmicToneMapping;document.body.append(renderer.domElement);
const camera=new T.PerspectiveCamera(38,1,.1,200);camera.position.set(34,40,45);const controls=new OrbitControls(camera,renderer.domElement);controls.target.set(0,0,0);controls.maxPolarAngle=Math.PI*.46;controls.minDistance=20;controls.maxDistance=80;controls.update();
scene.add(new T.HemisphereLight('#d7eaff','#536a3f',2));const sun=new T.DirectionalLight('#fff1cd',3);sun.position.set(-20,35,22);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-34,right:34,top:34,bottom:-34,far:100});sun.shadow.normalBias=.035;scene.add(sun);
const riverX=z=>4+Math.sin(z*.09)*1.8;
function height(x,z){const bank=Math.abs(x-riverX(z));if(bank<3.4)return -.8;return Math.max(0,(bank-8)*.04)*(Math.sin(x*.11+z*.06)+1)*.5;}
const ground=new T.PlaneGeometry(48,44,96,88);ground.rotateX(-Math.PI/2);const colors=[];const pos=ground.attributes.position;
for(let i=0;i<pos.count;i++){const x=pos.getX(i),z=pos.getZ(i),bank=Math.abs(x-riverX(z)),road=Math.abs(z);pos.setY(i,height(x,z));const c=new T.Color(bank<4.3?'#b7ae88':road<2.4?'#b9aa83':'#799854');const noise=(Math.sin(x*.83+z*.41)*Math.sin(z*.73-x*.22))*.035;c.offsetHSL(0,0,noise);colors.push(c.r,c.g,c.b);}
ground.setAttribute('color',new T.Float32BufferAttribute(colors,3));ground.computeVertexNormals();const meadow=new T.Mesh(ground,new T.MeshStandardMaterial({vertexColors:true,roughness:1}));meadow.receiveShadow=true;scene.add(meadow);
const water=new T.Mesh(new T.PlaneGeometry(6.8,44,1,88),new T.MeshStandardMaterial({color:'#4eaaaf',roughness:.32,metalness:.15}));water.geometry.rotateX(-Math.PI/2);const wp=water.geometry.attributes.position;for(let i=0;i<wp.count;i++)wp.setX(i,wp.getX(i)+riverX(wp.getZ(i)));water.position.y=-.35;water.geometry.computeVertexNormals();scene.add(water);
const stone=new T.MeshStandardMaterial({color:'#96998a',roughness:.95});const wood=new T.MeshStandardMaterial({color:'#5b6552',roughness:.85});
function box(s,p,m){const o=new T.Mesh(new T.BoxGeometry(...s),m);o.position.set(...p);o.castShadow=o.receiveShadow=true;scene.add(o);}
box([9,.45,5],[4,.2,0],stone);for(const side of [-1,1]){box([9,.15,.15],[4,1.15,side*2.5],wood);for(let x=0;x<=8;x+=2)box([.18,1.1,.18],[x,.7,side*2.5],wood);}for(let x=0;x<=8;x+=1.15)box([.04,.015,4.8],[x,.435,0],wood);
const loader=new GLTFLoader(),status=document.querySelector('#status');let loaded=0;
async function template(name){const gltf=await loader.loadAsync(`./vendor/quaternius-nature-megakit/${name}.gltf`);gltf.scene.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true;const materials=Array.isArray(o.material)?o.material:[o.material];for(const m of materials){if(m.map)m.map.anisotropy=renderer.capabilities.getMaxAnisotropy();}}});loaded++;return gltf.scene;}
function place(original,x,z,targetHeight,angle=0){const holder=new T.Group(),clone=original.clone(true);const bounds=new T.Box3().setFromObject(clone),size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3()),scale=targetHeight/size.y;clone.scale.multiplyScalar(scale);clone.position.set(-center.x*scale,-bounds.min.y*scale,-center.z*scale);holder.add(clone);holder.position.set(x,height(x,z),z);holder.rotation.y=angle;scene.add(holder);}
Promise.all(['CommonTree_1','CommonTree_3','Pine_1','Rock_Medium_1','Bush_Common','Grass_Common_Short','Fern_1'].map(template)).then(([treeA,treeB,pine,rock,bush,grass,fern])=>{
 for(const [x,z,h]of[[-18,-14,8],[-12,-16,7],[-20,-6,9],[-16,8,8],[-9,14,7],[-20,16,9],[15,-14,8],[20,-8,7],[17,8,9],[20,16,8],[12,18,7]])place(z>10?pine:x<-15?treeA:treeB,x,z,h,x*.12);
 for(let i=0;i<28;i++){const z=-20+i*1.48,side=i%2?1:-1,x=riverX(z)+side*(4.4+(i%3)*.3);if(Math.abs(z)<3.5)continue;place(rock,x,z,.55+i%3*.25,i*.7);place(fern,x+side*.8,z+.5,.65,i*.3);}
 for(const [x,z]of[[-14,-12],[-18,-4],[-12,12],[-6,16],[15,-12],[19,10],[13,16]])place(bush,x,z,1.3,x*.3);
 for(let i=0;i<60;i++){const x=Math.sin(i*5.7)*21,z=Math.cos(i*3.4)*19;if(Math.abs(x-riverX(z))<5||Math.abs(z)<3)continue;place(grass,x,z,.35+(i%3)*.14,i);}
 status.textContent=`已加载 ${loaded} 类真实环境模型 · 地形与桥梁为片区草稿 · 尚未替换正式战场`;
}).catch(e=>{status.textContent='环境加载失败：'+e.message;console.error(e);});
function resize(){renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();}addEventListener('resize',resize);resize();renderer.setAnimationLoop(()=>{controls.update();renderer.render(scene,camera);});
