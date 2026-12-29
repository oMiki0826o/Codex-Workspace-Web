import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeMcpServer} from '../src/lib/mcp-directory.mjs';
import {listProjectDirectory} from '../src/lib/project-directory.mjs';
import {mkdtemp,mkdir,writeFile,symlink,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

test('MCP supports keyed tools, legacy lists and empty results without exposing metadata',()=>{
 const server=normalizeMcpServer({name:'one',tools:{example:{description:'hello',inputSchema:{hidden:true}}}});
 assert.deepEqual(server.tools,[{name:'example',description:'hello'}]);
 assert.equal(normalizeMcpServer({tools:[{name:'test'}]}).tools[0].name,'test');
 assert.equal(normalizeMcpServer({toolsError:'error'}).tools.length,0);
});
test('project folders load on demand, including deep paths, without exposing ignored or linked folders',async t=>{
 const root=await mkdtemp(join(tmpdir(),'webui-tree-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 await mkdir(join(root,'a/b/c/d'),{recursive:true});
 await mkdir(join(root,'.git'));
 await writeFile(join(root,'a/b/c/d/demo file.ts'),'');
 await writeFile(join(root,'.env.local'),'');
 await symlink(join(root,'a'),join(root,'link'));
 assert.deepEqual(await listProjectDirectory(root,''),[{name:'a',type:'directory'}]);
 assert.equal((await listProjectDirectory(root,'a/b/c/d'))[0].name,'demo file.ts');
 for(const path of ['..','/tmp','a/../a','link','.git','a//b'])await assert.rejects(listProjectDirectory(root,path));
});
