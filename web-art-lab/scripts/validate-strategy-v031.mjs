// Headless authoritative regression. No health/resource edits, free player
// units, forced damage or victory toggles are used in the campaign playthroughs.
import {performance} from 'node:perf_hooks';
import {writeFileSync,mkdirSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {BaseBattle} from '../src/rts/base-battle.js';
import {runStrategicAI} from '../src/rts/strategic-ai.js';
import {CAMPAIGNS,campaignProgress} from '../src/rts/campaign.js';
import {serializeBattle,deserializeBattle} from '../src/rts/serialization.js';

const quantiles=values=>{const a=[...values].sort((a,b)=>a-b);return{count:a.length,p50:a[Math.floor(a.length*.5)]??0,p95:a[Math.floor(a.length*.95)]??0,p99:a[Math.floor(a.length*.99)]??0,max:a.at(-1)??0,total:a.reduce((sum,n)=>sum+n,0)};};
const errors=[];
function audit(sim){
 if(sim.units.some(u=>![u.x,u.z,u.hp].every(Number.isFinite)))throw new Error('Non-finite unit state');
 for(const team of sim.teams){
  if(!Number.isFinite(sim.wallet[team])||sim.wallet[team]<-1e-5)throw new Error('Invalid wallet');
  if(Math.abs(sim.wallet[team]-(1800+sim.earned[team]-sim.spent[team]))>1e-4)throw new Error('Wallet ledger mismatch');
 }
}
const campaigns=[];
if(!process.argv.includes('--benchmark-only'))for(const definition of CAMPAIGNS){
 let sim=new BaseBattle({campaignId:definition.id});const started=performance.now(),restores=[];
 for(let step=0;step<definition.duration*10+1&&!sim.result;step++){
  sim.tick(.1);if(step%30===0)runStrategicAI(sim,0);
  if(step%100===0)audit(sim);
  if([750,1800,4000].includes(step)&&!sim.result){const prior=JSON.stringify(sim.campaign);sim=deserializeBattle(serializeBattle(sim));if(JSON.stringify(sim.campaign)!==prior)throw new Error('Campaign state changed on restore');restores.push(sim.time);}
 }
 audit(sim);
 campaigns.push({id:definition.id,status:sim.campaign.status,time:sim.time,wallMs:performance.now()-started,saveRestores:restores,totalUnits:sim.units.length,aliveUnits:sim.units.filter(u=>u.hp>0).length,
  wallet:sim.wallet,objectives:campaignProgress(sim).objectives,scriptedInitialGrants:sim.campaign.grants,waves:sim.campaign.nextWave});
 if(sim.campaign.status!=='won')errors.push(`${definition.id}: ${sim.campaign.status} at ${sim.time}`);
}
let benchmark=null;
if(!process.argv.includes('--campaign-only')){
 const sim=new BaseBattle({playerCount:32,aiTeams:Array.from({length:31},(_,i)=>i+1)}),ticks=[],decisions=[],original=sim.runAI.bind(sim);
 sim.runAI=team=>{const before=performance.now(),result=original(team);decisions.push(performance.now()-before);return result;};
 const start=performance.now();for(let i=0;i<1200&&!sim.result;i++){const before=performance.now();sim.tick(.1);ticks.push(performance.now()-before);if(i%100===0)audit(sim);}
 audit(sim);benchmark={map:sim.mapId,players:32,aiPlayers:31,simulationSeconds:sim.time,wallMs:performance.now()-start,totalUnits:sim.units.length,aliveUnits:sim.units.filter(u=>u.hp>0).length,tickMs:quantiles(ticks),decisionMs:quantiles(decisions),navigationSearches:sim.navigationCache?.searches??0,
  environment:'Node.js on development host; excludes renderer/network/Android hardware and does not establish mobile FPS'};
}
const report={createdAt:new Date().toISOString(),campaigns,benchmark,errors,ok:errors.length===0};
const index=process.argv.indexOf('--output');if(index>=0){const path=resolve(process.argv[index+1]);mkdirSync(dirname(path),{recursive:true});writeFileSync(path,`${JSON.stringify(report,null,2)}\n`);}
console.log(JSON.stringify(report,null,2));if(errors.length)process.exitCode=1;
