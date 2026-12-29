import {existsSync, readFileSync, writeFileSync, renameSync, unlinkSync, realpathSync, statSync, lstatSync} from 'node:fs';
import {join,resolve,sep,dirname,basename} from 'node:path';
import {homedir} from 'node:os';
import {randomUUID} from 'node:crypto';

const stores={
 state_5:['thread_read_receipts','thread_spawn_edges','threads'],
 thread_history_1:['thread_items','thread_realtime_items','thread_turns','thread_history_projection_state'],
 goals_1:['thread_goal_continuation_deferrals','thread_goals'],
 queue_1:['queued_thread_revisions'],
 memories_1:['stage1_outputs'],
 logs_2:['logs']
};

// Prepare filesystem changes before the transaction. Only accept server-resolved
// rollout paths and preserve unrelated lines in the shared CLI indexes.
export function prepareRemoval(session,workspace,root=process.env.CODEX_HOME||join(homedir(),'.codex'),sessionsDir=process.env.CODEX_SESSIONS_DIR||join(root,'sessions')){
 const {id,path}=session;
 const file=realpathSync(path);
 if(!/^[0-9a-f-]{36}$/i.test(id)||!file.startsWith(realpathSync(sessionsDir)+sep)||
    file!==resolve(path)||!basename(file).endsWith('-'+id+'.jsonl')||!lstatSync(file).isFile())throw Error('invalid rollout');
 const changes=[];
 function track(path){
  if(realpathSync(path)!==resolve(path)||!lstatSync(path).isFile())throw Error('invalid file');
  const before=statSync(path);
  const change={path,before,backup:join(dirname(path),'.delete-'+randomUUID()),content:null};
  changes.push(change);
  return change;
 }
 track(file);
 let meta,active=false;
 for(const line of readFileSync(file,'utf8').split('\n')){
  if(!line.trim())continue;
  const row=JSON.parse(line);
  if(row.type==='session_meta'&&!meta)meta=row.payload;
  if(row.type==='event_msg'){
   if(row.payload?.type==='task_started')active=true;
   if(['task_complete','turn_aborted','task_aborted'].includes(row.payload?.type))active=false;
  }
 }
 if(!meta||meta.id!==id||meta.cwd!==session.cwd||!(meta.cwd===workspace||meta.cwd.startsWith(workspace+sep)))throw Error('wrong session');
 if(active)throw Error('busy');
 for(const [name,key] of [['session_index.jsonl','id'],['history.jsonl','session_id']]){
  const index=join(root,name);
  if(!existsSync(index))continue;
  const entry=track(index);
  const raw=readFileSync(index,'utf8');
  entry.content=raw.split('\n').filter(line=>!line.includes(id)||JSON.parse(line)[key]!==id).join('\n');
  if(raw===entry.content)changes.pop();
 }
 const attached=[],moved=[];
 return {
  id,
  attach(db){
   for(const name of Object.keys(stores)){
    const dbPath=join(root,name+'.sqlite');
    if(!existsSync(dbPath))continue;
    if(realpathSync(dbPath)!==resolve(dbPath))throw Error('invalid database');
    db.prepare('ATTACH DATABASE ? AS '+name).run(dbPath);
    attached.push(name);
   }
  },
  remove(db){
   for(const name of attached){
    const tables=new Set(db.prepare('SELECT name FROM '+name+".sqlite_master WHERE type='table'").all().map(r=>r.name));
    if(name==='state_5'){
     const row=db.prepare('SELECT rollout_path,cwd FROM state_5.threads WHERE id=?').get(id);
     if(row&&(row.rollout_path!==file||row.cwd!==meta.cwd))throw Error('wrong rollout');
    }
    if(name==='queue_1'&&db.prepare('SELECT 1 FROM queue_1.queued_items WHERE thread_id=?').get(id))throw Error('busy');
    for(const table of stores[name]){
     if(!tables.has(table))continue;
     const where=table==='threads'?'id=?':table==='thread_spawn_edges'?'parent_thread_id=? OR child_thread_id=?':'thread_id=?';
     db.prepare('DELETE FROM '+name+'.'+table+' WHERE '+where).run(...(table==='thread_spawn_edges'?[id,id]:[id]));
    }
   }
   for(const entry of changes){
    const {path,backup,before,content}=entry;
    const current=lstatSync(path);
    if(current.ino!==before.ino||current.size!==before.size||current.mtimeMs!==before.mtimeMs)throw Error('busy');
    renameSync(path,backup);
    moved.push(entry);
    if(content!==null)writeFileSync(path,content,{flag:'wx',mode:0o600});
   }
  },
  finish(db,committed){
   for(const name of attached)db.exec('DETACH DATABASE '+name);
   for(const {path,backup} of moved.reverse()){
    if(committed)unlinkSync(backup);
    else renameSync(backup,path);
   }
  }
 };
}
