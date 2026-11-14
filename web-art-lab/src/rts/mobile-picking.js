import * as T from 'three';

const box=new T.Box3(),corner=new T.Vector3(),projected=new T.Vector3();
/** Project a rendered model's bounds. LOD uses its world footprint, not a fixed
 * screen radius, so large buildings remain tappable at their visible edges. */
export function projectTouchBounds({root,position,radius=1,bodyHeight=1.6,camera,width,height:viewportHeight}){
 if(!(width>0&&viewportHeight>0))return null;
 if(root?.visible){root.updateWorldMatrix(true,true);box.setFromObject(root);}
 else box.makeEmpty();
 if(box.isEmpty())box.setFromCenterAndSize(new T.Vector3(position.x,position.y+bodyHeight*.5,position.z),new T.Vector3(radius*2,bodyHeight,radius*2));
 let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity,depth=Infinity,valid=0;
 for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]){
  corner.set(x,y,z);projected.copy(corner).project(camera);if(projected.z<-1||projected.z>1)continue;valid++;const sx=(projected.x+1)*width*.5,sy=(1-projected.y)*viewportHeight*.5;left=Math.min(left,sx);right=Math.max(right,sx);top=Math.min(top,sy);bottom=Math.max(bottom,sy);depth=Math.min(depth,projected.z);
 }
 if(!valid||right<0||left>width||bottom<0||top>viewportHeight)return null;
 return{left,right,top,bottom,depth,x:(left+right)*.5,y:(top+bottom)*.5};
}
export function distanceToTouchBounds(point,bounds){return Math.hypot(Math.max(bounds.left-point.x,0,point.x-bounds.right),Math.max(bounds.top-point.y,0,point.y-bounds.bottom));}
export function touchBoundsScore(point,bounds){const outside=distanceToTouchBounds(point,bounds),rx=Math.max(14,(bounds.right-bounds.left)*.5),ry=Math.max(14,(bounds.bottom-bounds.top)*.5);return outside*10+Math.hypot((point.x-bounds.x)/rx,(point.y-bounds.y)/ry);}

export function touchBoundsPadding(bounds){return Math.max(12,(44-Math.min(bounds.right-bounds.left,bounds.bottom-bounds.top))*.5);}
