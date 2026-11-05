import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AppServerBroker } from '../src/lib/app-server-broker.mjs';

test('broker initializes once, serializes a provider, and isolates providers',async()=>{
 const clients=[];const broker=new AppServerBroker({factory:bin=>{const client={bin,connected:0,closed:0,async connect(){this.connected++;},async close(){this.closed++;}};clients.push(client);return client;}});
 const first=await broker.acquire({provider:'cloud',bin:'cloud-bin'});const queued=broker.acquire({provider:'cloud',bin:'cloud-bin'});const qwen=await broker.acquire({provider:'qwen',bin:'qwen-bin'});
 assert.equal(clients.length,2);assert.equal((await broker.stats()).find(x=>x.provider==='cloud').pending,1);first.release();const second=await queued;assert.equal(second.client,first.client);assert.notEqual(qwen.client,first.client);second.release();qwen.release();await broker.shutdown();assert.deepEqual(clients.map(client=>client.closed),[1,1]);
});

test('broker rejects a bounded queue and release is idempotent',async()=>{
 const broker=new AppServerBroker({maxPending:1,factory:()=>({async connect(){},async close(){}})});const first=await broker.acquire({provider:'cloud'});const queued=broker.acquire({provider:'cloud'});await assert.rejects(broker.acquire({provider:'cloud'}),/queue is full/);first.release();first.release();(await queued).release();await broker.shutdown();
});

test('broker reclaims only its released idle client',async()=>{
 let closed=0;const broker=new AppServerBroker({idleMs:10,factory:()=>({async connect(){},async close(){closed++;}})});const lease=await broker.acquire({provider:'cloud'});lease.release();await new Promise(resolve=>setTimeout(resolve,30));assert.equal(closed,1);await broker.shutdown();assert.equal(closed,1);
});
