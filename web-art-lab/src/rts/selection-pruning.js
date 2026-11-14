export function pruneSelection(selected,units,canControl){
 if(!selected.size)return selected;
 const live=new Set();for(const unit of units)if(selected.has(unit.id)&&canControl(unit))live.add(unit.id);
 if(live.size===selected.size)return selected;
 return new Set([...selected].filter(id=>live.has(id)));
}
