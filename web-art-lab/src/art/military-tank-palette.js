// The tank and the wheeled support vehicles belong to the same army. Keep
// manufactured painted steel independent from the few team identification marks.
export const TANK_ARMY_COLORS=Object.freeze({hull:'#526b58',armour:'#6e826a',equipment:'#425c50',dark:'#283b35'});

// Broad contact shading and painted bevel wear are baked in the real vertices,
// so articulated battle packing and phone LODs retain the same steel finish.
export function paintedSteelShades(positions,normals){
 let minY=Infinity,maxY=-Infinity;
 for(let i=1;i<positions.length;i+=3){minY=Math.min(minY,positions[i]);maxY=Math.max(maxY,positions[i]);}
 const height=Math.max(.01,maxY-minY),result=new Float32Array(positions.length);
 for(let i=0;i<positions.length;i+=3){
  const y=(positions[i+1]-minY)/height,top=Math.max(0,Math.min(1,normals[i+1]));
  const bevel=Math.max(0,Math.min(1,(Math.abs(normals[i])+Math.abs(normals[i+1])+Math.abs(normals[i+2])-1.04)/.45));
  // Wear catches rounded upper corners, while lower panel edges and equipment
  // collars retain deeper paint. No per-triangle noise or crawling shader grain.
  const edgeWear=bevel*(.025+.065*top)*(.45+.55*y);
  const coat=.012*Math.sin(positions[i]*1.7+positions[i+2]*.9)*Math.cos(positions[i+2]*1.2);
  const shade=Math.max(.67,Math.min(1,.69+.23*y+.08*top+edgeWear+coat));
  result[i]=result[i+1]=result[i+2]=shade;
 }
 return result;
}
