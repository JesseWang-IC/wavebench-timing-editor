import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildPortableMcpConfig } from '../portable/mcp-config.mjs';

const serverScript = resolve(fileURLToPath(new URL('../mcp/server.mjs', import.meta.url)));
const bundledServerScript = resolve(fileURLToPath(new URL('../dist-mcp/wavebench-mcp.mjs', import.meta.url)));
const pkgJsonPath = resolve(fileURLToPath(new URL('../package.json', import.meta.url)));

function startMcpClient(scriptPath = serverScript, useStripTypes = true) {
  const args = useStripTypes ? ['--experimental-strip-types', scriptPath] : [scriptPath];
  const child = spawn(process.execPath, args, {
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let stdoutBuf = '';
  let nextId = 1;
  const pending = new Map();

  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    stdoutBuf += chunk;
    while (true) {
      const idx = stdoutBuf.indexOf('\n');
      if (idx === -1) break;
      const line = stdoutBuf.slice(0, idx).trim();
      stdoutBuf = stdoutBuf.slice(idx + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.id !== undefined && pending.has(msg.id)) {
        const resolver = pending.get(msg.id);
        pending.delete(msg.id);
        resolver(msg);
      }
    }
  });

  const request = (method, params = {}) =>
    new Promise((resolvePromise, rejectPromise) => {
      const id = nextId++;
      const timer = setTimeout(() => {
        pending.delete(id);
        rejectPromise(new Error(`Timeout waiting for MCP response to ${method}`));
      }, 10_000);
      pending.set(id, (msg) => {
        clearTimeout(timer);
        resolvePromise(msg);
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });

  const notify = (method, params = {}) => {
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
  };

  const callTool = async (name, args = {}) => {
    const res = await request('tools/call', { name, arguments: args });
    assert.equal(res.error, undefined, `Unexpected JSON-RPC error: ${JSON.stringify(res.error)}`);
    const text = res.result.content[0].text;
    return {
      isError: Boolean(res.result.isError),
      text,
      data: res.result.isError ? null : JSON.parse(text),
    };
  };

  const close = () => {
    child.stdin.end();
    child.kill();
  };

  return { request, notify, callTool, close };
}

test('MCP stdio server lists tools, creates/edits timing & bitfield diagrams, validates, and exports SVGs', async (t) => {
  const workDir = await mkdtemp(join(tmpdir(), 'wavebench-mcp-test-'));
  const client = startMcpClient();
  t.after(async () => {
    client.close();
    await rm(workDir, { recursive: true, force: true });
  });

  // 1. Handshake & tool discovery
  const init = await client.request('initialize', {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'test-client', version: '1.0.0' },
  });
  assert.equal(init.result.serverInfo.name, 'wavebench-mcp');
  client.notify('notifications/initialized');

  const listed = await client.request('tools/list');
  const names = listed.result.tools.map((tool) => tool.name);
  assert.deepEqual(names, [
    'wavebench_create_timing_diagram',
    'wavebench_edit_timing_diagram',
    'wavebench_create_bitfield_diagram',
    'wavebench_render_svg',
    'wavebench_list_templates',
    'wavebench_validate_json',
  ]);

  // 2. Create timing diagram using LLM-friendly shorthand `cells`, signal-name annotations, and `//` gap
  const timingJson = join(workDir, 'spi-write.json');
  const timingSvg = join(workDir, 'spi-write.svg');
  const created = await client.callTool('wavebench_create_timing_diagram', {
    title: 'SPI Write Burst',
    duration: 32,
    snap: 0.5,
    unit: 'ns',
    signals: [
      { name: 'SCLK', kind: 'clock', period: 4, high: 2, delay: 4, clockArrows: { r0: 'up', r1: 'up' } },
      { name: 'CS_N', kind: 'bit', transitions: [{ time: 0, level: '1' }, { time: 2, level: '0' }, { time: 28, level: '1' }] },
      {
        name: 'MOSI',
        kind: 'data',
        period: 4,
        delay: 2,
        color: 'blue',
        cells: [
          { kind: 'Z', label: 'IDLE' },
          { label: 'CMD', color: 'green' },
          { label: 'ADDR', color: 'yellow', span: 2 },
          { label: 'DATA₀', color: 'blue', span: 2 },
          { kind: 'X' },
        ],
      },
    ],
    cursors: [{ name: 'A', time: 2 }, { name: 'B', time: 4 }],
    annotations: [
      { kind: 'dimension', fromSignal: 'CS_N', fromTime: 2, toSignal: 'SCLK', toTime: 4, label: 't_css' },
      { kind: 'causal', fromSignal: 'SCLK', fromTime: 4, toSignal: 'MOSI', toTime: 6, label: 't_co' },
    ],
    gaps: [{ time: 18, label: '8 bits' }],
    outputJsonPath: timingJson,
    outputSvgPath: timingSvg,
  });
  assert.equal(created.isError, false);
  assert.equal(created.data.signalCount, 3);
  assert.equal(created.data.annotationCount, 2);
  assert.equal(created.data.gapCount, 1);

  const svgContent = await readFile(timingSvg, 'utf8');
  assert.match(svgContent, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svgContent, /SPI Write Burst/);
  assert.match(svgContent, /8 bits/);
  assert.match(svgContent, /font-style="italic">t<\/tspan><tspan dy="2\.4" font-size="74%">css<\/tspan>/);

  // 3. Incrementally edit timing diagram
  const editedSvg = join(workDir, 'spi-write-v2.svg');
  const edited = await client.callTool('wavebench_edit_timing_diagram', {
    inputJsonPath: timingJson,
    signalEdits: [
      { signal: 'SCLK', action: 'right', at: 6.5 },
      { signal: 'CS_N', bitEdgeStyle: 'slanted' },
      { signal: 'SCLK', action: 'high', at: 18, until: 20 },
    ],
    addSignals: [{ name: 'MISO', kind: 'bit', transitions: [{ time: 0, level: 'Z' }, { time: 10, level: '1' }] }],
    addGaps: [{ time: 24 }],
    outputSvgPath: editedSvg,
  });
  assert.equal(edited.isError, false);
  assert.equal(edited.data.signalCount, 4);
  assert.equal(edited.data.gapCount, 2);
  const editedDoc = JSON.parse(await readFile(timingJson, 'utf8'));
  assert.deepEqual(editedDoc.signals[0].clockLevels, { r1: 0, f3: 1 });
  assert.equal(editedDoc.signals[1].bitEdgeStyle, 'slanted');
  assert.equal(editedDoc.signals[3].bitEdgeStyle, 'vertical');

  // 4. Create 32-bit Register Bitfield diagram
  const bfJson = join(workDir, 'ctrl-reg.json');
  const bfSvg = join(workDir, 'ctrl-reg.svg');
  const bf = await client.callTool('wavebench_create_bitfield_diagram', {
    title: 'SPI_CTRL_REG (0x00)',
    totalBits: 32,
    showAttrRow: true,
    fields: [
      { bits: 16, name: 'Reserved', reserved: true, attr: 'RO', reset: '0x0000' },
      { bits: 8, name: 'CLK_DIV', color: 'blue', attr: 'RW', reset: '0x04', note: 'SCK divider' },
      { bits: 6, name: 'MODE', color: 'cyan', attr: 'RW', reset: '0x00' },
      { bits: 1, name: 'IE', color: 'yellow', attr: 'RW', reset: '0', note: 'IRQ enable' },
      { bits: 1, name: 'EN', color: 'green', attr: 'RW', reset: '1', note: 'Master enable' },
    ],
    outputJsonPath: bfJson,
    outputSvgPath: bfSvg,
  });
  assert.equal(bf.isError, false);
  assert.equal(bf.data.usedBits, 32);
  assert.equal(bf.data.overflow, false);
  assert.equal(bf.data.fields[0].range, '[31:16]');
  assert.equal(bf.data.fields[4].range, '[0]');

  const bfSvgContent = await readFile(bfSvg, 'utf8');
  assert.match(bfSvgContent, /SPI_CTRL_REG/);
  assert.match(bfSvgContent, /SCK divider/);

  // 5. Render dark SVG from existing JSON + Validate JSON + List templates
  const bfDarkSvg = join(workDir, 'ctrl-reg-dark.svg');
  const rendered = await client.callTool('wavebench_render_svg', {
    inputJsonPath: bfJson,
    outputSvgPath: bfDarkSvg,
    theme: 'dark',
  });
  assert.equal(rendered.isError, false);
  assert.equal(rendered.data.kind, 'bitfield');
  assert.match(await readFile(bfDarkSvg, 'utf8'), /fill="#141820"/);

  // 5b. Create bitfield with annotationMode="table" and verify JSON + SVG table output
  const bfTableJson = join(workDir, 'pll-table.json');
  const bfTableSvg = join(workDir, 'pll-table.svg');
  const bfTableRes = await client.callTool('wavebench_create_bitfield_diagram', {
    title: 'PLL_CTRL_REG',
    totalBits: 32,
    annotationMode: 'table',
    fields: [
      { bits: 8, name: 'Reserved', reserved: true, attr: 'RO', reset: '0x00', note: 'Write ignored' },
      { bits: 1, name: 'LOCK', color: 'green', attr: 'RO', reset: '0', note: 'PLL locked' },
      { bits: 1, name: 'BYPASS', color: 'yellow', attr: 'RW', reset: '0', note: 'Bypass PLL' },
      { bits: 22, name: 'CFG', color: 'blue', attr: 'RW', reset: '0x0', note: 'Config' },
    ],
    outputJsonPath: bfTableJson,
    outputSvgPath: bfTableSvg,
  });
  assert.equal(bfTableRes.isError, false);
  assert.equal(bfTableRes.data.annotationMode, 'table');
  const bfTableJsonObj = JSON.parse(await readFile(bfTableJson, 'utf8'));
  assert.equal(bfTableJsonObj.annotationMode, 'table');
  const bfTableSvgContent = await readFile(bfTableSvg, 'utf8');
  assert.match(bfTableSvgContent, />Description</);
  assert.match(bfTableSvgContent, /rotate\(-90 /);
  assert.match(bfTableSvgContent, />Bypass PLL</);

  // 5c. Timing diagram global + per-signal name colors via create & edit
  const colorJson = join(workDir, 'color-timing.json');
  const colorSvg = join(workDir, 'color-timing.svg');
  const colorCreated = await client.callTool('wavebench_create_timing_diagram', {
    title: 'Color Test',
    duration: 16,
    signalNameColor: '#111111',
    signals: [
      { name: 'CLK', kind: 'clock', period: 4, high: 2 },
      { name: 'EN', kind: 'bit', nameColor: '#c92a2a', transitions: [{ time: 0, level: '0' }, { time: 4, level: '1' }] },
    ],
    outputJsonPath: colorJson,
    outputSvgPath: colorSvg,
  });
  assert.equal(colorCreated.isError, false);
  const colorSvgText = await readFile(colorSvg, 'utf8');
  assert.match(colorSvgText, /fill="#111111" style="fill:#111111">CLK</);
  assert.match(colorSvgText, /fill="#c92a2a" style="fill:#c92a2a">EN</);

  const colorEditedSvg = join(workDir, 'color-timing-edited.svg');
  const colorEdited = await client.callTool('wavebench_edit_timing_diagram', {
    inputJsonPath: colorJson,
    signalNameColor: '#475569',
    signalEdits: [{ signal: 'EN', nameColor: '' }],
    outputSvgPath: colorEditedSvg,
  });
  assert.equal(colorEdited.isError, false);
  const colorEditedSvgText = await readFile(colorEditedSvg, 'utf8');
  assert.match(colorEditedSvgText, /fill="#475569" style="fill:#475569">CLK</);
  assert.match(colorEditedSvgText, /fill="#475569" style="fill:#475569">EN</);

  // 5d. Free-frame bitfield with custom length tags, variable // break, and field text colors
  const ffJson = join(workDir, 'spi-burst.json');
  const ffSvg = join(workDir, 'spi-burst.svg');
  const ffRes = await client.callTool('wavebench_create_bitfield_diagram', {
    title: 'SPI Burst',
    totalBits: 32,
    scaleMode: 'free',
    topLabelMode: 'length',
    annotationMode: 'table',
    fieldTextColor: '#111111',
    fields: [
      { bits: 1, name: 'START', color: 'rose', lengthLabel: '1b', textColor: '#c92a2a', note: 'Start' },
      { bits: 16, name: 'DATA[0..N-1]', color: 'cyan', lengthLabel: 'N B', variable: true, note: 'Payload' },
      { bits: 16, name: 'CRC-16', color: 'green', lengthLabel: '2B', note: 'Checksum' },
    ],
    outputJsonPath: ffJson,
    outputSvgPath: ffSvg,
  });
  assert.equal(ffRes.isError, false);
  assert.equal(ffRes.data.scaleMode, 'free');
  assert.equal(ffRes.data.topLabelMode, 'length');
  const ffSvgText = await readFile(ffSvg, 'utf8');
  assert.match(ffSvgText, />N B</);
  assert.match(ffSvgText, />Length</);
  assert.match(ffSvgText, /fill="#c92a2a".*>START</);
  assert.match(ffSvgText, /fill="#111111".*>CRC-16</);

  const validated = await client.callTool('wavebench_validate_json', { inputJsonPath: bfJson });
  assert.equal(validated.isError, false);
  assert.equal(validated.data.valid, true);

  const templates = await client.callTool('wavebench_list_templates');
  assert.equal(templates.isError, false);
  assert.ok(templates.data.templates.length >= 7);

  // 6. Error path returns MCP isError cleanly without crashing server
  const bad = await client.callTool('wavebench_create_timing_diagram', { signals: [] });
  assert.equal(bad.isError, true);
  assert.match(bad.text, /non-empty array/);
});

test('Standalone bundled wavebench-mcp.mjs runs with plain node (no flags, isolated directory)', async (t) => {
  const pkg = JSON.parse(await readFile(pkgJsonPath, 'utf8'));
  const isolatedDir = await mkdtemp(join(tmpdir(), 'wavebench-mcp-isolated-'));
  const isolatedScript = join(isolatedDir, 'wavebench-mcp.mjs');
  await copyFile(bundledServerScript, isolatedScript);

  const client = startMcpClient(isolatedScript, false);
  t.after(async () => {
    client.close();
    await rm(isolatedDir, { recursive: true, force: true });
  });

  const init = await client.request('initialize', {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'npx-smoke-test', version: '1.0.0' },
  });
  assert.equal(init.result.serverInfo.name, 'wavebench-mcp');
  assert.equal(init.result.serverInfo.version, pkg.version);
  client.notify('notifications/initialized');

  const listed = await client.request('tools/list');
  assert.equal(listed.result.tools.length, 6);

  const outSvg = join(isolatedDir, 'isolated.svg');
  const res = await client.callTool('wavebench_list_templates', {
    templateId: 'spi',
    outputSvgPath: outSvg,
  });
  assert.equal(res.isError, false);
  assert.match(await readFile(outSvg, 'utf8'), /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
});

test('Portable MCP config helper emits forward-slash runtime/node.exe and mcp/wavebench-mcp.mjs paths', () => {
  const cfg = buildPortableMcpConfig('D:\\tools\\WaveBench-v0.7.2');
  assert.equal(cfg.mcpServers.wavebench.command, 'D:/tools/WaveBench-v0.7.2/runtime/node.exe');
  assert.deepEqual(cfg.mcpServers.wavebench.args, ['D:/tools/WaveBench-v0.7.2/mcp/wavebench-mcp.mjs']);
});
