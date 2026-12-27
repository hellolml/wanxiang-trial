import * as T from 'three';
import {FOUR_CONTINENTS} from './four-continents.js';

const species=['Pine_5','Pine_1','Pine_4','CommonTree_3'];

// Retain the original art for desktop. The largest 2K foliage maps each
// need ~21 MiB with mipmaps. Downsample before the first GPU upload.
// The supplied glTF textures use flipY=false, as do the new bitmaps.
export async function fitFoliageTexture(map,decode=globalThis.createImageBitmap){
 const source=map?.image;
 if(!decode||!source||map.flipY||Math.max(source.width,source.height)<=1024)return;
 const scale=1024/Math.max(source.width,source.height);
 try{
  await source.decode?.();
  const bitmap=await decode(source,{
   resizeWidth:Math.max(1,Math.round(source.width*scale)),
   resizeHeight:Math.max(1,Math.round(source.height*scale)),
   resizeQuality:'high',premultiplyAlpha:'none',colorSpaceConversion:'none',
  });
  map.image=bitmap;
  map.needsUpdate=true;
  const release=()=>{
   map.removeEventListener('dispose',release);
   bitmap.close();
  };
  map.addEventListener('dispose',release);
 }catch{
  // Older WebViews can still upload the original texture directly.
 }
}

// The Blender file contains all three levels with matching pivots, branch
// directions and UVs. Share a single copy of the bark and needle maps.
export async function loadCanopies(loader,vendor,mapUrl,mobile=false){
 const texture=new T.TextureLoader();
 const [model,bark,normal,pine,broad]=await Promise.all([
  loader.loadAsync(mapUrl+'/forest.glb'),
  ...['Bark_NormalTree','Bark_NormalTree_Normal','Leaf_Pine_C','Leaves_NormalTree_C']
   .map(name=>texture.loadAsync(`${vendor}/${name}.png`)),
 ]);
 for(const map of [bark,normal,pine,broad]){
  map.flipY=false;
  if(map!==normal)map.colorSpace=T.SRGBColorSpace;
 }
 if(mobile)await Promise.all([bark,normal,pine,broad].map(map=>fitFoliageTexture(map)));
 const trunk=new T.MeshStandardMaterial({map:bark,color:'#bce9e1',normalMap:normal,roughness:.95,side:T.DoubleSide});
 trunk.onBeforeCompile=shader=>{
  shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.26,.58,.16))),.37);
  `);
 };
 const leaves=map=>new T.MeshStandardMaterial({map,alphaTest:.40,roughness:.9,side:T.DoubleSide});
 const needles=leaves(pine),deciduous=leaves(broad);
 deciduous.color.set('#c6c5ca');
 const far=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:1});
 function geometry(name){
  const g=model.scene.getObjectByName(name)?.geometry;
  if(!g)throw new Error('Missing crown geometry '+name);
  return g;
 }
 return species.map((kind,i)=>{
  const crown=i===3?deciduous:needles;
  const tree=level=>[
   {geometry:geometry(kind+'_'+level+'_Bark'),material:trunk},
   {geometry:geometry(kind+'_'+level+'_Leaves'),material:crown,isLeaf:true},
  ];
  return {kind,near:tree('Near'),mid:tree('Mid'),
   far:[{geometry:geometry(kind+'_Far'),material:far,isLeaf:true}]};
 });
}

function shadeCrowns(material,landColor,pine){
 material.onBeforeCompile=shader=>{
  shader.uniforms.snowMap={value:landColor};
  shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
   varying vec3 canopy;
   uniform sampler2D snowMap;`).replace('#include <begin_vertex>',`#include <begin_vertex>
   vec3 point=(instanceMatrix*vec4(position,1.)).xyz;
   vec2 uvSite=point.xz/vec2(${FOUR_CONTINENTS.width}.0,${FOUR_CONTINENTS.depth}.0)+.5;
   canopy=vec3(position.y,texture2D(snowMap,uvSite).b,point.y);
  `);
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
    varying vec3 canopy;`).replace('#include <color_fragment>',`#include <color_fragment>
    float tips=smoothstep(.21,1.,canopy.x);
    float lightness=dot(diffuseColor.rgb,vec3(.26,.59,.15));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,1.02,.75)*lightness,.49);
    diffuseColor.rgb*=mix(vec3(.68,.73,.70),vec3(1.35,1.27,1.13),tips);
    ${pine ? `
    // Follow the centre rib in the original bough UVs. Read individual
    // shoots up close and merge them before they become sub-pixel.
    vec2 uvBranch=vMapUv;
    float side=abs(uvBranch.x-.502);
    float rib=uvBranch.y+.64*side+.03*sin(side*13.);
    float lines=16.*rib;
    float nearShoot=1.-smoothstep(.16,.92,fwidth(lines));
    float needles=cos(lines*6.283+sin(21.*rib+side*11.)*.94);
    float tipsOut=smoothstep(.09,.28,side);
    diffuseColor.a*=1.-nearShoot*tipsOut*smoothstep(.32,.90,needles);
    float stem=(1.-smoothstep(.004,.016,side))*smoothstep(.14,.7,uvBranch.y);
    diffuseColor.rgb*=.91+.21*tipsOut+nearShoot*(.15*needles-.25*stem);
    ` : ''}
    float frost=smoothstep(.22,.67,canopy.y);
    float snow=frost*smoothstep(.27,.87,canopy.x+.10*sin(canopy.z*2.9));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.44,.54,.57),snow*.85);
   `).replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
    totalEmissiveRadiance+=.19*diffuseColor.rgb;`);
 };
 material.customProgramCacheKey=()=>pine?'cangming-needle-v1':'cangming-crown-v1';
}

// The full-map view resolves only a few pixels per tree. Keep an opaque
// silhouette for every crown with the original height, tint and snow shader.
function chartCrown(source,broad){
 if(!source.boundingBox)source.computeBoundingBox();
 const {min,max}=source.boundingBox;
 const x=.4*(max.x-min.x),z=.4*(max.z-min.z);
 const xyz=[0,1,0, 0,broad?.22:.06,0],faces=[],colors=[];
 const tint=broad?[.093,.16,.036]:[.044,.122,.038];
 for(let i=0;i<6;i++){
  const a=Math.PI*i/3,b=i+2,c=(i+1)%6+2;
  xyz.push(Math.cos(a)*x,broad?.62:.35,Math.sin(a)*z);
  faces.push(0,c,b, 1,b,c);
 }
 for(let i=1;i<xyz.length;i+=3)for(const channel of tint)colors.push(channel*(.58+.61*xyz[i]));
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
 g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 g.setIndex(faces);g.computeVertexNormals();
 return g;
}

// Switch one species at a time. Keep the screen position, size and tint
// identical between the close, intermediate and strategic representations.
export function buildCanopies(trees,positions,group,landColor){
 const middle=new T.Group(),canopy=new T.Group();
 middle.name='MiddleCanopies';
 canopy.name='DistantConifers';
 const dummy=new T.Object3D();
 const bands=[];
 const shaded=new Set();
 trees.forEach(({kind,near,mid,far},v)=>{
  const list=positions.filter(p=>p.variant===v);
  if(!list.length)return;
  function batch(parent,parts){
   const layer=new T.Group();
   layer.name=kind;
   parent.add(layer);
   for(const {geometry,material,isLeaf} of parts){
    if(isLeaf && landColor && !shaded.has(material)){
     shadeCrowns(material,landColor,v!==3&&!!material.map);
     shaded.add(material);
    }
    const mesh=new T.InstancedMesh(geometry,material,list.length);
    mesh.name=kind+(isLeaf?'_Crown':'_Trunk');
    mesh.castShadow=mesh.receiveShadow=parent!==canopy;
    list.forEach((p,i)=>{
     const h=13.5*p.scale;
     dummy.position.set(p.x,p.y-.34,p.z);
     dummy.rotation.set(p.pitch,p.yaw,p.roll);
     dummy.scale.set(h*p.width,h,h*p.width);
     dummy.updateMatrix();
     mesh.setMatrixAt(i,dummy.matrix);
     if(isLeaf)mesh.setColorAt(i,p.tint);
    });
    layer.add(mesh);
   }
   return layer;
  }
  const a=batch(group,near),b=batch(middle,mid);
  const distant=batch(canopy,far).children[0];
  b.visible=false;
  bands.push({a,b,distant,original:distant.geometry,broad:v===3,limit:[206,184,160,228][v]});
 });
 let overview=false;
 function updateTrees(h,height=h,limit=Infinity){
  canopy.visible=h>=(canopy.visible?490:540);
  const chart=canopy.visible&&height>=limit-(overview?65:0);
  if(chart!==overview)for(const band of bands){
   const {original,distant}=band;
   if(!band.chart){
    band.chart=chartCrown(original,band.broad);
    // The normal scene disposal owns the geometry currently on the mesh.
    distant.material.addEventListener('dispose',()=>{
     (distant.geometry===original?band.chart:original).dispose();
    });
   }
   distant.geometry=chart?band.chart:original;
  }
  overview=chart;
  let near=false,mid=false;
  if(!canopy.visible)for(const {a,b,limit} of bands){
   a.visible=h<limit+(a.visible?8:-8);
   b.visible=!a.visible;
   near||=a.visible;
   mid||=b.visible;
  }
  group.visible=near;
  middle.visible=mid;
 }
 return {group,treeCount:positions.length,canopy,middle,updateTrees};
}
