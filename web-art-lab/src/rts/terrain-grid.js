// Greedy row rectangles are shared by the real scene and its deployment preview.
// This keeps coastlines, mountain barriers and crossings identical to pathfinding.
export function terrainRectangles(world){
 const {cols,rows,cellSize,terrain,minX,minZ}=world,rectangles=[],active=new Map();
 if(!cols||!rows||!cellSize||!(Array.isArray(terrain)||terrain instanceof Uint8Array))return rectangles;
 for(let row=0;row<rows;row++){
  const next=new Map();
  for(let col=0;col<cols;){const value=terrain[row*cols+col],start=col;while(col<cols&&terrain[row*cols+col]===value)col++;
   const key=`${value}:${start}:${col}`,previous=active.get(key);
   if(previous){previous.maxZ=minZ+(row+1)*cellSize;next.set(key,previous);}
   else{const rect={value,minX:minX+start*cellSize,maxX:minX+col*cellSize,minZ:minZ+row*cellSize,maxZ:minZ+(row+1)*cellSize};rectangles.push(rect);next.set(key,rect);}
  }
  active.clear();for(const [key,rect]of next)active.set(key,rect);
 }
 return rectangles;
}
export function worldDimensions(world){return{width:world.maxX-world.minX,depth:world.maxZ-world.minZ};}
