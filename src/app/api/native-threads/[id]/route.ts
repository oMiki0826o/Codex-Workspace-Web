import {guard,error} from '@/lib/http.mjs';
import {resolveAllowedWorkspace} from '@/lib/paths.mjs';
import {getNativeSessionSync} from '@/lib/native-session-sync.mjs';
import {acquireReadonlyAppServer} from '@/lib/app-server-broker.mjs';
import {readAppServerSession} from '@/lib/native-appserver.mjs';
export const runtime='nodejs';
export async function GET(req:Request,{params}:{params:Promise<{id:string}>}){
 const denied=guard(req);if(denied)return denied;
 const {id}=await params;
 const workspace=resolveAllowedWorkspace(process.env.DEFAULT_PROJECT_PATH||'');
 const lease=await acquireReadonlyAppServer();const client=lease.client;
 try{
  const thread=await readAppServerSession(client,workspace,id);
  if(thread&&thread.items.length)return Response.json({thread,source:'app-server'},{headers:{'Cache-Control':'no-store'}});
 }catch{/* fallback with strict local workspace filter */}
 finally{await lease.release();}
 const cursor=Number(new URL(req.url).searchParams.get('cursor')||'0');const thread=getNativeSessionSync(workspace).read(id,{cursor:Number.isSafeInteger(cursor)&&cursor>=0?cursor:0});
 return thread?Response.json({thread,source:'legacy-jsonl'},{headers:{'Cache-Control':'no-store'}}):error('找不到工作區原生對話',404);
}
