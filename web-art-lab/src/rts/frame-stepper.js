// Keep authoritative game time when a slow frame needs several updates.
// The work limit yields to rendering; debt is never silently discarded.
export class BattleClock {
 constructor({step=1/20,maxSteps=5}={}){this.step=step;this.maxSteps=maxSteps;this.accumulator=0;}
 reset(){this.accumulator=0;}
 advance(sim,elapsed){
  this.accumulator+=Number.isFinite(elapsed)?Math.max(0,elapsed):0;
  const events=[];let steps=0;
  while(this.accumulator+1e-9>=this.step&&steps<this.maxSteps&&!sim.result){
   sim.tick(this.step);events.push(...sim.events);this.accumulator=Math.max(0,this.accumulator-this.step);steps++;
  }
  if(sim.result)this.reset();
  return{events,steps,backlog:this.accumulator};
 }
}
