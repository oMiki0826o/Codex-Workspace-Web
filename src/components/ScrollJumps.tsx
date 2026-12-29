'use client';
import {useEffect,useRef,useState} from 'react';
import {ArrowDown,ArrowUp} from 'lucide-react';
import {acceptsJump,type JumpLayer,animateJump,pauseMomentum,jumpVisibility,type ScrollMotion,type ReturnEdge} from './chatScroll';

type Placement={target:HTMLElement;left:number;top:number;edge:ReturnEdge};

function position(target:HTMLElement,edge:ReturnEdge):Placement|null{
 const rect=target.getBoundingClientRect();
 const viewport=window.visualViewport;
 let top=Math.max(rect.top,viewport?.offsetTop??0);
 let bottom=Math.min(rect.bottom,(viewport?.offsetTop??0)+(viewport?.height??window.innerHeight));
 // Nested tool output and search results may be clipped by their parent panel.
 for(let parent=target.parentElement;parent;parent=parent.parentElement){
  if(getComputedStyle(parent).overflowY==='visible')continue;
  const bounds=parent.getBoundingClientRect();
  top=Math.max(top,bounds.top);
  bottom=Math.min(bottom,bounds.bottom);
 }
 if(bottom-top<48||rect.width<44)return null;
 return {target,left:rect.left+rect.width/2,top:bottom-Math.min(10,bottom-top-44),
  edge};
}

export default function ScrollJumps({front,inline=false}:{front:JumpLayer;inline?:boolean}){
 const host=useRef<HTMLDivElement>(null);
 const [placement,setPlacement]=useState<Placement|null>(null);
 const startJump=useRef<((place:Placement)=>void)|null>(null);
 useEffect(()=>{
  const list=inline?host.current?.parentElement:null;
  let target:HTMLElement|null=null;
  let motion:ScrollMotion={anchor:0,visible:false};
  let timer:number|undefined;
  let animation:{element:HTMLElement;stop:()=>void}|null=null;
  let lastWheel=-Infinity;
  let drainingWheel=false;
  const allowed=(el:HTMLElement)=>{
   if(!el.isConnected||el.closest('[inert]'))return false;
   const source=el.closest('.modal-backdrop')?'dialog':el.closest('#right-panel')?'files':
    el.closest('#conversation-sidebar')?'sidebar':'chat';
   return acceptsJump(source,front,window.innerWidth);
  };
  const hide=()=>{setPlacement(null);window.clearTimeout(timer);};
  const update=(el:HTMLElement,reset=false)=>{
   if(!inline&&!allowed(el))return;
   const edge=el.matches('.chat-scroll')?'bottom':'top';
   const sameList=inline&&el===target&&!reset;
   if(reset||target!==el){
    target=el;
    motion={anchor:0,visible:false};
   }
   // The panel positions inline controls without reading viewport geometry.
   const wasVisible=motion.visible;
   motion=jumpVisibility(el,edge,motion);
   window.clearTimeout(timer);
   if(!sameList||wasVisible!==motion.visible){
    setPlacement(!motion.visible?null:inline?{target:el,left:0,top:0,edge}:position(el,edge));
   }
   timer=window.setTimeout(()=>{hide();target=null;},2400);
  };
  const interrupt=()=>{
   drainingWheel=false;
   if(!animation)return;
   const {element,stop}=animation;
   animation=null;
   stop();
   if(element.isConnected)update(element,true);
  };
  const wheel=(event:WheelEvent)=>{
   const now=performance.now();
   const continuation=drainingWheel&&now-lastWheel<140;
   lastWheel=now;
   if(continuation){
    event.preventDefault();
    return;
   }
   interrupt();
  };
  const onScroll=(event:Event)=>{
   const el=event.target;
   if(animation||!(el instanceof HTMLElement))return;
   if(inline){
    if(el===list)update(el);
    return;
   }
   if(!el.closest('.app'))return;
   if(el.matches('input,select,.composer textarea,.v2-approval-body')||el.scrollHeight<=el.clientHeight+1)return;
   if(!['auto','scroll'].includes(getComputedStyle(el).overflowY))return;
   update(el);
  };
  startJump.current=({target:el,edge})=>{
   if(!allowed(el)||animation)return;
   hide();
   drainingWheel=performance.now()-lastWheel<140;
   const restore=pauseMomentum(el);
   const finish=()=>{
    restore();
    animation=null;
    update(el,true);
   };
   if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){
    el.scrollTo({top:edge==='top'?0:el.scrollHeight,behavior:'instant'});
    finish();
    return;
   }
   const cancel=animateJump(el,edge,finish);
   animation={element:el,stop:()=>{cancel();restore();}};
  };
  const onResize=()=>{
   if(inline)return;
   if(target&&!allowed(target)){hide();target=null;return;}
   if(!animation&&target&&motion.visible)setPlacement(position(target,target.matches('.chat-scroll')?'bottom':'top'));
  };
  // Touch drags must hit the native scroller. Only intercept a completed tap
  // inside the floating control, before a result underneath can activate.
  const onListClick=(event:MouseEvent)=>{
   const button=host.current?.querySelector('button');
   if(!button||!event.detail||button.contains(event.target as Node))return;
   const rect=button.getBoundingClientRect();
   if(event.clientX<rect.left||event.clientX>=rect.right||
      event.clientY<rect.top||event.clientY>=rect.bottom)return;
   event.preventDefault();
   event.stopPropagation();
   button.click();
  };
  list?.addEventListener('click',onListClick,true);
  if(list)list.addEventListener('scroll',onScroll,{passive:true});
  else document.addEventListener('scroll',onScroll,true);
  document.addEventListener('pointerdown',interrupt,true);
  document.addEventListener('wheel',wheel,{capture:true,passive:false});
  document.addEventListener('keydown',interrupt,true);
  window.addEventListener('resize',onResize);
  window.visualViewport?.addEventListener('resize',onResize);
  return ()=>{
   window.clearTimeout(timer);
   animation?.stop();
   startJump.current=null;
   list?.removeEventListener('click',onListClick,true);
   if(list)list.removeEventListener('scroll',onScroll);
   else document.removeEventListener('scroll',onScroll,true);
   document.removeEventListener('pointerdown',interrupt,true);
   document.removeEventListener('wheel',wheel,true);
   document.removeEventListener('keydown',interrupt,true);
   window.removeEventListener('resize',onResize);
   window.visualViewport?.removeEventListener('resize',onResize);
  };
 },[front,inline]);
 if(inline)return <div ref={host} className="scroll-jumps list-jump">
  {placement&&<button type="button" aria-label="回到最上方" onMouseDown={e=>e.preventDefault()} onClick={()=>startJump.current?.(placement)}><ArrowUp size={17} strokeWidth={1.8} aria-hidden="true"/></button>}
 </div>;
 if(!placement)return null;
 const {left,top,edge}=placement;
 const Icon=edge==='top'?ArrowUp:ArrowDown;
 const label=edge==='top'?'回到最上方':'捲到最新訊息';
 return <div className="scroll-jumps" style={{left,top}}>
  <button type="button" title={label} aria-label={label} onMouseDown={e=>e.preventDefault()} onPointerDown={event=>{if(event.pointerType==='touch'){event.preventDefault();startJump.current?.(placement);}}} onClick={()=>startJump.current?.(placement)}>
   <Icon size={17} strokeWidth={1.8} aria-hidden="true"/>
  </button>
 </div>;
}
