import {getStore} from '@/lib/store.mjs';
import {guard,error} from '@/lib/http.mjs';
import {resolveAllowedWorkspace} from '@/lib/paths.mjs';
import {getNativeSessionSync} from '@/lib/native-session-sync.mjs';
import {acquireReadonlyAppServer} from '@/lib/app-server-broker.mjs';
import {readAppServerSession,recentItems} from '@/lib/native-appserver.mjs';
export const runtime='nodejs';
export async function GET(req:Request,{params}:{params:Promise<{id:string}>}){
 const denied=guard(req);if(denied)return denied;
 const {id}=await params;if(getStore().deleted(id))return error('找不到對話',404);
 const workspace=resolveAllowedWorkspace(process.env.DEFAULT_PROJECT_PATH||'');
 const cursor=Number(new URL(req.url).searchParams.get('cursor')||'0');
 if(!Number.isSafeInteger(cursor)||cursor<0)return error('無效的對話游標',400);
 if(cursor===0){
  try{
   const lease=await acquireReadonlyAppServer();
   try{
    const thread=await readAppServerSession(lease.client,workspace,id);
    if(thread&&thread.items.length){
     const limit=Number(new URL(req.url).searchParams.get('recent'));
     return Response.json({thread:{...thread,items:recentItems(thread.items,limit)},source:'app-server'},{headers:{'Cache-Control':'no-store'}});
    }
   }finally{await lease.release();}
  }catch{/* Read the workspace-scoped local history when App Server is unavailable. */}
 }
 const thread=getNativeSessionSync(workspace).read(id,{cursor});
 return thread?Response.json({thread,source:'legacy-jsonl'},{headers:{'Cache-Control':'no-store'}}):error('找不到工作區原生對話',404);
}
