// Cue timing/gain metadata plus original radio/tool textures.
// Ballistic reports live in recorded-weapons.js; no samples from other games.
const tau=Math.PI*2,sine=(f,t)=>Math.sin(tau*f*t);
const gate=(t,start,d)=>{const v=t-start;return v<0||v>=d?0:Math.min(1,v/.004)*(1-v/d)**1.7;};
export const WEAPON_SOUND_SPECS=Object.freeze({
 'light-machinegun':[.18,.62,1,.06],autocannon:[.27,.72,1,.065],minigun:[.12,.50,1,.055],'rotor-gun':[.22,.59,1,.065],
 'tank-cannon':[.85,.9,1,.075],'heavy-cannon':[1.1,.96,1,.075],'armour-piercing':[.52,.89,1,.075],howitzer:[1.35,.95,1,.1],'siege-cannon':[1.7,1,1,.1],'naval-cannon':[1.6,.98,1,.1],
 'rocket-salvo':[.58,.77,1,.085],'aa-missile':[.47,.75,1,.075],'naval-missile':[.81,.8,1,.085],'strategic-launch':[1.45,.92,3,.22],
 'laser-heavy':[.65,.76,1,.08],'laser-air':[.31,.65,1,.07],'tesla-discharge':[.61,.83,1,.09],
 'flame-jet':[.63,.7,1,.15],'flame-heavy':[.83,.77,1,.17],'pulse-air':[.25,.65,1,.07],'pulse-ground':[.4,.75,1,.07],
 'plasma-heavy':[.62,.8,1,.085],'cryo-jet':[.51,.63,1,.14],'emp-burst':[.75,.78,1,.14],'torpedo-launch':[.74,.7,1,.12],'bomb-release':[.46,.57,1,.16],
 'impact-armour':[.38,.72,2,.075],'impact-stone':[.53,.8,2,.09],
 'repair-weld':[.38,.38,0,.32],'repair-tools':[.42,.4,0,.36],'build-weld':[.48,.42,0,.4],'reclaim-grind':[.6,.43,0,.45],queue:[.16,.51,4,.12]
});
export function commandTimbre(family,action,t,d,{low,bass,high,noise}){
 if(!family)return 0;
 const end=action==='production'?.30:.10;
 const env=gate(t,0,end);
 const squelch=(noise*.16+low*.32)*env;
 const confirm=action==='production'?sine(730,t)*gate(t,.13,.08)*.09:0;
 return squelch+confirm+bass*.35*env;

}
export function weaponTimbre(name,t,d,{low,bass,high,noise}){
 const env=gate(t,0,d-.015);
 switch(name){
  case 'repair-weld':case 'build-weld':return (high*.14+noise*.22)*(.2+.8*Math.max(0,sine(61,t))**3)*env;
  case 'repair-tools':return (low*.6+noise*.12)*env;
  case 'reclaim-grind':return (low*.9+bass*2+noise*.17)*env;
  case 'queue':return noise*.18*gate(t,0,.06)+sine(820,t)*gate(t,.035,.065)*.10;
  default:return null;
 }
}
