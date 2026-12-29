import { getStore } from '@/lib/store.mjs';
import { resolveAllowedWorkspace } from '@/lib/paths.mjs';
import { guard, error } from '@/lib/http.mjs';
import { listProjectDirectory } from '@/lib/project-directory.mjs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
export const runtime='nodejs';
export async function GET(req:Request,{params}:{params:Promise<{id:string}>}){const denied=guard(req);if(denied)return denied;const {id}=await params;
 const p=getStore().getProject(id);if(!p)return error('找不到專案',404);
 try{const root=resolveAllowedWorkspace(p.path);
 const folder=new URL(req.url).searchParams.get('folder')||'';
 const files=await listProjectDirectory(root,folder);
 if(folder)return Response.json({files});
 let status='';let diff='';let gitError='';try{const run=promisify(execFile);status=(await run('git',['status','--short'],{cwd:root,timeout:2500,maxBuffer:120000})).stdout;
 diff=(await run('git',['diff','--stat'],{cwd:root,timeout:2500,maxBuffer:120000})).stdout;}catch{gitError='無法讀取 Git 狀態，請確認此工作區包含 Git 儲存庫。';}
 return Response.json({files,gitError,status:status.slice(0,12000),diff:diff.slice(0,12000)});
 }catch(e){return error(e instanceof Error?e.message:'無法讀取專案');}}
