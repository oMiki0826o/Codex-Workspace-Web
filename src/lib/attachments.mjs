import {randomUUID} from 'node:crypto';
import {mkdir,open,readdir,lstat,rm,realpath,statfs} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join,resolve} from 'node:path';

export const maxBytes=100*1024*1024;
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
function directory(thread){
 if(typeof thread!=='string'||!uuid.test(thread))throw Error('無效的對話');
 return resolve(process.env.CODEX_WEB_DATA_DIR||join(homedir(),'.local','share','codex-webui'),'attachments',thread);
}
async function verify(dir){
 if(await realpath(dir)!==dir)throw Error('附件路徑不可為符號連結');
}
let writing=0;
export async function saveUpload(thread,name,stream){
 if(writing>=4)throw Error('上傳忙碌中');
 writing++;
 try{return await writeUpload(thread,name,stream);}
 finally{writing--;}
}
async function writeUpload(thread,name,stream){
 if(!stream)throw Error('缺少檔案');
 const root=directory(thread);
 await mkdir(root,{recursive:true,mode:0o700});
 await verify(root);
 const {bavail,bsize}=await statfs(root);
 if(bavail*bsize<1024**3+writing*maxBytes)throw Error('儲存空間不足');
 const id=randomUUID(),dir=join(root,id);
 await mkdir(dir,{mode:0o700});
 const safe=name.normalize('NFC').replace(/[^\p{L}\p{N}._ -]/gu,'_').replace(/^[. -]+/,'').slice(-60);
 const filename='file-'+(safe||'upload');
 try{
  const file=await open(join(dir,filename),'wx',0o600);
  let size=0;
  try{
   for await(const chunk of stream){
    size+=chunk.byteLength;
    if(size>maxBytes)throw Error('單一附件上限 100 MiB');
    await file.writeFile(chunk);
   }
   if(!size)throw Error('無法上傳空檔案');
  }finally{await file.close();}
  return {id};
 }catch(error){await rm(dir,{recursive:true,force:true});throw error;}
}
export async function resolveUploads(thread,ids=[]){
 if(!Array.isArray(ids)||ids.length>16||new Set(ids).size!==ids.length)throw Error('附件清單無效');
 const images=[],paths=[];
 let total=0;
 for(const id of ids){
  if(typeof id!=='string'||!uuid.test(id))throw Error('附件編號無效');
  const dir=join(directory(thread),id);
  await verify(dir);
  const entries=await readdir(dir);
  if(entries.length!==1||!entries[0].startsWith('file-'))throw Error('附件無效');
  const path=join(dir,entries[0]),info=await lstat(path);
  if(!info.isFile()||!info.size||(total+=info.size)>110*1024*1024)throw Error('附件無效或超過總容量');
  paths.push(path);
  if(/\.(png|jpe?g|webp|gif)$/i.test(path))images.push(path);
 }
 return {images,suffix:paths.length?'\n\n附件路徑（影片的取樣圖片依時間排序）：\n'+JSON.stringify(paths):''};
}
export function turnInput(prompt,uploads){
 return [{type:'text',text:prompt+(uploads?.suffix||'')},...(uploads?.images||[]).map(path=>({type:'localImage',path}))];
}

export async function discardUploads(thread){
 const dir=directory(thread);
 try{await verify(dir);}catch(e){if(e.code==='ENOENT')return;throw e;}
 await rm(dir,{recursive:true,force:true});
}
