// Authored identities. Event FX remains authoritative: secondary weapons on a
// multi-mount unit must never inherit the main gun's sound just from its chassis.
const families={
 tracked:['tank','heavy_tank','destroyer','laser','shield_tank','transport','base_vehicle'],
 light:['scout','hover','antiair','flamer','cryo','jammer','command'],
 artillery:['artillery','rocket'],
 jet:['interceptor','heavy_interceptor','bomber','emp_bomber','recon_drone','air_transport'],
 rotor:['gunship','light_gunship','beam_gunship'],
 mech:['tesla','bastion','assault_mech','flame_mech','aa_mech','plasma_mech','siege_mech','interceptor_mech','minigun_mech','mobile_fortress'],
 naval:['patrol','missile_ship','frigate','battleship','repair_ship','amphibious_builder','landing_craft','sonar_boat','carrier'],
 submarine:['submarine'],engineer:['builder','engineer','repair_mech'],miner:['miner','heavy_miner'],
 structure:['hq','extractor','factory','airfield','mechworks','shipyard','lab','repair_bay','experimental','turret','aa_tower','artillery_tower','forward_command','fabricator','radar','flame_tower','tesla_tower','laser_interceptor','shield_generator','strategic_missile','strategic_interceptor']
};
export const UNIT_AUDIO_FAMILIES=Object.freeze(Object.fromEntries(Object.entries(families).flatMap(([family,ids])=>ids.map(id=>[id,family]))));
export const AUDIO_FAMILIES=Object.freeze(Object.keys(families));
export const AUDIO_PREVIEWS=Object.freeze({
 mixed:{label:'混合试听'},tank:{label:'坦克主炮',kind:'tank',fx:'shell'},artillery:{label:'自行重炮',kind:'artillery',fx:'arc'},
 antiair:{label:'防空导弹',kind:'antiair',fx:'missile'},rocket:{label:'火箭齐射',kind:'rocket',fx:'missile'},tesla:{label:'电弧机甲',kind:'tesla',fx:'lightning'},
 flamer:{label:'喷火车',kind:'flamer',fx:'flame'},laser:{label:'激光坦克',kind:'laser',fx:'beam'},scout:{label:'侦察车机枪',kind:'scout',fx:'bullet'},
 minigun:{label:'转管机炮',kind:'minigun_mech',fx:'bullet'},builder:{label:'工程施工',kind:'builder',fx:'build'},engineer:{label:'战地维修',kind:'engineer',fx:'repair'}
});
export function unitAudioFamily(kind){return UNIT_AUDIO_FAMILIES[kind]??null;}
export function weaponCueForEvent({fx,sourceKind:kind,strategicCounter}={}){
 if(!kind&&!strategicCounter)return null;
 switch(fx){
  case 'bullet':return kind==='minigun_mech'?'minigun':kind==='light_gunship'?'rotor-gun':['scout','command'].includes(kind)?'light-machinegun':'autocannon';
  case 'shell':return kind==='destroyer'?'armour-piercing':'tank-cannon';
  case 'dual':return 'heavy-cannon';
  case 'arc':return kind==='battleship'?'naval-cannon':kind==='siege_mech'?'siege-cannon':'howitzer';
  case 'missile':return kind==='strategic_missile'?'strategic-launch':strategicCounter||['antiair','aa_mech','aa_tower','strategic_interceptor'].includes(kind)?'aa-missile':kind==='rocket'?'rocket-salvo':['missile_ship','frigate'].includes(kind)?'naval-missile':'missile';
  case 'beam':return kind==='beam_gunship'?'laser-air':'laser-heavy';
  case 'lightning':return 'tesla-discharge';
  case 'flame':return kind==='flame_mech'?'flame-heavy':'flame-jet';
  case 'pulse':return ['interceptor','heavy_interceptor','gunship'].includes(kind)?'pulse-air':'pulse-ground';
  case 'plasma':return 'plasma-heavy';
  case 'cryo':return 'cryo-jet';
  case 'emp':return 'emp-burst';
  case 'torpedo':return 'torpedo-launch';
  case 'bomb':return 'bomb-release';
  default:return null;
 }
}
/** Enrich accepted presentation events only; never changes authoritative state. */
export function audioEventContext(event,units){
 const find=id=>units instanceof Map?units.get(id):units?.find(u=>u.id===id),source=find(event.source),target=find(event.target);
 return{...event,sourceKind:event.sourceKind??source?.kind,sourceLevel:event.sourceLevel??source?.level,targetArmor:event.targetArmor??(target?.kind==='submarine'?'submerged':UNIT_AUDIO_FAMILIES[target?.kind]==='structure'?'structure':undefined)};
}
