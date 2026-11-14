import test from 'node:test';
import assert from 'node:assert/strict';
import {createCompletionFeedback} from '../src/rts/completion-feedback.js';
const unit=(id,kind='tank',extra={})=>({id,kind,team:0,hp:100,level:1,...extra});
test('actual production, building completion and upgrades notify once, never just on opening a save',()=>{
 const tracker=createCompletionFeedback(),hq=unit(1,'hq'),site=unit(2,'factory',{buildRemaining:3});assert.deepEqual(tracker.sample({time:0,units:[hq,site]},0),[]);const tank=unit(3);assert.deepEqual(tracker.sample({time:1,units:[hq,site,tank]},0),[{type:'production',source:3}]);assert.deepEqual(tracker.sample({time:1,units:[hq,site,tank]},0),[]);site.buildRemaining=0;hq.level=2;assert.deepEqual(tracker.sample({time:2,units:[hq,site,tank]},0),[{type:'upgrade',source:1},{type:'build',source:2}]);assert.deepEqual(tracker.sample({time:500,units:[unit(90)]},0,{baseline:true}),[]);
});
test('enemy units, rewound saves, changed players and resets never create fake completion bursts',()=>{
 const tracker=createCompletionFeedback();tracker.sample({time:10,units:[unit(1)]},0);assert.deepEqual(tracker.sample({time:11,units:[unit(1),unit(2,'tank',{team:1})]},0),[]);assert.deepEqual(tracker.sample({time:0,units:[unit(7)]},0),[]);assert.deepEqual(tracker.sample({time:2,units:[unit(8,'tank',{team:1})]},1),[]);tracker.reset();assert.deepEqual(tracker.sample({time:90,units:[unit(9)]},0),[]);
});
