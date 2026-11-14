import {BUILDINGS,BUILDING_BY_ID,statsFor,canProduce,RESEARCH,MODULES} from './definitions.js';
import {UNITS,CATEGORIES} from '../units/catalog.js';
export const ARSENAL_GROUPS={all:'全部设施',command:'指挥 / 经济',production:'生产 / 整备',defense:'固定防御',technology:'侦察 / 科技'};
export function buildingGroup(id){if(['hq','extractor','fabricator','forward_command'].includes(id))return'command';if(['factory','airfield','mechworks','shipyard','repair_bay','experimental'].includes(id))return'production';if(['lab','radar'].includes(id))return'technology';return'defense';}
export function buildingDossier(id,level=1){
 const base=BUILDING_BY_ID[id];if(!base)throw new Error('未知设施');const current=Math.max(1,Math.min(3,Math.floor(Number(level)||1))),stats=statsFor({kind:id,level:current});
 const production=UNITS.filter(unit=>canProduce(stats,unit)).map(unit=>({id:unit.id,name:unit.name,category:CATEGORIES[unit.category],tier:unit.tier,available:unit.tier<=(stats.productionTier??current),experimental:!!unit.requiresExperimental}));
 return {base,stats,level:current,group:buildingGroup(id),requirements:[...(base.requiresHQ?[`总部 T${base.requiresHQ}`]:[]),...(base.requiresLab?[`研究院 T${base.requiresLab}`]:[]),...(base.shore?['海岸建造']:[]),...(id==='extractor'?['未占领油井']:[])],production,levels:[1,2,3].map(tier=>{const d=statsFor({kind:id,level:tier});return{tier,hp:d.hp,income:d.income?.[tier-1]??0,damage:d.damage,range:d.range,cost:tier===1?base.cost:base.upgradeCost?.[tier-2],time:tier===1?base.buildTime:base.upgradeTime?.[tier-2],requirement:tier===1?'':id==='hq'?(tier===3?'研究院 T2':''):id==='extractor'?(tier===3?'总部 T2':''):`总部 T${tier}`};}),research:Object.values(RESEARCH).map(research=>({...research,available:current>=research.requiresLab,modules:MODULES.filter(module=>module.requiresResearch===research.id)}))};
}
export {BUILDINGS};
