import {test} from 'node:test';
import assert from 'node:assert/strict';
import {acceptsJump,atChatBottom,scrollToLatest,jumpVisibility,animateJump,pauseMomentum} from '../src/components/chatScroll.ts';

test('short chats, fractional pixels and iOS bottom bounce hide the arrow',()=>{
 for(const scrollTop of [499.5,500,521]){
  assert.ok(atChatBottom({scrollHeight:1000,clientHeight:500,scrollTop}));
 }
 assert.ok(atChatBottom({scrollHeight:500,clientHeight:500,scrollTop:-8}));
});
test('scrolling up shows the arrow and jumping uses the latest content height',()=>{
 const chat={scrollHeight:1000,clientHeight:500,scrollTop:480};
 assert.equal(atChatBottom(chat),false);
 chat.scrollHeight+=200;
 assert.equal(atChatBottom(chat),false);
 scrollToLatest(chat);
 assert.equal(chat.scrollTop,700);
 assert.ok(atChatBottom(chat));
 chat.clientHeight=320;
 assert.equal(atChatBottom(chat),false);
});

test('a small movement toward newer messages hides the arrow until scrolling back up',()=>{
 const chat={scrollHeight:1600,clientHeight:600,scrollTop:1000};
 let state={anchor:0,visible:false};
 for(const [top,visible] of [[700,true],[701,true],[707,false],[708,false],[708,false],[706,false],[699,true],[1000,false],[1020,false],[1000,false]]){
  chat.scrollTop=top;
  state=jumpVisibility(chat,'bottom',state);
  assert.equal(state.visible,visible,String(top));
 }
});
test('jump animates, targets incoming messages and can be interrupted',()=>{
 const chat={scrollHeight:1600,clientHeight:600,scrollTop:0};
 let frame,done=false;
 const clock={requestAnimationFrame(fn){frame=fn;return 1},cancelAnimationFrame(){frame=null}};
 animateJump(chat,'bottom',()=>{done=true},clock);
 frame(0);frame(100);
 assert.ok(chat.scrollTop>0 && chat.scrollTop<1000);
 chat.scrollHeight+=100;
 frame(500);
 assert.equal(chat.scrollTop,1100);
 assert.ok(done);
 chat.scrollTop=0;
 const cancel=animateJump(chat,'bottom',()=>assert.fail(),clock);
 frame(600);frame(650);cancel();
 assert.equal(frame,null);
 assert.ok(chat.scrollTop<1100);
});

test('an upward jump decelerates and lands exactly at the top',()=>{
 const chat={scrollHeight:1900,clientHeight:600,scrollTop:900};
 let frame,done=false;
 animateJump(chat,'top',()=>{done=true},{requestAnimationFrame(fn){frame=fn;return 1}});
 frame(0);frame(100);
 assert.ok(chat.scrollTop>0&&chat.scrollTop<450);
 frame(450);
 assert.equal(chat.scrollTop,0);
 assert.ok(done);
});
test('list arrow returns to the top and hides when moving toward it',()=>{
 const list={scrollHeight:1000,clientHeight:300,scrollTop:0};
 let state={anchor:0,visible:false};
 for(const [top,visible] of [[0,false],[50,true],[700,true],[694,false],[680,false],[620,true],[400,true],[407,true],[0,false],[-20,false]]){
  list.scrollTop=top;
  state=jumpVisibility(list,'top',state);
  assert.equal(state.visible,visible,String(top));
 }
});
test('small movements accumulate away from either home edge',()=>{
 for(const edge of ['top','bottom']){
  const chat={scrollHeight:900,clientHeight:300,scrollTop:edge==='top'?0:600};
  let state={anchor:0,visible:false};
  for(let i=0;i<6;i++){chat.scrollTop+=edge==='top'?1:-1;state=jumpVisibility(chat,edge,state);}
  assert.ok(state.visible);
 }
});

test('momentum lock clamps iOS bounce and restores original scroll styles',()=>{
 for(const value of ['','auto']){
  let overflow=value,priority=value?'important':'';
  const el={scrollHeight:800,clientHeight:300,scrollTop:530,
   scrollTo({top}){this.scrollTop=top;},
   style:{getPropertyValue:()=>overflow,getPropertyPriority:()=>priority,
    setProperty:(_,v,p)=>{overflow=v;priority=p},removeProperty:()=>{overflow='';priority=''}}};
  const restore=pauseMomentum(el);
  assert.equal(el.scrollTop,500);
  assert.equal(overflow,'hidden');
  restore();
  assert.equal(overflow,value);
  assert.equal(priority,value?'important':'');
 }
});

test('a continued scroll toward the bottom restores the control before reaching it',()=>{
 const chat={scrollHeight:1800,clientHeight:500,scrollTop:200};
 let state={anchor:0,visible:false};
 for(const [top,visible] of [[200,true],[211,false],[243,false],[285,true],[330,true],[500,true],[1300,false]]){
  chat.scrollTop=top;
  state=jumpVisibility(chat,'bottom',state);
  assert.equal(state.visible,visible,String(top));
 }
});

test('mobile momentum cannot replace an overlay arrow or revive a closed panel',()=>{
 for(const front of ['chat','sidebar','files','dialog']){
  for(const source of ['chat','sidebar','files','dialog']){
   assert.equal(acceptsJump(source,front,428),source===front);
  }
 }
});
test('side-by-side panes keep independent arrows unless a dialog covers them',()=>{
 assert.ok(acceptsJump('sidebar','chat',1280));
 assert.ok(acceptsJump('chat','files',1280));
 assert.ok(!acceptsJump('chat','files',900));
 assert.ok(!acceptsJump('sidebar','dialog',1280));
});
