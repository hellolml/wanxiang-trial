import test from 'node:test';
import assert from 'node:assert/strict';
import {BattleAudio} from '../src/rts/battle-audio.js';
import {AUDIO_CUES,audioCueForEvent,synthesizeCue} from '../src/rts/audio-cues.js';
import {UNIT_AUDIO_FAMILIES,audioEventContext} from '../src/rts/audio-profiles.js';
import {ENTITIES} from '../src/rts/definitions.js';
import {WeaponLabBattle} from '../src/units/weapon-lab.js';
import {installAudioVisibility} from '../src/rts/audio-lifecycle.js';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

function fixture({state='suspended',deferResume=false,panner=true}={}){
 const calls=[],nodes=[],sources=[],buffers=[];
 const parameter=()=>({value:0,setTargetAtTime(value,time,constant){this.value=value;calls.push(['gain',value,time,constant]);}});
 const node=type=>{const value={type,connections:[],disconnected:false,connect(target){this.connections.push(target);},disconnect(){this.disconnected=true;}};nodes.push(value);return value;};
 let finishResume;const context={state,currentTime:1,destination:node('destination'),
  createGain(){return Object.assign(node('gain'),{gain:parameter()});},
  createDynamicsCompressor(){return Object.assign(node('compressor'),Object.fromEntries(['threshold','knee','ratio','attack','release'].map(key=>[key,parameter()])));},
  createBuffer(channels,length,rate){const data=new Float32Array(length),buffer={channels,length,sampleRate:rate,getChannelData:()=>data};buffers.push(buffer);return buffer;},
  createBufferSource(){const source=Object.assign(node('source'),{start(now){calls.push(['start',now]);},stop(){calls.push(['stop']);}});sources.push(source);return source;},
  resume(){calls.push(['resume']);if(deferResume)return new Promise(resolve=>{finishResume=()=>{context.state='running';resolve();};});context.state='running';return Promise.resolve();},
  suspend(){calls.push(['suspend']);context.state='suspended';return Promise.resolve();},close(){calls.push(['close']);context.state='closed';return Promise.resolve();}
 };
 if(panner)context.createStereoPanner=()=>Object.assign(node('pan'),{pan:parameter()});
 let constructions=0;const audio=new BattleAudio({contextFactory:()=>{constructions++;return context;}});
 return{audio,context,calls,nodes,sources,buffers,get constructions(){return constructions;},finishResume:()=>finishResume()};
}
const rms=a=>Math.sqrt(a.reduce((sum,value)=>sum+value*value,0)/a.length);

test('every recorded or procedural audio cue produces deterministic finite non-silent PCM without clipping or edge clicks',()=>{
 for(const [name,spec]of Object.entries(AUDIO_CUES)){
  const pcm=synthesizeCue(name);assert.equal(pcm.length,Math.ceil(spec.duration*24000),name);assert.deepEqual(pcm,synthesizeCue(name),name);
  let peak=0,mean=0;for(const value of pcm){assert.ok(Number.isFinite(value),name);peak=Math.max(peak,Math.abs(value));mean+=value;}
  assert.ok(peak<=.871&&peak>=.86,name);// Recorded impulses have lower RMS than the old sustained musical tones.
  assert.ok(rms(pcm)>.025&&rms(pcm)<.4,name);assert.ok(Math.abs(mean/pcm.length)<.01,name);assert.equal(Math.abs(pcm[0]),0,name);assert.ok(Math.abs(pcm.at(-1))<.002,name);
 }
});
test('shell, missile, laser, electric arc and flame have independently different waveforms and envelopes',()=>{
 const names=['shell','missile','beam','lightning','flame'],cues=names.map(name=>synthesizeCue(name));
 for(let a=0;a<cues.length;a++)for(let b=a+1;b<cues.length;b++){
  const length=Math.min(cues[a].length,cues[b].length);let aa=0,bb=0,ab=0;for(let i=0;i<length;i++){aa+=cues[a][i]**2;bb+=cues[b][i]**2;ab+=cues[a][i]*cues[b][i];}
  assert.ok(Math.abs(ab/Math.sqrt(aa*bb))<.2,`${names[a]} and ${names[b]} must not be a pitched copy`);
 }
 const early=pcm=>rms(pcm.subarray(0,2400)),late=pcm=>rms(pcm.subarray(4800,7200));
 assert.ok(early(cues[0])>late(cues[0])*2,'shell has a sharp attack and low decay');assert.ok(late(cues[4])>early(cues[4]),'flame sustains a roar rather than a gunshot');
});
test('event routing distinguishes weapon, explosion, energy and command feedback',()=>{
 for(const fx of ['shell','missile','beam','lightning','flame'])assert.equal(audioCueForEvent({type:'shot',fx}).name,fx);
 assert.equal(audioCueForEvent({type:'impact',fx:'beam'}).name,'impact-energy');assert.equal(audioCueForEvent({type:'impact',fx:'shell',blast:4}).name,'explosion');assert.equal(audioCueForEvent({type:'destroy'}).name,'explosion');
 for(const type of ['select','move','attack','stop','build','production','upgrade','error'])assert.deepEqual(audioCueForEvent({type}),{name:type,local:true});
 assert.equal(audioCueForEvent({type:'researchComplete'}).name,'upgrade');assert.equal(audioCueForEvent({type:'frame'}),null);
});
test('default sound is armed but creates no AudioContext before the first user unlock',async()=>{
 const f=fixture({deferResume:true});assert.equal(f.audio.enabled,true);assert.equal(f.audio.play({type:'select'}),false);assert.equal(f.constructions,0);
 const first=f.audio.unlock(),second=f.audio.unlock();assert.equal(first,second);assert.equal(f.constructions,1);assert.equal(f.calls.filter(x=>x[0]==='resume').length,1,'resume is invoked synchronously within the original gesture');
 f.finishResume();assert.equal(await first,true);assert.equal(f.audio.play({type:'select'}),true);assert.ok(f.sources[0].buffer.getChannelData(0).some(value=>value!==0));await f.audio.dispose();
});
test('explicit mute and zero volume stop current sounds and never re-enable from another gesture',async()=>{
 const f=fixture();await f.audio.configure({enabled:false});assert.equal(await f.audio.unlock(),false);assert.equal(f.constructions,0);
 await f.audio.configure({enabled:true,volume:65,activate:true});assert.equal(f.audio.play({type:'shot',fx:'shell'}),true);await f.audio.configure({enabled:false});assert.equal(f.audio.active,0);assert.equal(f.audio.master.gain.value,0);assert.equal(await f.audio.unlock(),false);assert.equal(f.audio.play({type:'select'}),false);
 await f.audio.configure({enabled:true,volume:0,activate:true});assert.equal(f.audio.play({type:'select'}),false);assert.equal(f.audio.master.gain.value,0);await f.audio.dispose();
});
test('backgrounding releases all voices and resumes the existing context without replaying stale cues',async()=>{
 const f=fixture();await f.audio.unlock();f.audio.play({type:'shot',fx:'missile'});await f.audio.suspend();assert.equal(f.audio.active,0);assert.equal(f.audio.play({type:'select'}),false);
 assert.equal(await f.audio.resume(),true);assert.equal(f.constructions,1);assert.equal(f.sources.length,1);assert.equal(f.audio.play({type:'move'}),true);await f.audio.dispose();
});
test('failed browser activation can be retried without changing the saved sound preference',async()=>{
 const f=fixture();let attempt=0;f.context.resume=()=>{if(++attempt===1)return Promise.reject(new Error('NotAllowedError'));f.context.state='running';return Promise.resolve();};
 await assert.rejects(f.audio.unlock(),/NotAllowed/);assert.equal(f.audio.enabled,true);assert.equal(await f.audio.unlock(),true);assert.equal(f.audio.play({type:'select'}),true);await f.audio.dispose();
});
test('an OS-closed audio context is replaced on the next gesture instead of remaining permanently silent',async()=>{
 const first=fixture(),second=fixture();let factories=0;const audio=new BattleAudio({contextFactory:()=>factories++?second.context:first.context});
 await audio.unlock();audio.play({type:'shot',fx:'beam'});first.context.state='closed';assert.equal(await audio.unlock(),true);
 assert.equal(factories,2);assert.equal(audio.context,second.context);assert.equal(audio.buffers.size,0);assert.equal(audio.active,0);assert.equal(audio.play({type:'select'}),true);await audio.dispose();
});
test('backgrounding during an outstanding unlock keeps the master muted until a foreground gesture',async()=>{
 const f=fixture({deferResume:true}),unlock=f.audio.unlock();await f.audio.suspend();f.finishResume();assert.equal(await unlock,false);assert.equal(f.audio.master.gain.value,0);assert.equal(f.audio.play({type:'select'}),false);
 assert.equal(await f.audio.resume(),true);assert.ok(f.audio.master.gain.value>0);assert.equal(f.audio.play({type:'select'}),true);await f.audio.dispose();
});
test('the same sound reuses cached PCM, while distant sound fades and command feedback stays centered',async()=>{
 const f=fixture();await f.audio.unlock();assert.equal(f.audio.play({type:'shot',fx:'shell',from:{x:0,z:0}},{x:0,z:0}),true);const near=[...f.audio.voices][0];f.context.currentTime+=1;
 assert.equal(f.audio.play({type:'shot',fx:'shell',from:{x:76,z:0}},{x:0,z:0}),true);const distant=[...f.audio.voices].at(-1);assert.equal(f.buffers.length,2);assert.notEqual(near.source.buffer,distant.source.buffer);assert.ok(distant.gain.gain.value<near.gain.gain.value*.4);assert.ok(distant.gain.gain.value>0);assert.equal(distant.pan.pan.value,.8);
 f.context.currentTime+=1;assert.equal(f.audio.play({type:'shot',fx:'shell',x:201,z:0}),false);assert.equal(f.audio.play({type:'select',x:999,z:999}),true);assert.equal([...f.audio.voices].at(-1).pan.pan.value,0);f.context.currentTime+=1;assert.equal(f.audio.play({type:'shot',fx:'shell'}),true);assert.equal([...f.audio.voices].at(-1).source.buffer,near.source.buffer,'the fourth emitted cue reuses take zero');await f.audio.dispose();
});
test('weapon saturation reserves three command voices and the compressor limits the mix',async()=>{
 const f=fixture();await f.audio.unlock();for(let i=0;i<40;i++){f.context.currentTime+=.1;f.audio.play({type:'shot',fx:'shell'});}assert.equal(f.audio.active,13);
 for(const type of ['select','move','attack'])assert.equal(f.audio.play({type}),true);assert.equal(f.audio.active,16);assert.equal(f.audio.play({type:'error'}),true);assert.equal(f.audio.active,16);assert.equal(f.audio.limiter.ratio.value,12);assert.equal(f.audio.limiter.threshold.value,-12);
 for(const source of [...f.sources])source.onended?.();assert.equal(f.audio.active,0);assert.ok(f.nodes.filter(x=>x.type==='source').every(x=>x.disconnected));await f.audio.dispose();
});
test('mono WebAudio implementations work without stereo panners, and disposal is permanent',async()=>{
 const f=fixture({panner:false});await f.audio.unlock();assert.equal(f.audio.play({type:'move'}),true);assert.equal([...f.audio.voices][0].pan,null);await f.audio.dispose();assert.equal(f.context.state,'closed');assert.equal(await f.audio.unlock(),false);assert.equal(f.audio.play({type:'select'}),false);assert.equal(f.audio.buffers.size,0);
});
test('preview schedules real sounds, and mute cancels the entire pending preview',async()=>{
 const f=fixture();assert.equal(await f.audio.preview(),true);assert.equal(f.audio.active,1);assert.equal(f.audio.previewTimers.size,6);await f.audio.configure({enabled:false});assert.equal(f.audio.previewTimers.size,0);assert.equal(f.audio.active,0);assert.equal(await f.audio.preview(),false);await f.audio.dispose();
});
test('all playable unit and facility identities route selection, orders and actual production to a chassis family',()=>{
 for(const d of Object.values(ENTITIES)){
  assert.ok(UNIT_AUDIO_FAMILIES[d.id],d.id);
  for(const type of ['select','move','attack','production']){
   const cue=audioCueForEvent({type,sourceKind:d.id});assert.equal(cue.local,true);assert.ok(AUDIO_CUES[cue.name],`${type}: ${d.id}`);assert.notEqual(cue.name,type);
  }
 }
 assert.notEqual(audioCueForEvent({type:'select',sourceKind:'tank'}).name,audioCueForEvent({type:'select',sourceKind:'builder'}).name);
 assert.notEqual(audioCueForEvent({type:'production',sourceKind:'interceptor'}).name,audioCueForEvent({type:'production',sourceKind:'gunship'}).name);
});
test('the same visual FX has distinct weapon sounds and secondary guns use their own FX',()=>{
 const sound=(kind,fx)=>audioCueForEvent({type:'shot',sourceKind:kind,fx}).name;
 const groups=[['shell',['tank','destroyer']],['arc',['artillery','siege_mech','battleship']],['missile',['antiair','rocket','missile_ship','strategic_missile']],['bullet',['scout','assault_mech','minigun_mech','light_gunship']]];
 for(const [fx,kinds] of groups){const names=kinds.map(kind=>sound(kind,fx));assert.equal(new Set(names).size,kinds.length,`${fx} roles must be different designs`);for(const name of names)assert.ok(AUDIO_CUES[name]);}
 assert.equal(sound('frigate','torpedo'),'torpedo-launch');assert.equal(sound('frigate','missile'),'naval-missile');
 assert.equal(sound('bastion','bullet'),'autocannon');assert.equal(sound('bastion','dual'),'heavy-cannon');
 assert.equal(audioCueForEvent({type:'repair',fx:'build',sourceKind:'builder'}).name,'build-weld');
 assert.equal(audioCueForEvent({type:'repair',sourceKind:'repair_mech'}).name,'repair-tools');
 assert.equal(audioCueForEvent({type:'impact',fx:'shell',targetArmor:'heavy'}).name,'impact-armour');
 assert.equal(audioCueForEvent({type:'impact',fx:'shell',targetArmor:'structure'}).name,'impact-stone');
 assert.equal(audioCueForEvent({type:'impact',fx:'beam',targetArmor:'heavy'}).name,'impact-energy');
});
test('live weapon simulation supplies the launched weapon identity even after its source is destroyed',()=>{
 const sim=new WeaponLabBattle({kind:'destroyer'});sim.attack(sim.subject,sim.units.find(u=>u.id===sim.targetId));
 const shot=sim.events.find(e=>e.type==='shot');assert.equal(shot.sourceKind,'destroyer');assert.equal(audioCueForEvent(shot).name,'armour-piercing');
 const projectile=sim.projectiles[0];sim.subject.hp=0;sim.units=sim.units.filter(u=>u!==sim.subject);sim.events=[];sim.impact(projectile,sim.units.find(u=>u.id===sim.targetId));
 const impact=sim.events.find(e=>e.type==='impact');assert.equal(impact.sourceKind,'destroyer');assert.equal(impact.targetArmor,'heavy');assert.equal(audioCueForEvent(impact).name,'impact-armour');
 const repair={type:'repair',source:42,fx:'repair'},unit={id:42,kind:'engineer',level:2};
 assert.equal(audioCueForEvent(audioEventContext(repair,new Map([[42,unit]]))).name,'repair-weld');assert.equal(repair.sourceKind,undefined,'presentation does not mutate simulation events');
});
test('combat takes vary within three cached clips, command feedback stays stable, and preview can target a weapon',async()=>{
 const f=fixture();await f.audio.unlock();
 for(let i=0;i<30;i++){f.context.currentTime+=1;f.audio.play({type:'shot',sourceKind:'tank',fx:'shell'});for(const source of f.sources)source.onended?.();}
 assert.equal(f.buffers.length,3);assert.equal(f.audio.active,0);assert.notDeepEqual(synthesizeCue('tank-cannon',24000,0),synthesizeCue('tank-cannon',24000,1));
 assert.equal(await f.audio.preview('builder'),true);assert.equal(f.audio.previewTimers.size,3);assert.equal(f.audio.buffers.has('select-engineer'),true);await f.audio.configure({enabled:false});assert.equal(f.audio.previewTimers.size,0);await f.audio.dispose();
});
test('page backgrounding stops both sound players and cancels long previews without losing mute preferences',async()=>{
 const a=fixture(),b=fixture(),handlers=new Map(),page={hidden:false,addEventListener:(type,fn)=>handlers.set(type,fn),removeEventListener:(type,fn)=>{if(handlers.get(type)===fn)handlers.delete(type);}};
 const remove=installAudioVisibility(page,[{suspendAudio:()=>a.audio.suspend()},{suspendAudio:()=>b.audio.suspend()}]);
 await a.audio.preview();await b.audio.preview('tesla');page.hidden=true;const stopped=handlers.get('visibilitychange')();
 assert.equal(a.audio.active,0);assert.equal(b.audio.active,0);assert.equal(a.audio.previewTimers.size,0);assert.equal(b.audio.previewTimers.size,0);await stopped;
 assert.equal(a.audio.context.state,'suspended');assert.equal(a.audio.enabled,true);assert.equal(a.audio.volume,.6);
 page.hidden=false;await handlers.get('visibilitychange')();assert.equal(a.audio.context.state,'suspended','foreground alone never replays the old preview');
 assert.equal(await a.audio.unlock(),true);assert.equal(a.audio.play({type:'select',sourceKind:'tank'}),true);remove();assert.equal(handlers.size,0);await a.audio.dispose();await b.audio.dispose();
});
test('a failed OS suspension still reports software suspension and the next gesture restores output',async()=>{
 const f=fixture();await f.audio.unlock();f.context.suspend=()=>Promise.reject(new Error('device refused suspension'));
 await assert.rejects(f.audio.suspend());assert.equal(f.context.state,'running');assert.equal(f.audio.info.state,'suspended');assert.equal(f.audio.play({type:'select'}),false);
 assert.equal(await f.audio.unlock(),true);assert.equal(f.audio.info.state,'running');assert.equal(f.audio.play({type:'select'}),true);await f.audio.dispose();
});
test('the actual foreground gesture hookup restores either audio player but never unmutes a saved preference',()=>{
 const source=readFileSync(new URL('../src/main.js',import.meta.url),'utf8'),start=source.indexOf('function unlockUserAudio(){'),end=source.indexOf("window.addEventListener('pointerdown',unlockUserAudio",start);
 const calls=[],context={document:{hidden:false},legionSettings:{audio:true},baseMode:{audioInfo:{state:'running'}},labMode:{audioInfo:{state:'suspended'}},applyAudioSettings:(value,active)=>{calls.push(active);return Promise.resolve();},toast(){}};
 vm.createContext(context);vm.runInContext(source.slice(start,end),context);context.unlockUserAudio();assert.deepEqual(calls,[true]);
 context.labMode.audioInfo.state='running';context.baseMode.audioInfo.state='suspended';context.unlockUserAudio();assert.equal(calls.length,2);
 context.document.hidden=true;context.unlockUserAudio();assert.equal(calls.length,2);context.document.hidden=false;context.legionSettings.audio=false;context.unlockUserAudio();assert.equal(calls.length,2);
});
