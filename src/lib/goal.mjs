// Keep one Web job subscribed across the native goal's automatic turns.
export function goalSession(client,threadId,record){
 let goal=null;
 const update=value=>{
  goal=value;
  record({type:'goal.updated',objective:value?.objective||'',status:value?.status||'cleared',tokensUsed:value?.tokensUsed||0});
 };
 async function set(params,origin='user'){
  const response=await client.request('thread/goal/set',{threadId,origin,...params});
  if(!response?.goal)throw Error('Codex 未回傳目標狀態');
  update(response.goal);
 }
 return {
  update,
  get active(){return goal?.status==='active';},
  async prepare(mode,prompt){
   const current=(await client.request('thread/goal/get',{threadId})).goal;
   update(current);
   if(mode==='resume'){
    if(current?.status==='active'){
     const {thread}=await client.readThread(threadId,{includeTurns:false});
     if(thread?.status?.type!=='idle')throw Error('目前原生對話仍在執行');
     await set({status:'paused'});
     return;
    }
    if(!current||!['paused','blocked','usageLimited'].includes(current.status))throw Error('沒有可繼續的目標');
   }else{
    if(current&&['active','paused','blocked','usageLimited'].includes(current.status))throw Error('已有未結束的目標，請先繼續原目標');
    await set({objective:prompt,status:'paused'});
   }
  },
  activate:()=>set({status:'active'}),
  pause:(origin='user')=>set({status:'paused'},origin),
  async refresh(){update((await client.request('thread/goal/get',{threadId})).goal);}
 };
}
