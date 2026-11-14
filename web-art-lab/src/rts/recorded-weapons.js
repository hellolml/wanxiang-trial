import {RECORDED_PCM} from './recorded-audio-data.js';
const decoded=new Map();
function clip(name){
 if(decoded.has(name))return decoded.get(name);
 const bytes=atob(RECORDED_PCM[name]),data=new Float32Array(bytes.length/2);
 for(let i=0;i<data.length;i++){let v=bytes.charCodeAt(i*2)|(bytes.charCodeAt(i*2+1)<<8);if(v>32767)v-=65536;data[i]=v/32768;}
 decoded.set(name,data);return data;
}
function sample(name,t,rate=1){const a=clip(name),p=t*24000*rate,i=Math.floor(p);if(i<0||i>=a.length-1)return 0;return a[i]+(a[i+1]-a[i])*(p-i);}
const guns={
 'light-machinegun':['rifle',1.12,.025],minigun:['rifle',1.35,.018],'rotor-gun':['shotB',1.15,.04],autocannon:['shotA',.81,.08],
 'tank-cannon':['cannonC',1.03,.13],'heavy-cannon':['cannonA',.92,.20],'armour-piercing':['shotA',.72,.1],
 howitzer:['cannonA',.87,.24],'siege-cannon':['cannonB',.86,.30],'naval-cannon':['cannonB',.95,.26],
 bullet:['rifle',1.12,.025],shell:['cannonC',1.03,.13],arc:['cannonA',.87,.24],dual:['cannonA',.92,.20]
};
/** Recorded pressure reports, not resonant pitched metal. Different source,
 * EQ/noise body and reflection timing distinguish calibre and role. */
export function recordedWeaponTimbre(name,t,d,{noise,low,bass,high},variation=0){
 const gun=guns[name];
 if(gun){
  const [source,rate,body]=gun,r=rate*(1+(variation-1)*.018);
  const dry=sample(source,t,r);
  const reflection=sample(source,t-.073-variation*.009,r)*.14*Math.exp(-3*t)+sample(source,t-.139,r)*.07*Math.exp(-5*t);
  return dry+reflection+(low*.7+bass*2.4)*body*Math.exp(-t/(body+.016));
 }
 if(['explosion','impact-stone','impact','impact-armour'].includes(name)){
  const big=name==='explosion',source=big?'blast':name==='impact-stone'?'cannonC':['shotB','shotC'][variation%2];
  const rate=big?.84:name==='impact-armour'?1.35:1.1;
  return sample(source,t,rate)*.85+(low*.8+bass*3)*Math.exp(-t/(big?.28:.075))*.3+noise*.10*Math.exp(-t/(big?.2:.07));
 }
 const rocket={'rocket-salvo':.42,'aa-missile':.32,'naval-missile':.69,'strategic-launch':1.3,missile:.43,'torpedo-launch':.58,torpedo:.35};
 if(Object.hasOwn(rocket,name)){
  const span=rocket[name],u=t/span,env=u<1?Math.min(1,t/.012)*(1-u)**.8:0;
  return sample('shotC',t,1.2)*.36+(low*2.2+noise*.18+bass*3.5)*env*(.8+.2*Math.sin(t*93));
 }
 if(['flame-jet','flame-heavy','flame','cryo-jet','cryo'].includes(name)){
  const cold=name.startsWith('cryo'),heavy=name==='flame-heavy';
  const env=Math.min(1,t/.12)*Math.max(0,1-t/d)**.45;
  return (cold?noise*.4+high*.11:low*2.3+bass*(heavy?4:2.7)+noise*.14)*env*(.85+.15*Math.sin(t*117))+sample('shotC',t,1.6)*.025;
 }
 if(['laser-heavy','laser-air','beam','tesla-discharge','lightning','pulse-air','pulse-ground','pulse','plasma-heavy','plasma','emp-burst','emp','impact-energy','impact-flame'].includes(name)){
  const electric=['tesla-discharge','lightning'].includes(name),plasma=name.includes('plasma'),emp=name.includes('emp');
  const tail=Math.exp(-t/(plasma?.15:emp?.20:.055));
  const crack=(noise*.65+high*.12)*Math.exp(-t/.008);
  // Irregular electrical bursts and turbulent body, no long musical chord.
  const sparks=electric?(noise*.52+high*.18)*Math.max(0,Math.sin(t*211+Math.sin(t*97)*3))**7*Math.exp(-t/.15):0;
  return crack+sparks+(low*(plasma?1.7:.9)+bass*(emp?3:1.4))*tail+Math.sin(2*Math.PI*(1700*t-1100*t*t/d))*.13*tail;
 }
 if(name==='bomb-release')return sample('shotC',t,1.6)*.16+low*.3*Math.exp(-t/.08);
 return null;
}
