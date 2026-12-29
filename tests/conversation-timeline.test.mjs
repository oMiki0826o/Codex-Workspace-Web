import {test} from 'node:test';
import assert from 'node:assert/strict';
import {conversationTimeline,jobsWithLiveStatus} from '../src/components/conversationTimeline.ts';
const job=(id,prompt)=>({id,prompt,status:'completed'});
const turn=(id,text)=>[{id:id+'u',role:'user',turnId:id,text},{id:id+'a',role:'assistant',turnId:id,text:'answer'}];
const events=id=>[{type:'turn.started',payload:{turn_id:id}},{type:'item.completed',payload:{item:{type:'agentMessage',text:'answer'}}}];
const ids=entries=>entries.map(e=>e.job?.id??e.items[0].id);
test('first web request stays above later native messages, even with repeated prompts',()=>{
 const items=[...turn('1','same'),...turn('2','same'),...turn('3','later')];
 assert.deepEqual(ids(conversationTimeline(items,[job('web','same')],{web:events('1')})),['web','2u','3u']);
});
test('interleaves web jobs and native turns, keeping pending jobs at the bottom',()=>{
 const items=[...turn('1','a'),...turn('2','b'),...turn('3','c')];
 const jobs=[job('w','a'),job('x','c'),{...job('y','b'),status:'queued'}];
 assert.deepEqual(ids(conversationTimeline(items,jobs,{w:events('1'),x:events('3')})),['w','2u','x','y']);
});
test('legacy messages match a unique prompt and retain replies when web history fails',()=>{
 const items=turn('1','a').map(item=>({...item,turnId:undefined}));
 assert.deepEqual(ids(conversationTimeline(items,[job('w','a')],{w:events('1')})),['w']);
 assert.deepEqual(conversationTimeline(items,[job('w','a')],{}),[{items}]);
 assert.deepEqual(ids(conversationTimeline([], [job('w','a')], {})),['w']);
});
test('different turn IDs never collapse matching text',()=>{
 assert.deepEqual(ids(conversationTimeline(turn('t','a'),[job('w','a')],{w:events('x')})),['tu','w']);
});

test('only a started queued job accepts steering and completed turns stay finished',()=>{
 const jobs=['queued','queued','completed','cancelled'].map((status,i)=>({id:String(i),status}));
 const actual=jobsWithLiveStatus(jobs,{'0':events('a'),'2':events('b'),'3':events('c')});
 assert.deepEqual(actual.map(j=>j.status),['running','queued','completed','cancelled']);
 assert.equal(jobs[0].status,'queued');
});

test('finishing a streamed reply keeps older unmatched failures above it',()=>{
 const failed={...job('bad','retry'),status:'failed'};
 const latest=job('new','question');
 const history={new:events('n')};
 assert.deepEqual(ids(conversationTimeline([], [failed,{...latest,status:'running'}],history)),['bad','new']);
 assert.deepEqual(ids(conversationTimeline(turn('n','question'),[failed,latest],history)),['bad','new']);
 assert.deepEqual(ids(conversationTimeline(turn('n','question'),[failed,latest],{})),['bad','nu']);
});
test('plan the last 30 mixed turns by id before loading job replies',()=>{
 const items=Array.from({length:65},(_,i)=>turn(String(i),'same')).flat();
 const jobs=Array.from({length:33},(_,i)=>({...job('w'+i,'same'),turnId:String(i*2)}));
 const plan=conversationTimeline(items,jobs,{},true).slice(-30);
 assert.equal(plan.length,30);
 assert.equal(plan.filter(entry=>entry.job).length,15);
 const loaded=Object.fromEntries(jobs.slice(-15).map(j=>[j.id,events(j.turnId)]));
 assert.deepEqual(ids(plan),ids(conversationTimeline(items,jobs,loaded).slice(-30)));
 assert.equal(ids(plan)[0],'35u');
 assert.equal(ids(plan).at(-1),'w32');
});
