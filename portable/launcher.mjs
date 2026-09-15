import { spawn, execFile } from 'node:child_process';
import { open, readFile, access } from 'node:fs/promises';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { HOST, DEFAULT_PORT, APP_ID, packageRoot, statePath, instanceId } from './server.mjs';

const action = process.argv[2] || 'start';
const portIndex = process.argv.indexOf('--port');
const port = portIndex === -1 ? DEFAULT_PORT : Number(process.argv[portIndex + 1]);
const url = `http://${HOST}:${port}/`;
const noOpen = process.argv.includes('--no-open');

async function health() {
  try {
    const response = await fetch(`${url}__wavebench/health`, { signal: AbortSignal.timeout(800) });
    if (!response.ok) return { occupied: true };
    return await response.json();
  } catch (error) {
    if (error.cause?.code === 'ECONNREFUSED') return null;
    return { occupied: true };
  }
}

function isOurs(result) { return result?.appId === APP_ID && result.instanceId === instanceId; }

async function start() {
  const manifest = JSON.parse(await readFile(resolve(packageRoot, 'app/build-info.json'), 'utf8'));
  await access(resolve(packageRoot, 'web/index.html'));
  let status = await health();
  if (status && !isOurs(status)) throw new Error(`Port ${port} is in use by another app/copy. Nothing was changed.`);
  if (status && status.buildId !== manifest.buildId) throw new Error('An older build is still running. Stop it, then start again.');
  if (!status) {
    const log = await open(resolve(packageRoot, 'app/server.log'), 'a');
    try {
      const child = spawn(process.execPath, [resolve(packageRoot, 'app/server.mjs'), 'serve', String(port)], {
        cwd: packageRoot, detached: true, windowsHide: true, stdio: ['ignore', log.fd, log.fd],
      });
      await new Promise((accept, reject) => { child.once('spawn', accept); child.once('error', reject); });
      child.unref();
    } finally { await log.close(); }
    for (let attempt = 0; attempt < 40; attempt++) {
      await delay(100); status = await health(); if (isOurs(status)) break;
    }
    if (!isOurs(status)) throw new Error('Could not start. See app/server.log. Extract the entire ZIP first.');
  }
  console.log(`WaveBench is ready: ${url}`);
  if (!noOpen) {
    try {
      await promisify(execFile)('rundll32.exe', ['url.dll,FileProtocolHandler', url], { windowsHide: true, timeout: 10_000 });
    } catch { console.error(`Open this address manually: ${url}`); process.exitCode = 1; }
  }
}

async function stop() {
  const status = await health();
  if (!status) return console.log('WaveBench is already stopped.');
  if (!isOurs(status)) throw new Error('This port belongs to another app/copy. It has NOT been stopped.');
  const saved = JSON.parse(await readFile(statePath, 'utf8'));
  if (saved.instanceId !== instanceId || saved.port !== port) throw new Error('State does not match. No process was stopped.');
  const response = await fetch(`${url}__wavebench/stop`, {
    method: 'POST', headers: { Authorization: `Bearer ${saved.token}` }, signal: AbortSignal.timeout(3000),
  });
  if (!response.ok) throw new Error('Could not stop this instance safely.');
  for (let attempt = 0; attempt < 30; attempt++) {
    if (!(await health())) return console.log('WaveBench stopped. Saved browser data was not deleted.');
    await delay(100);
  }
  throw new Error('Shutdown is still in progress. Please retry.');
}

async function main() {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid port.');
  if (action === 'start') return start();
  if (action === 'stop') return stop();
  throw new Error('Usage: launcher.mjs start|stop [--no-open]');
}

main().catch((error) => { console.error(`ERROR: ${error.message}`); process.exitCode = 1; });
