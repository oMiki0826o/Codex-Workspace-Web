import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync,mkdirSync,writeFileSync,readFileSync,existsSync,appendFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createStore} from '../src/lib/store.mjs';
import {prepareRemoval} from '../src/lib/remove-native.mjs';

function fixture(t){
 const root=mkdtempSync(join(tmpdir(),'thread-test-'));
 const db=createStore(join(root,'web.sqlite'));
 t.after(()=>{db.close();rmSync(root,{recursive:true,force:true});});
 const project=db.addProject('Demo',root);
 const id=randomUUID();
 const thread=db.importNativeThread(project.id,id);
 const path=join(root,'sessions','rollout-test-'+id+'.jsonl');
 mkdirSync(join(root,'sessions'));
 const session={id,path,cwd:root};
 writeFileSync(path,JSON.stringify({type:'session_meta',payload:{id,cwd:root}})+'\n');
 const index=join(root,'session_index.jsonl');
 writeFileSync(index,JSON.stringify({id})+'\n{"id":"other"}\n');
 const state=new DatabaseSync(join(root,'state_5.sqlite'));
 state.exec('CREATE TABLE threads(id TEXT PRIMARY KEY,rollout_path TEXT,cwd TEXT)');
 state.prepare('INSERT INTO threads VALUES(?,?,?)').run(id,path,root);
 state.close();
 const prepare=()=>prepareRemoval(session,root,root,join(root,'sessions'));
 return {root,db,id,path,thread,project,index,prepare,session};
}
test('manual titles survive automatic updates and deleting a draft leaves other threads intact',t=>{
 const {db,project,thread}=fixture(t);
 db.renameThread(thread.id,'我的對話',true);db.renameThread(thread.id,'自動名稱');
 const draft=db.addThread(project.id);
 db.deleteThread(draft.id);
 assert.equal(db.getThread(draft.id),null);
 assert.equal(db.listThreads(project.id)[0].title,'我的對話');
 assert.equal(db.listThreads(project.id)[0].customTitle,true);
});
test('single deletion removes web events, rollout and native index and blocks reimport',t=>{
 const {db,project,thread,root,id,path,index,prepare}=fixture(t);
 const job=db.addJob(thread.id,'test','key');db.event(job.id,'test',{});
 assert.throws(()=>db.deleteThread(thread.id,prepare()),/busy/);
 db.setJobRunning(job.id,1);assert.throws(()=>db.deleteThread(thread.id,prepare()),/busy/);
 db.finishJob(job.id,'completed');
 db.deleteThread(thread.id,prepare());
 assert.equal(db.getThread(thread.id),null);assert.equal(db.getJob(job.id),undefined);
 assert.deepEqual(db.getEvents(job.id),[]);assert.equal(existsSync(path),false);
 assert.equal(readFileSync(index,'utf8'),'{"id":"other"}\n');
 const state=new DatabaseSync(join(root,'state_5.sqlite'));
 assert.equal(state.prepare('SELECT id FROM threads').get(),undefined);state.close();
 assert.throws(()=>db.importNativeThread(project.id,id),/deleted/);
});
test('wrong workspace, active native task and concurrent index edits cannot delete history',t=>{
 const {root,db,thread,path,index,session,prepare}=fixture(t);
 assert.throws(()=>prepareRemoval(session,join(root,'outside'),root,join(root,'sessions')),/wrong session/);
 const removal=prepare();
 appendFileSync(index,'{"id":"new"}\n');
 assert.throws(()=>db.deleteThread(thread.id,removal),/busy/);
 assert.ok(existsSync(path));assert.ok(db.getThread(thread.id));
 assert.match(readFileSync(index,'utf8'),/new/);
 appendFileSync(path,'{"type":"event_msg","payload":{"type":"task_started"}}\n');
 assert.throws(prepare,/busy/);
});
