// Launch from this directory's sibling work folder regardless of the agent's cwd.
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('../work/', import.meta.url)));
await import('../mcp/wavebench-mcp.mjs');
