import type {EventRecord, Job, NativeItem} from './types';

export type TimelineEntry = {job: Job} | {items: NativeItem[]};

export function conversationTimeline(items: NativeItem[], jobs: Job[], events: Record<string,EventRecord[]>, planning=false): TimelineEntry[] {
  const groups: NativeItem[][] = [];
  for (const item of items) {
    if (!groups.length || item.role === 'user') groups.push([]);
    groups[groups.length-1].push(item);
  }
  const turns = new Map<string,number>();
  const prompts = new Map<string,number>();
  groups.forEach(([first],index) => {
    if (first.role !== 'user') return;
    if (first.turnId && !turns.has(first.turnId)) turns.set(first.turnId,index);
    const prompt = first.text.trim();
    prompts.set(prompt,prompts.has(prompt) ? -1 : index);
  });

  // Native order is authoritative. Replace matched groups in place so later
  // native replies remain below the web job that started the conversation.
  const timeline: TimelineEntry[] = groups.map(items => ({items}));
  // Web jobs arrive oldest first. Failures before turn.started have no native
  // slot, so anchor them before the next matched job instead of after all replies.
  const before = new Map<number, TimelineEntry[]>();
  let unmatched: TimelineEntry[] = [];
  const used = new Set<number>();
  for (const job of jobs) {
    const history = events[job.id] || [];
    const turn = history.find(event => event.type === 'turn.started')?.payload.turn_id ?? job.turnId;
    let index = typeof turn === 'string' ? turns.get(turn) : undefined;
    if (index === undefined && job.status !== 'queued') {
      const candidate = prompts.get(job.prompt.trim());
      if (candidate !== undefined && candidate >= 0 && (!turn || !groups[candidate][0].turnId))
        index = candidate;
    }
    if (index === undefined || used.has(index)) {
      unmatched.push({job});
      continue;
    }
    if (unmatched.length) {
      before.set(index, unmatched);
      unmatched = [];
    }
    used.add(index);
    if (!planning && job.status === 'completed' && groups[index].some(item => item.role === 'assistant')) {
      const hasReply = history.some(event => {
        const item = event.payload.item as {type?:string; text?:string} | undefined;
        return event.type === 'item.completed' && (item?.type === 'agentMessage' || item?.type === 'agent_message') && item.text;
      });
      if (!hasReply) continue;
    }
    timeline[index] = {job};
  }
  if (!before.size) return timeline.concat(unmatched);
  return timeline.flatMap((entry, index) => before.get(index)?.concat(entry) ?? [entry]).concat(unmatched);
}

// The POST response is queued. The event stream can start before a fresh thread read.
export function jobsWithLiveStatus(jobs: Job[], events: Record<string,EventRecord[]>): Job[] {
  return jobs.map(job => job.status==='queued' && events[job.id]?.some(event=>event.type==='turn.started')
    ? {...job,status:'running'} : job);
}
