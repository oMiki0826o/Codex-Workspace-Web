import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import ts from 'typescript';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

test('mixed conversations share left-aligned rows and compact collapsed tool controls',async t=>{
 const component=new URL('../src/components/MessageStream.tsx',import.meta.url);
 const hooks=registerHooks({load(url,context,next){
  if(url!==component.href)return next(url,context);
  const {outputText}=ts.transpileModule(readFileSync(component,'utf8'),{compilerOptions:{
   target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX
  }});
  return {format:'module',shortCircuit:true,source:outputText};
 }});
 t.after(()=>hooks.deregister());
 const {default:MessageStream,markdownChunks}=await import(component.href);
 const timeline=[{job:{id:'web',status:'completed',prompt:'第一題'}},{items:[
  {id:'prompt',role:'user',text:'第二題'},
  {id:'first',role:'tool',type:'commandExecution',text:'hidden-command'},
  {id:'second',role:'tool',type:'commandExecution',text:'hidden-output'},
  {id:'reply',role:'assistant',text:'**第二答**'}
 ]}];
 const events={web:[{id:1,type:'item.completed',payload:{item:{id:'reply1',type:'agentMessage',text:'第一答'}}}]};
 const html=renderToStaticMarkup(createElement(MessageStream,{timeline,events}));
 assert.equal(html.match(/class="v2-user-text"/g)?.length,2);
 assert.equal(html.match(/class="v2-avatar"/g)?.length,4);
 assert.equal(html.match(/aria-expanded="false"/g)?.length,2);
 assert.doesNotMatch(html,/native-message|hidden-command|hidden-output/);
 assert.match(html,/第一題.*第一答.*第二題.*終端指令.*<strong>第二答<\/strong>/s);

 await t.test('formats streamed fragments before completion and preserves the final markup',()=>{
  const parts=['## 進度\n\n**已','完成**\n\n- 第一項\n\n~~~js\nconst x = 1;'];
  const deltas=parts.map((delta,i)=>({id:i+1,type:'item.delta',payload:{itemId:'a',delta}}));
  const render=rows=>renderToStaticMarkup(createElement(MessageStream,{timeline:[{job:{id:'web',status:'running'}}],events:{web:rows}}));
  assert.match(render(deltas.slice(0,1)),/<h2>進度<\/h2>/);
  const live=render(deltas);
  assert.match(live,/<strong>已完成<\/strong>.*<li>第一項<\/li>.*<pre><code.*const x = 1;/s);
  assert.doesNotMatch(live,/copy-answer/);
  const final=render([...deltas,{id:3,type:'item.completed',payload:{item:{id:'a',type:'agentMessage',text:parts.join('')}}}]);
  assert.ok(final.includes(live.match(/<h2>.*?<\/pre>/s)[0]));
  assert.match(final,/copy-answer/);
 });
 await t.test('stable chunks preserve fenced code, lists and cross-block references',()=>{
  const prefix='說明'.repeat(300)+'\n\n';
  const code='範例\n\n~~~js\n'+prefix+'const a=1;\n';
  assert.deepEqual(markdownChunks(prefix+code),[prefix,code]);
  const list='- '+prefix+'- 第二項\n\n';
  const source=prefix+code+'~~~\n\n'+list+'## 標題\n\n繼續';
  const parts=markdownChunks(source);
  assert.equal(parts.join(''),source);
  assert.ok(parts.some(part=>part.includes(list)));
  assert.deepEqual(markdownChunks(source+'中').slice(0,-1),parts.slice(0,-1));
  const refs='[連結][x]\n\n'+source+'\n\n[x]: https://example.org';
  assert.deepEqual(markdownChunks(refs),[refs]);
 });
});
