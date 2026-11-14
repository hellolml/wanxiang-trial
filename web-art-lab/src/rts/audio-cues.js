// CC0 recorded pressure reports plus procedural effects, cached offline.
// No runtime downloads, media permissions or external sound service.
import {AUDIO_FAMILIES,unitAudioFamily,weaponCueForEvent} from './audio-profiles.js';
import {recordedWeaponTimbre} from './recorded-weapons.js';
import {WEAPON_SOUND_SPECS,commandTimbre,weaponTimbre} from './audio-timbres.js';
const cue=(duration,gain,priority=1,cooldown=.07)=>Object.freeze({duration,gain,priority,cooldown});
const feedback=Object.fromEntries(AUDIO_FAMILIES.flatMap(family=>['select','move','attack','production'].map(action=>[`${action}-${family}`,cue(action==='production'?.53:action==='select'?.21:.25,action==='production'?.25:.18,4,.12)])));
export const AUDIO_CUES=Object.freeze({
 ...Object.fromEntries(Object.entries(WEAPON_SOUND_SPECS).map(([name,spec])=>[name,cue(...spec)])),...feedback,
 bullet:cue(.13,.72),shell:cue(.43,1),arc:cue(.56,1),dual:cue(.49,.95),missile:cue(.58,.82),torpedo:cue(.46,.8),bomb:cue(.42,.8),beam:cue(.34,.79),lightning:cue(.37,.87),flame:cue(.53,.78,1,.12),pulse:cue(.23,.75),plasma:cue(.4,.83),emp:cue(.56,.83),cryo:cue(.35,.72),
 impact:cue(.31,.83,2,.065),'impact-energy':cue(.26,.72,2,.07),'impact-flame':cue(.28,.65,2,.12),explosion:cue(1.35,.86,3,.095),repair:cue(.14,.42,0,.28),scan:cue(.38,.62,2,.2),warning:cue(.86,.86,5,.55),
 select:cue(.12,.65,4,.085),move:cue(.22,.7,4,.12),attack:cue(.24,.75,4,.12),stop:cue(.17,.66,4,.12),build:cue(.29,.74,4,.14),production:cue(.44,.77,4,.18),upgrade:cue(.64,.79,4,.2),error:cue(.25,.66,5,.18)
});
const localTypes=new Set(['select','move','attack','stop','build','production','upgrade','error']);
const completed={researchComplete:'upgrade',moduleComplete:'upgrade',refitComplete:'upgrade',deployed:'build',ammoReady:'production',buildComplete:'build',productionComplete:'production'};
export function audioCueForEvent(event={}){
 const local=localTypes.has(event.type)?event.type:completed[event.type];
 if(local){const family=unitAudioFamily(event.sourceKind),name=family&&Object.hasOwn(AUDIO_CUES,`${local}-${family}`)?`${local}-${family}`:local;return{name,local:true};}
 if(event.type==='queue')return{name:'queue',local:true};
 if(event.type==='strategicWarning'||event.type==='strategic-warning')return{name:'warning',local:true};
 if(event.type==='destroy')return{name:'explosion',local:false};
 if(event.type==='intercept')return{name:'impact-energy',local:false};
 if(event.type==='repair')return{name:event.fx==='reclaim'?'reclaim-grind':event.fx==='build'?'build-weld':event.sourceKind==='repair_mech'?'repair-tools':event.sourceKind?'repair-weld':'repair',local:false};
 if(event.type==='scan')return{name:'scan',local:false};
 if(event.type==='impact')return{name:event.fx==='flame'?'impact-flame':['beam','lightning','emp','plasma','pulse','cryo'].includes(event.fx)?'impact-energy':(event.blast??0)>=2.5?'explosion':event.targetArmor==='structure'?'impact-stone':['heavy','light','air','naval'].includes(event.targetArmor)?'impact-armour':'impact',local:false};
 if(event.type==='shot')return{name:weaponCueForEvent(event)??(Object.hasOwn(AUDIO_CUES,event.fx)?event.fx:'shell'),local:false};
 return null;
}
const tau=Math.PI*2,tone=(f,t)=>Math.sin(tau*f*t),chirp=(a,b,t,d)=>Math.sin(tau*(a*t+(b-a)*t*t/(2*d)));
const pulse=(time,start,duration)=>{const t=time-start;return t<0||t>=duration?0:Math.min(1,t/.006)*Math.pow(1-t/duration,1.5);};
/** Mono PCM at 24 kHz; WebAudio resamples to the device output clock. */
export function synthesizeCue(name,sampleRate=24000,variation=0){
 const spec=AUDIO_CUES[name];if(!spec)throw new Error('Unknown sound: '+name);if(!Number.isFinite(sampleRate)||sampleRate<8000||sampleRate>96000)throw new Error('Invalid audio sample rate');
 const data=new Float32Array(Math.ceil(spec.duration*sampleRate));let seed=2166136261,low=0,bass=0,previous=0,peak=0;
 for(const char of name)seed=Math.imul(seed^char.charCodeAt(0),16777619)>>>0;
 seed=(seed+Math.imul(Math.max(0,Math.min(2,Math.floor(variation)||0)),2654435761))>>>0;
 const parts=name.split('-'),action=parts.shift(),family=parts.join('-'),feedbackFamily=AUDIO_FAMILIES.includes(family);
 for(let i=0;i<data.length;i++){
  const t=i/sampleRate,x=t/spec.duration;seed=(Math.imul(seed,1664525)+1013904223)>>>0;const noise=seed/2147483648-1;low+=.19*(noise-low);bass+=.035*(noise-bass);const high=noise-previous;previous=noise;let v=0;
  const layers={noise,low,bass,high};
  const recorded=recordedWeaponTimbre(name,t,spec.duration,layers,variation);
  const authored=recorded??weaponTimbre(name,t,spec.duration,layers);
  if(authored!==null)v=authored;
  else if(feedbackFamily)v=commandTimbre(family,action,t,spec.duration,layers);
  else switch(name){
   case 'bullet':v=(noise*.62+tone(180,t)*.3)*Math.exp(-35*t)+high*.12*Math.exp(-65*t);break;
   case 'shell':case 'arc':case 'dual':{const heavy=name==='arc',repeat=name==='dual'?pulse(t,.1,.24):0;v=(noise*.8*Math.exp(-50*t)+low*1.5*Math.exp(-10*t)+chirp(heavy?130:175,45,t,spec.duration)*.75*Math.exp(-9*t))*(name==='dual'?.78:1);v+=repeat*(low*1.2+tone(105,t)*.65);break;}
   case 'missile':v=low*1.65*(.2+.8*Math.sin(Math.PI*x))*(.75+.25*tone(36,t))+chirp(150,1150,t,spec.duration)*.15*(1-x)+noise*.55*Math.exp(-70*t);break;
   case 'torpedo':v=(low*1.1+tone(94,t)*.52+tone(151,t)*.23)*(1-x)*(.72+.28*tone(24,t));break;
   case 'bomb':v=chirp(280,90,t,spec.duration)*.6*(1-x)+low*.75*Math.exp(-14*t);break;
   case 'beam':v=(chirp(1750,210,t,spec.duration)*.65+chirp(3510,450,t,spec.duration)*.22)*(1-x)*(.88+.12*tone(70,t));break;
   case 'lightning':{const crack=Math.pow(Math.max(0,tone(43,t)),3);v=(high*.24+noise*.55)*(.2+.8*crack)*(1-x)+tone(1180,t)*.23*Math.exp(-9*t);break;}
   case 'flame':v=(bass*3.5+low*.8)*(.68+.18*tone(21,t)+.14*tone(63,t))*Math.sin(Math.PI*Math.min(.97,x*.9+.07));break;
   case 'pulse':v=(chirp(660,130,t,spec.duration)*.75+tone(990,t)*.15)*Math.exp(-12*t);break;
   case 'plasma':v=(chirp(480,80,t,spec.duration)*.68+tone(720,t)*tone(43,t)*.3+low*.45)*Math.exp(-7*t);break;
   case 'emp':v=(tone(310,t)+tone(467,t)*.5+tone(622,t)*.28)*(.58+.42*tone(18,t))*Math.exp(-5*t);break;
   case 'cryo':v=(tone(1700,t)*.45+tone(2310,t)*.32+high*.2)*Math.exp(-10*t);break;
   case 'impact':v=noise*.8*Math.exp(-55*t)+low*1.4*Math.exp(-13*t)+chirp(160,60,t,spec.duration)*.55*Math.exp(-12*t);break;
   case 'impact-energy':v=(high*.2+chirp(1900,510,t,spec.duration)*.6+tone(830,t)*.22)*Math.exp(-13*t);break;
   case 'impact-flame':v=(bass*3+low*.7)*Math.exp(-8*t);break;
   case 'explosion':v=noise*.75*Math.exp(-24*t)+low*1.7*Math.exp(-8*t)+bass*2.8*Math.exp(-4*t)+chirp(120,35,t,spec.duration)*.7*Math.exp(-6*t);break;
   case 'repair':v=chirp(800,1220,t,spec.duration)*pulse(t,0,.13)*.6;break;
   case 'scan':v=(tone(1120,t)*.65+tone(2240,t)*.13)*pulse(t,0,.36);break;
   case 'warning':v=(tone(t<.38?740:580,t)*.6+tone(t<.38?1480:1160,t)*.15)*(pulse(t,0,.31)+pulse(t,.42,.32));break;
   case 'select':v=(tone(950,t)*.65+tone(1900,t)*.18)*pulse(t,0,.11);break;
   case 'move':v=(tone(660,t)*pulse(t,0,.095)+tone(990,t)*pulse(t,.085,.12))*.65;break;
   case 'attack':v=(tone(440,t)*pulse(t,0,.1)+tone(880,t)*pulse(t,.1,.13))*.72+low*.3*pulse(t,0,.06);break;
   case 'stop':v=chirp(700,280,t,spec.duration)*pulse(t,0,.16)*.7;break;
   case 'build':v=low*.9*pulse(t,0,.07)+tone(520,t)*pulse(t,.05,.11)*.65+tone(780,t)*pulse(t,.15,.13)*.58;break;
   case 'production':v=(tone(587,t)*pulse(t,0,.15)+tone(740,t)*pulse(t,.12,.15)+tone(880,t)*pulse(t,.24,.19))*.65;break;
   case 'upgrade':v=(tone(523,t)*pulse(t,0,.16)+tone(659,t)*pulse(t,.13,.17)+(tone(784,t)+tone(1046,t)*.45)*pulse(t,.28,.34))*.6;break;
   case 'error':v=(tone(210,t)+tone(255,t)*.4)*(pulse(t,0,.09)+pulse(t,.12,.11))*.6;break;
  }
  v*=Math.min(1,t/.002,(spec.duration-t)/.014);data[i]=v;peak=Math.max(peak,Math.abs(v));
 }
 // Remove sub-audible DC before normalising; layered short engine transients
 // otherwise leave a biased waveform, especially on phone speakers.
 let input=0,filtered=0;const pole=Math.exp(-tau*20/sampleRate);peak=0;
 for(let i=0;i<data.length;i++){const raw=data[i];filtered=raw-input+pole*filtered;input=raw;const t=i/sampleRate;data[i]=filtered*Math.min(1,t/.002,(spec.duration-t)/.014);peak=Math.max(peak,Math.abs(data[i]));}
 const scale=peak>0?.87/peak:0;for(let i=0;i<data.length;i++)data[i]*=scale;return data;
}
