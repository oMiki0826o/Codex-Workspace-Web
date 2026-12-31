import {getStore} from '@/lib/store.mjs';
import {guard,error} from '@/lib/http.mjs';
import {resolveAllowedWorkspace} from '@/lib/paths.mjs';
import {maxBytes,saveUpload,discardUploads} from '@/lib/attachments.mjs';

export const runtime='nodejs';
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}){
 const denied=guard(req,true);if(denied)return denied;
 const {id}=await params,store=getStore(),thread=store.getThread(id);
 if(!thread)return error('找不到對話',404);
 try{resolveAllowedWorkspace(store.getProject(thread.projectId)?.path);}
 catch{return error('專案無法使用',403);}
 if(Number(req.headers.get('content-length'))>maxBytes)return error('單一附件上限 100 MiB',413);
 try{
  const upload=await saveUpload(id,new URL(req.url).searchParams.get('name')||'upload',req.body);
  if(!store.getThread(id)){
   await discardUploads(id);
   return error('對話已刪除',404);
  }
  return Response.json(upload,{status:201});
 }catch(e){
  if(e instanceof Error&&e.message==='儲存空間不足')return error(e.message,507);
  if(e instanceof Error&&e.message==='上傳忙碌中')return error(e.message,429);
  return error('上傳失敗，請確認檔案非空且未超過 100 MiB');}
}
