import * as T from 'three';
const hash=n=>{const v=Math.sin(n*137.3+17.7)*43758.5453;return v-Math.floor(v);};
// Authored needle silhouette for the free kit's flat-colour pine cards. This is
// one small shared atlas, not new geometry or a texture fetch per tree.
export function makePineNeedleAtlas(size=512){
 const data=new Uint8Array(size*size*4);
 const line=(ax,ay,bx,by,width,color)=>{
  ax*=size;ay*=size;bx*=size;by*=size;width*=size;
  const dx=bx-ax,dy=by-ay,length=dx*dx+dy*dy||1;
  const x0=Math.max(0,Math.floor(Math.min(ax,bx)-width)),x1=Math.min(size-1,Math.ceil(Math.max(ax,bx)+width)),y0=Math.max(0,Math.floor(Math.min(ay,by)-width)),y1=Math.min(size-1,Math.ceil(Math.max(ay,by)+width));
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
   const t=Math.max(0,Math.min(1,((x+.5-ax)*dx+(y+.5-ay)*dy)/length)),distance=Math.hypot(x+.5-ax-t*dx,y+.5-ay-t*dy),alpha=Math.round(Math.max(0,Math.min(1,width+.45-distance))*255),i=(y*size+x)*4;
   if(alpha>data[i+3]){data.set(color,i);data[i+3]=alpha;}
  }
 };
 // A tapered stem and alternate boughs occupy the original card's UV rectangle.
 line(.50,.045,.50,.96,.0038,[83,87,43]);
 for(let row=0;row<16;row++)for(const side of [-1,1]){
  const seed=row*17+(side+1)*7,v=.105+row*.050,span=(.265*(1-row/19))*(.87+hash(seed)*.20),tipU=.50+side*span,tipV=v+.083+hash(seed+1)*.049;
  line(.50,v,tipU,tipV,.0021,[68,93,42]);
  const dx=tipU-.50,dy=tipV-v,len=Math.hypot(dx,dy),nx=-dy/len,ny=dx/len;
  for(let needle=0;needle<29;needle++)for(const direction of [-1,1]){
   const t=(needle+.45)/29,u=.50+dx*t,baseV=v+dy*t,r=hash(seed*71+needle*3+direction),reach=(.025+r*.023)*(1-t*.56),lean=.014+r*.015;
   const tone=.75+r*.32,color=[Math.round(71*tone),Math.round(113*tone),Math.round(53*tone)];
   line(u,baseV,u+nx*direction*reach+dx/len*lean,baseV+ny*direction*reach+dy/len*lean,.0018+r*.0007,color);
  }
 }
 // A narrow terminal shoot prevents a blunt rectangular crown tip.
 for(let i=0;i<21;i++)for(const side of [-1,1]){const v=.78+i*.008,r=.026*(1-i/25);line(.5,v,.5+side*r,v+.022,.0019,[83,130,59]);}
 const texture=new T.DataTexture(data,size,size,T.RGBAFormat);texture.colorSpace=T.SRGBColorSpace;texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter;texture.generateMipmaps=true;texture.anisotropy=4;texture.needsUpdate=true;texture.name='Wanxiang_PineNeedles';return texture;
}
