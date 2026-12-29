import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const src=read('src/components/Workspace.tsx'),css=read('src/styles/openwebui.css'),layout=read('src/app/layout.tsx');
test('dark UI is permanent, with no light toggle',()=>{
 assert.match(src,/dataset\.theme='dark'/);assert.doesNotMatch(src,/setTheme\(|切換主題|<option value="light">/);
 assert.match(css,/color-scheme:dark/);
});
test('active stylesheet uses device insets in all mobile height cases',()=>{
 assert.match(css,/\.sidebar\{[^}]*padding:max\(12px,env\(safe-area-inset-top,0px\)\) 12px max\(12px,var\(--v2-bottom\)\)/);
 assert.match(css,/\.composer-wrap\{[^}]*padding:8px 12px max\(4px,var\(--v2-bottom\)\)/);
 assert.match(layout,/styles\/openwebui.css/);assert.doesNotMatch(layout,/ux-fixes.css/);
 assert.match(css,/padding-top:env\(safe-area-inset-top,0px\)/);
 assert.doesNotMatch(css,/padding-top:max\(\d+px/);
});
test('mobile dialogs and history own their scroll containers',()=>{
 assert.match(css,/\.sidebar-conversations\{[^}]*overflow-y:auto/);
 assert.match(css,/\.modal-backdrop\{[^}]*position:absolute/);
});

test('standalone controls clear rounded corners and leave room for stop and send',()=>{
 const rule=css.match(/@media \(max-width:767px\) and \(display-mode:standalone\)\s*\{\s*\.composer-wrap\s*\{([^}]+)/)?.[1];
 assert.ok(rule);
 const [,bottom]=rule.match(/padding-bottom:clamp\(4px,var\(--v2-bottom\),(\d+)px\)!important/);
 const [,side]=rule.match(/padding-inline:clamp\(12px,var\(--v2-bottom\),(\d+)px\)!important/);
 const [,innerY,innerX]=css.match(/\.composer\{[^}]*padding:(\d+)px (\d+)px!important/);
 const x=Number(side)+Number(innerX)+1, y=Number(bottom)+Number(innerY)+1;
 // Portrait fixture: 64px corner radius and a 16px bottom clearance.
 assert.ok(Math.hypot(64-x,64-y)<64);
 assert.equal(y,16);
 assert.equal(x,28);
 assert.equal(Number(bottom),7);
 for(const width of [320,359,360,375,390,428,430]){
  const [sandbox,gap]=width<360?[94,4]:[112,6];
  assert.ok(width-2*x-sandbox-40-36-3*gap>=64);
 }
});

test('touch focus uses the existing composer border instead of a second rectangle',()=>{
 const touch=css.match(/@media \(hover:none\) and \(pointer:coarse\) \{[\s\S]*?\n\}/)?.[0];
 assert.ok(touch);
 assert.match(touch,/\.composer textarea:focus-visible\s*\{\s*outline:none/);
 assert.match(touch,/\.composer:has\(textarea:focus-visible\)\s*\{\s*border-color:/);
 assert.match(css,/textarea:focus-visible,select:focus-visible\{outline:2px solid/);
});
