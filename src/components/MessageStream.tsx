'use client';
import {memo,useMemo,useState,useEffect,useRef} from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {Copy,Check,CircleAlert,LoaderCircle,ChevronDown,ChevronRight,TerminalSquare,GitBranch,ListChecks,Globe,Puzzle,Bot,UserRound} from 'lucide-react';
import type {ReactNode} from 'react';
import type {TimelineEntry} from './conversationTimeline';
import type {Job,EventRecord,NativeItem} from './types';

type Item={id:string;type:string;text?:string;command?:string;output?:string;aggregated_output?:string;changes?:unknown;exitCode?:number;done?:boolean;[key:string]:unknown};
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const str=(v:unknown)=>typeof v==='string'?v:'';
const safeJSON=(v:unknown)=>{try{return JSON.stringify(v,null,2).slice(0,30000);}catch{return '無法顯示內容';}};
const labels:Record<string,string>={commandExecution:'終端指令',command_execution:'終端指令',fileChange:'檔案變更',file_change:'檔案變更',webSearch:'網頁搜尋',web_search:'網頁搜尋',mcpToolCall:'MCP 工具',mcp_tool_call:'MCP 工具',dynamicToolCall:'工具執行',agentMessage:'Codex 回覆',agent_message:'Codex 回覆',collabAgentToolCall:'協作代理',imageView:'圖片檢視'};
function Tool({item,archived=false}:{item:Item;archived?:boolean}){
 const [open,setOpen]=useState(false);
 const command=str(item.command)||str(item.cmd),output=str(item.aggregated_output)||str(item.output)||str(item.text);
 const icon=/command|terminal/i.test(item.type)?<TerminalSquare size={15}/>: /file|diff/i.test(item.type)?<GitBranch size={15}/>: /search|web/i.test(item.type)?<Globe size={15}/>:<Puzzle size={15}/>;
 return <section className="v2-tool"><button type="button" className="v2-tool-heading" onClick={()=>setOpen(!open)} aria-expanded={open}>{icon}<span>{labels[item.type]||'其他工具：'+item.type}</span>{archived?null:item.done?<Check size={14}/>:<LoaderCircle size={14} className="spin"/>}{open?<ChevronDown size={15}/>:<ChevronRight size={15}/>}</button>
 {open&&<div className="v2-tool-content">{command&&<code>{command}</code>}{output&&<pre>{archived?output:output.slice(0,32000)}</pre>}{!command&&!output&&<pre>{safeJSON(item)}</pre>}{item.exitCode!=null&&<small>Exit code: {item.exitCode}</small>}</div>}</section>;
}
function Plan({steps}:{steps:unknown}){
 const data=Array.isArray(steps)?steps:[];return <section className="v2-plan"><strong><ListChecks size={15}/>執行計畫</strong>{data.map((x,i)=>{const row=obj(x);return <div className="v2-plan-step" key={i}><span>{row.status==='completed'?'✓':row.status==='inProgress'?'●':'○'}</span><span>{str(row.step)||str(row.description)||'計畫步驟'}</span></div>})}</section>;
}
// One observer for the scroll pane, with an overscan area on both sides.
// Keep prompts in place as scroll anchors when older pages are prepended.
type SetHeight=(height:number)=>void;
const panes=new WeakMap<Element,ReturnType<typeof watchReplies>>();
function watchReplies(root:Element){
 const replies=new Map<Element,SetHeight>();
 const observer=new IntersectionObserver(entries=>{
  const selection=window.getSelection();
  for(const entry of entries){
   const node=entry.target;
   const setHeight=replies.get(node);
   if(!setHeight)continue;
   if(entry.isIntersecting){
    setHeight(0);
    continue;
   }
   if(node.closest('.v2-turn:last-child')||node.contains(document.activeElement)||
      node.querySelector('[aria-expanded="true"],details[open],img,video,audio')||
      (selection&&!selection.isCollapsed&&selection.containsNode(node,true)))continue;
   setHeight(entry.boundingClientRect.height);
  }
 },{root,rootMargin:'1600px 0px'});
 let width=root.clientWidth;
 let frame=0;
 const resize=new ResizeObserver(()=>{
  if(root.clientWidth===width)return;
  width=root.clientWidth;
  observer.disconnect();
  for(const restore of replies.values())restore(0);
  cancelAnimationFrame(frame);
  frame=requestAnimationFrame(()=>replies.forEach((_,node)=>observer.observe(node)));
 });
 resize.observe(root);
 return {replies,observer,stop:()=>{
  cancelAnimationFrame(frame);
  resize.disconnect();
  observer.disconnect();
 }};
}

function TurnLayout({prompt,createdAt,status,live,children}:{
 prompt?:string;createdAt?:string|null;status?:string;live?:boolean;children:ReactNode
}){
 const reply=useRef<HTMLDivElement>(null);
 const [height,setHeight]=useState(0);
 const hasReply=!!children;
 useEffect(()=>{
  const node=reply.current;
  const root=node?.closest('.chat-scroll');
  if(live||!node||!root||typeof IntersectionObserver==='undefined'||typeof ResizeObserver==='undefined')return;
  let pane=panes.get(root);
  if(!pane){
   pane=watchReplies(root);
   panes.set(root,pane);
  }
  pane.replies.set(node,setHeight);
  pane.observer.observe(node);
  return ()=>{
   pane.observer.unobserve(node);
   pane.replies.delete(node);
   if(!pane.replies.size){
    pane.stop();
    panes.delete(root);
   }
  };
 },[live,hasReply]);
 const paused=!live&&height>0;
 const date=createdAt?new Date(createdAt):null;
 return <article className="v2-turn" data-live={live||undefined}>
  {prompt!==undefined&&<div className="v2-message">
   <div className="v2-avatar"><UserRound size={16}/></div>
   <div className="v2-message-body">
    <div className="v2-author">你 {date&&Number.isFinite(date.getTime())&&<small>{date.toLocaleTimeString('zh-TW',{hour:'2-digit',minute:'2-digit'})}</small>}</div>
    <p className="v2-user-text">{prompt}</p>
   </div>
  </div>}
  {children&&<div ref={reply} className="v2-message" style={paused?{height}:undefined}>
   {!paused&&<>
   <div className="v2-avatar"><Bot size={17}/></div>
   <div className="v2-message-body">
    <div className="v2-author">Codex {status&&<small>{status}</small>}</div>
    {children}
   </div>
   </>}
  </div>}
 </article>;
}

// Select a read-only field so copying also works on HTTP and older WebViews.
function copySelection(text:string){
 const field=document.createElement('textarea');
 field.readOnly=true;
 field.value=text;
 field.style.cssText='position:fixed;top:0;left:0;opacity:0;pointer-events:none;font-size:16px';
 const previous=document.activeElement;
 document.body.append(field);
 try{
  field.focus({preventScroll:true});
  field.select();
  field.setSelectionRange(0,field.value.length);
  return document.execCommand('copy');
 }catch{
  return false;
 }finally{
  field.remove();
  if(previous instanceof HTMLElement&&previous.isConnected)previous.focus({preventScroll:true});
 }
}

function CopyAnswer({text}:{text:string}){
 const [notice,setNotice]=useState('');
 useEffect(()=>{
  if(!notice)return;
  const timer=window.setTimeout(()=>setNotice(''),1500);
  return ()=>window.clearTimeout(timer);
 },[notice]);
 async function copy(){
  try{
   if(navigator.clipboard?.writeText){
    await navigator.clipboard.writeText(text);
    setNotice('已複製');
    return;
   }
  }catch{
   // Some browsers expose the API but reject writes in standalone mode.
  }
  setNotice(copySelection(text)?'已複製':'複製失敗，請檢查剪貼簿權限');
 }
 return <button type="button" className="copy-answer" data-copied={notice==='已複製'} aria-label="複製回覆" onClick={copy}>
  {notice==='已複製'?<Check size={19} strokeWidth={2.4}/>:notice?<CircleAlert size={17} color="#ff9696"/>:<Copy size={17}/>}
  <span className="screen-reader-only" role="status">{notice}</span>
 </button>;
}

// Only split before unindented prose or headings after a blank line.
// Definitions and HTML can affect other blocks, so keep those documents intact.
export function markdownChunks(text:string){
 if(text.length<512 || /^ {0,3}(?:\[.*\]:|<)/m.test(text))return [text];
 const chunks:string[]=[];
 let start=0,blank=false;
 let fence='';
 for(const match of text.matchAll(/^.*\r?$/gm)){
  const line=match[0];
  const marker=/^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
  if(fence){
   if(marker?.startsWith(fence)&&line.trim()===marker)fence='';
  }else if(marker){
   fence=marker;
  }else if(blank&&match.index-start>=512&&/^(?:\p{L}|#{1,6} )/u.test(line)){
   chunks.push(text.slice(start,match.index));
   start=match.index;
  }
  blank=!line.trim();
 }
 chunks.push(text.slice(start));
 return chunks;
}

const MarkdownBlock=memo(function MarkdownBlock({source}:{source:string}){
 return <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml>{source}</ReactMarkdown>;
});

const Answer=memo(function Answer({text,streaming=false}:{text:string;streaming?:boolean}){
 const body=useMemo(()=>markdownChunks(text).map((source,i)=><MarkdownBlock key={i} source={source}/>),[text]);
 return <>
  <div className="markdown-body v2-answer" data-streaming={streaming||undefined}>{body}</div>
  {!streaming&&text&&<CopyAnswer text={text}/>}
 </>;
});

function NativeTurn({items}:{items:NativeItem[]}){
 const user=items[0].role==='user'?items[0]:undefined;
 const responses=user?items.slice(1):items;
 return <TurnLayout prompt={user?.text} createdAt={user?.createdAt}>
  {responses.length>0?responses.map(item=>item.role==='tool'
   ?<Tool key={item.id} archived item={{id:item.id,type:item.type||'tool',text:item.text||'此工具沒有文字輸出'}}/>
   :<Answer key={item.id} text={item.text}/>):null}
 </TurnLayout>;
}

function Turn({job,events}:{job:Job;events:EventRecord[]}){
 const state=useMemo(()=>{
  const items=new Map<string,Item>(),plans=new Map<string,unknown>(),diffs=new Map<string,string>(),seen=new Set<number>();let failure='',warning='';
  for(const event of events){if(seen.has(event.id))continue;seen.add(event.id);const p=event.payload,raw=obj(p.item),id=str(raw.id)||str(p.itemId);
   if(['item.started','item.updated','item.completed'].includes(event.type)&&id){const old=items.get(id);if(!old?.done||event.type==='item.completed'){const completed=event.type==='item.completed';const item:Item={...old,...raw,id,type:str(raw.type)||old?.type||'unknown',done:completed||old?.done||false};const content=str(raw.text);if(content){item.text=completed?content:event.type==='item.updated'&&/agent.?message/i.test(item.type)?str(old?.text)+content:content;}items.set(id,item);}}
   if(['item.delta','item.output'].includes(event.type)&&id){const old=items.get(id)||{id,type:event.type==='item.delta'?'agentMessage':'commandExecution'};const field=event.type==='item.delta'?'text':'output';if(!old.done)items.set(id,{...old,[field]:str(old[field])+str(p.delta)});}
   if(event.type==='turn.plan')plans.set(str(p.turnId)||'current',p.plan||[]);
   if(event.type==='turn.diff')diffs.set(str(p.turnId)||'current',str(p.diff));
   if(['webui.error','turn.failed','error'].includes(event.type))failure=str(p.message)||str(obj(p.error).message)||'Codex 執行失敗';
   if(event.type==='webui.warning')warning=str(p.message)||'Codex 回報尚未處理的互動事件';
  }
  return {items:[...items.values()],plans:[...plans.values()],diffs:[...diffs.values()],failure,warning};
 },[events]);
 const messages=state.items.filter(x=>['agentMessage','agent_message'].includes(x.type));
 const tools=state.items.filter(x=>!['agentMessage','agent_message','reasoning'].includes(x.type));
 const live=job.status==='running'||job.status==='queued';
 const writing=messages.some(x=>!x.done&&x.text);
 const progress=job.status==='queued'?'排隊中':tools.some(x=>!x.done)?'執行中':'思考中';
 const status=live?undefined:job.status==='completed'?'已完成':job.status==='cancelled'?'已停止':'已中斷';
 return <TurnLayout prompt={job.prompt} createdAt={job.createdAt} status={status} live={live}>
 {state.plans.map((plan,i)=><Plan key={i} steps={plan}/>)}{tools.map(item=><Tool key={item.id} item={item}/>)}
 {state.diffs.map((diff,i)=><details key={i} className="v2-tool"><summary>Git / 檔案變更</summary><pre>{diff.slice(0,32000)}</pre></details>)}
 {messages.map(x=>x.text?<Answer key={x.id} text={x.text} streaming={!x.done&&live}/>:null)}
 {live&&!writing&&!state.failure&&<div className="turn-progress" role="status"><span>{progress}</span></div>}
 {!live&&!messages.length&&<p className="v2-muted">{job.status==='completed'?'已完成，沒有文字回覆。':'此回合沒有完整文字回覆。'}</p>}{state.warning&&<p className="v2-warning">{state.warning}</p>}{state.failure&&<p className="v2-error">{state.failure}</p>}
 </TurnLayout>;
}

const StableTurn=memo(Turn);
const StableNativeTurn=memo(NativeTurn,(a,b)=>a.items.length===b.items.length&&a.items.every((item,i)=>item===b.items[i]));
const emptyEvents:EventRecord[]=[];

export default function MessageStream({timeline,events}:{timeline:TimelineEntry[];events:Record<string,EventRecord[]>}){
 if(!timeline.length)return null;
 return <div className="v2-timeline">{timeline.map(entry=>'job' in entry
  ?<StableTurn key={'job-'+entry.job.id} job={entry.job} events={events[entry.job.id]||emptyEvents}/>
  :<StableNativeTurn key={'native-'+entry.items[0].id} items={entry.items}/>
 )}</div>;
}
