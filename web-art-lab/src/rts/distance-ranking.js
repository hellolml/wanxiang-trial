const compare=(left,right)=>left.score-right.score||left.unit.id-right.unit.id;

export class DistanceRanking {
 constructor(){this.entries=[];}
 rank(units,focus,preferred=null,bias=0){
  let count=0;
  for(const unit of units){
   const entry=this.entries[count]??(this.entries[count]={unit:null,score:0});
   entry.unit=unit;entry.score=Math.hypot(unit.x-focus.x,unit.z-focus.z)-(preferred?.has(unit.id)?bias:0);count++;
  }
  this.entries.length=count;this.entries.sort(compare);return this.entries;
 }
 clear(){this.entries.length=0;}
}
