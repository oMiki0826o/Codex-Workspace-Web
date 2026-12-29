import {test} from 'node:test';
import assert from 'node:assert/strict';
import {appendEvents,eventState,receiveBatch} from '../src/components/streamEvents.ts';
const part=(id,itemId='a',type='item.delta')=>({jobId:'job',id,type,payload:{itemId,turnId:'turn',delta:String(id)+'文'}});
test('long streaming history merges across pages without losing cursor or replaying text',()=>{
 const rows=Array.from({length:5982},(_,i)=>part(i+1));
 let history=[];
 for(let i=0;i<rows.length;i+=1000)history=appendEvents(history,appendEvents([],rows.slice(i,i+1000)));
 assert.equal(history.length,1);
 assert.equal(history[0].payload.delta,rows.map(row=>row.payload.delta).join(''));
 assert.equal(history[0].id,5982);
 assert.equal(appendEvents(history,rows),history);
 assert.equal(rows[0].payload.delta,'1文');
});
test('approval, tool, turn and message boundaries survive compaction',()=>{
 const rows=[part(1),part(2,'b'),part(3,'b','approval.request'),part(4,'b'),part(5,'b','item.output'),part(6,'b','item.output'),part(7,'b','item.completed'),part(8,'b','webui.finished')];
 const result=appendEvents([],rows);
 assert.deepEqual(result.map(e=>e.id),[1,2,3,4,6,7,8]);
 assert.equal(result[4].payload.delta,'5文6文');
 const next=part(9);next.payload.turnId='new';
 assert.equal(appendEvents([part(8)],[next]).length,2);
});
test('text updates reuse timeline metadata while starts and replies update it',()=>{
 const start={...part(1),type:'turn.started',payload:{turn_id:'a'}};
 const initial=eventState({job:[start]});
 const writing=receiveBatch(initial,'job',[part(2),part(3)]);
 assert.equal(writing.layout,initial.layout);
 assert.equal(receiveBatch(writing,'job',[part(3)]),writing);
 const reply={...part(4),type:'item.completed',payload:{item:{type:'agentMessage',text:'回答'}}};
 const done=receiveBatch(writing,'job',[reply]);
 assert.deepEqual(done.layout.job,[start,reply]);
 assert.deepEqual(done,eventState(done.events));
 assert.deepEqual(receiveBatch(eventState(),'job',[start]),initial);
});
