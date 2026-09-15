import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, basename } from 'node:path';
import { request } from 'node:http';
import { once } from 'node:events';
import { createWaveBenchServer, HOST } from '../portable/server.mjs';

function get(port, path, options = {}) {
  return new Promise((accept, reject) => {
    const req = request({ hostname: HOST, port, path, ...options }, (res) => {
      const parts = [];
      res.on('data', (part) => parts.push(part));
      res.on('end', () => accept({ code: res.statusCode, headers: res.headers, body: Buffer.concat(parts).toString() }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('portable server is loopback-only and rejects unsafe requests', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'wavebench-portable-test-'));
  const web = join(directory, 'web');
  await mkdir(web);
  await writeFile(join(web, 'index.html'), '<!doctype html><title>WaveBench test</title>');
  await writeFile(join(web, 'app.js'), 'export const test = true;');
  await writeFile(join(directory, 'secret.txt'), 'PRIVATE');
  const token = 'test-only-random-secret';
  const server = await createWaveBenchServer({ webRoot: web, token, identity: 'test-instance', buildId: 'test-build' });
  t.after(async () => {
    if (server.listening) await new Promise((accept) => server.close(accept));
    const target = await realpath(directory);
    assert.equal(dirname(target), await realpath(tmpdir()));
    assert.ok(basename(target).startsWith('wavebench-portable-test-'));
    await rm(target, { recursive: true, force: true });
  });
  server.listen(0, HOST);
  await once(server, 'listening');
  const port = server.address().port;
  assert.equal(server.address().address, HOST);
  const page = await get(port, '/');
  assert.equal(page.code, 200);
  assert.match(page.headers['content-security-policy'], /connect-src 'self'/);
  assert.equal((await get(port, '/', { method: 'POST' })).code, 405);
  assert.equal((await get(port, '/', { headers: { Host: 'malicious.example' } })).code, 403);
  assert.equal((await get(port, '/%2e%2e/secret.txt')).code, 403);
  assert.equal((await get(port, '/..%5csecret.txt')).code, 400);
  assert.equal((await get(port, '/__wavebench/stop')).code, 405);
  assert.equal((await get(port, '/__wavebench/stop', { method: 'POST' })).code, 403);
  const closed = once(server, 'close');
  assert.equal((await get(port, '/__wavebench/stop', { method: 'POST', headers: { Authorization: `Bearer ${token}` } })).code, 200);
  await closed;
});
