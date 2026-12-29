import {appendEvents} from '@/components/streamEvents';
import { getStore } from '@/lib/store.mjs';import { guard,error } from '@/lib/http.mjs';
export const runtime='nodejs';
export async function GET(req:Request,{params}:{params:Promise<{id:string}>}){const denied=guard(req);if(denied)return denied;const {id}=await params;const store=getStore();if(!store.getJob(id))return error('找不到工作',404);const url=new URL(req.url);const cursor=Number(url.searchParams.get('after')||'0');const requested=Number(url.searchParams.get('limit')||'200');const compact=url.searchParams.get("compact")==="1";
 const limit=compact?1000:Number.isSafeInteger(requested)?Math.min(Math.max(requested,1),500):200;const events=store.getEvents(id,Number.isSafeInteger(cursor)&&cursor>=0?cursor:0,limit+1);const page=events.slice(0,limit);
 return Response.json({events:compact?appendEvents([],page):page,hasMore:events.length>limit});
}
