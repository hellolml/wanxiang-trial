"""Original restrained tactical underscore. No distortion or rock backbeat."""
import json, pathlib, subprocess, wave
import numpy as np
sr=32000; bpm=96; beat=60/bpm; bars=32; n=round(bars*4*beat*sr)
mix=np.zeros((n,2),np.float64); rng=np.random.default_rng(5102027)
def add(x,start,level,pan=0):
    indices=(np.arange(len(x))+round(start*sr))%n
    np.add.at(mix,indices,x[:,None]*np.sqrt([(1-pan)/2,(1+pan)/2])*level)
def tone(midi,duration,kind='strings'):
    t=np.arange(round(duration*sr))/sr; f=440*2**((midi-69)/12)
    if kind=='pulse':
        x=np.sin(2*np.pi*f*t)+.12*np.sin(4*np.pi*f*t)
        env=np.minimum(1,t/.065)*np.exp(-t/.27)*np.minimum(1,(duration-t)/.12)
    else:
        # Soft ensemble harmonics and slow detuning, without hard sawtooth edges.
        x=np.zeros(len(t))
        for k in range(1,7):
            for detune in [-.0018,.0018]:
                x+=.5/k**2.4*np.sin(2*np.pi*f*(1+detune)*k*t+.035*k*np.sin(t*4.2))
        attack,release=(.24,.40) if kind=='short' else (.65,.9)
        env=np.minimum(1,t/attack)*np.minimum(1,(duration-t)/release)
    return x*np.maximum(0,env)
def percussion(kind):
    duration=.75 if kind=='low' else .20
    t=np.arange(round(duration*sr))/sr; noise=rng.normal(0,1,len(t))
    if kind=='low':
        phase=2*np.pi*(47*t+13*.065*(1-np.exp(-t/.065)))
        return (np.sin(phase)*np.exp(-t/.17)+.035*noise*np.exp(-t/.025))*np.minimum(1,t/.008)
    # Quiet brushed military snare, without a ringing metallic shell tone.
    return np.convolve(noise,np.ones(5)/5,mode='same')*np.exp(-t/.039)*np.minimum(1,t/.004)
roots=[38,38,34,36,38,41,36,33]
for bar in range(bars):
    start=bar*4*beat; root=roots[(bar//2)%len(roots)]; phase=bar//8
    if bar%2==0:
        for j,interval in enumerate([0,7,15]):
            add(tone(root+12+interval,8.4*beat),start,.027,(j-1)*.55)
        add(tone(root,8.3*beat),start,.024)
    if bar%2==0 and phase!=2:
        add(tone(root+12,1.3*beat,'pulse'),start,.023)
    if phase in [1,3] and bar%2==0:
        for b,interval in [(0,7),(1.5,10),(3,7)]:
            add(tone(root+24+interval,.95*beat,'short'),start+b*beat,.011,.25)
    if bar%4==2:
        for b,interval in [(0,3),(2,2)]:
            add(tone(root+36+interval,1.8*beat,'short'),start+b*beat,.013,-.25)
    # Space percussion across phrases, not every beat or bar. The latent
    # section is entirely drum-free; no ghost notes, fills or marching rolls.
    if (phase==0 and bar%4==0) or (phase in [1,3] and bar%2==0):
        add(percussion('low'),start,.046)
    if phase in [1,3] and bar%4==3:
        add(percussion('brush'),start+3*beat,.015)
dry=mix.copy()
for delay,gain in [(.13,.12),(.27,.09),(.43,.065),(.61,.04)]:
    mix+=np.roll(dry[:,::-1],round(delay*sr),axis=0)*gain
mix-=mix.mean(axis=0)
# Preserve modest loudness instead of normalizing this sparse score loud.
mix*=min(3.,.35/np.max(np.abs(mix)))
edge=round(.004*sr)
mix[:edge]*=np.linspace(0,1,edge)[:,None]; mix[-edge:]*=np.linspace(1,0,edge)[:,None]
out=pathlib.Path('art/source/music/quiet-front-sparse.wav')
with wave.open(str(out),'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(sr)
    w.writeframes((mix*32767).astype('<i2').tobytes())
subprocess.run(['ffmpeg','-y','-v','error','-i',str(out),'-c:a','aac','-b:a','160k','-movflags','+faststart','web-art-lab/public/audio/quiet-front-sparse.m4a'],check=True)
report={'title':'潜流战线','bpm':bpm,'duration':n/sr,'peak':float(np.max(np.abs(mix))),'rms':float(np.sqrt(np.mean(mix**2))),'style':'Restrained orchestral-style tactical underscore, soft ensemble, low pulse, sparse brushed march. Original offline synthesis; no third-party recordings.','sections':['部署','推进','潜伏','交锋']}
report.update({'revision':'sparse percussion','percussionHits':14,'drumFreeSectionSeconds':[40,60]})
pathlib.Path('art/source/music/quiet-front-sparse.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(report,ensure_ascii=False))
