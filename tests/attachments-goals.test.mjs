import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {EventEmitter} from 'node:events';
import {mkdtemp,rm,readFile,symlink,unlink} from 'node:fs/promises';
import {resolve} from 'node:path';
import {saveUpload,resolveUploads,discardUploads,turnInput,maxBytes} from '../src/lib/attachments.mjs';
import {AppServerJobManager} from '../src/lib/jobs.mjs';
import {AppServerClient} from '../src/lib/app-server-client.mjs';
import {createStore} from '../src/lib/store.mjs';

test('private uploads, scope checks, limits and multimodal input',async t=>{
 const root=await mkdtemp(resolve('.test-upload-'));
 const prior=process.env.CODEX_WEB_DATA_DIR;
 process.env.CODEX_WEB_DATA_DIR=root;
 t.after(async()=>{if(prior===undefined)delete process.env.CODEX_WEB_DATA_DIR;else process.env.CODEX_WEB_DATA_DIR=prior;await rm(root,{recursive:true,force:true});});
 const id=randomUUID();
 const image=await saveUpload(id,'../../測試.jpg',new Blob(['sample']).stream());
 const video=await saveUpload(id,'video.mp4',[Buffer.from('abc'),Buffer.from('def')]);
 const file=await saveUpload(id,'data.pdf',[Buffer.from('pdf')]);
 const uploads=await resolveUploads(id,[video.id,image.id,file.id]);
 assert.equal(uploads.images.length,1);
 const path=uploads.images[0];
 assert.ok(path.startsWith(resolve(root,'attachments',id,image.id)+'/'));
 assert.equal(await readFile(path,'utf8'),'sample');
 const client=new AppServerClient();
 client.request=async(method,params)=>({method,params});
 const {params}=await client.startTurn({prompt:'look',threadId:'native',uploads});
 const [text,...pictures]=turnInput('look',uploads);
 assert.deepEqual(params.input,[{...text,text_elements:[]},...pictures]);
 const steer=await client.steerTurn('native','one',turnInput('look',uploads));
 assert.deepEqual(steer.params.input,params.input);
 assert.equal(params.input[1].type,'localImage');
 assert.match(params.input[0].text,/video.mp4.*測試.jpg.*data.pdf/);
 await assert.rejects(resolveUploads(randomUUID(),[image.id]));
 await assert.rejects(resolveUploads(id,['../../etc']));
 await assert.rejects(resolveUploads(id,[image.id,image.id]));
 await assert.rejects(saveUpload(id,'empty',[]));
 await assert.rejects(saveUpload(id,'large',[{byteLength:maxBytes+1}]),/100 MiB/);
 await unlink(path);await symlink(import.meta.filename,path);
 await assert.rejects(resolveUploads(id,[image.id]));
 await discardUploads(id);await assert.rejects(resolveUploads(id,[video.id]));
});

function setup(t,initial=null){
 const store=createStore(':memory:');t.after(()=>store.close());
 const project=store.addProject('test',process.cwd()),thread=store.addThread(project.id);
 const job=store.addJob(thread.id,'test objective',randomUUID());
 let goal=initial;
 const requests=[];
 const client=Object.assign(new EventEmitter(),{
  async connect(){},async startThread(){return {thread:{id:'native'}};},
  async startTurn(){return {turn:{id:'one'}};},
  async request(method,params){
   requests.push([method,params]);
   if(method==='thread/goal/set')goal={...goal,...params};
   return {goal};
  },
  async steerTurn(...args){requests.push(args);},
  async interruptTurn(threadId,id){emit('turn/completed',{turn:{id,status:'interrupted'}});}
 });
 function emit(method,params){client.emit('notification',{method,params:{threadId:'native',...params}});}
 const manager=new AppServerJobManager(store,client);
 return {manager,client,emit,requests,job,status:()=>store.getJob(job.id).status,events:()=>store.getEvents(job.id)};
}

test('goal stays subscribed across turns and steers the new turn with photos',async t=>{
 const {manager,job,status,requests,emit,events}=setup(t);
 await manager.start(job.id,{dir:process.cwd(),goal:'start'});
 assert.deepEqual(requests.map(([,p])=>p.status),[undefined,'paused','active']);
 emit('turn/completed',{turn:{id:'one',status:'completed'}});
 assert.equal(status(),'running');
 await assert.rejects(manager.steer(job.id,'wait'),/切換回合/);
 emit('turn/started',{turn:{id:'two'}});
 await manager.steer(job.id,'look',{images:['photo.jpg']});
 assert.equal(requests.at(-1)[1],'two');
 assert.equal(requests.at(-1)[2][1].type,'localImage');
 emit('thread/goal/updated',{goal:{status:'complete',tokensUsed:23}});
 emit('turn/completed',{turn:{id:'two',status:'completed'}});
 assert.equal(status(),'completed');
 assert.equal(events().filter(e=>e.type==='goal.updated').at(-1).payload.tokensUsed,23);
});
test('resume preserves the objective and cancellation pauses it',async t=>{
 const {manager,job,status,requests}=setup(t,{status:'paused',objective:'original'});
 await manager.start(job.id,{dir:process.cwd(),goal:'resume'});
 assert.equal(requests.at(-1)[1].objective,undefined);
 assert.equal(manager.cancel(job.id),true);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(requests.at(-1)[1].status,'paused');
 assert.equal(status(),'cancelled');
});
test('unsupported goal API fails before any model turn',async t=>{
 const {manager,client,job,status}=setup(t);
 let turns=0;
 client.request=async()=>{throw Error('unsupported');};
 client.startTurn=async()=>{turns++;};
 await assert.rejects(manager.start(job.id,{dir:process.cwd(),goal:'start'}),/unsupported/);
 assert.equal(turns,0);assert.equal(status(),'failed');
});

test('latest goal survives history pagination and is isolated by thread',t=>{
 const store=createStore(':memory:');t.after(()=>store.close());
 const project=store.addProject('test',process.cwd());
 const a=store.addThread(project.id),b=store.addThread(project.id);
 const job=store.addJob(a.id,'goal','test');
 store.event(job.id,'goal.updated',{status:'active'});
 store.event(job.id,'goal.updated',{status:'paused'});
 store.finishJob(job.id,'cancelled');
 store.addJob(a.id,'new prompt','other');
 assert.equal(store.latestGoal(a.id).payload.status,'paused');
 assert.equal(store.latestGoal(b.id),null);
});

test('upload route validates origin, allowed project, thread, and actual HTTP body',async t=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const src=await readFile(new URL('../src/app/api/threads/[id]/attachments/route.ts',import.meta.url),'utf8');
 const code=stripTypeScriptTypes(src).replaceAll('@/lib/',new URL('../src/lib/',import.meta.url).href);
 const {POST}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 const root=await mkdtemp(resolve('.test-upload-'));
 const old={...process.env};
 const key=Symbol.for('codex-webui.store'),previous=globalThis[key];
 const store=createStore(':memory:');
 globalThis[key]=store;
 process.env.CODEX_WEB_DATA_DIR=root;
 process.env.ALLOWED_PROJECT_ROOTS=root;
 t.after(async()=>{
  store.close();globalThis[key]=previous;
  for(const name of ['CODEX_WEB_DATA_DIR','ALLOWED_PROJECT_ROOTS']){
   if(old[name]===undefined)delete process.env[name];else process.env[name]=old[name];
  }
  await rm(root,{recursive:true,force:true});
 });
 const thread=store.addThread(store.addProject('test',root).id);
 const other=store.addThread(store.addProject('outside',process.cwd()).id);
 const send=(id,origin='http://localhost')=>POST(new Request('http://localhost/api/threads/'+id+'/attachments?name=data.txt',{
  method:'POST',headers:{origin},body:'hello'
 }),{params:Promise.resolve({id})});
 assert.equal((await send(thread.id,'https://other.invalid')).status,403);
 assert.equal((await send(other.id)).status,403);
 assert.equal((await send(randomUUID())).status,404);
 const response=await send(thread.id);
 assert.equal(response.status,201);
 const {id}=await response.json();
 assert.match((await resolveUploads(thread.id,[id])).suffix,/data.txt/);
});

test('video upload includes ordered samples and keeps original on decode errors',async t=>{
 const {uploadFiles}=await import('../src/components/uploadFiles.ts');
 const uploaded=[],warnings=[];
 const original=globalThis.fetch,doc=globalThis.document;
 t.after(()=>{globalThis.fetch=original;if(doc)globalThis.document=doc;else delete globalThis.document;});
 globalThis.fetch=async(url,{body})=>{
  uploaded.push(body.name);
  return Response.json({id:String(uploaded.length)});
 };
 let decode=true;
 class Video extends EventTarget{
  duration=10;videoWidth=1920;videoHeight=1080;
  set src(value){this.dispatchEvent(new Event(decode?'loadedmetadata':'error'));}
  set currentTime(seconds){this.time=seconds;this.dispatchEvent(new Event('seeked'));}
  get currentTime(){return this.time;}
  removeAttribute(){}load(){}
 }
 globalThis.document={createElement:tag=>tag==='video'?new Video():{
  getContext:()=>({drawImage(){}}),toBlob:callback=>callback(new Blob(['frame']))
 }};
 const video=new File(['data'],'clip.mp4',{type:'video/mp4'});
 const send=()=>uploadFiles('thread',[video],()=>{},message=>warnings.push(message));
 assert.deepEqual(await send(),['1','2','3','4']);
 assert.deepEqual(uploaded,['clip.mp4','clip.mp4.1.00s.jpg','clip.mp4.5.00s.jpg','clip.mp4.9.00s.jpg']);
 decode=false;
 assert.deepEqual(await send(),['5']);
 assert.equal(warnings.length,1);
});

test('early turn completion waits for activation and keeps the automatic turn',async t=>{
 const {client,manager,job,emit,status,requests}=setup(t);
 const request=client.request.bind(client);
 client.request=async(method,p)=>{
  if(p.status==='active'){
   emit('turn/completed',{turn:{id:'one',status:'completed'}});
   emit('turn/started',{turn:{id:'two'}});
  }
  return request(method,p);
 };
 await manager.start(job.id,{dir:process.cwd(),goal:'start'});
 assert.equal(status(),'running');
 await manager.steer(job.id,'continue');
 assert.equal(requests.at(-1)[1],'two');
 emit('thread/goal/updated',{goal:{status:'complete'}});
 emit('turn/completed',{turn:{id:'two',status:'completed'}});
 assert.equal(status(),'completed');
});

test('cancel during activation pauses the new goal before interrupting',async t=>{
 const {client,manager,job,status,requests}=setup(t);
 const request=client.request.bind(client);
 client.request=async(method,p)=>{
  if(p.status==='active')assert.equal(manager.cancel(job.id),true);
  return request(method,p);
 };
 await manager.start(job.id,{dir:process.cwd(),goal:'start'});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(requests.at(-1)[1].status,'paused');
 assert.equal(requests.at(-1)[1].origin,'user');
 assert.equal(status(),'cancelled');
});

test('recover an active goal only when its native thread is idle',async t=>{
 for(const type of ['active','idle']){
  const {manager,client,job,requests,emit}=setup(t,{status:'active',objective:'test'});
  client.readThread=async()=>({thread:{status:{type}}});
  const run=manager.start(job.id,{dir:process.cwd(),goal:'resume'});
  if(type==='active'){
   await assert.rejects(run,/仍在執行/);
   assert.equal(requests.length,1);
  }else{
   await run;
   assert.deepEqual(requests.map(([,p])=>p.status),[undefined,'paused','active']);
   emit('thread/goal/cleared',{});
   emit('turn/completed',{turn:{id:'one',status:'completed'}});
  }
 }
});
