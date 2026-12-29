import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {computeKeyboardViewport} from '../src/lib/viewport-geometry.mjs';
const css=readFileSync(new URL('../src/styles/openwebui.css',import.meta.url),'utf8');
test('keyboard shrink sets pixel height but no zoom scaling',()=>{
 const x=computeKeyboardViewport({visualHeight:416,layoutHeight:844,baselineHeight:844,focused:true,scale:1});
 assert.deepEqual(x,{keyboardOpen:true,height:'416px',top:'0px'});
});
test('pinch zoom never opens keyboard',()=>{
 assert.equal(computeKeyboardViewport({visualHeight:420,layoutHeight:844,baselineHeight:844,focused:true,scale:2}).keyboardOpen,false);
});
test('blur resets dynamic height',()=>{
 assert.equal(computeKeyboardViewport({visualHeight:416,layoutHeight:844,baselineHeight:844,focused:false,scale:1}).height,'100dvh');
});
test('active CSS uses device safe-area for mobile',()=>{
 assert.match(css,/padding-top:env\(safe-area-inset-top/);
});
test('keyboard visual viewport offset is sampled for diagnostics',()=>{
 const x=computeKeyboardViewport({visualHeight:416,layoutHeight:844,baselineHeight:844,focused:true,scale:1,offsetTop:187});
 assert.equal(x.top,'187px');
});

test('mobile dialogs track the visual viewport origin as well as its height',()=>{
 const open=computeKeyboardViewport({visualHeight:420,layoutHeight:879,baselineHeight:879,focused:true,scale:1,offsetTop:187});
 assert.equal(parseFloat(open.top)+parseFloat(open.height),607);
 assert.match(css,/\.app:has\(> \.modal-backdrop\)\s*\{[^}]*position:fixed!important[^}]*top:var\(--chat-viewport-top,0px\)!important/);
 assert.match(css,/\.app > \.modal-backdrop\s*\{[^}]*height:var\(--v2-height,100dvh\)/);
 const closed=computeKeyboardViewport({visualHeight:879,layoutHeight:879,baselineHeight:879,focused:false,scale:1,offsetTop:187});
 assert.equal(closed.top,'0px');
});

test('keyboard accessory area is opaque without taking space from the search panel',()=>{
 const rule=css.match(/html\[data-keyboard-open="true"\] \.app > \.modal-backdrop::after\s*\{([^}]+)\}/)?.[1];
 assert.ok(rule);
 for(const property of ['position:absolute','top:100%','background:#1d1d20','pointer-events:none'])assert.ok(rule.includes(property));
});

test('new chat keeps the composer above a keyboard still visible after blur',()=>{
 const view={visualHeight:420,layoutHeight:879,baselineHeight:879,focused:false,scale:1,offsetTop:187,wasOpen:true};
 assert.deepEqual(computeKeyboardViewport(view),{keyboardOpen:true,height:'420px',top:'187px'});
 assert.deepEqual(computeKeyboardViewport({...view,visualHeight:879}),{keyboardOpen:false,height:'100dvh',top:'0px'});
 assert.equal(computeKeyboardViewport({...view,scale:2}).keyboardOpen,false);
 assert.match(css,/html\[data-keyboard-open="true"\] \.app \{[^}]*position:fixed!important[^}]*top:var\(--chat-viewport-top,0px\)!important/);
});

test('stale iOS keyboard geometry expires after blur unless an editor regains focus',()=>{
 const view={visualHeight:420,layoutHeight:879,baselineHeight:879,focused:false,wasOpen:true,scale:1,offsetTop:187};
 assert.equal(computeKeyboardViewport(view).keyboardOpen,true);
 assert.deepEqual(computeKeyboardViewport({...view,blurSettled:true}),{keyboardOpen:false,height:'100dvh',top:'0px'});
 assert.equal(computeKeyboardViewport({...view,blurSettled:true,focused:true}).keyboardOpen,true);
});
