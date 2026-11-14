import {MEADOW_GLSL} from './meadow-shading.js';
// Rock shading is world-space and independent of the navigation grid. The upper
// shelf has the meadow palette, while chipped vertical faces expose warm stone.
export function weatherValleyRock(material,paint,{exposedStone=false,shelfMask=false}={}){
 material.onBeforeCompile=shader=>{if(paint){shader.uniforms.rockAlbedo=paint.albedo;shader.uniforms.rockPaintBlend=paint.weight;}if(paint?.floor){shader.uniforms.rockWoodlandFloor=paint.floor;shader.uniforms.rockFloorBounds=paint.floorBounds;}
  shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
   varying vec3 valleyRockWorld; varying float valleyRockUp;
   ${shelfMask?'attribute float rockShelfMask; varying float valleyShelfWeight;':''}`).replace('#include <begin_vertex>',`#include <begin_vertex>
   ${shelfMask?'valleyShelfWeight=rockShelfMask;':''}
   vec4 rockLocal=vec4(transformed,1.);
   vec3 rockLocalNormal=objectNormal;
   #ifdef USE_INSTANCING
    rockLocal=instanceMatrix*rockLocal;
    mat3 rockInstance=mat3(instanceMatrix);
    // Inverse scale before rotation keeps flattened pebbles and tall outcrops
    // from acquiring an incorrect upward-facing moss mask.
    rockLocalNormal/=vec3(dot(rockInstance[0],rockInstance[0]),dot(rockInstance[1],rockInstance[1]),dot(rockInstance[2],rockInstance[2]));
    rockLocalNormal=rockInstance*rockLocalNormal;
   #endif
   valleyRockWorld=(modelMatrix*rockLocal).xyz;
   valleyRockUp=max(0.,normalize(mat3(modelMatrix)*rockLocalNormal).y);`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
   varying vec3 valleyRockWorld; varying float valleyRockUp;
   ${shelfMask?'varying float valleyShelfWeight;':''}
   ${paint?'uniform sampler2D rockAlbedo; uniform float rockPaintBlend;':''}
   ${paint?.floor?'uniform sampler2D rockWoodlandFloor; uniform vec4 rockFloorBounds;':''}
   ${paint?.riverProfileGLSL??''}
   ${MEADOW_GLSL}
   float rockHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
   float rockNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(rockHash(i),rockHash(i+vec2(1.,0.)),f.x),mix(rockHash(i+vec2(0.,1.)),rockHash(i+vec2(1.,1.)),f.x),f.y);}
   // Independent projections avoid the rank-one x+z mapping that stretched
   // every chip into the same diagonal stripes on large banks.
   float rockVolume(vec3 p){
    vec2 warp=vec2(rockNoise(p.xz*.31+7.),rockNoise(p.yz*.29+19.))-.5;
    return rockNoise(p.xy+warp*.45)*.34+rockNoise(p.yz+warp.yx*.39+11.)*.33+rockNoise(p.zx-warp*.42+29.)*.33;
   }
   float rockCrack(vec3 p){
    // Mineral fractures meet along straight planes. Thresholding smooth noise
    // produced closed, winding contour lines that looked like melted plastic.
    vec2 q=vec2(p.x+p.z*.35,p.y+p.z*.12)*.65;
    vec2 cell=floor(q),local=fract(q),first=vec2(0.),second=vec2(0.);
    float nearest=100.,nextNearest=100.;
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
     vec2 offset=vec2(float(x),float(y));
     vec2 seed=vec2(rockHash(cell+offset),rockHash(cell+offset+vec2(19.,73.)));
     vec2 candidate=offset+.22+seed*.56-local;
     float distanceSquared=dot(candidate,candidate);
     if(distanceSquared<nearest){nextNearest=nearest;second=first;nearest=distanceSquared;first=candidate;}
     else if(distanceSquared<nextNearest){nextNearest=distanceSquared;second=candidate;}
    }
    float edge=(nextNearest-nearest)/max(2.*length(second-first),.001);
    float aa=max(fwidth(edge),.003);
    float broken=smoothstep(.42,.67,rockVolume(p*.53+17.));
    return (1.-smoothstep(.008,.021+aa,edge))*broken;
   }
   float rockRelief(vec3 p){
    // Fine surface detail fades once it is smaller than a screen pixel.
    float visible=1.-smoothstep(.35,1.2,length(fwidth(p*3.7)));
    float grain=visible>0.?rockVolume(p*3.7):0.;
    return grain*.009*visible-rockCrack(p)*.013;
   }
  `).replace('#include <color_fragment>',`#include <color_fragment>
   float large=rockNoise(valleyRockWorld.xz*.18),fine=rockNoise(valleyRockWorld.xz*1.7);
   float strata=rockVolume(valleyRockWorld*.37);
   vec3 stone=mix(vec3(.20,.235,.22),vec3(.39,.39,.31),strata*.7+fine*.3);
   float fissure=rockCrack(valleyRockWorld);
   stone*=1.-fissure*.15;
   ${shelfMask?`// Shelf vegetation and exposed wall stone are separate physical
   // surfaces, even when their smoothed lighting normals point partly upward.
   float wallBed=sin(valleyRockWorld.y*3.4+strata*2.3+large*.7);
   float wallLayer=smoothstep(-.18,.20,wallBed)*(.48+strata*.52);
   vec3 wallStone=mix(vec3(.165,.16,.135),vec3(.355,.335,.27),fine*.38+strata*.62);
   wallStone*=mix(.78,1.12,wallLayer)*(1.-fissure*.34);
   float wallWet=1.-smoothstep(-.05,.65,valleyRockWorld.y);
   wallStone=mix(wallStone,wallStone*vec3(.61,.68,.68),wallWet*.55);
   stone=mix(wallStone,stone,valleyShelfWeight);`:''}
   vec3 grass=valleyMeadowColor(valleyRockWorld.xz);
   ${paint?'grass=mix(grass,valleyPaintedMeadow(rockAlbedo,valleyRockWorld.xz),rockPaintBlend*.20);':''}
   ${paint?.floor?`vec4 rockHabitat=texture2D(rockWoodlandFloor,(valleyRockWorld.xz-rockFloorBounds.xy)/rockFloorBounds.zw);
   grass=valleyMeadowEcotone(valleyRockWorld.xz,grass,rockHabitat,${paint.riverProfileGLSL?'valleyRiverSignedDistance(valleyRockWorld.xz)':'1000.'});
   grass=valleyWoodlandGroundColor(valleyRockWorld.xz,grass,rockHabitat);
   ${paint.layoutRevision>=14?'grass=valleyYardGroundColor(valleyRockWorld.xz,grass,rockHabitat);':''}`:''}
   float cover=smoothstep(.65,.90,valleyRockUp)${shelfMask?'*clamp(valleyShelfWeight,0.,1.)':''};
   ${exposedStone?`
   // Bare granite keeps a mineral crown; soil, damp seams and moss appear in
   // patches rather than turning every upward fracture plane into a grass lid.
   vec3 granite=mix(vec3(.225,.225,.195),vec3(.425,.40,.335),large*.6+fine*.4);
   float graniteDetail=1.-smoothstep(.35,1.2,length(fwidth(valleyRockWorld*8.)));
   float graniteGrain=graniteDetail>0.?mix(.5,rockVolume(valleyRockWorld*8.),graniteDetail):.5;
   // Broad broken strata remain readable at battle scale; fine pores alone
   // disappear under the tactical camera and make stone look like flat clay.
   float mineralBed=sin(valleyRockWorld.y*2.1+large*3.8+strata*.85);
   float brokenBed=smoothstep(-.12,.23,mineralBed)*(.35+strata*.65);
   granite=mix(granite*.77,granite*1.10,brokenBed);
   granite*=(.83+graniteGrain*.22)*(1.-fissure*.23);
   float graniteVein=smoothstep(.58,.70,rockVolume(valleyRockWorld*.72+13.));
   granite=mix(granite,vec3(.56,.515,.415),graniteVein*.24);
   float graniteWet=(1.-smoothstep(.08,1.25,valleyRockWorld.y))*.34;
   float mossIsland=smoothstep(.37,.72,rockNoise(valleyRockWorld.xz*.37+vec2(31.,17.)));
   float graniteMoss=mossIsland*(.10+cover*.34);
   vec3 moss=mix(vec3(.075,.095,.035),vec3(.155,.185,.065),fine*.62+cover*.38);
   granite=mix(granite,moss,graniteMoss)*(1.-graniteWet);
   diffuseColor.rgb=granite*diffuseColor.rgb;
   `:'diffuseColor.rgb=mix(stone,grass,cover);'}
   ${!exposedStone&&paint?.layoutRevision>=12?`// Habitat weights interpolate across cells; snapping them to a grid painted
   // visible square patches into otherwise continuous river terraces.
   float grove=smoothstep(.08,.88,rockHabitat.b)${shelfMask?'*clamp(valleyShelfWeight,0.,1.)':''};
   diffuseColor.rgb=mix(diffuseColor.rgb,grass,grove);`:''}
   diffuseColor.rgb*=1.-(1.-smoothstep(.15,1.15,valleyRockWorld.y))*.12${!exposedStone?'*(1.-cover)':''};
  `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
   // Mineral grains and inset fractures change the real lit surface normal;
   // painted dark lines alone left the sculpted masses looking like plastic.
   float relief=${!exposedStone?'mix(rockRelief(valleyRockWorld),valleyMeadowRelief(valleyRockWorld.xz),cover)':'rockRelief(valleyRockWorld)'};
   vec3 rockDX=dFdx(-vViewPosition),rockDY=dFdy(-vViewPosition);
   vec3 rockR1=cross(rockDY,normal),rockR2=cross(normal,rockDX);
   float rockDet=dot(rockDX,rockR1);
   vec3 rockGradient=sign(rockDet)*(dFdx(relief)*rockR1+dFdy(relief)*rockR2);
   if(abs(rockDet)>1.e-8)normal=normalize(abs(rockDet)*normal-rockGradient);
  `);
 };material.customProgramCacheKey=()=> `valley-grass-shelf-rock-v20-${!!paint}-${!!paint?.floor}-${paint?.layoutRevision??0}-${exposedStone}-${shelfMask}`;return material;
}
