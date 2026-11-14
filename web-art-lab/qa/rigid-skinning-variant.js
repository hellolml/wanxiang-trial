export function rigidSkinningVariant(shader){
 shader.vertexShader=shader.vertexShader
  .replace('#include <skinbase_vertex>',`#ifdef USE_SKINNING
   mat4 boneMatX = getBoneMatrix( skinIndex.x );
  #endif`)
  .replace('#include <skinnormal_vertex>',`#ifdef USE_SKINNING
   objectNormal = ( bindMatrixInverse * ( boneMatX * ( bindMatrix * vec4( objectNormal, 0.0 ) ) ) ).xyz;
   #ifdef USE_TANGENT
    objectTangent = ( bindMatrixInverse * ( boneMatX * ( bindMatrix * vec4( objectTangent, 0.0 ) ) ) ).xyz;
   #endif
  #endif`)
  .replace('#include <skinning_vertex>',`#ifdef USE_SKINNING
   vec4 skinVertex = bindMatrix * vec4( transformed, 1.0 );
   vec4 skinned = boneMatX * skinVertex;
   transformed = ( bindMatrixInverse * skinned ).xyz;
  #endif`);
}
