import { AppServerClient } from './app-server-client.mjs';

export class AppServerBroker {
 #factory;#maxPending;#idleMs;#slots=new Map();
 constructor({factory=bin=>new AppServerClient(bin),maxPending=Number(process.env.CODEX_BROKER_MAX_PENDING||64),idleMs=Number(process.env.CODEX_APP_SERVER_IDLE_MS||120000)}={}){this.#factory=factory;this.#maxPending=Number.isSafeInteger(maxPending)&&maxPending>0?maxPending:64;this.#idleMs=Number.isFinite(idleMs)&&idleMs>=0?idleMs:120000;}
 async acquire({provider='cloud',bin}={}){const slot=this.#slot(provider,bin);if(slot.idleTimer){clearTimeout(slot.idleTimer);slot.idleTimer=null;}if(slot.busy){if(slot.queue.length>=this.#maxPending)throw new Error('App Server broker queue is full');await new Promise((resolve,reject)=>slot.queue.push({resolve,reject}));}slot.busy=true;try{if(!slot.client){slot.client=this.#factory(slot.bin);await slot.client.connect();}return {client:slot.client,release:()=>this.#release(slot)};}catch(error){slot.busy=false;this.#next(slot);throw error;}}
 async shutdown(){await Promise.all([...this.#slots.values()].map(async slot=>{if(slot.idleTimer)clearTimeout(slot.idleTimer);for(const waiter of slot.queue)waiter.reject(new Error('App Server broker shut down'));slot.queue=[];if(slot.client?.close)await slot.client.close();slot.client=null;}));}
 stats(){return [...this.#slots.entries()].map(([provider,slot])=>({provider,busy:slot.busy,pending:slot.queue.length,connected:Boolean(slot.client)}));}
 #slot(provider,bin){if(!this.#slots.has(provider))this.#slots.set(provider,{bin,busy:false,queue:[],client:null,idleTimer:null});return this.#slots.get(provider);}
 #release(slot){if(!slot.busy)return;slot.busy=false;if(slot.queue.length){this.#next(slot);return;}slot.idleTimer=setTimeout(()=>{slot.idleTimer=null;if(!slot.busy&&!slot.queue.length&&slot.client){const client=slot.client;slot.client=null;void client.close?.();}},this.#idleMs);slot.idleTimer.unref?.();}
 #next(slot){const waiter=slot.queue.shift();if(waiter)waiter.resolve();}
}
const key=Symbol.for('codex-webui.appServerBroker');
export function getAppServerBroker(){return globalThis[key]||(globalThis[key]=new AppServerBroker());}
export async function acquireReadonlyAppServer({provider='cloud',bin=process.env.CODEX_BIN||'codex'}={}){if(process.env.CODEX_APP_SERVER_BROKER==='false'){const client=new AppServerClient(bin);await client.connect();return {client,release:()=>client.close()};}return getAppServerBroker().acquire({provider,bin});}
