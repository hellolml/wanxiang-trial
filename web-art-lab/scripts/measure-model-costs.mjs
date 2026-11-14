import {writeFile} from 'node:fs/promises';
import {ENTITIES} from '../src/rts/definitions.js';
import {makeUnitModel} from '../src/units/models.js';
import {makeBuildingModel} from '../src/rts/building-models.js';
const table={};
for(const [id,d]of Object.entries(ENTITIES)){table[id]=[];for(const level of [1,2,3]){const model=d.structure?makeBuildingModel(id,{level}):makeUnitModel(id,{level});let n=0;model.root.traverseVisible(o=>{if(o.isMesh)n+=(o.geometry.index?.count??o.geometry.attributes.position?.count??0)/3;});table[id].push(n);model.dispose();}}
await writeFile(new URL('../src/units/battle-model-costs.js',import.meta.url),'// Measured current detailed geometry. Regenerate: node scripts/measure-model-costs.mjs\nexport const MODEL_TRIANGLES='+JSON.stringify(table)+';\n');console.log('Measured',Object.keys(table).length,'platforms × 3 upgrade states');
