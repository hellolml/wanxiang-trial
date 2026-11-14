"""Bake licensed source excerpts to portable PCM; run from repository root."""
import pathlib, subprocess, array, base64, json, hashlib
root=pathlib.Path('art/source/audio-rebuild-2026-10-05')
clips={'rifle':('ppsh_P_22P.ogg',.32),'shotA':('shot_01.ogg',.44),'shotB':('shot_02.ogg',.34),'shotC':('shot_03.ogg',.25),'cannonA':('cannon_01.ogg',1.12),'cannonB':('cannon_02.ogg',1.65),'cannonC':('cannon_03.ogg',.80),'blast':('fw_01.ogg',1.1)}
encoded={};report={}
for name,(file,duration) in clips.items():
 raw=subprocess.check_output(['ffmpeg','-v','error','-i',str(root/file),'-ac','1','-ar','24000','-f','f32le','-'])
 data=array.array('f',raw);peak=max(abs(v) for v in data)
 start=max(0,next(i for i,v in enumerate(data) if abs(v)>peak*.12)-24)
 data=data[start:start+round(duration*24000)]
 # Remove DC/low environmental rumble, short click-safe boundaries.
 prev=state=0.;values=[]
 for i,x in enumerate(data):
  state=x-prev+.99478*state;prev=x
  values.append(state*min(1,i/12,(len(data)-1-i)/240))
 peak=max(abs(v) for v in values)
 pcm=array.array('h',(round(v/peak*.87*32767) for v in values))
 if __import__('sys').byteorder!='little':pcm.byteswap()
 encoded[name]=base64.b64encode(pcm.tobytes()).decode()
 report[name]={'file':file,'start':start/24000,'duration':len(data)/24000,'sourceSha256':hashlib.sha256((root/file).read_bytes()).hexdigest()}
pathlib.Path('web-art-lab/src/rts/recorded-audio-data.js').write_text('// Generated CC0 excerpts. See art/source/audio-rebuild-2026-10-05/PROVENANCE.md.\nexport const RECORDED_PCM='+json.dumps(encoded,separators=(',',':'))+';\n')
(root/'excerpts.json').write_text(json.dumps(report,indent=2)+'\n')
print('Baked',len(encoded),'clips',sum(len(v) for v in encoded.values()),'base64 bytes')
