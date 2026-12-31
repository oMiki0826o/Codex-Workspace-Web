import {useEffect,useRef,useState} from 'react';
import {Plus,Target,X,Camera,Images,Paperclip} from 'lucide-react';

export type Draft={scope:string;files:File[];goal:boolean};
type Props={draft:Draft;change:(value:Draft)=>void;add:(files:File[])=>void;busy:boolean;running:boolean;
 goal?:Record<string,unknown>;pause:()=>void;resume:()=>void;progress:string};

function Preview({file}:{file:File}){
 const media=useRef<HTMLVideoElement|HTMLImageElement|null>(null);
 useEffect(()=>{
  const element=media.current;
  if(!element)return;
  const url=URL.createObjectURL(file);
  element.src=url;
  return ()=>URL.revokeObjectURL(url);
 },[file]);
 if(file.type.startsWith('video/'))return <video controls playsInline preload="metadata" ref={element=>{media.current=element;}} aria-label={file.name}/>;
 // Local object URLs cannot be optimized by the server.
 // eslint-disable-next-line @next/next/no-img-element
 if(file.type.startsWith('image/'))return <img alt={file.name} ref={element=>{media.current=element;}}/>;
 return <Paperclip size={16}/>;
}

const labels:Record<string,string>={active:'執行中',paused:'已暫停',blocked:'受阻',complete:'已完成',usageLimited:'已達用量上限',budgetLimited:'已達預算'};
export default function ComposerTools({draft,change,add,busy,running,goal,pause,resume,progress}:Props){
 const [open,setOpen]=useState(false);
 const status=String(goal?.status||'');
 const resumable=['paused','blocked','usageLimited','active'].includes(status);
 const input=(label:string,icon:React.ReactNode,accept?:string,capture?:'environment')=>
  <label>{icon}{label}<input type="file" disabled={busy} multiple={!capture} accept={accept} capture={capture}
   onChange={e=>{add(Array.from(e.target.files||[]));e.target.value='';setOpen(false);}}/></label>;
 return <div className="composer-tools" onKeyDown={e=>{if(e.key==='Escape')setOpen(false);}}>
  {draft.files.length>0&&<div className="attachment-list">{draft.files.map((file,index)=>
   <div key={index}><Preview file={file}/><span title={file.name}>{file.name}</span>
    <button type="button" aria-label={'移除 '+file.name} disabled={busy} onClick={()=>change({...draft,files:draft.files.filter((_,i)=>i!==index)})}><X size={15}/></button>
   </div>)}</div>}
  <div className="tool-line">
   <button type="button" aria-label="新增附件" aria-expanded={open} disabled={busy} onClick={()=>setOpen(!open)}><Plus size={19}/></button>
   {open&&<div className="attachment-menu">
    {input('拍攝照片',<Camera size={18}/>,'image/*','environment')}
    {input('錄製影片',<Camera size={18}/>,'video/*','environment')}
    {input('相片與影片',<Images size={18}/>,'image/*,video/*')}
    {input('選擇檔案',<Paperclip size={18}/>)}
   </div>}
   {!running&&!resumable&&<button type="button" disabled={busy} aria-pressed={draft.goal} onClick={()=>change({...draft,goal:!draft.goal})}><Target size={16}/>目標模式</button>}
   {progress?<span role="status">{progress}</span>:draft.goal?<span>送出後持續執行，會使用額度</span>:goal&&status!=='cleared'&&
    <span role="status" title={String(goal.objective)}>{labels[status]||status} · {Number(goal.tokensUsed||0)} tokens · {String(goal.objective)}</span>}
   {running&&status==='active'&&<button type="button" disabled={busy} onClick={pause}>暫停目標</button>}
   {!running&&resumable&&<button type="button" disabled={busy} onClick={resume}>繼續目標</button>}
  </div>
 </div>;
}
