import * as T from 'three';
import {UNITS,CATEGORIES} from './units/catalog.js';
import {makeUnitModel} from './units/models.js';

const roster=document.querySelector('#roster'),status=document.querySelector('#status');
const renderer=new T.WebGLRenderer({antialias:true,alpha:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setClearColor(0,0);renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;renderer.outputColorSpace=T.SRGBColorSpace;roster.append(renderer.domElement);
const floorGeometry=new T.PlaneGeometry(200,200),floorMaterial=new T.MeshStandardMaterial({color:'#34494d',roughness:1});
const entries=[];
for(const unit of UNITS){
 const card=document.createElement('article'),slot=document.createElement('div');slot.className='model';card.append(slot);
 const title=document.createElement('h2');title.textContent=unit.name+' · '+unit.subtitle;card.append(title);
 const category=document.createElement('p');category.textContent=CATEGORIES[unit.category];card.append(category);roster.append(card);
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(34,1,.01,1000),floor=new T.Mesh(floorGeometry,floorMaterial);floor.rotation.x=-Math.PI/2;scene.add(floor,new T.HemisphereLight('#e4f1f4','#475341',1.5));
 const sun=new T.DirectionalLight('#fff0d7',3);sun.position.set(-8,14,9);scene.add(sun);
 const rim=new T.DirectionalLight('#bfdfeb',.7);rim.position.set(6,6,-8);scene.add(rim);
 entries.push({unit,slot,scene,camera,model:null});
}
function rebuild(){
 const level=Number(document.querySelector('#level').value),team=document.querySelector('#team').value;
 for(const entry of entries){
  if(entry.model){entry.model.root.removeFromParent();entry.model.dispose();}
  entry.model=makeUnitModel(entry.unit.id,{level});entry.model.palette.teal.color.set(team);entry.scene.add(entry.model.root);
  const box=new T.Box3().setFromObject(entry.model.root),center=box.getCenter(new T.Vector3()),size=box.getSize(new T.Vector3()),span=Math.max(size.x,size.y*1.7,size.z);
  entry.camera.position.copy(center).add(new T.Vector3(.9,.8,1).normalize().multiplyScalar(span*2.35));entry.camera.lookAt(center);
 }
 status.textContent=`${entries.length} / ${UNITS.length} 种 · Mk ${['I','II','III'][level-1]}`;render();
}
function render(){
 const width=roster.clientWidth,height=roster.clientHeight;renderer.setSize(width,height);renderer.setScissorTest(false);renderer.clear();renderer.setScissorTest(true);
 const bounds=roster.getBoundingClientRect();
 for(const {slot,scene,camera}of entries){
  const rect=slot.getBoundingClientRect(),x=rect.left-bounds.left,y=height-(rect.bottom-bounds.top);camera.aspect=rect.width/rect.height;camera.updateProjectionMatrix();renderer.setViewport(x,y,rect.width,rect.height);renderer.setScissor(x,y,rect.width,rect.height);renderer.render(scene,camera);
 }
 renderer.setScissorTest(false);
}
document.querySelector('#level').addEventListener('change',rebuild);document.querySelector('#team').addEventListener('change',()=>{const team=document.querySelector('#team').value;for(const entry of entries)entry.model.palette.teal.color.set(team);render();});
addEventListener('resize',render);addEventListener('pagehide',()=>{for(const entry of entries)entry.model?.dispose();floorGeometry.dispose();floorMaterial.dispose();renderer.dispose();},{once:true});rebuild();
