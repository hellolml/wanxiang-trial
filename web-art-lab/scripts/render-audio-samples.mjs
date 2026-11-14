import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {AUDIO_CUES,synthesizeCue} from '../src/rts/audio-cues.js';
const directory=resolve(process.argv[2]??'../work/android-legion-v029/audio-qa'),rate=24000;await mkdir(directory,{recursive:true});
function wav(pcm){const buffer=Buffer.alloc(44+pcm.length*2);buffer.write('RIFF',0);buffer.writeUInt32LE(buffer.length-8,4);buffer.write('WAVEfmt ',8);buffer.writeUInt32LE(16,16);buffer.writeUInt16LE(1,20);buffer.writeUInt16LE(1,22);buffer.writeUInt32LE(rate,24);buffer.writeUInt32LE(rate*2,28);buffer.writeUInt16LE(2,32);buffer.writeUInt16LE(16,34);buffer.write('data',36);buffer.writeUInt32LE(pcm.length*2,40);for(let i=0;i<pcm.length;i++)buffer.writeInt16LE(Math.round(Math.max(-1,Math.min(1,pcm[i]))*32767),44+i*2);return buffer;}
const report={scope:'Deterministic original PCM render; no physical-speaker listening claim',sampleRate:rate,cues:[]};
for(const [name,spec]of Object.entries(AUDIO_CUES)){const pcm=synthesizeCue(name),file=wav(pcm),peak=Math.max(...pcm.map(Math.abs)),rms=Math.sqrt(pcm.reduce((sum,v)=>sum+v*v,0)/pcm.length);await writeFile(resolve(directory,name+'.wav'),file);report.cues.push({name,duration:spec.duration,rms,peak,bytes:file.length,sha256:createHash('sha256').update(file).digest('hex')});}
const names=['select','move','shell','missile','beam','lightning','flame','explosion','production'],space=.18,length=names.reduce((sum,name)=>sum+Math.ceil((AUDIO_CUES[name].duration+space)*rate),0),demo=new Float32Array(length);let offset=0;
for(const name of names){const pcm=synthesizeCue(name);demo.set(pcm,offset);offset+=Math.ceil((AUDIO_CUES[name].duration+space)*rate);}
await writeFile(resolve(directory,'万象军团-音效试听.wav'),wav(demo));report.demoOrder=names;report.demoSeconds=demo.length/rate;await writeFile(resolve(directory,'report.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({directory,cues:report.cues.length,demoSeconds:report.demoSeconds}));
