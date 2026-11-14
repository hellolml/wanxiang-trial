import {baseFoundationRects,baseDrivewayLanes} from './base-paving.js';
import {hasValleyCompound} from './valley-base-layout.js';
import {startingCompound} from './valley-base-layout.js';
// Stone-sized world coordinates keep paving crisp when the camera zooms. One
// shared material adds staggered slabs, dusty joints and edge relief; no decals
// or extra geometry are placed over the working vehicle lanes.
export function detailValleyPaving(material,world){
 if(world.mapId!=='jade-valley'||world.layoutRevision<14)return material;
 const workingYard=hasValleyCompound(world);
 const industrialYard=workingYard&&world.layoutRevision>=16;
 const rects=world.spawnLocations.flatMap(b=>baseFoundationRects(world,b));
 const n=v=>v.toFixed(4);
 const foundationGLSL=workingYard?`float yardFoundationDistance(vec2 p){float d=10000.;vec2 q;
 ${rects.map(r=>`q=abs(p-vec2(${n((r.minX+r.maxX)/2)},${n((r.minZ+r.maxZ)/2)}))-vec2(${n((r.maxX-r.minX)/2)},${n((r.maxZ-r.minZ)/2)});d=min(d,length(max(q,0.))+min(max(q.x,q.y),0.));`).join('\n')}
 return d;}`:'';
 const lanes=baseDrivewayLanes(world);
 const laneGLSL=workingYard?`float yardLaneDistance(vec2 p){float d=10000.;vec2 a,b,v;float t;
 ${lanes.map(([x,z,xx,zz,r])=>`a=vec2(${n(x)},${n(z)});b=vec2(${n(xx)},${n(zz)});v=b-a;t=clamp(dot(p-a,v)/dot(v,v),0.,1.);d=min(d,length(p-a-v*t)-${n(r)});`).join('\n')}
 return d;}`:'';
 const trafficGLSL=industrialYard?`vec2 yardWheelWear(vec2 p){vec2 wear=vec2(0.);vec2 a,b,v;float t,d,along,rut,packed,run,tread,aa;
 ${lanes.map(([x,z,xx,zz])=>`a=vec2(${n(x)},${n(z)});b=vec2(${n(xx)},${n(zz)});v=b-a;t=clamp(dot(p-a,v)/dot(v,v),0.,1.);
 along=dot(p-a,normalize(v));d=abs((p.y-a.y)*v.x-(p.x-a.x)*v.y)/length(v);
 run=smoothstep(0.,.07,t)*(1.-smoothstep(.93,1.,t));
 aa=max(.018,fwidth(d));rut=(1.-smoothstep(.09-aa,.22+aa,abs(d-.72)))*run;
 packed=(1.-smoothstep(.23,.65,abs(d-.72)))*run;
 tread=(1.-smoothstep(.05,.11,abs(fract(along/.31+d*.6)-.5)*.31));
 tread*=1.-smoothstep(.06,.20,length(fwidth(p)));
 wear=max(wear,vec2(packed*.05+rut*(.10+tread*.055),rut*.012+tread*rut*.005));`).join('\n')}
 return wear;}
 vec2 factoryApronPaint(vec2 p){vec2 paint=vec2(0.);vec2 q;float edge,aa,stripe,coverage;
 ${world.spawnLocations.map(base=>{const f=startingCompound(world,base).factory;return `q=p-vec2(${n(f.x)},${n(f.z)});
 edge=min(min(abs(q.x)-1.32,1.68-abs(q.x)),min(q.y-2.64,4.12-q.y));aa=max(.012,fwidth(edge));
 stripe=step(.5,fract((q.y+abs(q.x))/.48));
 coverage=smoothstep(-aa,aa,edge);if(coverage>paint.x)paint=vec2(coverage,stripe);`;}).join('\n')}
 return paint;}`:'';
 const serviceGLSL=industrialYard?`float yardServiceStain(vec2 p){float stain=0.;vec2 q;
 ${world.spawnLocations.map(base=>{const {factory:f,oil:o}=startingCompound(world,base);return `
 q=(p-vec2(${n(f.x+.83)},${n(f.z+3.12)}))/vec2(.58,.82);stain=max(stain,1.-smoothstep(.30,1.,length(q)));
 q=(p-vec2(${n(o.x+.92)},${n(o.z+.95)}))/vec2(.65,.44);stain=max(stain,1.-smoothstep(.24,1.,length(q)));`;}).join('\n')}
 return stain;}`:'';
 material.color.set('#ffffff');material.normalScale.set(0,0);
 material.onBeforeCompile=shader=>{
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 valleyPavingWorld;').replace('#include <begin_vertex>','#include <begin_vertex>\nvalleyPavingWorld=(modelMatrix*vec4(transformed,1.)).xz;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
   varying vec2 valleyPavingWorld;
   float pavingHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
   float pavingNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(pavingHash(i),pavingHash(i+vec2(1,0)),f.x),mix(pavingHash(i+vec2(0,1)),pavingHash(i+vec2(1,1)),f.x),f.y);}
   ${foundationGLSL}
   ${laneGLSL}
   ${trafficGLSL}
   ${serviceGLSL}
   float pavingSegment(vec2 p,vec2 a,vec2 b){vec2 v=b-a;float t=clamp(dot(p-a,v)/dot(v,v),0.,1.);return length(p-a-v*t);}
   vec4 valleyPavingSample(vec2 p){
    float row=floor(p.y/1.04),offset=mod(row,2.)*.72+(pavingHash(vec2(row,71.))-.5)*.12;
    vec2 cell=vec2(floor((p.x+offset)/1.44),row);
    vec2 local=vec2(fract((p.x+offset)/1.44)*1.44,fract(p.y/1.04)*1.04);
    float edge=min(min(local.x,1.44-local.x),min(local.y,1.04-local.y));
    float stoneSeed=pavingHash(cell),grain=pavingNoise(p*5.7),dust=pavingNoise(p*.35);
    float chip=pavingNoise(p*9.)*smoothstep(.87,.96,stoneSeed)*.027;
    float aa=max(.002,fwidth(edge)*.6),slab=smoothstep(.013+chip-aa,.013+chip+aa,edge);
    vec3 stone=mix(vec3(.26,.285,.26),vec3(.35,.345,.29),stoneSeed*.74);
    stone*=.89+grain*.12;
    float dusty=smoothstep(.39,.79,dust)*.28+(1.-smoothstep(.06,.24,edge))*.14;
    stone=mix(stone,vec3(.35,.30,.22),dusty);
    // Sparse angular fractures stop at the individual slab. A wide noise
    // threshold makes worm-like patterns; three connected segments preserve
    // the direction of a genuine concrete split, with a chipped junction.
    vec2 fractureUV=local;if(stoneSeed>.82)fractureUV.x=1.44-local.x;
    vec2 bend=vec2(.52+(stoneSeed-.5)*.23,.41);
    float fractureDistance=min(pavingSegment(fractureUV,vec2(.15,0.),bend),pavingSegment(fractureUV,bend,vec2(.79,1.04)));
    fractureDistance=min(fractureDistance,pavingSegment(fractureUV,bend,vec2(1.02,.53)));
    float fractureAA=max(.004,fwidth(fractureDistance));
    float fracture=(1.-smoothstep(.009-fractureAA,.009+fractureAA,fractureDistance))*smoothstep(.71,.82,stoneSeed);
    fracture*=1.-smoothstep(.045,.12,length(fwidth(p)));
    stone*=1.-fracture*.23;
    vec3 joint=vec3(.195,.205,.165)*(.86+dust*.23);
    vec3 color=mix(joint,stone,slab);
    float rim=(1.-smoothstep(.034,.10,edge))*slab;
    color*=1.+rim*.045;
    float relief=smoothstep(.013+chip,.082+chip,edge)*.021+grain*.0015;
    relief-=fracture*.006;
    ${workingYard?`
    // Rounded worn edges meet gravel, with independent tyre wear and mineral
    // grains. The same height sample drives normals in both surface regions.
    float distance=yardFoundationDistance(p);
    float dirt=smoothstep(-.16,.48,distance+(pavingNoise(p*2.4)-.5)*.17);
    float gravel=pavingNoise(p*7.4),ground=pavingNoise(p*.42);
    vec3 soil=mix(vec3(.245,.207,.14),vec3(.335,.29,.20),ground*.7);
    soil*=.90+gravel*.20;
    // Off-centre mineral chips vary in shape and size. Keeping each chip
    // within its own cell avoids seams without sampling nine neighbours.
    vec2 pebbleCell=floor(p*3.4),pebbleUV=fract(p*3.4)-.5;
    float pebbleSeed=pavingHash(pebbleCell),pebbleAngle=pavingHash(pebbleCell+19.)*6.28318;
    pebbleUV-=(vec2(pavingHash(pebbleCell+7.),pavingHash(pebbleCell+31.))-.5)*.42;
    pebbleUV=mat2(cos(pebbleAngle),-sin(pebbleAngle),sin(pebbleAngle),cos(pebbleAngle))*pebbleUV;
    float pebbleDistance=length(pebbleUV*vec2(1.,1.3+pebbleSeed));
    float pebbleSize=mix(.045,.16,pebbleSeed),pebbleAA=max(.006,fwidth(pebbleDistance));
    float pebble=(1.-smoothstep(pebbleSize-pebbleAA,pebbleSize+pebbleAA,pebbleDistance))*step(.43,pebbleSeed);
    float yardDetail=1.-smoothstep(.08,.26,length(fwidth(p)));
    pebble*=yardDetail;
    soil=mix(soil,mix(vec3(.21,.22,.18),vec3(.39,.375,.30),pavingHash(pebbleCell+43.)),pebble*.54);
    vec2 tyre=${industrialYard?'yardWheelWear(p)':'vec2(pow(.5+.5*cos(p.x*5.9+pavingNoise(p*.14)*3.),12.)*.07,0.)'};
    // Dust partly fills old tracks; broad compacted shoulders still remain.
    float wearBreak=.62+pavingNoise(p*.8)*.38;
    soil*=1.-tyre.x*wearBreak;
    color=mix(color,soil,dirt);
    relief=mix(relief,((gravel-.5)*.007+pebble*.008-tyre.y*wearBreak)*yardDetail,dirt);
    // Moisture and dust collect at paving joints, rather than tinting each
    // entire slab green. Break the seam colour into disconnected patches.
    float jointGrowth=(1.-slab)*smoothstep(.55,.80,pavingNoise(p*1.7))*smoothstep(.30,.60,dust)*(1.-dirt);
    color=mix(color,vec3(.135,.16,.085),jointGrowth*.45);
    `:''}
    ${industrialYard?`
    // Paint is flush with the loading apron. The warm safety stripes frame
    // the actual bay; tyre wear follows each lane rather than global axes.
    vec2 marking=factoryApronPaint(p);
    vec3 enamel=mix(vec3(.08,.10,.085),vec3(.57,.39,.12),marking.y);
    color=mix(color,enamel,marking.x*(.66+grain*.12));
    float serviceStain=yardServiceStain(p)*(.52+.48*pavingNoise(p*4.1));
    color=mix(color,color*vec3(.63,.64,.57),serviceStain*.50);
    `:''}
    return vec4(color,relief);
   }
  `).replace('#include <color_fragment>',`#include <color_fragment>
   vec4 paving=valleyPavingSample(valleyPavingWorld);
   ${workingYard?`
   // Reserve wide invisible working space, but show only the actual driveway.
   // Irregular dirt shoulders expose the continuous meadow underneath instead
   // of drawing another full rectangular presentation platform.
   float yardEdge=min(yardFoundationDistance(valleyPavingWorld),yardLaneDistance(valleyPavingWorld));
   float shoulderNoise=(pavingNoise(valleyPavingWorld*2.8)-.5)*.38;
   if(yardEdge>.12+shoulderNoise)discard;
   `:''}
   diffuseColor.rgb=paving.rgb;
  `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
   // Derivatives of the same slab height field produce an actual edge normal.
   // Its silhouette stays flush, so the simulation never needs a new obstacle.
   vec3 pavingDX=dFdx(-vViewPosition),pavingDY=dFdy(-vViewPosition);
   vec3 pavingR1=cross(pavingDY,normal),pavingR2=cross(normal,pavingDX);
   float pavingDet=dot(pavingDX,pavingR1);
   vec3 pavingGrad=sign(pavingDet)*(dFdx(paving.a)*pavingR1+dFdy(paving.a)*pavingR2);
   normal=normalize(max(abs(pavingDet),.0000001)*normal-pavingGrad);
  `).replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=.94;');
 };
 material.customProgramCacheKey=()=> `valley-stone-and-gravel-v5-${industrialYard}-${rects.map(r=>Object.values(r).join(',')).join(';')}`;material.userData.pavingStyle='weathered-staggered-granite';material.userData.yardSurfaceStyle=workingYard?'stone-foundations-and-gravel-lanes':'stone';material.userData.loadingApronStyle=industrialYard?'flush-safety-stripes-and-lane-wear':'plain';material.needsUpdate=true;
 return material;
}
