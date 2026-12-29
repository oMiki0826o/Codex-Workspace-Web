import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStore } from '../src/lib/store.mjs';

test('persists projects, thread, job, and incremental events across store instances',()=>{
 const root=mkdtempSync(join(tmpdir(),'codex-db-'));
 try {
  const filename=join(root,'state.db');
  const db=createStore(filename);
  const project=db.addProject('Sample','/path/sample');
  const thread=db.addThread(project.id);
  const job=db.addJob(thread.id,'請檢查專案','request-a');
  db.event(job.id,'thread.started',{type:'thread.started',thread_id:'session-01'});
  db.setCodexThread(thread.id,'session-01','qwen');
  assert.equal(db.getThread(thread.id).codexThreadId,'session-01');
  assert.equal(db.getThread(thread.id).modelRoute,'qwen');
  assert.equal(db.getEvents(job.id,0).length,1);
  assert.equal(db.addJob(thread.id,'請檢查專案','request-a').id,job.id);
  db.finishJob(job.id,'completed',0);
  db.close();
  const reopened=createStore(filename);
  assert.equal(reopened.getEvents(job.id,0).length,1);
  assert.equal(reopened.getThread(thread.id).jobs[0].status,'completed');
  reopened.close();
 } finally{rmSync(root,{recursive:true,force:true});}
});
test('stale running jobs become interrupted on startup',()=>{
 const root=mkdtempSync(join(tmpdir(),'codex-db-'));
 try {let db=createStore(join(root,'state.db'));let p=db.addProject('A','/sample');let t=db.addThread(p.id);let j=db.addJob(t.id,'prompt','key');db.setJobRunning(j.id,10);db.close();db=createStore(join(root,'state.db'));assert.equal(db.getJob(j.id).status,'interrupted');db.close();}
 finally{rmSync(root,{recursive:true,force:true});}
});

test('cursor history reads accept an extra row to detect more results',()=>{
 const root=mkdtempSync(join(tmpdir(),'codex-db-page-'));
 try{
  const store=createStore(join(root,'state.db'));
  const p=store.addProject('Sample','/example');
  const t=store.addThread(p.id);
  const job=store.addJob(t.id,'page','page-key');
  for(let i=0;i<5;i++)store.event(job.id,'part',{i});
  assert.equal(store.getEvents(job.id,0,3).length,3);
  assert.deepEqual(store.getEvents(job.id,3,3).map(e=>e.payload.i),[3,4]);
  store.close();
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('text bursts share a write, with boundaries before approvals and job completion',async()=>{
 const store=createStore(':memory:');
 const p=store.addProject('Example','/project');
 const job=store.addJob(store.addThread(p.id).id,'test','key');
 const send=(itemId='m')=>store.streamDelta(job.id,'item.delta',{itemId,delta:'文'});
 for(let i=0;i<5982;i++)send();
 store.event(job.id,'approval.request',{requestId:'a'});
 send();send('other');
 await new Promise(resolve=>setTimeout(resolve,110));
 assert.equal(store.getEvents(job.id).length,4);
 send();store.finishJob(job.id,'completed');
 const events=store.getEvents(job.id);
 assert.equal(events[0].payload.delta,'文'.repeat(5982));
 assert.equal(events[1].type,'approval.request');
 assert.deepEqual(events.slice(2).map(e=>e.payload.itemId),['m','other','m']);
 store.close();
});
test('turn ID lookup returns only the requested thread and first start',t=>{
 const root=mkdtempSync(join(tmpdir(),'webui-turns-'));
 const db=createStore(join(root,'test.db'));
 t.after(()=>{db.close();rmSync(root,{recursive:true,force:true});});
 const project=db.addProject('Sample','/path/sample');
 const thread=db.addThread(project.id);
 const job=db.addJob(thread.id,'test','req');
 db.event(job.id,'turn.started',{turn_id:'first'});
 db.event(job.id,'turn.started',{turn_id:'second'});
 assert.deepEqual(db.turnIds(thread.id),{[job.id]:'first'});
 assert.deepEqual(db.turnIds(db.addThread(project.id).id),{});
});
