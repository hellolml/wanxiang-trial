"""Original industrial military score: pedal riffs, march drums and tension."""
import numpy as np, wave, pathlib, subprocess, json
sr=32000;bpm=128;beat=60/bpm;bars=48;n=round(beat*4*bars*sr)
mix=np.zeros((n,2),np.float64);rng=np.random.default_rng(5102026)
def add(x,start,amp=1,pan=0):
 idx=(np.arange(len(x))+round(start*sr))%n
 np.add.at(mix,idx,x[:,None]*np.array([np.sqrt((1-pan)/2),np.sqrt((1+pan)/2)])*amp)
def voice(midi,dur,kind,detune=0):
 t=np.arange(round(dur*sr))/sr;f=440*2**((midi-69+detune)/12)
 edge=np.minimum(1,(dur-t)/.018)
 if kind=='guitar':
  # Palm-muted power chord through saturating amp and band-limited cabinet.
  x=np.zeros(len(t))
  for ratio,level in [(1,1),(1.4983,.65),(2,.35)]:
   x+=sum(np.sin(2*np.pi*f*ratio*k*t)/k**1.1 for k in range(1,12))*level
  x=np.tanh(x*3.2);x=np.convolve(x,np.ones(7)/7,mode='same')
  e=np.minimum(1,t/.003)*np.exp(-t/.12)*edge
  return x*e
 if kind=='bass':
  x=np.sin(2*np.pi*f*t)+.35*np.sin(2*np.pi*f*2*t)+.15*np.sin(2*np.pi*f*3*t)
  return np.tanh(x*1.5)*np.minimum(1,t/.004)*edge*np.exp(-t/.3)
 if kind=='brass':
  x=sum(np.sin(2*np.pi*f*k*t)/k**1.2 for k in range(1,9))
  return np.tanh(x)*np.minimum(1,t/.04)*np.minimum(1,(dur-t)/.1)*np.exp(-t/.65)
 # Dark detuned string clusters. No cheerful arpeggio or major progression.
 x=sum(np.sin(2*np.pi*f*k*t+np.sin(t*4.5)*k*.02)/k**2 for k in range(1,10))
 x+=.45*np.sin(2*np.pi*f*1.002*t)
 return x*np.minimum(1,t/.20)*np.minimum(1,(dur-t)/.35)
def drum(kind,dur=.4):
 t=np.arange(round(dur*sr))/sr;noise=rng.normal(0,1,len(t))
 if kind=='kick':return (np.sin(2*np.pi*(48*t+42*.019*(1-np.exp(-t/.019))))*np.exp(-t/.11)+noise*.08*np.exp(-t/.009))
 if kind=='snare':return (np.convolve(noise,[.4,-.18],mode='same')*np.exp(-t/.065)+np.sin(2*np.pi*180*t)*.18*np.exp(-t/.045))
 if kind=='tom':return np.sin(2*np.pi*(91*t+37*.025*(1-np.exp(-t/.025))))*np.exp(-t/.14)+noise*.05*np.exp(-t/.03)
 if kind=='hat':return np.diff(noise,prepend=0)*np.exp(-t/.013)
 return np.convolve(noise,[.6,-.35],mode='same')*np.minimum(1,t/.003)*np.exp(-t/.38)
# Original rhythm: short chugs, gaps, then syncopated push. Not a game theme quote.
patterns=[[(0,0),(0.5,0),(1.25,0),(1.75,3),(2,0),(2.5,0),(3.25,1),(3.5,0)],[(0,0),(.75,0),(1,0),(1.5,7),(2,0),(2.75,0),(3,3),(3.5,1)]]
roots=[40,40,38,41,40,43,38,40]
for bar in range(bars):
 at=bar*4*beat;root=roots[(bar//2)%len(roots)]
 phase='entry' if bar<8 else 'push' if bar<24 else 'pressure' if bar<32 else 'assault'
 pattern=patterns[bar%2]
 strength={'entry':.72,'push':1.,'pressure':.4,'assault':1.1}[phase]
 for b,interval in pattern:
  midi=root+interval;dur=beat*(.36 if b%1 else .55)
  add(voice(midi,dur,'bass'),at+b*beat,.20)
  add(voice(midi+12,dur,'guitar',-.04),at+b*beat,.14*strength,-.70)
  add(voice(midi+12,dur,'guitar',.04),at+b*beat+.009,.14*strength,.70)
 # Sustained pedal/minor-second colour gives anticipation between drum hits.
 for j,m in enumerate([root+12,root+19,root+25]):
  add(voice(m,beat*4.25,'pad'),at,.023 if phase!='pressure' else .042,(j-1)*.5)
 if phase in ['push','assault'] and bar%2==0:
  for b,iv in [(0,0),(1.5,3),(3,1)]:
   add(voice(root+24+iv,beat*.65,'brass'),at+b*beat,.07)
 if phase=='pressure':
  for b in [0,1,2,3]:add(voice(root+24+(1 if b==3 else 0),beat*.24,'brass'),at+b*beat,.035,.2)
 kicks=[0,2] if phase=='pressure' else [0,.75,2,2.5,3.5]
 for b in kicks:add(drum('kick'),at+b*beat,.33)
 for b in [1,3]:add(drum('snare'),at+b*beat,.39)
 # Ghost notes / rolls make a marching texture rather than a dance beat.
 for b in ([.75,1.75,2.75,3.75] if phase!='pressure' else [3.5,3.75]):add(drum('snare',.14),at+b*beat,.065,-.2)
 for k in range(8):add(drum('hat',.07),at+k*beat/2,.023 if phase!='assault' else .032,.4)
 if bar%4==0:add(drum('crash',1.2),at,.09,-.3)
 if bar%4==3:
  for k,b in enumerate([3,3.25,3.5,3.75]):add(drum('tom',.28),at+b*beat,.14+k*.025,-.45+k*.3)
# Transition risers are filtered noise, not alarm voices or gun sound effects.
for bar in [7,23,31,47]:
 dur=beat*2;t=np.arange(round(dur*sr))/sr;x=rng.normal(0,1,len(t))
 x=np.convolve(x,np.ones(13)/13,mode='same')*(t/dur)**2*np.minimum(1,(dur-t)/.025)
 add(x,bar*4*beat+2*beat,.07)
dry=mix.copy()
for delay,gain in [(.079,.045),(.151,.04),(.247,.025)]:mix+=np.roll(dry[:,::-1],round(delay*sr),axis=0)*gain
mix=np.tanh(mix*1.25);mix-=mix.mean(axis=0);mix*=.84/np.max(np.abs(mix))
edge=round(.002*sr);mix[:edge]*=np.arange(edge)[:,None]/edge;mix[-edge:]*=np.arange(edge-1,-1,-1)[:,None]/edge
out=pathlib.Path('art/source/music/steel-front.wav')
with wave.open(str(out),'wb') as w:w.setnchannels(2);w.setsampwidth(2);w.setframerate(sr);w.writeframes((mix*32767).astype('<i2').tobytes())
subprocess.run(['ffmpeg','-y','-v','error','-i',str(out),'-c:a','aac','-b:a','160k','-movflags','+faststart','web-art-lab/public/audio/steel-front.m4a'],check=True)
report={'title':'钢铁战线','bpm':bpm,'bars':bars,'duration':n/sr,'sampleRate':sr,'channels':2,'peak':float(np.max(np.abs(mix))),'rms':float(np.sqrt(np.mean(mix**2))),'sections':[{'name':'部署','start':0},{'name':'推进','start':8*4*beat},{'name':'压迫','start':24*4*beat},{'name':'强攻','start':32*4*beat}],'copyright':'Original composition and offline synthesis; no third-party music, riffs, samples or game recordings.'}
pathlib.Path('art/source/music/steel-front.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(report,ensure_ascii=False))
