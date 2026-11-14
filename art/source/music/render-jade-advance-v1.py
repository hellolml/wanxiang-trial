"""Original 32-bar tactical score. Deterministic offline stereo arrangement."""
import numpy as np, wave, pathlib, subprocess, json
sr=32000;bpm=112;beat=60/bpm;bars=32;n=round(beat*4*bars*sr)
mix=np.zeros((n,2),np.float64);rng=np.random.default_rng(10052026)
def add(x,start,amp=1,pan=0):
 i=round(start*sr);idx=(np.arange(len(x))+i)%n
 gains=np.array([np.sqrt((1-pan)/2),np.sqrt((1+pan)/2)])
 np.add.at(mix,idx,x[:,None]*gains*amp)
def note(midi,dur,kind):
 t=np.arange(round(dur*sr))/sr;f=440*2**((midi-69)/12)
 if kind=='bass':
  x=np.sin(2*np.pi*f*t)*.8+np.sin(2*np.pi*f*2*t)*.23+np.sin(2*np.pi*f*3*t)*.09
  e=np.minimum(1,t/.006)*np.exp(-t/1.2)*np.minimum(1,(dur-t)/.05)
 elif kind=='strings':
  x=sum(np.sin(2*np.pi*f*k*t+np.sin(t*5.1)*.008*k)/k**1.8 for k in range(1,12))
  x+=.24*np.sin(2*np.pi*f*1.003*t)
  e=np.minimum(1,t/.16)*np.minimum(1,(dur-t)/.3)
 else:
  x=sum(np.sin(2*np.pi*f*k*t)/k**1.5 for k in range(1,9))
  e=np.minimum(1,t/.009)*np.exp(-t/.24)*np.minimum(1,(dur-t)/.035)
 return np.tanh(x*1.1)*e
# B minor, G, D, A. Original motif and rhythmic ostinato.
roots=[35,31,38,33];triads=[[59,62,66],[55,59,62],[57,62,66],[57,61,64]]
motif=[71,None,74,73,71,66,69,None,71,74,78,76,74,None,73,69]
for bar in range(bars):
 section=bar//8;ch=(bar//2)%4;at=bar*4*beat;root=roots[ch]
 for k in range(8):
  add(note(root+(12 if k in [3,7] else 0),beat*.43,'bass'),at+k*beat/2,.19)
  if section!=2 or k%2==0:add(note(triads[ch][k%3]+12,beat*.38,'pluck'),at+k*beat/2,.055,-.4 if k%2 else .4)
 for j,m in enumerate(triads[ch]):add(note(m,beat*4.2,'strings'),at,.035 if section==0 else .05,(j-1)*.55)
 if section in [1,3]:
  for k in range(4):
   m=motif[(bar%4)*4+k]
   if m:add(note(m,beat*.7,'pluck'),at+k*beat,.052,.12)
 # Deep kick/taiko and wide gritty snare; no melodic gun-like impacts.
 for b in ([0,2] if section==2 else [0,1.5,2,3.5]):
  t=np.arange(round(.38*sr))/sr;phase=2*np.pi*(45*t+29*.028*(1-np.exp(-t/.028)))
  kick=np.sin(phase)*np.exp(-t/.085)+rng.normal(0,1,len(t))*.07*np.exp(-t/.008)
  add(kick,at+b*beat,.36)
 for b in [1,3]:
  t=np.arange(round(.21*sr))/sr;noise=rng.normal(0,1,len(t));noise=np.convolve(noise,[1,-.7],mode='same')
  snare=noise*np.exp(-t/.045)*.35+np.sin(2*np.pi*175*t)*np.exp(-t/.035)*.14
  add(snare,at+b*beat,.21 if section==2 else .28,-.12)
 for k in range(8 if section!=2 else 4):
  t=np.arange(round(.075*sr))/sr;noise=rng.normal(0,1,len(t));hat=np.diff(noise,prepend=0)*np.exp(-t/.012)
  add(hat,at+k*beat*(.5 if section!=2 else 1),.023,.4)
 if bar%8==7:
  for b in [3,3.5,3.75]:
   t=np.arange(round(.22*sr))/sr;x=np.sin(2*np.pi*(95*t+35*.02*(1-np.exp(-t/.02))))*np.exp(-t/.08)
   add(x,at+b*beat,.15,-.3)
# Circular delays retain tails across loop boundary without a hard cut.
dry=mix.copy()
for delay,gain in [(0.081,.07),(.173,.08),(.291,.05),(.437,.035)]:mix+=np.roll(dry[:,::-1],round(delay*sr),axis=0)*gain
mix=np.tanh(mix*1.12);mix-=mix.mean(axis=0);mix*=.84/np.max(np.abs(mix))
# A tiny endpoint ramp prevents a codec/loop boundary click, not a long fade-out.
edge=round(.002*sr);mix[:edge]*=np.arange(edge)[:,None]/edge;mix[-edge:]*=np.arange(edge-1,-1,-1)[:,None]/edge
out=pathlib.Path('art/source/music/jade-advance.wav')
with wave.open(str(out),'wb') as w:w.setnchannels(2);w.setsampwidth(2);w.setframerate(sr);w.writeframes((mix*32767).astype('<i2').tobytes())
subprocess.run(['ffmpeg','-y','-v','error','-i',str(out),'-c:a','aac','-b:a','128k','-movflags','+faststart','web-art-lab/public/audio/jade-advance.m4a'],check=True)
pathlib.Path('art/source/music/jade-advance.json').write_text(json.dumps({'title':'青玉·推进','bpm':bpm,'bars':bars,'duration':n/sr,'sampleRate':sr,'channels':2,'peak':float(np.max(np.abs(mix))),'rms':float(np.sqrt(np.mean(mix**2))),'seed':10052026,'copyright':'Original composition and synthesis for Wanxiang Trial; no third-party music or samples.'},ensure_ascii=False,indent=2)+'\n')
print('Rendered',n/sr,'seconds; stereo peak',np.max(np.abs(mix)))
