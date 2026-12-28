import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
export const root = fileURLToPath(new URL('../', import.meta.url));
export const work = join(root,'work');
export const slash = s=>s.replaceAll('\\','/');
export const command=slash(join(root,'runtime','node.exe'));
const run=slash(join(root,'app','run-mcp.mjs'));
const server=slash(join(root,'mcp','wavebench-mcp.mjs'));
export const args = [
  '--permission',
  '--allow-fs-read='+run,
  '--allow-fs-read='+server,
  '--allow-fs-read='+slash(work),
  '--allow-fs-write='+slash(work),
  run
];
export const config = {mcpServers:{wavebench:{command,args}}};
export const toml = '[mcp_servers.wavebench]\r\ncommand = '+JSON.stringify(command)+'\r\nargs = '+JSON.stringify(args)+'\r\n';
