import test from 'node:test';
import assert from 'node:assert/strict';
import {dismissStructureSelection,contextCommand} from '../src/rts/command-intent.js';
const sim={units:[{id:1,kind:'factory',hp:100,team:0,level:1},{id:2,kind:'tank',hp:100,team:0,level:1},{id:3,kind:'turret',hp:100,team:0,level:1},{id:4,kind:'hq',hp:0,team:0,level:1}]};
test('ordinary ground taps dismiss factory and defence selection without swallowing mobile unit commands',()=>{
 assert.equal(dismissStructureSelection(sim,[1]),true);
 assert.equal(dismissStructureSelection(sim,[3]),true);
 assert.equal(dismissStructureSelection(sim,[1,3]),true);
 assert.equal(dismissStructureSelection(sim,[2]),false);
 assert.equal(dismissStructureSelection(sim,[1,2]),false);
 assert.equal(dismissStructureSelection(sim,[]),false);
 assert.equal(dismissStructureSelection(sim,[4]),false);
});
test('explicit desktop factory commands retain rally behavior; vehicles retain movement',()=>{
 const point={x:10,z:20};
 assert.equal(contextCommand(sim,0,[1],point).kind,'rally');
 assert.equal(contextCommand(sim,0,[2],point).kind,'move');
});
