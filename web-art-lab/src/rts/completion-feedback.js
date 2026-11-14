import {ENTITIES} from './definitions.js';
/** Local presentation diff only: no authoritative state or save changes. */
export function createCompletionFeedback(){
 let previous=new Map(),time=-1,previousTeam=-1;
 return{reset(){previous.clear();time=-1;previousTeam=-1;},sample(sim,team,{baseline=false}={}){
  const next=new Map(),events=[],first=baseline||time<0||sim.time<time||team!==previousTeam;
  for(const unit of sim.units??[]){if(unit.team!==team||unit.hp<=0)continue;const before=previous.get(unit.id),state={kind:unit.kind,level:unit.level??1,building:unit.buildRemaining>0};next.set(unit.id,state);
   if(first)continue;
   if(!before&&!ENTITIES[unit.kind]?.structure&&!state.building)events.push({type:'production',source:unit.id});
   else if(before?.building&&!state.building)events.push({type:'build',source:unit.id});
   else if(before&&state.level>before.level)events.push({type:'upgrade',source:unit.id});
  }
  previous=next;time=sim.time;previousTeam=team;return events;
 }};
}
