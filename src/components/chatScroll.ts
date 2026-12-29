type ChatViewport = Pick<HTMLElement, 'scrollTop' | 'scrollHeight' | 'clientHeight'>;

export function atChatBottom(chat: ChatViewport) {
  // scrollTop may be fractional or outside the scroll range during iOS bounce.
  return chat.scrollHeight - chat.clientHeight - Math.max(0, chat.scrollTop) <= 1;
}

export function scrollToLatest(chat: ChatViewport) {
  chat.scrollTop = Math.max(0, chat.scrollHeight - chat.clientHeight);
}

export type ReturnEdge='top'|'bottom';
export type ScrollMotion={anchor:number;visible:boolean;hiddenFrom?:number};

// Measure distance from the panel's home edge, ignoring elastic overscroll.
export function jumpVisibility(chat:ChatViewport,edge:ReturnEdge,previous:ScrollMotion):ScrollMotion {
  const max=Math.max(0,chat.scrollHeight-chat.clientHeight);
  const top=Math.max(0,Math.min(max,chat.scrollTop));
  const distance=edge==='bottom'?max-top:top;
  if(distance<=1)return {anchor:0,visible:false};
  if(previous.visible && previous.hiddenFrom!==undefined && distance<=previous.anchor)
    return {anchor:distance,visible:true,hiddenFrom:previous.hiddenFrom};
  if(previous.visible){
    const anchor=Math.max(previous.anchor,distance);
    if(anchor-distance<6)return {anchor,visible:true};
    // A small reversal hides the control for screenshots. Continuing to scroll
    // should reveal it again without requiring a trip to the edge.
    if(anchor-distance<80)return {anchor:distance,visible:false,hiddenFrom:anchor};
    return {anchor:distance,visible:true,hiddenFrom:anchor};
  }
  const anchor=Math.min(previous.anchor,distance);
  if(distance-anchor>=6)return {anchor:distance,visible:true};
  if(previous.hiddenFrom!==undefined&&previous.hiddenFrom-distance>=80)
    return {anchor:distance,visible:true,hiddenFrom:previous.hiddenFrom};
  return {...previous,anchor};
}

export function animateJump(chat:ChatViewport,edge:ReturnEdge,onFinish:()=>void,clock:AnimationFrameProvider=window){
  const target=()=>edge==='top'?0:Math.max(0,chat.scrollHeight-chat.clientHeight);
  const start=Math.max(0,chat.scrollTop);
  const duration=Math.min(420,240+Math.abs(target()-start)*0.05);
  let first:number|undefined;
  let frame:number;
  const step=(now:number)=>{
    first ??= now;
    const t=Math.min(1,(now-first)/duration);
    const end=target();
    chat.scrollTop=start+(end-start)*(1-(1-t)**3);
    if(t<1) frame=clock.requestAnimationFrame(step);
    else onFinish();
  };
  frame=clock.requestAnimationFrame(step);
  return ()=>clock.cancelAnimationFrame(frame);
}

// A native fling and the scripted return must not write to the same scroller.
// Force the overflow change to take effect before starting the first frame.
export function pauseMomentum(el:HTMLElement) {
  const style=el.style;
  const value=style.getPropertyValue('overflow-y');
  const priority=style.getPropertyPriority('overflow-y');
  const top=Math.min(Math.max(0,el.scrollTop),Math.max(0,el.scrollHeight-el.clientHeight));
  style.setProperty('overflow-y','hidden','important');
  el.scrollTo({top,behavior:'instant'});
  return ()=>{
    if(value)style.setProperty('overflow-y',value,priority);
    else style.removeProperty('overflow-y');
  };
}

export type JumpLayer='chat'|'sidebar'|'files'|'dialog';

// Desktop panes can scroll independently. Narrow layouts overlay the chat.
export function acceptsJump(source:JumpLayer,front:JumpLayer,width:number){
 if(front==='dialog'||source==='dialog')return source===front;
 if(width<=980 && (front==='files'||source==='files'))return source===front;
 return width>767||source===front;
}
