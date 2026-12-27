import * as T from 'three';
import {assembly} from './strait-mesh.js';

const tau=Math.PI*2;
const dark='#1e3441',belly='#d1dbd2';

// Sections run from the caudal peduncle towards the nose. The underside
// has a light countershade, independent of the colour of the ocean.
function fusiform(batch,rings,back,underside=belly){
 const v=[],rgb=[],index=[],steps=20,paint=new T.Color(),tint=new T.Color(underside);
 for(const [i,[z,y,w,h]] of rings.entries()){
  for(let j=0;j<steps;j++){
   const a=j*tau/steps,s=Math.sin(a),c=Math.cos(a);
   v.push(w*c,y+h*s,z);
   paint.set(back).lerp(tint,T.MathUtils.smoothstep(-s,.11,.68));
   paint.multiplyScalar(1+.045*Math.sin(122*i+51*j));
   rgb.push(paint.r,paint.g,paint.b);
   if(i){
    const b=(i-1)*steps+j,n=(i-1)*steps+(j+1)%steps;
    index.push(b,n,b+steps,n,n+steps,b+steps);
   }
  }
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(v,3));
 g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
 g.setIndex(index);g.computeVertexNormals();
 batch.add(g,'#ffffff');
}

// A lenticular cross-section with swept leading edge, thin trailing edge
// and separate flukes. The dorsal fin uses the same profile on its side.
function fin(batch,tint,at,profile,thickness,side){
 const points=[],indices=[];
 for(const [i,[reach,center,chord,bend=0]] of profile.entries()){
  for(let j=0;j<8;j++){
   const a=tau*j/8,t=Math.sin(a)*chord*thickness+bend;
   points.push(at[0]+(side?reach*side:t),at[1]+(side?t:reach),at[2]+center+Math.cos(a)*chord);
   if(i){
    const b=(i-1)*8+j,n=(i-1)*8+(j+1)%8;
    if(side===1)indices.push(b,b+8,n,n,b+8,n+8);
    else indices.push(b,n,b+8,n,n+8,b+8);
   }
  }
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(points,3));
 g.setIndex(indices);g.computeVertexNormals();batch.add(g,tint);
}

export function cetaceanModel(whale){
 const batch=assembly(),back=whale?'#486276':'#7896a7';
 if(whale){
  fusiform(batch,[
   [-7.16,.03,0,0],[-6.69,.1,.31,.18],[-5.94,.15,.39,.35],[-5.08,.18,.46,.49],
   [-4,.2,.64,.7],[-2.97,.19,.84,.9],[-1.53,.11,1.16,1.13],[0,.04,1.34,1.32],
   [1.25,0,1.42,1.37],[2.34,-.01,1.48,1.3],[3.17,-.01,1.46,1.19],
   [4.13,-.03,1.34,.93],[5.29,-.06,1.1,.61],[6.12,-.12,.68,.39],[6.44,-.15,0,0]
  ],back);
  fin(batch,back,[0,.98,-2.87],[[0,0,.72],[.3,-.14,.45],[.58,-.38,.22],[.79,-.75,0]],.29,0);
  for(const s of [-1,1]){
   fin(batch,back,[0,.08,-6.4],[[0,.19,.49],[.4,-.11,.78],[1.13,-.38,.7],[2.11,-.82,.48],[2.57,-1.19,.22],[2.82,-1.5,0]],.24,s);
   fin(batch,'#b4cacc',[s*1.15,-.28,2.38],[[0,0,.55],[.68,-.55,.76,-.23],[1.5,-1.31,.63,-.38],[2.47,-2.14,.46,-.57],[3.1,-2.72,.21,-.74],[3.4,-3.2,0,-.75]],.26,s);
   batch.oval(dark,[s*1.42,.14,3.29],[.07,.096,.165]);
   batch.oval('#142a3a',[s*.112,1.291,2.38],[.077,.047,.21],[0,-s*.36,0]);
   for(let i=0;i<6;i++){
    const f=i/5;
    batch.oval('#586f79',[s*(.78-.39*f+.035*Math.sin(i)),.71-.43*f,4.13+1.87*f],[.062,.047,.088],null,7);
   }
   for(let i=0;i<14;i++){
    const z=-.6+i*.27;
    batch.oval('#88a1aa',[s*(.6+.17*Math.sin(8*i)),1.16-.19*Math.abs(z-1.55),z],[.043,.032,.068],null,6);
   }
  }
 }else{
  fusiform(batch,[[-1.36,0,0,0],[-1.23,0,.069,.068],[-.92,.031,.107,.133],[-.59,.044,.171,.204],
   [-.26,.027,.225,.249],[.1,.01,.263,.269],[.48,.02,.25,.252],[.78,.016,.218,.22],
   [.94,.012,.167,.184],[1.06,-.018,.105,.108],[1.09,-.03,0,0]],back);
  fin(batch,'#536f82',[0,.2,-.18],[[0,.03,.28],[.13,0,.18],[.26,-.08,.1],[.39,-.24,0]],.24,0);
  batch.oval(back,[0,-.084,1.089],[.106,.075,.27]);
  batch.oval(belly,[0,-.136,1.077],[.108,.042,.249]);
  for(const s of [-1,1]){
   batch.oval('#172936',[s*.194,-.003,.846],[.029,.031,.044],null,8);
   fin(batch,'#506c7e',[0,.01,-1.21],[[0,.04,.11],[.12,-.034,.154],[.29,-.088,.106],[.411,-.2,0]],.28,s);
   fin(batch,back,[.192*s,-.086,.553],[[0,0,.136],[.147,-.097,.118,-.039],[.33,-.251,.088,-.11],[.433,-.431,0,-.239]],.28,s);
  }
 }
 const root=batch.finish(whale?'BaleenWhale':'BottlenoseDolphin');
 root.material.roughness=.42;
 const {position,normal}=root.geometry.attributes;
 const points=position.array.slice(),normals=normal.array.slice(),length=whale?6.4:1.23;
 root.geometry.computeBoundingSphere();root.geometry.boundingSphere.radius+=whale?2:.5;
 // The travelling bend follows the spine, with a free hinge past the
 // peduncle. Rotate normals with each local tangent to keep highlights smooth.
 function swim(t){
  const beat=whale?t*1.72:t*5.42;
  for(let i=0;i<points.length;i+=3){
   const z=points[i+2],a=Math.min(1,Math.max(0,.23-z/length*.77));
   if(a===0)continue;
   const phase=beat-a*2.2,amplitude=whale?1.5:.275;
   const angle=amplitude/length*(-.77)*(2*a*Math.sin(phase)-2.2*a*a*Math.cos(phase));
   const c=Math.cos(angle),s=Math.sin(angle);
   position.array[i+1]=points[i+1]*c+amplitude*a*a*Math.sin(phase)+s*Math.min(0,z+length);
   position.array[i+2]=z-points[i+1]*s;
   normal.array[i+1]=normals[i+1]*c+normals[i+2]*s;
   normal.array[i+2]=normals[i+2]*c-normals[i+1]*s;
  }
  position.needsUpdate=true;normal.needsUpdate=true;
 }
 return {root,swim};
}

export function bearModel(){
 const root=new T.Group(),body=assembly(),face=assembly(),legs=[];
 root.name='PolarBear';
 const fur='#e6e1c8',snow='#faf4de',paw='#c9c2a6',nose='#1c272e';
 fusiform(body,[[-1,.96,0,0],[-.94,.93,.21,.28],[-.8,.916,.37,.42],[-.59,.94,.459,.48],[-.28,.935,.46,.493],
  [0,.921,.443,.506],[.24,.96,.428,.48],[.434,.999,.408,.484],[.586,1.018,.391,.433],[.79,1.07,.292,.316],[.94,1.14,0,0]],snow,'#c3ba9d');
 body.oval(fur,[0,1.06,-.974],[.119,.108,.16],[.44,0,0],8);
 const torso=body.finish('BearBody');
 face.oval(fur,[0,.064,.29],[.324,.344,.558],[-.16,0,0]);
 face.oval(snow,[0,.117,.645],[.283,.253,.351]);
 face.oval(fur,[0,.03,.902],[.185,.146,.254],[.18,0,0]);
 face.oval(nose,[0,.032,1.098],[.114,.084,.089]);
 for(const s of [-1,1]){
  face.oval(fur,[s*.219,.313,.535],[.092,.095,.061],[0,.3*s,0],10);
  face.oval('#806d59',[s*.214,.317,.579],[.054,.06,.035],null,8);
  face.oval(nose,[s*.192,.156,.857],[.027,.032,.04],null,8);
  for(const front of [false,true]){
   const part=assembly(),size=front?.177:.219;
   part.oval(fur,[0,-.16,0],[size,.38,size*1.19],[front?.19:-.28,0,0]);
   part.oval(fur,[0,-.496,front?.003:.039],[.128,.302,.136],[front?-.09:.2,0,0]);
   part.oval(paw,[0,-.771,.068],[.153,.106,.215]);
   const limb=part.finish(front?'FrontPaw':'HindPaw');
   limb.position.set(s*.279,.862,front?.48:-.575);
   legs.push({limb,s,front});
   root.add(limb);
  }
 }
 const head=face.finish('BearHead');head.position.set(0,1.036,.562);
 root.add(torso,head);
 function walk(distance,t,speed){
  const phase=distance*tau/1.18;
  for(const {limb,s,front} of legs){
   const a=phase+(front?0:1.43)+(s<0?Math.PI:0);
   limb.rotation.x=Math.sin(a)*.33;
   limb.position.y=.864+.094*Math.max(0,-Math.cos(a))-.038*Math.sin(a)**2;
  }
  torso.position.y=.028*Math.sin(phase*2+.22);
  torso.rotation.z=.041*Math.cos(phase);
  head.rotation.set(.06*Math.sin(phase*2)+.09+.14*(1-speed),.24*Math.sin(t*.65),0);
 }
 return {root,walk};
}

