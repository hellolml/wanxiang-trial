import {AUDIO_CUES,audioCueForEvent,synthesizeCue} from './audio-cues.js';
import {AUDIO_PREVIEWS} from './audio-profiles.js';
/** Offline sound bank and bounded mixer shared by RTS and the weapon workshop. */
export class BattleAudio {
 constructor({contextFactory,maxVoices=16}={}){
  this.contextFactory=contextFactory??(()=>{const Audio=globalThis.AudioContext??globalThis.webkitAudioContext;if(!Audio)throw new Error('当前设备无法启动战场音效');return new Audio({latencyHint:'interactive'});});
  this.context=null;this.enabled=true;this.volume=.6;this.active=0;this.maxVoices=maxVoices;this.voices=new Set();this.buffers=new Map();this.lastByKind=new Map();this.master=null;this.limiter=null;this.unlocking=null;this.suspended=false;this.disposed=false;this.previewTimers=new Set();this.soundSerial=0;
 }
 async configure({enabled=this.enabled,volume=this.volume*100,activate=false}={}){
  this.enabled=!!enabled;this.volume=Number.isFinite(Number(volume))?Math.max(0,Math.min(100,Number(volume)))/100:0;
  if(!this.enabled||this.volume===0)this.stopAll();this.applyVolume();if(this.enabled&&activate)return this.unlock();return this.enabled;
 }
 applyVolume(){if(!this.master||!this.context)return;const parameter=this.master.gain,value=this.enabled&&!this.suspended?this.volume*.82:0;if(parameter.setTargetAtTime)parameter.setTargetAtTime(value,this.context.currentTime,.015);else parameter.value=value;}
 unlock(){
  if(!this.enabled||this.disposed)return Promise.resolve(false);this.suspended=false;
  if(this.context?.state==='closed'){this.unlocking=null;this.context=null;this.master=null;this.limiter=null;this.buffers.clear();this.lastByKind.clear();this.stopAll();}
  if(!this.context){
   try{
    // Construct/resume before yielding: Android needs the actual touch activation.
    this.context=this.contextFactory();this.master=this.context.createGain();this.limiter=this.context.createDynamicsCompressor?.()??null;
    if(this.limiter){for(const [key,value]of Object.entries({threshold:-12,knee:8,ratio:12,attack:.003,release:.12}))this.limiter[key].value=value;this.master.connect(this.limiter);this.limiter.connect(this.context.destination);}else this.master.connect(this.context.destination);this.applyVolume();
   }catch(error){this.context=null;return Promise.reject(error);}
  }
  if(this.context.state==='running'){this.applyVolume();return Promise.resolve(true);}if(this.unlocking)return this.unlocking;
  const context=this.context;let resumed;try{resumed=context.resume();}catch(error){return Promise.reject(error);}
  const pending=Promise.resolve(resumed).then(()=>{this.applyVolume();return !this.disposed&&!this.suspended&&this.enabled&&this.context===context&&context.state==='running';}).finally(()=>{if(this.unlocking===pending)this.unlocking=null;});this.unlocking=pending;return pending;
 }
 toggle(){return this.configure({enabled:!this.enabled,volume:this.volume*100,activate:true});}
 async suspend(){this.suspended=true;this.stopAll();this.applyVolume();if(this.context&&this.context.state!=='closed')await this.context.suspend();}
 resume(){this.suspended=false;return this.enabled?this.unlock():Promise.resolve(false);}
 buffer(name,variation=0){const key=variation?`${name}:${variation}`:name;let buffer=this.buffers.get(key);if(buffer)return buffer;const data=synthesizeCue(name,24000,variation);buffer=this.context.createBuffer(1,data.length,24000);buffer.getChannelData(0).set(data);this.buffers.set(key,buffer);return buffer;}
 stopVoice(voice){if(!this.voices.delete(voice))return;this.active=this.voices.size;try{voice.source.stop();}catch{}voice.source.disconnect();voice.gain.disconnect();voice.pan?.disconnect();}
 stopAll(){for(const timer of this.previewTimers)clearTimeout(timer);this.previewTimers.clear();for(const voice of [...this.voices])this.stopVoice(voice);this.lastByKind.clear();}
 play(event,listener={x:0,z:0}){
  if(!this.enabled||this.volume<=0||this.suspended||this.disposed||!this.context||this.context.state!=='running')return false;
  const cue=audioCueForEvent(event);if(!cue)return false;const spec=AUDIO_CUES[cue.name],ctx=this.context,now=ctx.currentTime;
  if(now-(this.lastByKind.get(cue.name)??-100)<spec.cooldown)return false;
  const at=event.from??event,lx=Number.isFinite(listener?.x)?listener.x:0,lz=Number.isFinite(listener?.z)?listener.z:0,x=Number.isFinite(at.x)?at.x:lx,z=Number.isFinite(at.z)?at.z:lz,distance=cue.local?0:Math.hypot(x-lx,z-lz);
  // Distance is horizontal, independent of camera zoom; keep nearby fire clear.
  if(distance>200)return false;const attenuation=cue.local?1:1/(1+(distance/38)**1.35),weaponCount=[...this.voices].filter(voice=>voice.priority<4).length;
  if(this.voices.size>=this.maxVoices||spec.priority<4&&weaponCount>=this.maxVoices-3){const oldest=[...this.voices].filter(voice=>voice.priority<spec.priority).sort((a,b)=>a.priority-b.priority||a.started-b.started)[0];if(!oldest)return false;this.stopVoice(oldest);}
  // Three noise/mechanical takes, not an ever-growing buffer bank. Commands
  // stay stable; combat attacks vary slightly without changing weapon cadence.
  const serial=this.soundSerial++,variation=cue.local?0:serial%3;
  const source=ctx.createBufferSource(),gain=ctx.createGain(),pan=ctx.createStereoPanner?.()??null;source.buffer=this.buffer(cue.name,variation);if(source.playbackRate&&!cue.local)source.playbackRate.value=1+((serial%5)-2)*.009;source.connect(gain);gain.gain.value=spec.gain*attenuation;
  if(pan){pan.pan.value=cue.local?0:Math.max(-.8,Math.min(.8,(x-lx)/48));gain.connect(pan);pan.connect(this.master);}else gain.connect(this.master);
  const voice={source,gain,pan,priority:spec.priority,started:now};this.voices.add(voice);this.active=this.voices.size;this.lastByKind.set(cue.name,now);source.onended=()=>this.stopVoice(voice);source.start(now);return true;
 }
 async preview(profile='mixed'){
  if(!await this.unlock()||this.volume<=0)return false;this.stopAll();
  const example=AUDIO_PREVIEWS[profile],kind=example?.kind,fx=example?.fx;
  const sequence=kind?[[0,{type:'select',sourceKind:kind}],[330,{type:'move',sourceKind:kind}],[700,{type:['build','repair'].includes(fx)?'repair':'shot',fx,sourceKind:kind}],[2050,{type:'production',sourceKind:kind}]]:
   [[0,{type:'select',sourceKind:'tank'}],[280,{type:'shot',fx:'shell',sourceKind:'tank'}],[1060,{type:'shot',fx:'arc',sourceKind:'artillery'}],[2280,{type:'shot',fx:'missile',sourceKind:'rocket'}],[3090,{type:'shot',fx:'lightning',sourceKind:'tesla'}],[3900,{type:'shot',fx:'flame',sourceKind:'flamer'}],[4730,{type:'production',sourceKind:'engineer'}]];
  for(const [delay,event]of sequence){if(!delay){this.play(event);continue;}const timer=setTimeout(()=>{this.previewTimers.delete(timer);this.play(event);},delay);this.previewTimers.add(timer);}return true;
 }
 get info(){return{enabled:this.enabled,volume:Math.round(this.volume*100),state:this.suspended?'suspended':this.context?.state??'locked',voices:this.voices.size,cachedCues:this.buffers.size};}
 async dispose(){if(this.disposed)return;this.disposed=true;this.enabled=false;this.stopAll();const context=this.context;this.context=null;this.master?.disconnect();this.limiter?.disconnect();this.master=null;this.limiter=null;this.buffers.clear();if(context&&context.state!=='closed')await context.close();}
}
