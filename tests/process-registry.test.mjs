import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerOwnedProcess, closeOwnedProcess, ownedProcessStats } from '../src/lib/process-registry.mjs';

test('registry exposes only live WebUI-owned process metadata',()=>{
 const pid=900001;assert.equal(registerOwnedProcess({pid:0}),null);registerOwnedProcess({pid,provider:'qwen'});const entry=ownedProcessStats().find(value=>value.pid===pid);assert.deepEqual(Object.keys(entry).sort(),['ageMs','pid','provider','startedAt','state']);assert.equal(entry.provider,'qwen');closeOwnedProcess(pid,{signal:'SIGTERM'});assert.equal(ownedProcessStats().some(value=>value.pid===pid),false);
});
