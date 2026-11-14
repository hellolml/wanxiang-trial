import * as T from 'three';

const clamp=(value,min=0,max=1)=>Math.max(min,Math.min(max,value));
const hash=(x,y)=>{const value=Math.sin(x*127.1+y*311.7)*43758.5453;return value-Math.floor(value);};
const ease=t=>t*t*(3-2*t);

// Periodic value noise keeps every mip level tileable. Broad colour changes and
// fine material relief are separate, so zooming out does not turn the field grey.
function noise(x,y,frequency){
 const gx=x*frequency,gy=y*frequency,ix=Math.floor(gx),iy=Math.floor(gy),sx=ease(gx-ix),sy=ease(gy-iy);
 const at=(a,b)=>hash((a+frequency)%frequency,(b+frequency)%frequency);
 return T.MathUtils.lerp(T.MathUtils.lerp(at(ix,iy),at(ix+1,iy),sx),T.MathUtils.lerp(at(ix,iy+1),at(ix+1,iy+1),sx),sy);
}

export function terrainMaterial(name,color,{pattern='soil',roughness=.91,metalness=0,emissive}={}){
 const size=256,count=size*size,albedo=new Uint8Array(count*4),normal=new Uint8Array(count*4),rough=new Uint8Array(count*4),height=new Float32Array(count);
 const base=new T.Color(color).convertLinearToSRGB(),rgb=[base.r,base.g,base.b].map(n=>n*255);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const u=x/size,v=y/size,n=hash(x,y),broad=noise(u,v,4),medium=noise(u,v,16),fine=noise(u,v,64),index=y*size+x,offset=index*4;
  let shade=(broad-.5)*13+(medium-.5)*8+(fine-.5)*4,relief=medium*.5+fine*.3+n*.05,wet=roughness,alpha=255;
  if(pattern==='paving'){
   const row=Math.floor(y/64),localX=(x+(row%2)*32)%64,localY=y%64,edge=Math.min(localX,64-localX,localY,64-localY),joint=edge<1.6;
   const stone=hash(Math.floor((x+(row%2)*32)/64),row);
   shade=joint?-18:(stone-.5)*19+(broad-.5)*4+(fine-.5)*2+(edge<3?4:0);
   // Subtle chips and mineral veins read as stone rather than a perfect tile grid.
   if(!joint){shade-=Math.max(0,.025-Math.abs(medium-.48))*150;if(edge<5&&n>.86)shade-=8;}
   relief=joint?.05:edge<4?.45:.68+fine*.06;wet=joint?.97:.82+medium*.1;
  }else if(pattern==='water'){
   const a=u*Math.PI*2,b=v*Math.PI*2;
   shade=Math.sin(a*2+b*3)*1.9+Math.cos(a*5-b*2)*1.4+Math.sin(a*7+b*4)*.8+(n-.5)*.5;
   relief=.5+Math.sin(a*5+b*3)*.07+Math.cos(a*9-b*7)*.04;wet=.28+medium*.09;
  }else if(pattern==='rock'){
   const strata=Math.sin(v*Math.PI*16+(broad-.5)*5),crack=Math.max(0,.085-Math.abs(medium-.5));
   shade=(broad-.5)*20+strata*3+(fine-.5)*4-crack*95;
   relief=medium*.54+fine*.16+strata*.045-crack*2.2;
  }else if(pattern==='sand'){
   const ripple=Math.sin((u*18+v*5)*Math.PI*2+Math.sin(v*Math.PI*4)*.8);
   shade=(broad-.5)*12+ripple*1.4+(n-.5)*2;relief=.5+ripple*.04+(fine-.5)*.09;
  }else if(pattern==='snow'){
   shade=(broad-.5)*9+(medium-.5)*4+(n>.995?7:0);relief=.4+medium*.3+fine*.08;wet=.82;
  }else if(pattern==='lava'){
   const fissure=Math.pow(1-Math.abs(medium-.5)*2,8);
   shade=(broad-.5)*15+fissure*34;relief=medium*.25+fine*.16;wet=.72;
  }else if(pattern==='meadow'){
   const radius=Math.hypot((x-size/2)/(size*.49),(y-size/2)/(size*.49));
   alpha=Math.round(clamp((1-radius)*2)*135);relief=.5;
  }else{
   // Short grass tufts and exposed earth remain tonal, not billboard vegetation
   // that could be mistaken for an impassable object in a crowded army.
   const tuft=Math.max(0,medium-.5),soil=Math.max(0,.4-broad);
   // Warmer bare patches and cooler grass form broad readable terrain masses.
   shade+=(broad-.5)*22+tuft*22-soil*16;relief+=tuft*.3;
   
  }
  for(let channel=0;channel<3;channel++){
   const vegetation=pattern==='soil'?(medium-.5)*[8,17,-5][channel]+Math.max(0,.4-broad)*[22,4,-8][channel]:0;
   albedo[offset+channel]=clamp(rgb[channel]+shade+vegetation,0,255);
  }
  albedo[offset+3]=alpha;height[index]=relief;
  rough[offset]=rough[offset+1]=rough[offset+2]=Math.round(clamp(wet)*255);rough[offset+3]=255;
 }
 const strength=pattern==='water'?1.3:pattern==='paving'?2.2:pattern==='rock'?2.4:1.45;
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const h=(dx,dy)=>height[((y+dy+size)%size)*size+(x+dx+size)%size];
  const nx=(h(-1,0)-h(1,0))*strength,ny=(h(0,-1)-h(0,1))*strength,length=Math.hypot(nx,ny,1),offset=(y*size+x)*4;
  normal[offset]=Math.round((nx/length*.5+.5)*255);normal[offset+1]=Math.round((ny/length*.5+.5)*255);normal[offset+2]=Math.round((1/length*.5+.5)*255);normal[offset+3]=255;
 }
 const texture=(data,isColor=false)=>{
  const map=new T.DataTexture(data,size,size,T.RGBAFormat);
  map.colorSpace=isColor?T.SRGBColorSpace:T.NoColorSpace;
  map.wrapS=map.wrapT=pattern==='meadow'?T.ClampToEdgeWrapping:T.RepeatWrapping;
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;map.generateMipmaps=true;map.anisotropy=8;map.needsUpdate=true;
  return map;
 };
 const map=texture(albedo,true),normalMap=pattern==='meadow'?null:texture(normal),roughnessMap=pattern==='meadow'?null:texture(rough);
 const material=new T.MeshStandardMaterial({color:0xffffff,map,normalMap,normalScale:new T.Vector2(.48,.48),roughness:1,roughnessMap,metalness,
  ...(pattern==='meadow'?{transparent:true,depthWrite:false}:{}),...(emissive?{emissive,emissiveIntensity:.45}:{})});
 material.name=`Wanxiang_${name}`;
 material.userData.detailPattern=pattern;
 material.addEventListener('dispose',()=>{map.dispose();normalMap?.dispose();roughnessMap?.dispose();});
 return material;
}
