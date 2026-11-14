import * as T from 'three';
import {TERRAIN_BOULDER} from './assets/terrain-boulder.js';

// Keep the placement's complete original bounds. Its height/width and grounding
// continue to use the same matrices; only the manufactured rock mesh changes.
export function authoredFieldBoulder(reference){
 reference.computeBoundingBox();
 const target=reference.boundingBox,size=target.getSize(new T.Vector3());
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(TERRAIN_BOULDER.positions,3));
 g.setAttribute('normal',new T.Float32BufferAttribute(TERRAIN_BOULDER.normals,3));
 g.setAttribute('uv',new T.Float32BufferAttribute(TERRAIN_BOULDER.uv,2));
 g.setIndex(TERRAIN_BOULDER.indices);g.computeBoundingBox();
 const source=g.boundingBox,sourceSize=source.getSize(new T.Vector3());
 const scale=size.clone().divide(sourceSize),translation=target.getCenter(new T.Vector3()).sub(source.getCenter(new T.Vector3()).multiply(scale));
 g.applyMatrix4(new T.Matrix4().compose(translation,new T.Quaternion(),scale));
 g.computeBoundingBox();g.computeBoundingSphere();
 g.userData.boulderFinish='authored-fracture-granite-v1';
 return g;
}
