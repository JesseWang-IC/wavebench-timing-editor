import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { readFile, realpath, stat, writeFile, unlink } from 'node:fs/promises';
import { resolve, relative, isAbsolute, extname, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';

export const HOST = '127.0.0.1';
export const DEFAULT_PORT = 43180;
export const APP_ID = 'wavebench-portable-v1';
export const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const statePath = resolve(packageRoot, 'app/runtime-state.json');
export const instanceId = createHash('sha256')
  .update(process.platform === 'win32' ? packageRoot.toLowerCase() : packageRoot)
  .digest('hex');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff',
};

function sameToken(received, expected) {
  const a = Buffer.from(received || '');
  const b = Buffer.from(`Bearer ${expected}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

function isInside(root, filename) {
  const part = relative(root, filename);
  return part !== '..' && !part.startsWith(`..${sep}`) && !isAbsolute(part);
}

export async function createWaveBenchServer({ webRoot, token, identity = instanceId, buildId = 'test' }) {
  const root = await realpath(webRoot);
  const server = createServer(async (req, res) => {
    const port = server.address()?.port;
    const authority = `${HOST}:${port}`;
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Security-Policy', [
      "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:", "font-src 'self' data:", "connect-src 'self'",
      "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'",
    ].join('; '));
    const send = (code, message, type = 'text/plain; charset=utf-8') => {
      res.writeHead(code, { 'Content-Type': type });
      res.end(req.method === 'HEAD' ? undefined : message);
    };
    if (req.headers.host !== authority) return send(403, 'Local access only.');
    const pathname = (req.url || '/').split('?')[0];
    if (pathname === '/__wavebench/stop') {
      if (req.method !== 'POST') return send(405, 'Method not allowed.');
      if (req.headers.origin || !sameToken(req.headers.authorization, token)) return send(403, 'Forbidden.');
      send(200, 'Stopped.');
      server.close();
      server.closeIdleConnections();
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'Method not allowed.');
    if (pathname === '/__wavebench/health') {
      return send(200, JSON.stringify({ appId: APP_ID, instanceId: identity, buildId }), 'application/json');
    }
    try {
      const decoded = decodeURIComponent(pathname);
      if (!decoded.startsWith('/') || decoded.includes('\0') || decoded.includes('\\')) return send(400, 'Invalid path.');
      const filename = resolve(root, `.${decoded === '/' ? '/index.html' : decoded}`);
      if (!isInside(root, filename)) return send(403, 'Forbidden.');
      const actual = await realpath(filename);
      if (!isInside(root, actual)) return send(403, 'Forbidden.');
      const info = await stat(actual);
      if (!info.isFile()) return send(404, 'Not found.');
      res.writeHead(200, { 'Content-Type': MIME[extname(actual)] || 'application/octet-stream', 'Content-Length': info.size });
      if (req.method === 'HEAD') return res.end();
      const stream = createReadStream(actual);
      stream.on('error', () => res.destroy());
      stream.pipe(res);
    } catch (error) {
      send(error instanceof URIError ? 400 : 404, 'Not found.');
    }
  });
  server.requestTimeout = 10_000;
  server.headersTimeout = 10_000;
  server.maxHeadersCount = 40;
  return server;
}

async function serve() {
  const port = Number(process.argv[3] || DEFAULT_PORT);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid port.');
  const manifest = JSON.parse(await readFile(resolve(packageRoot, 'app/build-info.json'), 'utf8'));
  const token = randomBytes(32).toString('hex');
  const server = await createWaveBenchServer({ webRoot: resolve(packageRoot, 'web'), token, buildId: manifest.buildId });
  await new Promise((accept, reject) => { server.once('error', reject); server.listen(port, HOST, accept); });
  server.once('close', async () => {
    try {
      const saved = JSON.parse(await readFile(statePath, 'utf8'));
      if (saved.token === token) await unlink(statePath);
    } catch { /* Stale or missing state is harmless. */ }
  });
  try {
    await writeFile(statePath, JSON.stringify({ pid: process.pid, port, token, instanceId }), { mode: 0o600 });
  } catch (error) { server.close(); throw error; }
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
  console.log(`WaveBench ready: http://${HOST}:${port}/`);
}

if (process.argv[2] === 'serve') serve().catch((error) => { console.error(error.message); process.exitCode = 1; });
