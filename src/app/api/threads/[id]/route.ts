import {discardUploads} from '@/lib/attachments.mjs';
import { getStore } from '@/lib/store.mjs';
import { guard,bodyJson,error } from '@/lib/http.mjs';
import { resolveAllowedWorkspace } from '@/lib/paths.mjs';
import { getNativeSessionSync } from '@/lib/native-session-sync.mjs';
import { AppServerClient } from '@/lib/app-server-client.mjs';
import { modelBinForRoute } from '@/lib/model-registry.mjs';
import { renameNativeThread } from '@/lib/native-appserver.mjs';
import { prepareRemoval } from '@/lib/remove-native.mjs';
export const runtime='nodejs';
type Context={params:Promise<{id:string}>};
export async function GET(req:Request,{params}:Context){
 const denied=guard(req);if(denied)return denied;
 const {id}=await params;
 const store=getStore();
 const thread=store.getThread(id);
 if(thread?.codexThreadId&&new URL(req.url).searchParams.has('turns')){
  Object.assign(thread,{goal:store.latestGoal(id)});
  const ids=store.turnIds(id);
  for(const job of thread.jobs)Object.assign(job,{turnId:ids[job.id]});
 }
 return thread?Response.json({thread}):error('找不到對話',404);
}
export async function PATCH(req:Request,{params}:Context){
 const denied=guard(req,true);if(denied)return denied;
 const {id}=await params;
 const b=await bodyJson(req);
 const store=getStore();
 const thread=store.getThread(id);
 if(!thread)return error('找不到對話',404);
 const title=typeof b?.title==='string'?b.title.trim():'';
 if(!title||title.length>80)return error('請輸入 1 至 80 個字元');
 if(thread.codexThreadId){
  const client=new AppServerClient(modelBinForRoute(thread.modelRoute||'cloud'));
  try{
   const workspace=resolveAllowedWorkspace(store.getProject(thread.projectId)?.path);
   await renameNativeThread(client,workspace,thread.codexThreadId,title);
  }catch{
   return error('無法同步原生 Codex 名稱，請稍後再試',502);
  }finally{await client.close();}
  if(store.getThread(id)?.codexThreadId!==thread.codexThreadId)return error('對話已變更，請重新整理',409);
 }
 store.renameThread(id,title,true);
 return Response.json({ok:true});
}
export async function DELETE(req:Request,{params}:Context){
 const denied=guard(req,true);if(denied)return denied;
 const {id}=await params;
 const b=await bodyJson(req);
 const store=getStore();
 const thread=store.getThread(id);
 if(!thread)return error('找不到對話',404);
 if(b?.confirm!==id||b.codexThreadId!==thread.codexThreadId)return error('對話已變更，請重新確認',409);
 try{
  if(thread.jobs.some((j:{status:string})=>['running','queued'].includes(j.status)))throw Error('busy');
  if(thread.codexThreadId){
   const workspace=resolveAllowedWorkspace(store.getProject(thread.projectId)?.path);
   const sync=getNativeSessionSync(workspace);
   const session=sync.list().find((item:{id:string})=>item.id===thread.codexThreadId);
   if(!session)return error('無法核對原生對話，未刪除',409);
   store.deleteThread(id,prepareRemoval(session,workspace));
   sync.forget(session.id);
  }else store.deleteThread(id);
  await discardUploads(id).catch(()=>console.warn("附件清理失敗",id));
  return Response.json({ok:true});
 }catch(e){
  return error(e instanceof Error&&e.message==='busy'?'對話正在執行或排隊，請稍後再試':'無法完成刪除，請重新整理並檢查原生紀錄',409);
 }
}
