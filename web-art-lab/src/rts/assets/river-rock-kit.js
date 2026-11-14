import archive from '../../art/nature-megakit-data.js';
// Replace stacked polygon cylinders with the licensed, sculpted boulder mesh.
// Variants keep the same bounded footprint used by cliff placement validation.
const source=archive.Rock_Medium_1.parts[0],min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
for(let i=0;i<source.positions.length;i++){const c=i%3;min[c]=Math.min(min[c],source.positions[i]);max[c]=Math.max(max[c],source.positions[i]);}
export const CLIFF_KIT=[1,.86,1.12].map(variant=>{
 const position=[],normal=[],color=[],scale=[3.2/(max[0]-min[0]),4.5/(max[1]-min[1]),3.2/(max[2]-min[2])];scale[0]*=variant;scale[2]/=variant;
 for(let i=0;i<source.positions.length;i+=3){
  position.push((source.positions[i]-(min[0]+max[0])/2)*scale[0],(source.positions[i+1]-min[1])*scale[1],(source.positions[i+2]-(min[2]+max[2])/2)*scale[2]);
  const q=source.normals.slice(i,i+3).map((v,c)=>v/scale[c]),length=Math.hypot(...q);normal.push(...q.map(v=>v/length));
  const shade=.83+Math.sin(source.positions[i]*7+source.positions[i+2]*11)*.09;color.push(shade,shade*.98,shade*.90);
 }
 return {position,normal,color,index:source.indices};
});
