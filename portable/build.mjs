import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { execFileSync } from 'node:child_process';
import { copyFile, cp, mkdir, readFile, readdir, writeFile, access } from 'node:fs/promises';
import { dirname, resolve, join, parse } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { DEFAULT_PORT } from './server.mjs';

const source = dirname(fileURLToPath(import.meta.url));
const project = resolve(source, '..');
const { version } = JSON.parse(await readFile(join(project, 'package.json'), 'utf8'));
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Expected a semantic version in package.json.');
const runtimeIndex = process.argv.indexOf('--runtime');
const runtime = runtimeIndex < 0 ? process.execPath : resolve(process.argv[runtimeIndex + 1]);
const runtimeInfo = JSON.parse(
  execFileSync(
    runtime,
    ['-p', 'JSON.stringify({version:process.version,platform:process.platform,arch:process.arch})'],
    { encoding: 'utf8', windowsHide: true },
  ),
);
if (runtimeInfo.platform !== 'win32' || runtimeInfo.arch !== 'x64') {
  throw new Error('A Windows x64 Node.js runtime is required.');
}

const builtAt = new Date().toISOString();
const buildId = builtAt.replace(/[-:.TZ]/g, '');
const offline = process.argv.includes('--offline');
const name = `WaveBench-v${version}-Windows-x64-${offline ? 'Offline-MCP-' : ''}${buildId}`;
const outputs = resolve(project, 'outputs');
const destination = resolve(outputs, name);
const packages = new Set();

await mkdir(outputs, { recursive: true });
await mkdir(destination);
for (const folder of ['web', 'app', 'mcp', 'runtime', 'licenses']) await mkdir(join(destination, folder));

execFileSync(process.execPath, [join(project, 'mcp', 'build.mjs')], {
  cwd: project,
  windowsHide: true,
  stdio: 'inherit',
});

await build({
  configFile: false,
  root: project,
  base: './',
  publicDir: join(project, 'public'),
  plugins: [
    react(),
    {
      name: 'portable-license-inventory',
      generateBundle() {
        for (const id of this.getModuleIds()) {
          if (!id.startsWith('\0') && id.includes('node_modules')) packages.add(id.split('?')[0]);
        }
      },
    },
  ],
  build: {
    outDir: join(destination, 'web'),
    emptyOutDir: false,
    sourcemap: false,
    target: 'es2022',
    reportCompressedSize: true,
  },
});

for (const filename of ['server.mjs', 'launcher.mjs', 'mcp-config.mjs']) {
  await copyFile(join(source, filename), join(destination, 'app', filename));
}
await copyFile(join(project, 'dist-mcp', 'wavebench-mcp.mjs'), join(destination, 'mcp', 'wavebench-mcp.mjs'));
await copyFile(runtime, join(destination, 'runtime/node.exe'));
await copyFile(join(source, 'Start.cmd'), join(destination, '启动编辑器.cmd'));
await copyFile(join(source, 'Stop.cmd'), join(destination, '关闭编辑器.cmd'));
if (!offline) await copyFile(join(source, 'GenerateMcpConfig.cmd'), join(destination, '生成MCP配置.cmd'));
await copyFile(join(source, 'README.zh-CN.txt'), join(destination, '使用说明.txt'));
await copyFile(join(project, 'docs', 'MCP-GUIDE.md'), join(destination, 'AI大模型接入说明.md'));
await copyFile(join(project, 'LICENSE.md'), join(destination, 'LICENSE.md'));

const manifest = {
  app: 'WaveBench',
  version,
  buildId,
  builtAt,
  runtime: runtimeInfo,
  defaultUrl: `http://127.0.0.1:${DEFAULT_PORT}/`,
};
await writeFile(join(destination, 'app/build-info.json'), `${JSON.stringify(manifest, null, 2)}\n`);

const inventory = new Map();
for (const moduleFile of packages) {
  let directory = dirname(moduleFile);
  while (directory !== parse(directory).root) {
    try {
      const metadata = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'));
      if (metadata.name) inventory.set(directory, metadata);
      break;
    } catch {
      directory = dirname(directory);
    }
  }
}
const viteRoot = dirname(fileURLToPath(import.meta.resolve('vite/package.json')));
inventory.set(viteRoot, JSON.parse(await readFile(join(viteRoot, 'package.json'), 'utf8')));

const notices = ['Third-party components shipped with WaveBench local edition', ''];
for (const [directory, metadata] of [...inventory.entries()].sort((a, b) => a[1].name.localeCompare(b[1].name))) {
  const licenses = (await readdir(directory)).filter((filename) =>
    /^(license|licence|copying|notice)(\.|$)/i.test(filename),
  );
  if (licenses.length === 0) throw new Error(`No license found for shipped dependency: ${metadata.name}`);
  const prefix = `${metadata.name.replace(/[^a-z0-9.-]/gi, '_')}-${metadata.version}`;
  const files = [];
  for (const license of licenses) {
    const target = `${prefix}-${license}`;
    await copyFile(join(directory, license), join(destination, 'licenses', target));
    files.push(`licenses/${target}`);
  }
  notices.push(`${metadata.name} ${metadata.version} (${metadata.license || 'See license'})`, ...files, '');
}

const nodeLicenseUrl = `https://raw.githubusercontent.com/nodejs/node/${runtimeInfo.version}/LICENSE`;
const nodeLicenseCache = join(outputs, `node-${runtimeInfo.version}-LICENSE.txt`);
let nodeLicense;
try {
  nodeLicense = await readFile(nodeLicenseCache, 'utf8');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
  const response = await fetch(nodeLicenseUrl, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Could not obtain the exact Node.js license: ${response.status}`);
  nodeLicense = await response.text();
  if (!nodeLicense.startsWith('Node.js is licensed') || nodeLicense.length < 50_000) {
    throw new Error('Unexpected Node.js license response.');
  }
  await writeFile(nodeLicenseCache, nodeLicense);
}
await writeFile(join(destination, 'licenses/Node.js-LICENSE.txt'), nodeLicense);
notices.push(`Node.js ${runtimeInfo.version}`, 'licenses/Node.js-LICENSE.txt', nodeLicenseUrl, '');
await writeFile(join(destination, 'THIRD-PARTY-NOTICES.txt'), notices.join('\r\n'));

if (offline) {
  const extra = join(source, 'offline');
  await mkdir(join(destination, 'examples'));
  await mkdir(join(destination, 'docs'));
  for (const item of [
    'app/setup.mjs', 'app/settings.mjs', 'app/run-mcp.mjs', 'docs/Agent提示词.txt',
    '00-请先阅读.txt', '01-Setup-MCP.cmd', '02-Start-Editor.cmd', '03-Stop-Editor.cmd',
    'examples/ADC-startup.json', 'examples/ADC-readout.json', 'examples/ADC-startup.svg', 'examples/ADC-readout.svg',
  ]) {
    await copyFile(join(extra, item), join(destination, item));
  }
  await copyFile(join(project, 'docs', 'MCP-GUIDE.md'), join(destination, 'docs', 'MCP-GUIDE.md'));
  // Package the exact sources used by this offline build.
  const srcFile = join(destination, 'docs', `WaveBench-v${version}-source.zip`);
  const srcDir = join(outputs, 'source-' + buildId);
  await mkdir(srcDir);
  for (const entry of [
    'src', 'mcp', 'dist-mcp', 'tests', 'portable', 'public', 'docs',
    'index.html', 'package.json', 'package-lock.json', 'tsconfig.json', 'vite.config.ts',
    'README.md', 'LICENSE.md', 'THIRD-PARTY-NOTICES.md', 'CHANGELOG.md', 'SECURITY.md', '.gitignore',
  ]) {
    await cp(join(project, entry), join(srcDir, entry), { recursive: true });
  }
  zipDirectory(srcDir, srcFile, false);
}

const hashes = [];
async function inventoryFiles(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const filename = join(directory, entry.name);
    if (entry.isDirectory()) await inventoryFiles(filename);
    else {
      hashes.push(
        `${createHash('sha256').update(await readFile(filename)).digest('hex')}  ${filename.slice(destination.length + 1).replaceAll('\\', '/')}`,
      );
    }
  }
}
await inventoryFiles(destination);
await writeFile(join(destination, 'SHA256SUMS.txt'), `${hashes.sort().join('\n')}\n`);

const archive = `${destination}.zip`;
try {
  await access(archive);
  throw new Error('Archive already exists; refusing to overwrite.');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
function zipDirectory(directory, filename, includeRoot) {
  execFileSync('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-Command',
    'Add-Type -AssemblyName System.IO.Compression.FileSystem\n' +
    '[System.IO.Compression.ZipFile]::CreateFromDirectory($env:WAVEBENCH_PACKAGE_DIR, ' +
    '$env:WAVEBENCH_PACKAGE_ZIP, [System.IO.Compression.CompressionLevel]::Optimal, ' +
    (includeRoot ? '$true' : '$false') + ', [System.Text.Encoding]::UTF8)',
  ], {
    env: { ...process.env, WAVEBENCH_PACKAGE_DIR: directory, WAVEBENCH_PACKAGE_ZIP: filename },
    windowsHide: true, stdio: 'inherit',
  });
}
zipDirectory(destination, archive, true);
await access(archive);
console.log(`\nPortable folder: ${destination}\nPortable ZIP: ${archive}`);
