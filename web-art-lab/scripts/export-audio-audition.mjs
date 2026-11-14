import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {AUDIO_CUES,synthesizeCue} from '../src/rts/audio-cues.js';

// Render the same source and gain staging used in battle, without concurrent
// voices, distance attenuation, panning or compressor reduction.
const sampleRate=24000,masterGain=.82,volume=.7,variation=0;
const directory=process.argv[2]?resolve(process.argv[2]):fileURLToPath(new URL('../../docs/audio-revision1/',import.meta.url));
const order=[
 ['侦察车机枪','light-machinegun'],
 ['坦克主炮','tank-cannon'],
 ['穿甲炮','armour-piercing'],
 ['自行重炮','howitzer'],
 ['防空导弹','aa-missile'],
 ['火箭齐射','rocket-salvo'],
 ['激光','laser-heavy'],
 ['电弧','tesla-discharge'],
 ['喷火','flame-jet'],
 ['重型双炮','heavy-cannon'],
 ['攻城炮','siege-cannon'],
 ['装甲命中','impact-armour'],
 ['单位爆炸','explosion'],
 ['施工','build-weld'],
 ['维修','repair-weld']
];
const leadingFrames=Math.round(.25*sampleRate),gapFrames=Math.round(.5*sampleRate),trailingFrames=Math.round(.4*sampleRate);
const clips=order.map(([label,name])=>{
 const spec=AUDIO_CUES[name];assert.ok(spec,`Missing audition cue: ${name}`);
 const raw=synthesizeCue(name,sampleRate,variation),gain=spec.gain*masterGain*volume;
 const pcm=Float32Array.from(raw,value=>value*gain);
 return{label,name,spec,gain,pcm};
});
const frameCount=leadingFrames+clips.reduce((sum,clip)=>sum+clip.pcm.length,0)+gapFrames*(clips.length-1)+trailingFrames;
const pcm=new Float32Array(frameCount),segments=[];let offset=leadingFrames;
for(const clip of clips){
 pcm.set(clip.pcm,offset);
 segments.push({label:clip.label,cue:clip.name,variation,startFrame:offset,endFrame:offset+clip.pcm.length,startSeconds:offset/sampleRate,endSeconds:(offset+clip.pcm.length)/sampleRate,durationSeconds:clip.pcm.length/sampleRate,cueGain:clip.spec.gain,appliedGain:clip.gain});
 offset+=clip.pcm.length+gapFrames;
}
const wav=Buffer.alloc(44+pcm.length*2);
wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVE',8);
wav.write('fmt ',12);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);
wav.writeUInt16LE(1,22);wav.writeUInt32LE(sampleRate,24);wav.writeUInt32LE(sampleRate*2,28);
wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(pcm.length*2,40);
let peak=0,squareSum=0;
for(let i=0;i<pcm.length;i++){
 assert.ok(Number.isFinite(pcm[i]),`Non-finite sample ${i}`);
 assert.ok(Math.abs(pcm[i])<=1,`Clipping sample ${i}`);
 const value=Math.round(pcm[i]*32767);wav.writeInt16LE(value,44+i*2);
 peak=Math.max(peak,Math.abs(value)/32767);squareSum+=(value/32767)**2;
}
await mkdir(directory,{recursive:true});
const wavPath=resolve(directory,'comparison.wav');await writeFile(wavPath,wav);
// Verify the persisted PCM header, frame count and silence between each cue.
const saved=await readFile(wavPath);
assert.equal(saved.toString('ascii',0,4),'RIFF');assert.equal(saved.toString('ascii',8,12),'WAVE');
assert.equal(saved.readUInt32LE(4),saved.length-8);assert.equal(saved.toString('ascii',12,16),'fmt ');
assert.equal(saved.readUInt16LE(20),1);assert.equal(saved.readUInt16LE(22),1);
assert.equal(saved.readUInt32LE(24),sampleRate);assert.equal(saved.readUInt32LE(28),sampleRate*2);
assert.equal(saved.readUInt16LE(32),2);assert.equal(saved.readUInt16LE(34),16);
assert.equal(saved.toString('ascii',36,40),'data');assert.equal(saved.readUInt32LE(40),frameCount*2);
assert.equal(saved.length,44+frameCount*2);
for(let index=1;index<segments.length;index++){
 const previous=segments[index-1],next=segments[index];
 assert.equal(next.startFrame-previous.endFrame,gapFrames);
 for(let frame=previous.endFrame;frame<next.startFrame;frame++)assert.equal(saved.readInt16LE(44+frame*2),0);
}
assert.ok(peak>0&&peak<1);
const report={
 scope:'CC0 recorded reports plus game procedural effects; exported at 70% volume and master gain 0.82. No distance attenuation, overlapping voices or physical-speaker listening claim.',
 source:'web-art-lab/src/rts/audio-cues.js',format:'PCM signed 16-bit little-endian mono WAV',sampleRate,channels:1,bitsPerSample:16,volume,masterGain,
 leadingSilenceSeconds:leadingFrames/sampleRate,gapSeconds:gapFrames/sampleRate,trailingSilenceSeconds:trailingFrames/sampleRate,
 frames:frameCount,durationSeconds:frameCount/sampleRate,bytes:saved.length,peak,rms:Math.sqrt(squareSum/frameCount),
 sha256:createHash('sha256').update(saved).digest('hex'),segments
};
await writeFile(resolve(directory,'comparison.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({directory,durationSeconds:report.durationSeconds,bytes:report.bytes,peak:report.peak,order:segments.map(({label,cue,startSeconds})=>({label,cue,startSeconds}))},null,2));
