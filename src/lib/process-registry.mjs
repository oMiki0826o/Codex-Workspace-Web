const key=Symbol.for('codex-webui.ownedProcesses');
const registry=()=>globalThis[key]||(globalThis[key]=new Map());
export function registerOwnedProcess({pid,provider='cloud'}){if(!Number.isInteger(pid)||pid<=0)return null;const entry={pid,provider,startedAt:Date.now(),state:'running'};registry().set(pid,entry);return entry;}
export function closeOwnedProcess(pid,{code=null,signal=null}={}){const entry=registry().get(pid);if(entry){entry.state='exited';entry.exitedAt=Date.now();entry.code=code;entry.signal=signal;}}
export function ownedProcessStats(){return [...registry().values()].filter(entry=>entry.state!=='exited').map(({pid,provider,startedAt,state})=>({pid,provider,startedAt,state,ageMs:Date.now()-startedAt}));}
