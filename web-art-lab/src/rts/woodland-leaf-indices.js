// Retain whole textured leaf cards. The exterior of each angular/height sector
// defines the crown silhouette; redundant internal cards spend fill rate without
// making the tree read fuller at the tactical camera.
export function woodlandLeafIndices(geometry,ratio=2/3){
 const p=geometry.attributes.position,index=geometry.index;if(!index)return null;
 const parents=Array.from({length:p.count},(_,i)=>i);
 const find=i=>{while(parents[i]!==i){parents[i]=parents[parents[i]];i=parents[i];}return i;};
 for(let i=0;i<index.count;i+=3){const a=find(index.getX(i));parents[find(index.getX(i+1))]=a;parents[find(index.getX(i+2))]=a;}
 const cards=new Map();for(let i=0;i<index.count;i+=3){const key=find(index.getX(i));if(!cards.has(key))cards.set(key,{ids:new Set(),indices:[],key});const card=cards.get(key);for(let j=0;j<3;j++){const id=index.getX(i+j);card.ids.add(id);card.indices.push(id);}}
 geometry.computeBoundingBox();const b=geometry.boundingBox,mid={x:(b.min.x+b.max.x)/2,z:(b.min.z+b.max.z)/2};
 const list=[...cards.values()],sectors=new Map(),keep=new Set();
 for(const card of list){let x=0,y=0,z=0;for(const i of card.ids){x+=p.getX(i)/card.ids.size;y+=p.getY(i)/card.ids.size;z+=p.getZ(i)/card.ids.size;}
  const angle=Math.floor((Math.atan2(z-mid.z,x-mid.x)+Math.PI)/(Math.PI*2)*32),level=Math.min(7,Math.floor((y-b.min.y)/Math.max(.001,b.max.y-b.min.y)*8)),key=angle+'/'+level;
  const r=Math.hypot(x-mid.x,z-mid.z),old=sectors.get(key);if(!old||r>old.r)sectors.set(key,{card,r});
  for(const i of card.ids)if(['x','y','z'].some((axis,a)=>Math.abs(p.array[i*3+a]-b.min[axis])<1e-5||Math.abs(p.array[i*3+a]-b.max[axis])<1e-5))keep.add(card);
 }
 for(const {card} of sectors.values())keep.add(card);
 const target=Math.ceil(list.length*ratio);
 // Deterministic dispersed interior coverage keeps depth when the sun/camera
 // changes; removal never cuts half a card or alters UVs and leaf shapes.
 list.sort((a,c)=>Math.sin(a.key*127.1+73.3)-Math.sin(c.key*127.1+73.3));
 for(const card of list){if(keep.size>=target)break;keep.add(card);}
 const indices=[];for(const card of cards.values())if(keep.has(card))indices.push(...card.indices);
 return indices;
}
