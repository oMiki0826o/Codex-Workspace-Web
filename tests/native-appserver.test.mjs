import {test} from 'node:test';import assert from 'node:assert/strict';
import {recentItems,renameNativeThread,listAppServerSessions,readAppServerSession} from '../src/lib/native-appserver.mjs';
test('thread list filters outside workspace even if server returns it',async()=>{
 const client={listThreads:async()=>({data:[{id:'ok',cwd:'/app/project',updatedAt:1760000000},{id:'bad',cwd:'/etc',updatedAt:1760000000}],nextCursor:null})};
 const data=await listAppServerSessions(client,'/app/project');
 assert.deepEqual(data.map(x=>x.id),['ok']);
});
test('stored thread flattens user, agent and tool items',async()=>{
 const client={readThread:async()=>({thread:{id:'t',cwd:'/app/project',turns:[{id:'turn',items:[
  {id:'m1',type:'userMessage',content:[{type:'text',text:'Hi'}]},
  {id:'cmd',type:'commandExecution',command:'pwd',aggregatedOutput:'/app/project'},
  {id:'m2',type:'agentMessage',text:'Done'}
 ]}]}})};
 const data=await readAppServerSession(client,'/app/project','t');
 assert.deepEqual(data.items.map(x=>x.role),['user','tool','assistant']);
 assert.ok(data.items.every(item=>item.turnId==='turn'));
 assert.equal(data.items[1].text,'pwd\n/app/project');
});
test('foreign thread read fails closed',async()=>{
 const client={readThread:async()=>({thread:{id:'t',cwd:'/outside',turns:[]}})};
 assert.equal(await readAppServerSession(client,'/app/project','t'),null);
});

test('rename checks native identity and workspace without loading turns',async()=>{
 const updates=[];
 const thread={id:'one',cwd:'/repo/sub',name:'old'};
 const client={
  readThread:async(id,options)=>{assert.deepEqual(options,{includeTurns:false});return {thread}},
  setThreadName:async(id,name)=>updates.push([id,name])
 };
 await renameNativeThread(client,'/repo','one','新標題');
 await renameNativeThread(client,'/repo','one','old');
 await assert.rejects(renameNativeThread(client,'/repo','wrong','bad'));
 await assert.rejects(renameNativeThread(client,'/repo2','one','bad'));
 assert.deepEqual(updates,[['one','新標題']]);
});
test('native names are distinct from generated previews',async()=>{
 const client={listThreads:async()=>({data:[{id:'one',cwd:'/repo',name:'電腦改名',preview:'preview'},{id:'two',cwd:'/repo',preview:'preview'}]})};
 const data=await listAppServerSessions(client,'/repo');
 assert.deepEqual(data.map(t=>[t.title,t.name]),[['電腦改名','電腦改名'],['preview',null]]);
});
test('history window keeps ordering prompts but defers older replies and tools',()=>{
 const items=Array.from({length:65},(_,n)=>['user','tool','assistant'].map(role=>({role,id:n+role,text:'正文'+n}))).flat();
 const page=recentItems(items,30);
 assert.equal(page.length,35+90);
 assert.deepEqual(page.slice(-90),items.slice(-90));
 assert.ok(page.slice(0,35).every(x=>x.role==='user'));
 assert.deepEqual(recentItems(items,60).slice(-180),items.slice(-180));
 assert.equal(recentItems(items,90),items);
 assert.equal(recentItems(items,0),items);
});
