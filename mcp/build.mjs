import { build } from 'esbuild';
import { chmod, mkdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const pkg = JSON.parse(await readFile(resolve(rootDir, 'package.json'), 'utf8'));
const outDir = resolve(rootDir, 'dist-mcp');
const outFile = resolve(outDir, 'wavebench-mcp.mjs');

await mkdir(outDir, { recursive: true });

await build({
  entryPoints: [resolve(__dirname, 'server.mjs')],
  outfile: outFile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node18',
  minifySyntax: true,
  legalComments: 'none',
  define: {
    __WAVEBENCH_VERSION__: JSON.stringify(pkg.version),
  },
});

try {
  await chmod(outFile, 0o755);
} catch {
  // chmod is a no-op on Windows
}

console.log(`Built standalone MCP bundle: ${outFile} (v${pkg.version}, Node >= 18)`);
