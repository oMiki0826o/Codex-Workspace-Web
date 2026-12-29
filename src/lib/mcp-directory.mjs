export function normalizeMcpServer(server) {
 const entries=Object.entries(server.tools||{});
 const tools=entries.flatMap(([key,tool])=>{
  if(!tool||typeof tool!=='object')return [];
  const name=tool.name||key;
  return [{name,description:tool.description||''}];
 });
 const runtime=server.runtimeStatus;
 const status=server.toolsError?'無法讀取工具':server.status||
  (typeof runtime==='string'?runtime:runtime?.type)||(tools.length?'已載入':'沒有公開工具');
 return {name:server.name||server.serverName,status,tools};
}
