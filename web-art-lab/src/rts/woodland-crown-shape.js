// Move complete leaf cards rather than stretching their bitmap silhouettes.
// Middle lobes hang lower around the actual forked limbs; terminal shoots and
// the original X/Z envelope stay fixed, so blocked crown footprints still fit.
export function shapeWoodlandCrown(geometry){
 const p=geometry.attributes.position,index=geometry.index,parents=Array.from({length:p.count},(_,i)=>i);
 const find=i=>{while(parents[i]!==i){parents[i]=parents[parents[i]];i=parents[i];}return i;};
 for(let i=0;i<(index?.count??0);i+=3){const a=find(index.getX(i));parents[find(index.getX(i+1))]=a;parents[find(index.getX(i+2))]=a;}
 const cards=new Map();let low=Infinity,high=-Infinity;
 for(let i=0;i<p.count;i++){const key=find(i);if(!cards.has(key))cards.set(key,[]);cards.get(key).push(i);low=Math.min(low,p.getY(i));high=Math.max(high,p.getY(i));}
 for(const ids of cards.values()){
  let center=0,min=Infinity;for(const i of ids){const y=p.getY(i);center+=y/ids.length;min=Math.min(min,y);}
  const height=(center-low)/Math.max(.001,high-low),shift=Math.min((min-low)*.65,.72*Math.sin(Math.PI*height)**2);
  for(const i of ids)p.setY(i,p.getY(i)-shift);
 }
 p.needsUpdate=true;geometry.computeBoundingBox();geometry.computeBoundingSphere();geometry.userData.woodlandCrownShape='lowered-branch-lobes-v1';return geometry;
}
