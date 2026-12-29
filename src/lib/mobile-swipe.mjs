/** Only rightward horizontal swipes open conversations, including from x=0. */
export function getSwipeAction(g) {
 const {startX,startY,endX,endY,elapsedMs,width,protectedTarget=false}=g;
 if(protectedTarget||!Number.isFinite(width)||width<280||elapsedMs>900||elapsedMs<40)return null;
 const dx=endX-startX,dy=endY-startY;
 return dx>=85&&dx>=Math.abs(dy)*1.5?'conversations':null;
}

// Only claim a downward drag begun at the top. Other gestures remain native.
export function bindSettingsPull(panel,close){
 // The picker scrolls independently. Keep the blocking touch listener off its list.
 const picker=panel.dataset.panel==='model';
 const surface=picker?panel.querySelector('.modal-title'):panel;
 if(!surface)return;
 let start=null;
 let distance=0;
 const reset=()=>{
  start=null;
  distance=0;
  panel.removeAttribute('data-pulling');
  panel.style.removeProperty('translate');
 };
 const begin=e=>{
  reset();
  if(e.touches.length!==1||panel.scrollTop>1||window.innerWidth>767||
     e.target.closest('button,input,select,textarea,a,[contenteditable]'))return;
  start=e.touches[0];
 };
 const move=e=>{
  if(!start)return;
  if(e.touches.length!==1||(!picker&&(!e.cancelable||panel.scrollTop>1)))return reset();
  const dx=e.touches[0].clientX-start.clientX;
  const dy=e.touches[0].clientY-start.clientY;
  if(!distance&&!picker){
   if(Math.abs(dx)+Math.abs(dy)<5)return;
   if(dy<=Math.abs(dx))return reset();
  }
  if(!picker)e.preventDefault();
  const next=Math.max(0,dy);
  if(distance===next)return;
  if(!distance)panel.dataset.pulling='true';
  distance=next;
  panel.style.translate='0 '+distance+'px';
 };
 const finish=()=>{
  if(start&&distance>=Math.min(90,panel.clientHeight*0.23)){
   start=null;
   close();
  }else reset();
 };
 surface.addEventListener('touchstart',begin,{passive:true});
 surface.addEventListener('touchmove',move,{passive:picker});
 surface.addEventListener('touchend',finish);
 surface.addEventListener('touchcancel',reset);
 return ()=>{
  surface.removeEventListener('touchstart',begin);
  surface.removeEventListener('touchmove',move);
  surface.removeEventListener('touchend',finish);
  surface.removeEventListener('touchcancel',reset);
 };
}
