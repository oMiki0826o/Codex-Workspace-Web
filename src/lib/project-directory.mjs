import {lstat,readdir,realpath} from 'node:fs/promises';
import {join} from 'node:path';
const ignored=new Set(['.','..','node_modules','.git','.next','.codex','dist','build','.venv','coverage']);
const visible=name=>name&&!ignored.has(name)&&!name.startsWith('.env');

export async function listProjectDirectory(root,relativePath){
 let dir=root;
 for(const name of relativePath?relativePath.split('/'):[]){
  if(!visible(name))throw new Error('無效的資料夾');
  dir=join(dir,name);
  if(!(await lstat(dir)).isDirectory()||await realpath(dir)!==dir)throw new Error('無法開啟這個資料夾');
 }
 const entries=await readdir(dir,{withFileTypes:true});
 return entries.filter(entry=>visible(entry.name)&&(entry.isDirectory()||entry.isFile()))
  .map(entry=>({name:entry.name,type:entry.isDirectory()?'directory':'file'}))
  .sort((a,b)=>a.type===b.type?a.name.localeCompare(b.name):a.type==='directory'?-1:1);
}
