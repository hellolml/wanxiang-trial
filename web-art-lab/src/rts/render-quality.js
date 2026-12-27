import {WebGLRenderTarget,HalfFloatType,UnsignedByteType,Vector2} from 'three';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';
import {FXAAShader} from 'three/addons/shaders/FXAAShader.js';

// Canvas antialiasing is bypassed by EffectComposer. Sample its actual offscreen
// buffers; never claim MSAA merely because WebGLRenderer({antialias:true}) is set.
export function sceneTextureType(renderer){
 // WebGL 2 alone guarantees RGBA8 renderability, but not floating-point color
 // attachments. Keep HDR on capable GPUs and a complete framebuffer elsewhere.
 return renderer.extensions?.has?.('EXT_color_buffer_float')?HalfFloatType:UnsignedByteType;
}
export function supportedSamples(renderer,type=sceneTextureType(renderer),requested=Infinity){
 const limit=Math.max(0,renderer.capabilities?.maxSamples??0);
 try{
  const gl=renderer.getContext(),format=type===HalfFloatType?gl.RGBA16F:gl.RGBA8,formats=gl.getInternalformatParameter(gl.RENDERBUFFER,format,gl.SAMPLES);
  // A maximum of four does not imply that two is supported for this format.
  // Choose an actual returned sample count at or below the requested quality.
  return Math.max(0,...Array.from(formats??[]).filter(n=>Number.isInteger(n)&&n>=2&&n<=limit&&n<=requested));
 }catch{return 0;}
}
export function createSceneTarget(renderer,{samples=4}={}){
 const type=sceneTextureType(renderer),target=new WebGLRenderTarget(1,1,{type,samples:supportedSamples(renderer,type,samples)});
 target.texture.name='WanxiangSceneMSAA';return target;
}
export function createEdgePass(){const pass=new ShaderPass(FXAAShader);pass.enabled=false;return pass;}
export function configureAntialiasing({renderer,composer,edgePass,samples=4}){
 const type=composer.renderTarget1?.texture?.type??sceneTextureType(renderer),count=supportedSamples(renderer,type,samples);
 for(const target of [composer.renderTarget1,composer.renderTarget2])if(target&&target.samples!==count){
  // Release old framebuffer attachments before reallocating at the new count.
  target.dispose();target.samples=count;
 }
 if(edgePass)edgePass.enabled=count<2;
 return{samples:count,method:count>=2?`MSAA ${count}×`:'FXAA'};
}
export function resizeEdgePass(renderer,edgePass){
 if(!edgePass)return;const size=renderer.getDrawingBufferSize(new Vector2());
 edgePass.uniforms.resolution.value.set(1/Math.max(1,size.x),1/Math.max(1,size.y));
}

// On a tile-based phone GPU a separate output and AA pass writes and reads
// the whole HDR target again. Filter the edges in linear light during output,
// then keep the stock exposure, tone mapping and display colour conversion.
export function createMobileOutput(edgePass){
 const pass=new OutputPass(),material=pass.material;
 const read='gl_FragColor = texture2D( tDiffuse, vUv );';
 if(!material.fragmentShader.includes(read)||!material.fragmentShader.includes('void main() {')){pass.dispose();return null;}
 pass.uniforms.pixelStep=edgePass.uniforms.resolution;
 material.fragmentShader=material.fragmentShader.replace('void main() {',`
  uniform vec2 pixelStep;
  float intensity(vec2 uv){
   float l=dot(texture2D(tDiffuse,uv).rgb,vec3(.25,.625,.125));
   return l/(.25+l);
  }
  void main() {`).replace(read,`
   vec4 center=texture2D(tDiffuse,vUv);
   vec2 d=pixelStep*.65;
   float nw=intensity(vUv+vec2(-d.x,d.y)), ne=intensity(vUv+d);
   float sw=intensity(vUv-d), se=intensity(vUv+vec2(d.x,-d.y));
   vec2 along=vec2(nw+ne-sw-se,nw+sw-ne-se);
   float contrast=max(abs(along.x),abs(along.y));
   if(contrast>.047){
    vec2 stepUV=pixelStep*along/(contrast+.035);
    vec3 a=texture2D(tDiffuse,vUv-stepUV*.56).rgb;
    vec3 b=texture2D(tDiffuse,vUv+stepUV*.56).rgb;
    center.rgb=mix(center.rgb,(a+b)*.5,.68*smoothstep(.047,.25,contrast));
   }
   gl_FragColor=center;`);
 pass.enabled=false;
 return pass;
}

export function selectBattleOutput(output,edgePass,combined,mode,quality,samples){
 if(!combined)return;
 const enabled=mode==='rts'&&quality!=='high'&&samples<2;
 combined.enabled=enabled;
 output.enabled=!enabled;
 edgePass.enabled=!enabled&&samples<2;
}
