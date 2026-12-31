'use client';
import {rememberModel, restoreModel, rememberEffort, restoreEffort} from './modelPreference';
import React, {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import { Ellipsis, Pencil, Trash2, ChevronLeft, Check, Plus, FolderClosed, PanelLeft, PanelRight, Settings2, Search, Bot, CircleCheck, CircleAlert, AlertCircle, LoaderCircle, ArrowUp, Square, ChevronRight, ChevronDown, GitBranch, FileCode2, TerminalSquare, X, LockKeyhole, ShieldCheck, RefreshCw, FolderGit2, Code2 } from 'lucide-react';
import type {Project,ThreadSummary,Thread,Job,EventRecord,FileNode,NativeThread,CodexStatus} from './types';
import {appendEvents,eventState,receiveBatch} from './streamEvents';
import {useForeground} from './useForeground';
import {uploadFiles} from './uploadFiles';
import ComposerTools,{type Draft} from './ComposerTools';
import ScrollJumps from './ScrollJumps';
import {atChatBottom,pauseMomentum,scrollToLatest} from './chatScroll';
import {conversationTimeline, jobsWithLiveStatus} from './conversationTimeline';
import ConversationMessages from './MessageStream';
import ApprovalDock from './ApprovalDock';
import { computeKeyboardViewport } from '@/lib/viewport-geometry.mjs';
import { bindSettingsPull, getSwipeAction } from '@/lib/mobile-swipe.mjs';
import { viewportSample } from '@/lib/viewport-diagnostics.mjs';

type SidebarItem={key:string;threadId:string|null;codexThreadId:string|null;title:string;updatedAt:string};
const MessageStream=React.memo(ConversationMessages);

async function api<T>(path:string,init?:RequestInit):Promise<T>{
 const controller=new AbortController();
 const abort=()=>controller.abort();
 if(init?.signal?.aborted)abort();
 init?.signal?.addEventListener('abort',abort);
 const timer=window.setTimeout(abort,30000);
 try{
 const response=await fetch(path,{cache:'no-store',...init,signal:controller.signal,headers:{...(init?.body?{'Content-Type':'application/json'}:{}),...init?.headers}});
 const body=await response.json();if(!response.ok)throw new Error(body.error||`HTTP ${response.status}`);return body as T;
 }catch(error){
  if(controller.signal.aborted&&!init?.signal?.aborted)throw Error('連線逾時，請確認操作結果後再試');
  throw error;
 }finally{window.clearTimeout(timer);init?.signal?.removeEventListener('abort',abort);}
}
const historyPage=30;
async function readConversation(id:string,signal:AbortSignal,limit:number){
 const url='/api/native-threads/'+encodeURIComponent(id);
 const {thread}=await api<{thread:NativeThread}>(url+'?recent='+limit,{signal});
 if(thread.id!==id)throw new Error('對話識別碼不符');
 let cursor=thread.nextCursor;
 while(cursor!=null && cursor>0){
  const page=await api<{thread:NativeThread}>(url+'?cursor='+cursor,{signal});
  if(page.thread.id!==id)throw new Error('對話識別碼不符');
  thread.items.push(...page.thread.items);
  const next=page.thread.nextCursor;
  if(next!=null && next<=cursor)throw new Error('無法繼續讀取對話');
  cursor=next;
 }
 return thread;
}
const post=(path:string,data:unknown)=>api<Record<string,unknown>>(path,{method:'POST',body:JSON.stringify(data)});
function quotaResetTime(value:number|null){
 if(!value||!Number.isFinite(value)||value<0)return '未提供';
 const date=new Date(value<1e12?value*1000:value);
 if(!Number.isFinite(date.getTime()))return '未提供';
 return date.toLocaleString('zh-TW',{month:'numeric',day:'numeric',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
}

const subscribeDebugFlag=()=>()=>{};
const getDebugFlag=()=>new URLSearchParams(window.location.search).has('viewportDebug');
const finishStates=['completed','failed','cancelled','interrupted'];

type FileTreeProps={projectId:string;folder:string;onInsert:(path:string)=>void};
function FileList({files,...props}:FileTreeProps&{files:FileNode[]}){
 return <div className="file-tree">{files.map(file=><FileRow {...props} file={file} key={file.name}/>)}</div>;
}
function FileRow({file,projectId,folder,onInsert}:FileTreeProps&{file:FileNode}){
 const [open,setOpen]=useState(false);
 const [children,setChildren]=useState<FileNode[]|null>(null);
 const [failed,setFailed]=useState(false);
 const path=folder?folder+'/'+file.name:file.name;
 const directory=file.type==='directory';
 async function activate(){
  if(!directory){onInsert(path);return;}
  if(open&&!failed){setOpen(false);return;}
  setOpen(true);setFailed(false);
  if(children)return;
  try{
   const data=await api<{files:FileNode[]}>('/api/projects/'+projectId+'/inspect?folder='+encodeURIComponent(path));
   setChildren(data.files);
  }catch{setFailed(true);}
 }
 return <div>
  <button className="file-row" type="button" title={directory?path:'插入路徑 '+path}
   aria-expanded={directory?open:undefined} style={{paddingLeft:10+Math.min(path.split('/').length-1,6)*12}} onClick={()=>void activate()}>
   {directory?open?<ChevronDown size={13}/>:<ChevronRight size={13}/>:<span className="file-chevron"/>}
   {directory?<FolderClosed size={15} className="folder-glyph"/>:<FileCode2 size={14} className="file-glyph"/>}<span>{file.name}</span>
  </button>
  {directory&&open&&(children?.length?<FileList projectId={projectId} folder={path} files={children} onInsert={onInsert}/>:
   <p className="file-hint">{failed?'讀取失敗，點資料夾重試':children?'沒有可顯示的檔案':'載入中…'}</p>)}
 </div>;
}

const record=(value:unknown):Record<string,unknown>=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};
const label=(value:unknown):string=>typeof value==='string'?value:'';
function SkillDirectory({items,onUse}:{items:unknown[],onUse:(name:string)=>void}){
 return <div className="v2-directory">{items.map((item,i)=>{const row=record(item);const name=label(row.name);
  return <div className="v2-directory-card" key={name||i}><div className="v2-directory-heading"><strong>{name||'未命名 Skill'}</strong><span>{row.enabled===false?'已停用':'可用'}</span></div>
  <p>{label(row.description)||'這個 Skill 未提供描述。'}</p>
  <button type="button" className="outline-btn" disabled={!name||row.enabled===false} onClick={()=>onUse(name)}>插入訊息</button></div>;})}<ScrollJumps front="dialog" inline/></div>;
}
function McpDirectory({items}:{items:unknown[]}){
 return <div className="v2-directory">{items.map((item,i)=>{const row=record(item);const name=label(row.name);const tools=Array.isArray(row.tools)?row.tools:[];
  return <details className="v2-directory-card mcp-server" key={name||i}><summary><div className="v2-directory-heading"><strong>{name||'未命名伺服器'}</strong><span>{label(row.status)||'狀態未知'}</span></div>
  <small>{tools.length} 項工具</small></summary>{tools.map((tool,j)=>{const t=record(tool);return <details key={j}><summary>{label(t.name)||'工具'}</summary><p>{label(t.description)||'沒有描述'}</p></details>})}</details>;})}<ScrollJumps front="dialog" inline/></div>;
}

// Keep the outgoing panel mounted for its exit, without delaying close actions.
function usePanelContent<T>(active:T|null){
 const [last,setLast]=useState(active);
 if(active!==null && active!==last)setLast(active);
 useEffect(()=>{
  if(active!==null || last===null)return;
  // Fallback for disabled or cancelled animations.
  const timer=window.setTimeout(()=>setLast(null),
   window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:2500);
  return ()=>window.clearTimeout(timer);
 },[active,last]);
 function onExit(event:React.AnimationEvent){
  if(active===null && event.animationName==='panel-exit')setLast(null);
 }
 return [active??last,onExit] as const;
}

export default function Workspace(){
 const {phase,generation}=useForeground();
 const ready=phase==='ready';
 const [auth,setAuth]=useState<'checking'|'login'|'ready'>('checking');const [configured,setConfigured]=useState(true);
 const [password,setPassword]=useState('');const [loginBusy,setLoginBusy]=useState(false);
 const [project,setProject]=useState<Project|null>(null);
 const [threads,setThreads]=useState<ThreadSummary[]>([]);const [thread,setThread]=useState<Thread|null>(null);
 const [{events,layout},setEvents]=useState(()=>eventState());
 const [syncFailed,setSyncFailed]=useState(false);
 const [native,setNative]=useState<NativeThread|null>(null);const [nativeThreads,setNativeThreads]=useState<{id:string;title:string;name?:string|null;updatedAt:string}[]>([]);const [codexStatus,setCodexStatus]=useState<CodexStatus|null>(null);
 const [inspection,setInspection]=useState<{files:FileNode[];status:string;diff:string;gitError?:string;revision?:number}|null>(null);
 const [inspecting,setInspecting]=useState(false);
 const [inspectError,setInspectError]=useState('');
 const [directoryQuery,setDirectoryQuery]=useState('');
 const [quota,setQuota]=useState<{windows:CodexStatus['usageWindows'];time:string}|null>(null);
 const [quotaState,setQuotaState]=useState<'idle'|'loading'|'error'>('idle');
 async function refreshQuota(){
  if(quotaState==='loading')return;
  setQuotaState('loading');
  try{
   const status=await api<CodexStatus>('/api/codex/status',{cache:'no-store',signal:AbortSignal.timeout(20000)});
   if(!status.usageWindows.length)throw Error('No usage data');
   setQuota({windows:status.usageWindows,time:new Date().toLocaleString('zh-TW',{hour12:false})});
   setQuotaState('idle');
  }catch{setQuotaState('error');}
 }
 const [checkingHealth,setCheckingHealth]=useState(false);
 const inspectionId=useRef(0);
 const [rightTab,setRightTab]=useState<'files'|'changes'|'output'>('files');
 const [desktopCollapsed,setDesktopCollapsed]=useState(false);
 const [sidebarOpen,setSidebarOpen]=useState(false);const [rightOpen,setRightOpen]=useState(false);
 // Native scroll snap owns the swipe. Reset only the previous row's
 // horizontal offset so the conversation list keeps its vertical position.
 const swipedRow=useRef<HTMLDivElement|null>(null);
 // Scroll events emitted by a closing row must not close the newly opened one.
 const closingRows=useRef(new Set<HTMLDivElement>());
 const closeSwipedRow=useCallback((animate=false)=>{
  const row=swipedRow.current;
  if(!row)return;
  swipedRow.current=null;
  if(!row.isConnected||row.scrollLeft<=0)return;
  const smooth=animate&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(smooth)closingRows.current.add(row);
  row.scrollTo({left:0,behavior:smooth?'smooth':'instant'});
 },[]);
 useEffect(()=>{
  closeSwipedRow();
  for(const row of closingRows.current)row.scrollTo({left:0,behavior:'instant'});
  closingRows.current.clear();
 },[sidebarOpen,desktopCollapsed,closeSwipedRow]);
 function onThreadScroll(event:React.UIEvent<HTMLDivElement>){
  const row=event.currentTarget;
  if(row.scrollLeft<=0){
   closingRows.current.delete(row);
   if(swipedRow.current===row)swipedRow.current=null;
   return;
  }
  if(swipedRow.current===row||closingRows.current.has(row))return;
  closeSwipedRow(true);
  swipedRow.current=row;
 }
 const [activeModal,setModal]=useState<'actions'|'rename'|'delete'|'settings'|'settings-model'|'search'|'model'|'sandbox'|'skills'|'mcp'|null>(null);
 const [targetThread,setTargetThread]=useState<SidebarItem|null>(null);
 const [changing,setChanging]=useState(false);
 const [actionError,setActionError]=useState('');
 const closeModal=useCallback(()=>{
  if(changing)return;
  setModal(current=>current==='settings-model'?'settings':null);
 },[changing]);
 const dialogPanel=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if((activeModal==='settings'||activeModal==='settings-model'||activeModal==='model')&&dialogPanel.current)return bindSettingsPull(dialogPanel.current,closeModal);
 },[activeModal,closeModal]);
 const [modal,onModalExit]=usePanelContent(activeModal==='settings-model'?'model':activeModal);
 const [showRight,onRightExit]=usePanelContent(rightOpen?true:null);
 const [modelPickerStep,setModelPickerStep]=useState<'model'|'effort'>('model');
 const settingsScroll=useRef(0);
 function openSettingsModel(){
  const panel=dialogPanel.current;
  if(panel){
   settingsScroll.current=panel.scrollTop;
   panel.style.setProperty('--settings-height',panel.getBoundingClientRect().height+'px');
  }
  setModelPickerStep('model');
  setModal('settings-model');
 }
 // A nested selection changes the page inside the existing sheet, never its backdrop.
 const page=modal==='model'?modelPickerStep:modal;
 const previousPage=useRef<typeof page>(null);
 useLayoutEffect(()=>{
  const from=previousPage.current;
  previousPage.current=page;
  const panel=dialogPanel.current;
  if(!panel||!from||!page||from===page)return;
  // A completed drag can return to another page without unmounting the sheet.
  panel.removeAttribute("data-pulling");
  panel.style.removeProperty("translate");
  panel.scrollTop=page==='settings'?settingsScroll.current:0;
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const body=panel.querySelector(':scope > .quick-options, :scope > .settings-content, :scope > .thread-edit');
  const back=page==='settings'||from==='effort';
  const animation=body?.animate?.([
   {opacity:0.45,transform:'translateX('+(back?-12:12)+'px)'},
   {opacity:1,transform:'translateX(0)'}
  ],{duration:165,easing:'ease-out'});
  return ()=>animation?.cancel();
 },[page]);
 const [search,setSearch]=useState('');const [prompt,setPrompt]=useState('');const [sandbox,setSandbox]=useState('workspace-write');const [model,setModel]=useState('');const [effort,setEffort]=useState('');
 const [connected,setConnected]=useState(false);const [version,setVersion]=useState('');
 const [loading,setLoading]=useState(false);const [submitting,setSubmitting]=useState(false);const [error,setError]=useState('');
 const [historyTruncated,setHistoryTruncated]=useState(false);
 const [skillData,setSkillData]=useState<{supported:boolean;items:unknown[];message?:string}|null>(null);
 const [mcpData,setMcpData]=useState<{supported:boolean;items:unknown[];message?:string}|null>(null);
 const focusSearch=useCallback((input:HTMLInputElement|null)=>{input?.focus({preventScroll:true});},[]);
 const viewportDebug=useSyncExternalStore(subscribeDebugFlag,getDebugFlag,()=>false);
 const chatScrollRef=useRef<HTMLDivElement>(null);
 const closeToBottom=useRef(true);
 const updateScrollPosition=useCallback(()=>{
  const chat=chatScrollRef.current;
  if(chat)closeToBottom.current=atChatBottom(chat);
 },[]);
 const threadIdRef=useRef<string|null>(null);
 const selection=useRef(0);
 const [visibleTurns,setVisibleTurns]=useState(historyPage);
 const historyLimit=useRef(historyPage);
 const anchor=useRef<{node:Element;top:number}|null>(null);
 const historyRequest=useRef<AbortController|null>(null);
 useEffect(()=>()=>historyRequest.current?.abort(),[]);
 const gestureStart=useRef<{x:number;y:number;t:number;width:number;protectedTarget:boolean}|null>(null);
 const handleSwipeStart=(e:React.TouchEvent<HTMLElement>)=>{
  if(e.touches.length!==1 || window.innerWidth>767 || sidebarOpen || modal || rightOpen){gestureStart.current=null;return;}
  const target=e.target as Element;
  const protectedTarget=Boolean(target.closest('button,a,input,textarea,select,pre,code,[contenteditable="true"],.composer-actions,.composer-tools,.approval-card,.tool-output,.git-output'));
  const touch=e.touches[0];
  gestureStart.current={x:touch.clientX,y:touch.clientY,t:Date.now(),width:window.innerWidth,protectedTarget};
 };
 const handleSwipeEnd=(e:React.TouchEvent<HTMLElement>)=>{
  const start=gestureStart.current;gestureStart.current=null;
  if(!start||!e.changedTouches.length)return;
  const touch=e.changedTouches[0];
  const action=getSwipeAction({startX:start.x,startY:start.y,endX:touch.clientX,endY:touch.clientY,
   elapsedMs:Date.now()-start.t,width:start.width,protectedTarget:start.protectedTarget});
  if(action==='conversations'){setSidebarOpen(true);setRightOpen(false);}
 };
 useEffect(()=>{void api<{authenticated:boolean,configured:boolean}>('/api/auth').then(x=>{setConfigured(x.configured);setAuth(x.authenticated?'ready':'login');}).catch(()=>setAuth('login'));},[]);
 useEffect(()=>{document.documentElement.dataset.theme='dark';try{localStorage.removeItem('codex-web-theme')}catch{/* Safari private mode */}},[]);
 // iOS Safari moves the visual viewport when the keyboard opens.
 // Keep the shell aligned during dismissal, even if iOS misses its last resize.
 useEffect(()=>{
  const root=document.documentElement;
  const viewport=window.visualViewport;

  let frame=0;
  let timers:ReturnType<typeof setTimeout>[]=[];
  let wasOpen=false;
  let blurSettled=false;
  let settleChat=false;
  let dismissal:number|undefined;
  let baseline=Math.max(window.innerHeight,viewport?.height||0);
  const sync=()=>{
   cancelAnimationFrame(frame);
   frame=requestAnimationFrame(()=>{
    const active=document.activeElement;
    const focused=active instanceof HTMLElement && active.matches('input, textarea, [contenteditable="true"]');
    const vheight=viewport?.height||window.innerHeight;
    if(!focused)baseline=Math.max(baseline,vheight,window.innerHeight);
    const state=computeKeyboardViewport({visualHeight:vheight,layoutHeight:window.innerHeight,
     baselineHeight:baseline,focused,wasOpen,blurSettled,scale:viewport?.scale||1,offsetTop:viewport?.offsetTop||0});
    wasOpen=state.keyboardOpen;
    root.dataset.keyboardOpen=String(state.keyboardOpen);
    root.style.setProperty('--chat-visible-height',state.height);
    root.style.setProperty('--v2-height',state.height);
    root.style.setProperty('--chat-viewport-top',state.top);
    root.style.setProperty('--chat-safe-bottom',state.keyboardOpen?'0px':'env(safe-area-inset-bottom,0px)');
    root.style.setProperty('--v2-bottom',state.keyboardOpen?'0px':'env(safe-area-inset-bottom,0px)');
    // Only undo a document pan. Chat and results have their own scroll positions.
    if(!focused&&blurSettled&&window.scrollY!==0&&(viewport?.scale??1)===1){
     window.scrollTo({top:0,behavior:'instant'});
    }
    if(settleChat){
     settleChat=false;
     const chat=chatScrollRef.current;
     if(chat&&!focused&&!state.keyboardOpen&&closeToBottom.current&&atChatBottom(chat)){
      // Refresh the iOS scroll layer after the keyboard changes the scroll range.
      const restore=pauseMomentum(chat);
      try{scrollToLatest(chat);}finally{restore();}
     }
    }
    if(new URLSearchParams(location.search).has('viewportDebug')){
     const app=document.querySelector('.app')?.getBoundingClientRect();
     const composerRect=document.querySelector('.composer-wrap')?.getBoundingClientRect();
     const record=viewportSample({innerHeight:innerHeight,scrollY:scrollY,
      visualHeight:viewport?.height??null,offsetTop:viewport?.offsetTop??null,
      pageTop:viewport?.pageTop??null,scale:viewport?.scale??1,
      appTop:app?.top??null,appBottom:app?.bottom??null,
      composerTop:composerRect?.top??null,composerBottom:composerRect?.bottom??null,focused});
     try{
      const key='codex-viewport-diagnostic-v1';
      const history=JSON.parse(sessionStorage.getItem(key)||'[]') as unknown[];
      sessionStorage.setItem(key,JSON.stringify([...history.slice(-59),{at:Date.now(),...record}]));
     }catch{/* Safari private mode */}
    }
   });
  };
  const resync=()=>{sync();timers.forEach(clearTimeout);timers=[setTimeout(sync,70),setTimeout(sync,220),setTimeout(sync,450)];};
  // Unlike the resize debounce, this deadline cannot be extended by stale
  // visualViewport notifications. Refocusing cancels the dismissal.
  const focusIn=(event:FocusEvent)=>{
   if(!(event.target instanceof HTMLElement)||!event.target.matches('input,textarea,[contenteditable="true"]'))return;
   window.clearTimeout(dismissal);
   blurSettled=false;
   settleChat=false;
   resync();
  };
  const focusOut=(event:FocusEvent)=>{
   resync();
   if(!(event.target instanceof HTMLElement)||!event.target.matches('input,textarea,[contenteditable="true"]'))return;
   window.clearTimeout(dismissal);
   const fromPrompt=event.target.id==="prompt"&&wasOpen;
   dismissal=window.setTimeout(()=>{blurSettled=true;settleChat=fromPrompt;resync();},550);
  };
  const orient=()=>{wasOpen=false;baseline=0;resync();};
  resync();
  viewport?.addEventListener('resize',resync);
  viewport?.addEventListener('scroll',resync);
  window.addEventListener('resize',resync);
  window.addEventListener('orientationchange',orient);
  document.addEventListener('focusin',focusIn);
  document.addEventListener('focusout',focusOut);
  const onShow=()=>{if(!document.hidden){wasOpen=false;resync();}};document.addEventListener('visibilitychange',onShow);window.addEventListener('pageshow',onShow);
  return ()=>{
   window.clearTimeout(dismissal);cancelAnimationFrame(frame);timers.forEach(clearTimeout);
   viewport?.removeEventListener('resize',resync);
   viewport?.removeEventListener('scroll',resync);
   window.removeEventListener('resize',resync);window.removeEventListener('orientationchange',orient);
   window.removeEventListener('pageshow',onShow);document.removeEventListener('visibilitychange',onShow);
   document.removeEventListener('focusin',focusIn);document.removeEventListener('focusout',focusOut);
   delete root.dataset.keyboardOpen;
   root.style.removeProperty('--chat-visible-height');root.style.removeProperty('--chat-safe-bottom');root.style.removeProperty('--v2-height');root.style.removeProperty('--v2-bottom');
   root.style.removeProperty('--chat-viewport-top');
  };
 },[]);
 useEffect(()=>{
   if(modal!=='skills'&&modal!=='mcp')return;
   let active=true;
   const kind=modal;
   void api<{supported:boolean;items:unknown[];message?:string}>(`/api/codex/${kind}`).then(data=>{
    if(!active)return;
    if(kind==='skills')setSkillData(data);
    else setMcpData(data);
   }).catch(()=>{
    if(!active)return;
    const fallback={supported:false,items:[],message:'無法向 Codex App Server 讀取資料'};
    if(kind==='skills')setSkillData(fallback);else setMcpData(fallback);
   });
   return()=>{active=false;};
 },[modal]);
 useEffect(()=>{document.body.classList.toggle('drawer-active',sidebarOpen||rightOpen||Boolean(modal));return()=>document.body.classList.remove('drawer-active');},[sidebarOpen,rightOpen,modal]);
 const [noticeOk,setNoticeOk]=useState(false);
 const noticeTimer=useRef<number|undefined>(undefined);
 const notify=useCallback((message:string,ok=false)=>{
  window.clearTimeout(noticeTimer.current);
  setNoticeOk(ok);setError(message);
  noticeTimer.current=window.setTimeout(()=>setError(''),ok?2200:6000);
 },[]);
 useEffect(()=>()=>window.clearTimeout(noticeTimer.current),[]);
 const loadThreads=useCallback(async(projectId:string)=>{const result=await api<{threads:ThreadSummary[]}>(`/api/threads?projectId=${encodeURIComponent(projectId)}`);setThreads(result.threads);return result.threads},[]);
 const loadThread=useCallback(async(id:string,older?:{thread:Thread;events:Record<string,EventRecord[]>})=>{
 const token=++selection.current;
 const limit=threadIdRef.current===id?historyLimit.current+(older?historyPage:0):historyPage;
 historyRequest.current?.abort();
 const controller=new AbortController();
 historyRequest.current=controller;
 const {signal}=controller;
 setLoading(true);
 try{const data=older??await api<{thread:Thread}>(`/api/threads/${id}?turns=1`,{signal});
  const loadJob=async(j:Job)=>{
   let gathered:EventRecord[]=[];
   let truncated=false;
   while(true){
    const after=gathered.at(-1)?.id??0;
    const res=await api<{events:EventRecord[],hasMore:boolean}>(`/api/jobs/${j.id}/history?after=${after}&compact=1`,{signal});
    gathered=appendEvents(gathered,res.events);
    if(gathered.length>2000){gathered.length=2000;truncated=true;break;}
    if(!res.hasMore||gathered.at(-1)?.id===after||!res.events.length)break;
   }
   return [j.id,gathered,truncated] as const;
  };
 const all=[];
 const nativeId=data.thread.codexThreadId;
 const history=nativeId?await readConversation(nativeId,signal,limit).catch(()=>null):null;
 if(signal.aborted)return;
 if(older&&nativeId&&!history)throw Error('無法載入更早的訊息，請重試');
 const planned=conversationTimeline(history?.items??[],data.thread.jobs,{},true);
 const needed=new Set(planned.slice(-limit).flatMap(entry=>'job' in entry?[entry.job.id]:[]));
 const jobs=data.thread.jobs.filter(job=>!older?.events[job.id]&&
  (needed.has(job.id)||!finishStates.includes(job.status)));
 for(let i=0;i<jobs.length;i+=4){
  if(signal.aborted)return;
  all.push(...await Promise.all(jobs.slice(i,i+4).map(loadJob)));
 }
 if(token===selection.current){
  if(threadIdRef.current!==id){closeToBottom.current=true;threadIdRef.current=id;}
  const rows=Object.fromEntries(all.map(([jobId,items])=>[jobId,items]));
  const truncated=all.some(([, ,cut])=>cut);
  if(older){
   const node=chatScrollRef.current?.querySelector('.v2-turn .v2-message');
   if(node)anchor.current={node,top:node.getBoundingClientRect().top};
   setEvents(current=>eventState({...rows,...current.events}));
   if(truncated)setHistoryTruncated(true);
  }else{
   setThread(data.thread);
   setEvents(eventState(rows));
   setHistoryTruncated(truncated);
  }
  historyLimit.current=limit;
  setVisibleTurns(limit);
  setSyncFailed(Boolean(nativeId&&!history));
  setNative(previous=>history??(nativeId&&previous?.id===nativeId?previous:null));
 }}
 catch(e){
  if(!signal.aborted&&token===selection.current)notify(String(e));
  controller.abort();
 }finally{
  if(historyRequest.current===controller)historyRequest.current=null;
  if(token===selection.current)setLoading(false);
 }
 },[notify]);
 const refreshInspection=useCallback(async(id:string)=>{
  const request=++inspectionId.current;
  setInspecting(true);setInspectError('');
  try{
   const result=await api<NonNullable<typeof inspection>>('/api/projects/'+id+'/inspect');
   if(request===inspectionId.current)setInspection({...result,revision:request});
  }catch{
   if(request===inspectionId.current)setInspectError('工作區讀取失敗，請重新整理。');
  }finally{if(request===inspectionId.current)setInspecting(false);}
 },[]);
 async function checkHealth(){
  setCheckingHealth(true);
  try{
   const next=await api<{connected:boolean;version:string}>('/api/health');
   setConnected(next.connected);setVersion(next.version);
   notify(next.connected?'Codex CLI 可以使用':'無法執行 Codex CLI',next.connected);
  }catch{setConnected(false);notify('無法連接伺服器');}
  finally{setCheckingHealth(false);}
 }
 function insertPrompt(text:string){
  setPrompt(prev=>prev+(prev&&!/\s$/.test(prev)?' ':'')+text+' ');
  setModal(null);setSidebarOpen(false);setRightOpen(false);
  document.getElementById('prompt')?.focus({preventScroll:true});
 }
 const loadProject=useCallback(async(p:Project,selectFirst=true)=>{historyRequest.current?.abort();selection.current++;threadIdRef.current=null;setLoading(false);setProject(p);setThread(null);setNative(null);setThreads([]);setEvents(eventState());setHistoryTruncated(false);setSidebarOpen(false);
 try{const list=await loadThreads(p.id);if(selectFirst&&list[0])await loadThread(list[0].id);void refreshInspection(p.id);}catch(e){notify(String(e));}
 },[loadThreads,loadThread,notify,refreshInspection]);
 const init=useCallback(async()=>{try{const [{projects:ps},health,status,nativeData]=await Promise.all([api<{projects:Project[]}>('/api/projects'),api<{connected:boolean;version:string}>('/api/health'),api<CodexStatus>('/api/codex/status').catch(()=>null),api<{threads:{id:string;title:string;updatedAt:string}[]}>('/api/native-threads').catch(()=>({threads:[]}))]);setConnected(health.connected);setVersion(health.version);setCodexStatus(status);
 if(status?.usageWindows.length)setQuota({windows:status.usageWindows,time:new Date().toLocaleString('zh-TW',{hour12:false})});
 if(status){
   const saved=restoreModel(status.models);
   setModel(saved);
   setEffort(restoreEffort(status.models.find(m=>m.id===(saved||status.defaultModel))));
  }setNativeThreads(nativeData.threads);
 if(ps[0])await loadProject(ps[0]);else notify('尚未設定固定工作區'); }
 catch(e){notify(e instanceof Error?e.message:'無法連線至伺服器');}},[loadProject,notify]);
 useEffect(()=>{if(auth!=='ready')return;const timer=window.setTimeout(()=>{void init();},0);return()=>window.clearTimeout(timer);},[auth,init]);

 useEffect(()=>{const onKey=(e:KeyboardEvent)=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();setSearch('');setModal('search');}if(e.key==='Escape'){closeModal();if(activeModal)return;setSidebarOpen(false);setRightOpen(false);}};window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey);},[closeModal,activeModal]);
 useEffect(()=>{
  if(auth!=='ready')return;
  const abort=new AbortController();
  const refreshList=()=>{
   if(document.hidden)return;
   void api<{threads:typeof nativeThreads}>('/api/native-threads',{signal:abort.signal})
    .then(result=>setNativeThreads(result.threads))
    .catch(()=>{if(!abort.signal.aborted)notify('未能更新原生對話清單');});
  };
  if(sidebarOpen)refreshList();
  document.addEventListener('visibilitychange',refreshList);
  window.addEventListener('focus',refreshList);
  return ()=>{
   abort.abort();
   document.removeEventListener('visibilitychange',refreshList);
   window.removeEventListener('focus',refreshList);
  };
 },[auth,sidebarOpen,notify]);
 const displayJobs=useMemo(()=>jobsWithLiveStatus(thread?.jobs??[],layout),[thread?.jobs,layout]);
 const activeJob=displayJobs.find(job=>job.status==='running'||job.status==='queued')||null;
 const scope=thread?.id||project?.id||'';
 const [pendingDraft,setDraft]=useState<Draft|null>(null);
 const [progress,setProgress]=useState('');
 const draft:Draft=pendingDraft?.scope===scope?pendingDraft:{scope,files:[],goal:false};
 const goalState=useMemo(()=>{
  for(const job of [...(thread?.jobs||[])].reverse()){
   const rows=events[job.id]||[];
   for(let i=rows.length-1;i>=0;i--){
    if(rows[i].id<=(thread?.goal?.id??0))break;
    if(rows[i].type==='goal.updated')return rows[i].payload;
   }
  }
  return thread?.goal?.payload;
 },[thread?.jobs,thread?.goal,events]);
 function addFiles(incoming:File[]){
  if(submitting)return;
  const files=[...draft.files,...incoming];
  if(files.length>4||files.some(f=>!f.size)||files.reduce((n,f)=>n+f.size,0)>100*1024*1024){
   notify('最多 4 個非空附件，合計上限 100 MiB');return;
  }
  setDraft({...draft,files});
 }
 const sidebarThreads=useMemo(()=>{
  const nativeById=new Map(nativeThreads.map(item=>[item.id,item]));const knownNativeIds=new Set<string>();
  const combined:SidebarItem[]=threads.map(item=>{if(item.codexThreadId)knownNativeIds.add(item.codexThreadId);const nativeItem=item.codexThreadId?nativeById.get(item.codexThreadId):null;return {key:`web-${item.id}`,threadId:item.id,codexThreadId:item.codexThreadId,title:nativeItem?.name||(item.customTitle?item.title:nativeItem?.title||item.title),updatedAt:nativeItem?.updatedAt||item.updatedAt};});
  for(const item of nativeThreads)if(!knownNativeIds.has(item.id))combined.push({key:`native-${item.id}`,threadId:null,codexThreadId:item.id,title:item.title,updatedAt:item.updatedAt});
  return combined.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
 },[threads,nativeThreads]);
 const fullTimeline=useMemo(()=>conversationTimeline(native?.items??[],displayJobs,layout),[native,displayJobs,layout]);
 const timeline=useMemo(()=>fullTimeline.slice(-visibleTurns),[fullTimeline,visibleTurns]);
 const hasOlder=fullTimeline.length>visibleTurns;
 function showOlder(){
  if(thread&&hasOlder&&!loading&&!historyRequest.current)void loadThread(thread.id,{thread,events});
 }
 useLayoutEffect(()=>{
  const saved=anchor.current;
  anchor.current=null;
  const chat=chatScrollRef.current;
  if(chat&&saved&&chat.contains(saved.node)){
   chat.scrollTop+=saved.node.getBoundingClientRect().top-saved.top;
   updateScrollPosition();
  }
 },[visibleTurns,updateScrollPosition]);
 const jobIds=thread?.jobs.filter(j=>!finishStates.includes(j.status)).map(j=>j.id).join(',')||'';
 useEffect(()=>{if(!ready||!thread||!jobIds)return;
 const live=jobIds.split(',').filter(Boolean).map(id=>{
   const current=events[id]||[];const cursor=current.at(-1)?.id||0;const stream=new EventSource(`/api/jobs/${id}/events?after=${cursor}&compact=1`);
   let frame=0;
   let pending:EventRecord[]=[];
   const flush=()=>{
    frame=0;
    const batch=pending;
    pending=[];
    setEvents(previous=>receiveBatch(previous,id,batch));
   };
   stream.onmessage=message=>{
    const data=JSON.parse(message.data) as EventRecord|EventRecord[];
    const batch=Array.isArray(data)?data:[data];
    pending.push(...batch);
    if(batch.some(item=>item.type==='webui.finished')){
     stream.close();
     cancelAnimationFrame(frame);
     flush();
     void loadThread(thread.id);
     if(project){void loadThreads(project.id);void refreshInspection(project.id);}
    }else if(!frame)frame=requestAnimationFrame(flush);
   };
   // EventSource resumes with Last-Event-ID after a transient disconnect.
   let retry:number|undefined;
   stream.onerror=()=>{retry??=window.setTimeout(()=>{retry=undefined;void loadThread(thread.id);},1600);};
   stream.onopen=()=>{window.clearTimeout(retry);retry=undefined;};
   return ()=>{stream.close();cancelAnimationFrame(frame);window.clearTimeout(retry);};
 });return()=>live.forEach(close=>close());
 // Do not re-create streams per incoming event (cursor only used at connection time).
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[jobIds,thread?.id,project?.id,loadThread,loadThreads,ready,generation]);
 useEffect(()=>{
  const id=thread?.codexThreadId;
  // The job stream already carries these updates. Refresh native history once on finish.
  if(!ready||!id||jobIds)return;
  let disposed=false;
  const controller=new AbortController();
  let pending=false;
  let again=false;
  const refresh=async()=>{
   if(disposed||document.hidden)return;
   if(pending){again=true;return;}
   pending=true;
   const token=selection.current;
   try{
    const history=await readConversation(id,controller.signal,visibleTurns);
    if(!disposed&&token===selection.current){setNative(history);setSyncFailed(false);}
   }catch{
    if(!disposed&&token===selection.current)setSyncFailed(true);
   }finally{
    pending=false;
    if(again){again=false;void refresh();}
   }
  };
  const stream=new EventSource('/api/native-threads/'+encodeURIComponent(id)+'/events');
  stream.onmessage=()=>{void refresh();};
  let reconnecting=false;
  stream.onerror=()=>{reconnecting=true;};
  stream.onopen=()=>{if(reconnecting){reconnecting=false;void refresh();}};
  const retry=window.setInterval(()=>{if(reconnecting)void refresh();},30000);
  if(generation>0)void refresh();
  return ()=>{
   disposed=true;controller.abort();stream.close();window.clearInterval(retry);

  };
 },[thread?.codexThreadId,jobIds,ready,generation,visibleTurns]);
 useEffect(()=>{
  const chat=chatScrollRef.current;
  if(chat&&closeToBottom.current)scrollToLatest(chat);
  updateScrollPosition();
 },[thread?.id,thread?.jobs.length,events,native?.items.length,updateScrollPosition]);
 useEffect(()=>{
  const chat=chatScrollRef.current;
  if(!chat)return;
  const observer=new ResizeObserver(()=>{
   if(closeToBottom.current)scrollToLatest(chat);
   updateScrollPosition();
  });
  observer.observe(chat);
  if(chat.firstElementChild)observer.observe(chat.firstElementChild);
  return ()=>observer.disconnect();
 },[auth,thread?.id,updateScrollPosition]);
 async function login(e:React.FormEvent){e.preventDefault();setLoginBusy(true);try{await post('/api/auth',{password});setPassword('');setAuth('ready');}catch(e){notify(e instanceof Error?e.message:'登入失敗');}finally{setLoginBusy(false);}}
 async function newThread(){if(!project){await init();return;}try{const data=await post('/api/threads',{projectId:project.id});const t=data.thread as Thread;historyRequest.current?.abort();selection.current++;threadIdRef.current=null;setVisibleTurns(historyPage);setLoading(false);setThreads(x=>[{id:t.id,projectId:t.projectId,title:t.title,updatedAt:t.updatedAt,codexThreadId:null,modelRoute:null},...x]);setThread(t);setSyncFailed(false);setNative(null);setEvents(eventState());setHistoryTruncated(false);setSidebarOpen(false);setPrompt('');}catch(e){notify(String(e));}}
 async function selectNative(codexThreadId:string){if(!project)return;try{const data=await post('/api/threads',{projectId:project.id,codexThreadId});const current=data.thread as Thread;await loadThreads(project.id);await loadThread(current.id);setSidebarOpen(false);}catch(e){notify(e instanceof Error?e.message:'無法開啟原生對話');}}
 async function submit(resume=false){
 const content=prompt.trim()||(resume?'繼續目前的目標':draft.files.length?'請查看附件':'');
 if(!project||!content||submitting||activeJob?.status==='queued')return;
 if(draft.goal&&!resume&&(!prompt.trim()||content.length>4000)){notify('請輸入 1 至 4000 字元的目標');return;}
 const selectionToken=selection.current;
 const field=document.activeElement;
 if(field instanceof HTMLTextAreaElement&&field.id==='prompt'&&
    (window.matchMedia('(pointer: coarse)').matches||document.documentElement.dataset.keyboardOpen==='true')){
  field.blur();
 }
 setSubmitting(true);try{
 let current=thread;
 if(!current){
  const data=await post('/api/threads',{projectId:project.id});current=data.thread as Thread;
  if(selection.current!==selectionToken)return;
  setThread(current);setDraft({...draft,scope:current.id});
 }
 const attachments=await uploadFiles(current.id,draft.files,setProgress,notify);
 const goal=resume?'resume':draft.goal?'start':'';
 if(activeJob){
  await post(`/api/jobs/${activeJob.id}/steer`,{prompt:content,attachments});
  setDraft(null);
  setPrompt(value=>value===prompt?'':value);
  notify('已追加指示',true);
  return;
 }

 const requestKey=globalThis.crypto?.randomUUID?.()||`webui-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
 const data=await post(`/api/threads/${current!.id}/turns`,{prompt:content,sandbox,model,effort,requestKey,attachments,goal});
 setDraft(null);
 setPrompt(value=>value===prompt?'':value);const job=data.job as Job;
 setThread(s=>s&&s.id===current!.id?{...s,title:s.title==='新的對話'?content.slice(0,36):s.title,jobs:[...s.jobs,job]}:s);
 await loadThreads(project.id);
 }catch(e){notify(e instanceof Error?e.message:'發送失敗');}finally{setSubmitting(false);setProgress('');}}
 async function stop(){if(!activeJob)return;try{await post(`/api/jobs/${activeJob.id}/cancel`,{});}catch(e){notify(String(e));}}
 async function approve(jobId:string,requestId:string,decision:'accept'|'acceptForSession'|'decline'){try{await post(`/api/jobs/${jobId}/approval`,{requestId,decision});}catch(e){notify(e instanceof Error?e.message:'無法處理批准');throw e;}}
 function manage(item:SidebarItem,action:'actions'|'rename'|'delete'){
  setTargetThread(item);setActionError('');setModal(action);
 }
 async function changeThread(title?:string){
  if(!targetThread||changing||!project)return;
  const target=targetThread;
  setChanging(true);setActionError('');
  try{
   const id=target.threadId??(await post('/api/threads',{projectId:project.id,codexThreadId:target.codexThreadId}) as {thread:Thread}).thread.id;
   const deleting=title===undefined;
   await api('/api/threads/'+encodeURIComponent(id),{
    method:deleting?'DELETE':'PATCH',
    body:JSON.stringify(deleting?{confirm:id,codexThreadId:target.codexThreadId}:{title})
   });
   if(deleting){
    setThreads(all=>all.filter(row=>row.id!==id));
    setNativeThreads(all=>all.filter(row=>row.id!==target.codexThreadId));
    if(thread?.id===id){
     historyRequest.current?.abort();selection.current++;threadIdRef.current=null;setLoading(false);
     setThread(null);setNative(null);setEvents(eventState());setSyncFailed(false);setHistoryTruncated(false);
    }
   }else{
    setNativeThreads(all=>all.map(item=>item.id===target.codexThreadId?{...item,name:title,title}:item));
    setThread(t=>t?.id===id?{...t,title,customTitle:true}:t);
    await loadThreads(project.id);
   }
   setModal(null);
   notify(deleting?'已刪除對話':'已重新命名',true);
  }catch(e){setActionError(e instanceof Error?e.message:'操作失敗');}
  finally{setChanging(false);}
 }
 const selectThread=async(id:string)=>{setSidebarOpen(false);await loadThread(id);};
 const activity=phase==='offline'?'連線中斷，正在重試':phase==='connecting'?'正在重新連線':
  loading?'正在載入對話':submitting?'正在送出':'';
 const activeTitle=useMemo(()=>thread?(sidebarThreads.find(item=>item.threadId===thread.id)?.title||thread.title):'新增對話',[thread,sidebarThreads]);
 const filtered=useMemo(()=>sidebarThreads.filter(item=>item.title.toLowerCase().includes(search.trim().toLowerCase())),[sidebarThreads,search]);
 const selectedModel=codexStatus?.models.find(m=>m.id===(model||codexStatus?.defaultModel));
 const modelDisplay=selectedModel?.name||model||codexStatus?.defaultModel||'預設模型';
 const modelEfforts=selectedModel?.reasoningEfforts||[];
 const cliBadge=connected?<><CircleCheck size={14}/><span>{version?'Codex CLI · '+version:'Codex CLI 已連接'}</span></>:<><CircleAlert size={14}/><span>Codex CLI 未連接</span></>;
 if(auth==='checking')return <main className="auth-page"><div className="loading-box"><LoaderCircle size={26} className="spin"/>正在連線至伺服器…</div></main>;
 if(auth==='login')return <main className="auth-page"><form onSubmit={login} className="login-card"><div className="login-icon"><Bot size={30}/></div><h1>Codex WebUI</h1><p>登入你的 Ubuntu Codex 工作空間</p>{!configured&&<div className="setup-warning"><CircleAlert size={17}/>尚未設定網站密碼。請在 Ubuntu 設定 WEBUI_PASSWORD_HASH。</div>}
 <label htmlFor="password">登入密碼</label><input id="password" type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="輸入網站密碼"/><button className="primary-button" disabled={loginBusy||!configured}>{loginBusy?<LoaderCircle size={16} className="spin"/>:<LockKeyhole size={16}/>}登入</button><span className="login-hint"><ShieldCheck size={14}/> 僅供私人 VPN 網路存取</span></form>{error&&<div role="alert" className="toast">{error}</div>}</main>;
 const modelButton=<button type="button" className="composer-model-trigger" aria-label="選擇模型與推理強度" aria-haspopup="dialog" title={modelDisplay+(effort?' · '+effort:'')} disabled={Boolean(activeJob)} onClick={()=>{setModelPickerStep('model');setModal('model');}}>
     <span className="composer-model-label">{modelDisplay}{effort?' · '+effort:''}</span><ChevronDown size={13}/>
    </button>;
 const sessionHeader=<div className="session-head"><div className="session-heading-group"><div className="session-title"><span>{activeTitle}</span></div><div className="session-subtitle">{activity?<span className="activity" role="status"><i aria-hidden="true"/>{activity}</span>:project?.path||'固定工作區'}</div>{!activity&&modelButton}</div>
   <div className="session-actions"><span className="project-branch"><GitBranch size={13}/> workspace</span><button type="button" className="outline-btn" aria-label={rightOpen?'關閉檔案檢視':'開啟檔案檢視'} aria-controls="right-panel" aria-expanded={rightOpen} onClick={()=>{setRightOpen(x=>!x);setSidebarOpen(false);}}><PanelRight size={20}/><span className="hide-small">檔案</span></button></div>
  </div>;
 return <div className="app">
 <header className="topbar"><button className="icon-btn hamburger" type="button" title="切換對話側欄" aria-controls="conversation-sidebar" onClick={()=>{
  if(window.matchMedia('(max-width:767px)').matches)setSidebarOpen(open=>!open);
  else setDesktopCollapsed(collapsed=>!collapsed);
 }}><PanelLeft size={19}/></button>
 <div className="brand"><span>Codex</span></div>
 <div className="mobile-session">{sessionHeader}</div>
 <button className="top-search" type="button" onClick={()=>{setSearch('');setModal('search');}}><Search size={16}/><span>搜尋對話...</span><span className="keycap">⌘ K</span></button>
 <div className="top-actions"><span className={`connected-label ${connected?'connected':'disconnected'}`}><span className="dot"/>{connected?'Codex 已連接':'Codex 離線'}</span><button className="icon-btn" title="設定" onClick={()=>setModal('settings')}><Settings2 size={21}/></button></div>
 </header>
 <div className="body">
 <aside id="conversation-sidebar" className={`sidebar ${sidebarOpen?'open':''} ${desktopCollapsed?'desktop-collapsed':''}`}>
  <button className="new-btn" onClick={()=>void newThread()}><Plus size={18}/>{project?'新增對話':'重新連接工作區'}</button>
  <nav className="conversation-tools" aria-label="工作區工具">
   <button type="button" onClick={()=>{setSearch('');setModal('search');}}><Search size={16}/>搜尋</button>
   <button type="button" onClick={()=>{setDirectoryQuery('');setModal('skills');}}><Code2 size={16}/>Skills</button>
   <button type="button" onClick={()=>{setDirectoryQuery('');setModal('mcp');}}><TerminalSquare size={16}/>MCP</button>
  </nav>
  <div className="workspace-path"><FolderGit2 size={15}/><span>{project?.path||'正在載入工作區…'}</span></div>
  <div className="sidebar-conversations"><div className="section"><div className="section-heading"><span>對話</span><span>{sidebarThreads.length}</span></div>
   {sidebarThreads.map(item=><div className="thread-row" key={item.key} onPointerDown={e=>closingRows.current.delete(e.currentTarget)} onScroll={onThreadScroll}><div className="thread-main"><button className={`thread ${thread?.id===item.threadId||(item.codexThreadId&&thread?.codexThreadId===item.codexThreadId)?'selected':''}`} onClick={()=>item.threadId?void selectThread(item.threadId):void selectNative(item.codexThreadId!)}><Code2 size={16}/><span className="thread-label">{item.title}</span></button>
    <button type="button" className="thread-more" aria-label={'管理對話 '+item.title} onClick={()=>manage(item,'actions')}><Ellipsis size={18}/></button>
    </div><div className="thread-swipe">
     <button type="button" aria-label="重新命名" onClick={()=>manage(item,'rename')}><Pencil size={18}/></button>
     <button type="button" aria-label="刪除對話" onClick={()=>manage(item,'delete')}><Trash2 size={18}/></button>
    </div></div>)}
   {!sidebarThreads.length&&<div className="empty-side">尚無對話紀錄</div>}
  </div>
  </div><div className="sidebar-footer"><span className={`status-dot ${connected?'ok':''}`}/><strong>Codex</strong><span>{connected?'已連接':'無法連接'}</span><span className="version">LOCAL</span></div>
 </aside>
 <div className={`scrim ${sidebarOpen?'active':''}`} onClick={()=>setSidebarOpen(false)}/>
 <main className="main" onTouchStart={handleSwipeStart} onTouchEnd={handleSwipeEnd} onTouchCancel={()=>{gestureStart.current=null;}}>
  <div className="desktop-session">{sessionHeader}</div>
  <div className="chat-scroll" ref={chatScrollRef} onScroll={e=>{
   updateScrollPosition();
   if(!closeToBottom.current&&e.currentTarget.scrollTop<180)showOlder();
  }}><div className="chat-content">
  {!project?<div className="welcome-screen"><div className="welcome-icon"><Bot size={31}/></div><h1>等待連接工作區</h1><p>確認 DEFAULT_PROJECT_PATH 指向這個 Codex 工作區即可開始使用。</p></div>:
   thread&&(timeline.length>0||syncFailed)?<>{historyTruncated&&<div className="error-box"><AlertCircle size={16}/>此對話的歷史事件過多，僅載入前 2,000 筆合併後的事件。</div>}{syncFailed&&thread.codexThreadId&&<div className="error-box">部分對話尚未同步。<button className="outline-btn sync-retry" type="button" onClick={()=>void loadThread(thread.id)}>重試</button></div>}
   {hasOlder&&<button className="history-more" type="button" disabled={loading} onClick={showOlder}>{loading?'載入中…':'載入更早的訊息'}</button>}
   <MessageStream timeline={timeline} events={events}/>
   {native?.usage&&<div className="token-usage">本對話累計 · 輸入 {native.usage.input_tokens||0} · 輸出 {native.usage.output_tokens||0} · 總計 {native.usage.total_tokens||0} tokens</div>}</>:<div className="empty-chat"><div className="empty-mark"><Bot size={32}/></div><h2>從一個指令開始</h2><p>Codex 將在 <strong>{project.name}</strong> 專案目錄中工作。</p><div className="example-prompts">{['檢查專案架構','執行測試','瞭解專案'].map(text=><button type="button" key={text} onClick={()=>insertPrompt(text)}>{text}</button>)}</div></div>}
   </div></div>
  <ApprovalDock jobs={thread?.jobs||[]} events={events} onApproval={approve}/>
  <div className="composer-wrap">
   <ComposerTools key={scope} draft={draft} change={setDraft} add={addFiles} busy={submitting||!project||activeJob?.status==='queued'} running={Boolean(activeJob)}
    goal={goalState} pause={()=>void stop()} resume={()=>void submit(true)} progress={progress}/>
   <form className="composer" onSubmit={e=>{e.preventDefault();void submit();}}>
   <label htmlFor="prompt" className="screen-reader-only">傳送訊息給 Codex</label>
   <textarea id="prompt" onPaste={e=>{if(e.clipboardData.files.length){e.preventDefault();addFiles(Array.from(e.clipboardData.files));}}} onMouseDown={e=>{if(window.matchMedia('(pointer: coarse)').matches && document.activeElement!==e.currentTarget){e.currentTarget.focus({preventScroll:true});e.preventDefault();}}} placeholder={activeJob?.status==='running'?'追加指示至進行中的 Codex…':project?'傳訊息給 Codex':'請先連接工作區'} value={prompt} onChange={e=>setPrompt(e.target.value)} disabled={!project||activeJob?.status==='queued'} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void submit();}}} rows={2}/>
   <div className="composer-actions">
    {modelButton}
    <button type="button" className="composer-sandbox-trigger" aria-label={`選擇執行權限：${sandbox==='workspace-write'?'工作區寫入':'唯讀'}`} title={sandbox==='workspace-write'?'工作區寫入':'唯讀'} aria-haspopup="dialog" disabled={Boolean(activeJob)} onClick={()=>setModal('sandbox')}>
     <span className="permission-icon" aria-hidden="true">{sandbox==='workspace-write'?<ShieldCheck size={22}/>:<LockKeyhole size={20}/>}</span><span className="composer-sandbox-label">{sandbox==='workspace-write'?'工作區寫入':'唯讀'}</span><ChevronDown size={13}/>
    </button>
    {activeJob&&<button type="button" className="v2-stop-btn" onClick={()=>void stop()} title="停止目前回合" aria-label="停止目前回合"><Square size={15} fill="currentColor"/></button>}
    <button type="submit" className="send-btn" disabled={(!prompt.trim()&&!draft.files.length)||!project||submitting||activeJob?.status==='queued'} title={activeJob?'追加指示':'傳送'} aria-label={activeJob?'追加指示':'傳送'}>{submitting?<LoaderCircle size={17} className="spin"/>:<ArrowUp size={23} strokeWidth={2.4}/>}</button>
   </div>
   </form><div className="footer-note">{loading?'正在載入對話…':activeJob?'工作正在 Ubuntu 持續執行；離開網頁不會停止它。':'本機 Codex App Server · 固定工作區'}</div></div>
 </main>
 {showRight&&<><button type="button" className="inspector-scrim" inert={!rightOpen} aria-label="關閉檔案檢視" onClick={()=>setRightOpen(false)}/><aside className="right open" onAnimationEnd={onRightExit} inert={!rightOpen} id="right-panel" aria-label="工作區檢視面板"><div className="right-tabs"><button className={`right-tab ${rightTab==='files'?'active':''}`} onClick={()=>setRightTab('files')}><FolderClosed size={15}/>檔案</button><button className={`right-tab ${rightTab==='changes'?'active':''}`} onClick={()=>setRightTab('changes')}><GitBranch size={15}/>變更</button><button className={`right-tab ${rightTab==='output'?'active':''}`} onClick={()=>setRightTab('output')}><TerminalSquare size={15}/>輸出</button><button type="button" className="icon-btn right-close" onClick={()=>setRightOpen(false)} aria-label="關閉檔案檢視"><X size={20}/></button></div><div className="right-body" key={rightTab}>
 {rightTab!=='output'&&<><div className="right-h2"><span><FolderGit2 size={15}/> {project?.name||'專案檔案'}</span>
  <button type="button" className="tiny-btn" disabled={inspecting||!project} aria-label="重新整理檔案" onClick={()=>project&&void refreshInspection(project.id)}><RefreshCw className={inspecting?'spin':''} size={14}/></button></div>
  {inspectError&&<p role="alert" className="error-box">{inspectError}</p>}</>}
 {rightTab==='files'?<>{inspection&&project&&<>
  <p className="file-hint">{inspection.files.length?'點選檔案，將相對路徑插入訊息。':'沒有可顯示的檔案'}</p>
  <FileList key={inspection.revision} projectId={project.id} folder="" files={inspection.files} onInsert={path=>insertPrompt(JSON.stringify(path))}/>
 </>}</>:
 rightTab==='changes'?inspection?.gitError?<p className="file-hint">{inspection.gitError}</p>:inspection&&<>
  <div className="right-h2">Git 工作目錄變更</div><pre className="git-output">{inspection.status||'工作目錄沒有變更'}</pre>
  <div className="right-h2">未暫存差異摘要</div><pre className="git-output">{inspection.diff||'沒有已追蹤檔案的未暫存差異'}</pre></>:
 <><div className="right-h2">目前對話的事件輸出</div><pre className="git-output terminal-output">{thread?.jobs.flatMap(j=>(events[j.id]||[]).filter(e=>['item.completed','webui.error','turn.failed'].includes(e.type)).map(e=>JSON.stringify(e.payload,null,2))).slice(-12).join('\n\n')||'尚無 Codex 執行事件。'}</pre></>}
 </div><div className="right-bottom"><span className="circle"/>僅顯示 Ubuntu 已授權專案中的資訊</div></aside></>}
 </div>
 {modal&&<div className="modal-backdrop" inert={!activeModal} onMouseDown={e=>{if(e.target===e.currentTarget)closeModal()}}><div className="modal" ref={dialogPanel} data-parent={activeModal==='settings-model'?'settings':undefined} data-panel={modal} onAnimationEnd={onModalExit} role="dialog" aria-modal="true" aria-labelledby="dialog-title"><header className="modal-title"><h2 id="dialog-title">{modal==='actions'?'對話選項':modal==='rename'?'重新命名':modal==='delete'?'永久刪除對話？':modal==='settings'?'偏好設定':modal==='model'?(modelPickerStep==='effort'?'選擇推理強度':'選擇模型'):modal==='sandbox'?'執行權限':modal==='skills'?'Codex Skills':modal==='mcp'?'MCP 伺服器':'搜尋對話'}</h2><button className="icon-btn" onClick={closeModal} aria-label="關閉"><X size={20}/></button></header>
 {targetThread&&(modal==='actions'||modal==='rename'||modal==='delete')?
  <form className="thread-edit" onSubmit={event=>{
   event.preventDefault();
   if(modal==='rename'){
    const title=String(new FormData(event.currentTarget).get('title')??'').trim();
    if(!title){setActionError('請輸入對話名稱');return;}
    void changeThread(title);
   }
  }}>
   {modal==='rename'?<input name="title" aria-label="對話名稱" autoFocus defaultValue={targetThread.title} maxLength={80} required onFocus={e=>e.target.select()}/>:<strong>{targetThread.title}</strong>}
   {modal==='actions'?<>
    <button type="button" onClick={()=>manage(targetThread,'rename')}><Pencil size={16}/>重新命名</button>
    <button type="button" className="danger" onClick={()=>manage(targetThread,'delete')}><Trash2 size={16}/>刪除對話</button>
   </>:<>
    {modal==='delete'&&<p>{targetThread.codexThreadId?'這會永久刪除網頁及本機 Codex 的這筆對話紀錄。':'這會永久刪除這筆網頁對話紀錄。'}刪除後無法復原。</p>}
    {actionError&&<p role="alert">{actionError}</p>}
    <div className="thread-confirm">
     <button type="button" disabled={changing} onClick={closeModal}>取消</button>
     {modal==='delete'?<button type="button" disabled={changing} className="danger" onClick={()=>void changeThread()}>永久刪除</button>:<button type="submit" disabled={changing}>儲存</button>}
    </div>
   </>}
  </form>:
 modal==='model'?<div className="quick-options v2-model-picker" key={modelPickerStep} data-step={modelPickerStep}>{modelPickerStep==='model'
   ?[{value:'',label:`預設 · ${codexStatus?.defaultModel||'Codex CLI'}`},...(codexStatus?.models||[]).map(m=>({value:m.id,label:m.name}))].map(option=><button type="button" key={option.value} className="quick-option" aria-pressed={model===option.value} onClick={()=>{setModel(option.value);rememberModel(option.value);const selected=codexStatus?.models.find(m=>m.id===(option.value||codexStatus?.defaultModel));if(selected?.reasoningEfforts?.length){setEffort(restoreEffort(selected));setModelPickerStep('effort');}else{setEffort('');closeModal();}}}><span>{option.label}</span>{model===option.value&&<Check size={17} aria-hidden="true"/>}</button>)
   :<><button type="button" className="v2-picker-back" onClick={()=>setModelPickerStep('model')}><ChevronLeft size={16}/>返回模型列表</button><p className="v2-picker-caption">{modelDisplay}</p>{[{value:'',label:'預設強度'},...modelEfforts.map(v=>({value:v,label:v}))].map(option=><button type="button" key={option.value} className="quick-option" aria-pressed={effort===option.value} onClick={()=>{setEffort(option.value);if(selectedModel)rememberEffort(selectedModel.id,option.value);closeModal();}}><span>{option.label}</span>{effort===option.value&&<Check size={17} aria-hidden="true"/>}</button>)}</>}
   <ScrollJumps front="dialog" inline/></div>:modal==='sandbox'?<div className="quick-options">{[{value:'workspace-write',label:'工作區寫入'},{value:'read-only',label:'唯讀'}].map(option=><button type="button" key={option.value} className="quick-option" aria-pressed={sandbox===option.value} onClick={()=>{setSandbox(option.value);setModal(null);}}><span>{option.label}</span>{sandbox===option.value&&<Check size={17} aria-hidden="true"/>}</button>)}</div>:modal==='settings'?<div className="settings-content"><div className="settings-section-label">執行設定</div>
 <div className="form-field"><span className="form-label">模型與推理強度</span><button type="button" className="outline-btn v2-settings-model-trigger" disabled={Boolean(activeJob)} onClick={openSettingsModel}><span>{modelDisplay} · {effort||'預設強度'}</span><ChevronRight size={16}/></button></div>
 <label className="form-field"><span className="form-label">執行權限</span><span className="settings-select"><select className="select" disabled={Boolean(activeJob)} value={sandbox} onChange={e=>setSandbox(e.target.value)}><option value="workspace-write">工作區寫入</option><option value="read-only">唯讀</option></select><ChevronDown size={16} aria-hidden="true"/></span></label>
 <div className="settings-section-label quota-heading">剩餘額度
  <button type="button" className="quota-refresh" disabled={quotaState==='loading'} onClick={()=>void refreshQuota()}>
   <RefreshCw size={15} aria-hidden="true" className={quotaState==='loading'?'spin':undefined}/>{quotaState==='loading'?'更新中':'重新整理'}
  </button>
 </div>
 <div className="usage-list">{quota?quota.windows.map(window=><div className="usage-row" key={window.label}><div><span>{window.label}</span><small className="quota-reset">重置時間　{quotaResetTime(window.resetsAt)}</small></div><strong>{window.remainingPercent}%</strong></div>):<p className="form-help">目前 Codex CLI 未提供可顯示的額度資料。</p>}</div>
 <div className="quota-updated" role="status">
  {quotaState==='error'&&<span>更新失敗，請重試。 </span>}
  {quota&&<>上次更新 {quota.time}</>}
 </div>
 {viewportDebug&&<button className="outline-btn" type="button" onClick={()=>{
  const data=sessionStorage.getItem('codex-viewport-diagnostic-v1')||'[]';
  const file=new Blob([data],{type:'application/json'});
  const url=URL.createObjectURL(file);const link=document.createElement('a');
  link.href=url;link.download='codex-viewport-diagnostic.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 }}>匯出 iPhone 版面診斷（不含訊息內容）</button>}
 <div className="settings-section-label">伺服器</div><div className="settings-health"><div className="connection-state">{cliBadge}</div><button className="outline-btn" disabled={checkingHealth} onClick={()=>void checkHealth()}><RefreshCw size={14}/>重新檢查</button></div><p className="form-help">使用伺服器上已登入的 Codex 帳號。</p></div>:
 modal==='skills'||modal==='mcp'?<div className="settings-content"><div className="settings-section-label">{modal==='skills'?'本機 Skills':'MCP 工具與伺服器'}</div>{(()=>{const data=modal==='skills'?skillData:mcpData;if(!data)return <p className="form-help">正在讀取 Codex 資料…</p>;if(!data.supported)return <p className="form-help">{data.message||'目前的 Codex 版本未提供此功能。'}</p>;const query=directoryQuery.trim().toLowerCase();
 const matches=(value:unknown)=>label(value).toLowerCase().includes(query);
 const items=data.items.flatMap(item=>{
  const row=record(item);
  if(matches(row.name)||matches(row.description))return [row];
  if(!Array.isArray(row.tools))return [];
  const tools=row.tools.filter(tool=>matches(record(tool).name)||matches(record(tool).description));
  return tools.length?[{...row,tools}]:[];
 });
 return <><label className="search-input directory-filter"><Search size={16}/><input aria-label="篩選清單" placeholder={modal==='skills'?'搜尋 Skills':'搜尋伺服器或工具'} value={directoryQuery} onChange={e=>setDirectoryQuery(e.target.value)}/></label>
 {items.length?(modal==='skills'?<SkillDirectory items={items} onUse={name=>insertPrompt('$'+name)}/>:<McpDirectory items={items}/>):<p className="form-help">{query?'找不到符合的項目':'目前沒有可顯示的項目。'}</p>}</>;})()}</div>:
 <div className="search-pane"><label className="search-input"><Search size={19}/><input ref={focusSearch} aria-label="搜尋對話標題" placeholder="搜尋對話標題" value={search} onChange={e=>setSearch(e.target.value)}/></label><div className="search-results">{filtered.map(item=><button type="button" className="search-result" key={item.key} onClick={()=>{
  setModal(null);
  if(item.threadId)void selectThread(item.threadId);
  else if(item.codexThreadId)void selectNative(item.codexThreadId);
 }}><Search size={16}/><span>{item.title}</span></button>)}{filtered.length===0&&<p className="empty-side">找不到結果</p>}<ScrollJumps front="dialog" inline/></div></div>}
 </div></div>}
 {/* Retained exit panels must lose their floating control immediately. */}
 {ready&&(!modal||!['model','search','skills','mcp'].includes(modal))&&(!modal||activeModal)&&(!showRight||rightOpen)&&<ScrollJumps
  front={activeModal?'dialog':rightOpen?'files':sidebarOpen?'sidebar':'chat'}
  key={[generation,thread?.id,modal,modelPickerStep,sidebarOpen,desktopCollapsed,rightOpen,rightTab].join(':')}/>}
 {error&&<div className="toast" role={noticeOk?'status':'alert'}>{noticeOk?<CircleCheck size={17}/>:<CircleAlert size={17}/>}<span>{error}</span><button type="button" aria-label="關閉提示" onClick={()=>setError('')}><X size={14}/></button></div>}
 </div>
}
