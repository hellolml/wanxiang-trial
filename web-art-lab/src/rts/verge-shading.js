// Foliage cards retain their authored alpha edges. Colour varies inside each
// plant and across the terrain rather than painting every card a flat green.
export function shadeVerge(material,kind,bounds){
 const height=Math.max(.001,bounds.max.y-bounds.min.y);
 const fern=kind==='Fern_1',bush=kind==='Bush_Common';
 const lower=bush?'vec3(.075,.135,.025)':fern?'vec3(.085,.155,.036)':'vec3(.13,.19,.045)';
 const upper=bush?'vec3(.23,.32,.085)':fern?'vec3(.25,.36,.12)':'vec3(.33,.36,.12)';
 material.onBeforeCompile=shader=>{
  shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
   varying float vergeHeight; varying vec3 vergeWorld;
  `).replace('#include <begin_vertex>',`#include <begin_vertex>
   vergeHeight=clamp((position.y-(${bounds.min.y.toFixed(6)}))/${height.toFixed(6)},0.,1.);
   vec4 vergeLocal=vec4(transformed,1.);
   #ifdef USE_INSTANCING
    vergeLocal=instanceMatrix*vergeLocal;
   #endif
   vergeWorld=(modelMatrix*vergeLocal).xyz;
  `);
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
   varying float vergeHeight; varying vec3 vergeWorld;
   float vergeHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
   float vergeNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(vergeHash(i),vergeHash(i+vec2(1.,0.)),f.x),mix(vergeHash(i+vec2(0.,1.)),vergeHash(i+vec2(1.,1.)),f.x),f.y);}
  `).replace('#include <color_fragment>',`#include <color_fragment>
   float vergePatch=vergeNoise(vergeWorld.xz*.29+vec2(11.,37.));
   float vergeLeaf=vergeNoise(vergeWorld.xz*5.2+vergeWorld.y*1.3);
   float vergeResolved=1.-smoothstep(.25,1.,length(fwidth(vergeWorld.xz*5.2)));
   vergeLeaf=mix(.5,vergeLeaf,vergeResolved);
   float vergeLight=clamp(vergeHeight*.70+vergeLeaf*.22+vergePatch*.12,0.,1.);
   diffuseColor.rgb=mix(${lower},${upper},vergeLight);
   // Occlusion at the rooted centre, yellow-green tips and broad patch colour
   // remain legible when individual texture veins are smaller than a pixel.
   diffuseColor.rgb*=mix(.68,1.,smoothstep(.02,.40,vergeHeight));
   diffuseColor.rgb*=mix(vec3(.82,.91,.80),vec3(1.08,1.03,.86),vergePatch);
  `);
 };
 material.customProgramCacheKey=()=>`valley-verge-${kind}-v4`;
 material.userData.vergeFinish='root-to-tip-patch-v1';return material;
}
