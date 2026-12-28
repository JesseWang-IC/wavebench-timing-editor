import { mkdir,writeFile,readFile,mkdtemp,realpath } from 'node:fs/promises';
import { createHash,randomBytes } from 'node:crypto';
import { join,relative } from 'node:path';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { root, work, slash, config, toml, command, args } from './settings.mjs';
import { createWaveBenchServer } from './server.mjs';

async function integrity() {
  const list=(await readFile(join(root,'SHA256SUMS.txt'),'utf8')).trim().split(/\r?\n/);
  for(const entry of list) {
    const [,hash,file]=/^([0-9a-f]{64})  (.+)$/.exec(entry) || [];
    if (!hash || file.includes('..') || file.includes(':') || file.startsWith('/')) throw Error('无效清单');
    const contents=await readFile(join(root,file));
    assert.equal(createHash('sha256').update(contents).digest('hex'),hash,'校验失败: '+file);
  }
  console.log('[1/4] 文件完整性通过：'+list.length+' 项，'+process.version+' / '+process.arch);
}

async function readBuildVersion() {
  const info = JSON.parse(await readFile(join(root, 'app', 'build-info.json'), 'utf8'));
  assert(typeof info.version === 'string' && info.version.length > 0, 'Missing version in app/build-info.json');
  return info.version;
}

async function checkWeb(expectedVersion) {
  const srv=await createWaveBenchServer({webRoot:join(root,'web'),token:randomBytes(32).toString('hex')});
  srv.listen(0,'127.0.0.1');
  await once(srv,'listening');
  try {
    const host='http://127.0.0.1:'+srv.address().port;
    const request=async (path,code=200)=>{
      const r=await fetch(host+path,{redirect:'error',signal:AbortSignal.timeout(5000)});
      assert.equal(r.status,code,path+' HTTP '+r.status);
      return r.text();
    };
    const page=await request('/');
    assert(page.includes('WaveBench v'+expectedVersion), 'HTML title mismatch for v'+expectedVersion);
    const paths=[...page.matchAll(/(?:src|href)="\.\/(assets\/[^"]+)"/g)].map(m=>m[1]);
    assert(paths.some(p=>p.endsWith('.js')) && paths.some(p=>p.endsWith('.css')));
    for (const p of paths) assert((await request('/'+p)).length>1000);
    await request('/mcp/wavebench-mcp.mjs',404);
    await request('/app/build-info.json',404);
    console.log('[2/4] 编辑器 HTML、JS、CSS 本机加载通过。');
  } finally {
    srv.closeAllConnections();
    await new Promise(ok=>srv.close(ok));
  }
}

async function checkMcp(expectedVersion) {
  const dir=await mkdtemp(join(work,'check-'));
  const folder=slash(relative(work,dir))+'/';
  const calls=[];
  const request=(id,method,params)=>calls.push({jsonrpc:'2.0',id,method,params});
  const tool=(id,name,input)=>request(id,'tools/call',{name:'wavebench_'+name,arguments:input});
  request(1,'initialize',{protocolVersion:'2024-11-05',capabilities:{},clientInfo:{name:'wavebench-offline-check',version:'1.0'}});
  request(undefined,'notifications/initialized',{});
  request(2,'tools/list',{});
  tool(3,'create_timing_diagram',{title:'ADC | First conversion',duration:12,snap:0.25,unit:'us',
    signals:[{name:'DCLK',kind:'clock',period:2,high:1,delay:0},
      {name:'CNV',kind:'bit',transitions:[{time:0,level:'0'},{time:2,level:'1'},{time:3,level:'0'}]},
      {name:'BUSY',kind:'bit',transitions:[{time:0,level:'0'},{time:2.25,level:'1'},{time:7,level:'0'}]}],
    outputJsonPath:folder+'start.json'});
  tool(4,'edit_timing_diagram',{inputJsonPath:folder+'start.json',signalEdits:[{signal:'DCLK',action:'right',at:1.5},{signal:'CNV',bitEdgeStyle:'slanted'}],
    setCursors:[{name:'A',time:2},{name:'B',time:7}],
    outputJsonPath:folder+'ADC.json',outputSvgPath:folder+'ADC.svg'});
  tool(5,'validate_json',{inputJsonPath:folder+'ADC.json'});
  tool(6,'render_svg',{inputJsonPath:folder+'ADC.json',outputSvgPath:folder+'ADC-dark.svg',theme:'dark'});
  tool(7,'create_bitfield_diagram',{title:'ADC_CTRL',totalBits:8,fields:[{bits:7,reserved:true},{bits:1,name:'EN'}],outputJsonPath:folder+'ADC_CTRL.json',outputSvgPath:folder+'ADC_CTRL.svg'});
  tool(8,'list_templates',{});
  tool(9,'validate_json',{inputJsonPath:folder+'ADC-startup.json'});
  tool(10,'validate_json',{inputJsonPath:folder+'ADC-readout.json'});
  for (const name of ['ADC-startup.json','ADC-readout.json']) {
    const txt=await readFile(join(root,'examples',name),'utf8');
    await writeFile(join(dir,name),txt,{flag:'wx'});
    try {await writeFile(join(work,name),txt,{flag:'wx'});}
    catch (e) {if (e.code!=='EEXIST') throw e;}
  }
  const child=spawn(command,args,{cwd:root,windowsHide:true,stdio:['pipe','pipe','pipe'],timeout:20000});
  let stdout='',stderr='';
  child.stdout.setEncoding('utf8').on('data',data=>stdout+=data);
  child.stderr.setEncoding('utf8').on('data',data=>stderr+=data);
  const done=once(child,'close');
  child.stdin.on('error',e=>stderr+=e.message);
  child.stdin.end(calls.map(x=>JSON.stringify(x)).join('\n')+'\n');
  const [exit]=await done;
  if(exit!==0)throw Error('MCP 子进程异常: '+stderr.slice(0,1000));
  const results=new Map();
  for (const row of stdout.trim().split(/\r?\n/)) {
    const r=JSON.parse(row);
    if(r.error || r.result?.isError)throw Error('MCP: '+(r.error?.message || r.result.content[0].text));
    results.set(r.id,r.id>2 ? JSON.parse(r.result.content[0].text) : r.result);
  }
  assert.equal(results.get(1)?.serverInfo?.version,expectedVersion);
  assert.equal(results.get(2).tools.length,6);
  assert.equal(results.get(5).valid,true);
  const testDoc=JSON.parse(await readFile(join(dir,'ADC.json'),'utf8'));
  assert.deepEqual(testDoc.signals[0].clockLevels,{r1:0});
  assert.equal(testDoc.signals[1].bitEdgeStyle,'slanted');
  assert.equal(testDoc.signals[2].bitEdgeStyle,'vertical');
  assert.equal(results.get(5).cursorCount,2);
  assert.equal(results.get(7).usedBits,8);
  assert(results.get(8).templates.length>0);
  assert(results.get(9).valid && results.get(9).signalCount===11);
  assert(results.get(10).valid && results.get(10).signalCount===8);
  for (const file of ['ADC.svg','ADC-dark.svg','ADC_CTRL.svg']) assert.match(await readFile(join(dir,file),'utf8'),/^<svg/);
  console.log('[3/4] MCP stdio 握手成功，6 个工具调用通过。自检样图：'+dir);
}
async function main() {
  assert(process.arch==='x64' && process.platform==='win32','请在 Windows x64 使用。');
  const expectedVersion=await readBuildVersion();
  await integrity();
  await mkdir(work,{recursive:true});
  assert.equal((await realpath(work)).toLowerCase(),join(await realpath(root),'work').toLowerCase(),'请使用解压目录内的普通 work 目录');
  if (process.argv.includes('--mcp-only')) console.log('[2/4] 无界面模式，跳过网页测试。');
  else await checkWeb(expectedVersion);
  await checkMcp(expectedVersion);
  const confDir=join(root,'config');
  await mkdir(confDir,{recursive:true});
  await writeFile(join(confDir,'wavebench.json'),JSON.stringify(config,null,2)+'\n','utf8');
  await writeFile(join(confDir,'wavebench.toml'),toml,'utf8');
  console.log('[4/4] 配置已生成：'+confDir);
  console.log('\nPASS   请把 wavebench.json 合并到支持本地 stdio 的 Agent 配置。');
  console.log('使用 TOML 的客户端请改用 wavebench.toml。不会自动修改客户端。');
  console.log('绘图目录：'+work+'\n启动 MCP 不要求先启动网页。');
}
main().catch(err=>{console.error('\nFAIL   '+err.message+'\n请使用可写的本地目录完整解压，并确认允许运行自带的 Node.js。');process.exitCode=1;});
