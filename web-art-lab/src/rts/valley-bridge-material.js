// Architectural inlays stay in the deck shader: no elevated collision geometry.
export function detailValleyDeck(material,world){
 material.onBeforeCompile=shader=>{
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 valleyDeckWorld;').replace('#include <begin_vertex>','#include <begin_vertex>\nvalleyDeckWorld=(modelMatrix*vec4(transformed,1.)).xz;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
   varying vec2 valleyDeckWorld;
   float deckHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
   float deckNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(deckHash(i),deckHash(i+vec2(1,0)),f.x),mix(deckHash(i+vec2(0,1)),deckHash(i+vec2(1,1)),f.x),f.y);}
  `).replace('#include <color_fragment>',`#include <color_fragment>
   vec2 deckP=valleyDeckWorld;
   float deckRow=floor(deckP.y/.94);
   deckP.x+=mod(deckRow,2.)*.81;
   vec2 tile=floor(deckP/vec2(1.62,.94)),within=mod(deckP,vec2(1.62,.94));
   vec2 edge=min(within,vec2(1.62,.94)-within);
   float edgeDistance=min(edge.x,edge.y),deckAA=max(max(fwidth(deckP.x),fwidth(deckP.y)),.006);
   float joint=1.-smoothstep(.016,.026+deckAA,edgeDistance);
   float shoulder=1.-smoothstep(.026,.10+deckAA,edgeDistance);
   float tileTone=deckHash(tile),grain=deckNoise(valleyDeckWorld*9.);
   float stoneLuma=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
   // Warm limestone separates the crossing from the blue-green river. A cool
   // teal deck read as a transparent water rectangle at the normal battle view.
   diffuseColor.rgb=vec3(.285,.255,.205)*(.80+stoneLuma*.65);
   float deckZ=abs(valleyDeckWorld.y);
   float localZ=min(deckZ,min(abs(valleyDeckWorld.y-112.),abs(valleyDeckWorld.y+112.)));
   float halfDeck=deckZ<56.?${world?.layoutRevision>=11?'8.:4.':'12.:8.'};
   float aa=max(fwidth(localZ),.018);
   float border=1.-smoothstep(.075,.075+aa,abs(localZ-(halfDeck-2.)));
   float edgePanel=smoothstep(halfDeck-1.85,halfDeck-1.65,localZ);
   float crossSeam=1.-smoothstep(.025,.025+max(fwidth(valleyDeckWorld.x),.01),abs(mod(valleyDeckWorld.x+4.,8.)-4.));
   float wear=exp(-pow((localZ-halfDeck*.36)/.72,2.))*.10;
   float dust=deckNoise(valleyDeckWorld*.36)*deckNoise(valleyDeckWorld*.83);
   float tracks=exp(-pow((localZ-1.35-deckNoise(vec2(valleyDeckWorld.x*.24,0.))*.18)/.34,2.));
   diffuseColor.rgb*=.86+tileTone*.24+(grain-.5)*.025;
   diffuseColor.rgb*=1.-wear-crossSeam*.055-joint*.25+shoulder*.035;
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.20,.175,.125),dust*.25+tracks*.12);
   float deckRelief=smoothstep(.022,.09,edgeDistance)*.015+(grain-.5)*.002;
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.16,.175,.145),edgePanel*.42);
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.34,.295,.20),border*.45);
  `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
   vec3 deckDX=dFdx(-vViewPosition),deckDY=dFdy(-vViewPosition);
   vec3 deckR1=cross(deckDY,normal),deckR2=cross(normal,deckDX);
   float deckDet=dot(deckDX,deckR1);
   vec3 deckGrad=sign(deckDet)*(dFdx(deckRelief)*deckR1+dFdy(deckRelief)*deckR2);
   normal=normalize(max(abs(deckDet),.0000001)*normal-deckGrad);
  `);
 };
 material.customProgramCacheKey=()=> `valley-inlaid-deck-v5-${world?.layoutRevision??0}`;return material;
}
