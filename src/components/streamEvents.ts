import type {EventRecord} from './types';

// Rows arrive in ascending database order. Keep the newest cursor on a merged
// fragment so reconnecting never replays the text already on screen.
export function appendEvents(previous:EventRecord[],batch:EventRecord[]){
 let next=previous;
 for(const event of batch){
  const last=next.at(-1);
  if(last&&event.id<=last.id)continue;
  if(next===previous)next=previous.slice();
  const p=event.payload;
  if(last&&last.type===event.type&&(event.type==='item.delta'||event.type==='item.output')&&
     last.jobId===event.jobId&&p.itemId&&last.payload.itemId===p.itemId&&
     last.payload.turnId===p.turnId&&typeof last.payload.delta==='string'&&typeof p.delta==='string'){
   next[next.length-1]={...event,payload:{...p,delta:last.payload.delta+p.delta}};
  }else next.push(event);
 }
 return next;
}

type Log=Record<string,EventRecord[]>;

// Only turn IDs and completed replies affect native/web matching.
function affectsTimeline(event:EventRecord){
 if(event.type==='turn.started')return true;
 const item=event.payload.item as {type?:string;text?:string}|undefined;
 return event.type==='item.completed'&&!!item?.text&&
  (item.type==='agentMessage'||item.type==='agent_message');
}

export function eventState(events:Log={}){
 const layout:Log={};
 for(const [id,rows] of Object.entries(events))layout[id]=rows.filter(affectsTimeline);
 return {events,layout};
}

export function receiveBatch(state:ReturnType<typeof eventState>,id:string,batch:EventRecord[]){
 const list=state.events[id]||[];
 const next=appendEvents(list,batch);
 if(next===list)return state;
 const layout=batch.some(affectsTimeline)
  ? {...state.layout,[id]:next.filter(affectsTimeline)}
  : state.layout;
 return {events:{...state.events,[id]:next},layout};
}
