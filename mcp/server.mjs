#!/usr/bin/env node
/**
 * WaveBench MCP Server (stdio JSON-RPC 2.0, zero external runtime dependencies).
 * Run with: node --experimental-strip-types mcp/server.mjs
 */
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  handleCreateBitfieldDiagram,
  handleCreateTimingDiagram,
  handleEditTimingDiagram,
  handleListTemplates,
  handleRenderSvg,
  handleValidateJson,
} from './adapter.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
// Inlined by mcp/build.mjs for standalone single-file execution without adjacent package.json
const BUNDLED_VERSION = typeof __WAVEBENCH_VERSION__ === 'string' ? __WAVEBENCH_VERSION__ : null;
async function loadServerVersion() {
  if (BUNDLED_VERSION) return BUNDLED_VERSION;
  try {
    const pkg = JSON.parse(await readFile(resolve(__dirname, '../package.json'), 'utf8'));
    return typeof pkg.version === 'string' ? pkg.version : '0.0.0';
  } catch {
    return '0.0.0';
  }
}
const SERVER_VERSION = await loadServerVersion();

export const TOOLS = [
  {
    name: 'wavebench_create_timing_diagram',
    description:
      'Create a WaveBench digital timing diagram (WaveDrom style) with clocks, single-bit control signals (0/1/X/Z), data buses (Data/X/Z with spans), time breaks (//), cursors, and inter-edge timing annotations (t_su, t_h, t_co). Optionally writes an editable WaveBench .json file and/or a publication-grade standalone .svg file.',
    inputSchema: {
      type: 'object',
      required: ['signals'],
      properties: {
        title: { type: 'string', description: 'Diagram title shown in header/export.' },
        duration: { type: 'number', description: 'Total timeline range (default 32).' },
        snap: { type: 'number', description: 'Grid snap step (default 0.5).' },
        unit: { type: 'string', enum: ['ps', 'ns', 'us', 'ms', 'UI', 'cyc'], description: 'Time unit (default ns).' },
        signalNameColor: { type: 'string', description: 'Optional global font color for the left signal-name column (named color or #rrggbb).' },
        signalNameBold: { type: 'boolean', description: 'Bold left signal-name column globally.' },
        signalNameItalic: { type: 'boolean', description: 'Italicize left signal-name column globally.' },
        signals: {
          type: 'array',
          description: 'Ordered list of waveform rows.',
          items: {
            type: 'object',
            required: ['name', 'kind'],
            properties: {
              id: { type: 'string' },
              name: { type: 'string' },
              kind: { type: 'string', enum: ['clock', 'bit', 'data'] },
              period: { type: 'number', description: 'Clock period or data bus cell width.' },
              high: { type: 'number', description: 'Clock high time (< period).' },
              delay: { type: 'number', description: 'Initial phase delay.' },
              color: { type: 'string', description: 'Color name (blue/green/red/purple/yellow/white) or #rrggbb hex.' },
              nameColor: { type: 'string', description: 'Optional per-signal font color override for the left signal name (named color or #rrggbb).' },
              nameBold: { type: 'boolean', description: 'Optional per-signal bold override for the signal name.' },
              nameItalic: { type: 'boolean', description: 'Optional per-signal italic override for the signal name.' },
              clockArrows: { type: 'object', description: 'Map of edge key (r0, f0, r1...) to "up" or "down".' },
              clockLevels: { type: 'object', additionalProperties: { enum: [0, 1] }, description: 'Optional half-cycle overrides. r0:0 suppresses high pulse 0; f1:1 bridges low pulse 1.' },
              bitEdgeStyle: { type: 'string', enum: ['vertical', 'slanted'], description: 'BIT edge style. New signals default to vertical.' },
              transitions: {
                type: 'array',
                description: 'For kind="bit": sorted [{ time, level: "0"|"1"|"X"|"Z" }].',
                items: {
                  type: 'object',
                  required: ['time', 'level'],
                  properties: {
                    time: { type: 'number' },
                    level: { type: 'string', enum: ['0', '1', 'X', 'Z'] },
                  },
                },
              },
              cells: {
                type: 'array',
                description: 'For kind="data": ordered cells [{ label?, color?, kind?: "data"|"X"|"Z", span?: number }].',
                items: {
                  type: 'object',
                  properties: {
                    label: { type: 'string' },
                    color: { type: 'string' },
                    kind: { type: 'string', enum: ['data', 'X', 'Z'] },
                    span: { type: 'integer', minimum: 1 },
                  },
                },
              },
            },
          },
        },
        cursors: {
          type: 'array',
          items: {
            type: 'object',
            required: ['time'],
            properties: {
              name: { type: 'string' },
              time: { type: 'number' },
              color: { type: 'string' },
            },
          },
        },
        annotations: {
          type: 'array',
          description: 'Inter-edge timing constraints (dimension t_su/t_h) or causal arrows (t_co).',
          items: {
            type: 'object',
            required: ['fromSignal', 'fromTime', 'toSignal', 'toTime'],
            properties: {
              kind: { type: 'string', enum: ['dimension', 'causal'] },
              fromSignal: { type: 'string', description: 'Signal name or id.' },
              fromTime: { type: 'number' },
              toSignal: { type: 'string', description: 'Signal name or id.' },
              toTime: { type: 'number' },
              label: { type: 'string', description: 'Supports timing notation like t_su, t_co, t_h.' },
              showDelta: { type: 'boolean' },
              color: { type: 'string' },
              offset: { type: 'number' },
            },
          },
        },
        gaps: {
          type: 'array',
          description: 'WaveDrom double-wave time break markers (//).',
          items: {
            type: 'object',
            required: ['time'],
            properties: {
              time: { type: 'number' },
              label: { type: 'string' },
            },
          },
        },
        outputJsonPath: { type: 'string', description: 'Optional file path to save editable WaveBench JSON.' },
        outputSvgPath: { type: 'string', description: 'Optional file path to export standalone SVG.' },
        theme: { type: 'string', enum: ['light', 'dark'] },
        includeTitle: { type: 'boolean' },
        includeCursors: { type: 'boolean' },
        includeGrid: { type: 'boolean' },
        returnSvg: { type: 'boolean' },
        returnJson: { type: 'boolean' },
      },
    },
  },
  {
    name: 'wavebench_edit_timing_diagram',
    description:
      'Incrementally edit an existing WaveBench timing diagram JSON file (add/remove signals, add annotations or // time breaks, update cursors or timeline settings) and optionally re-render SVG.',
    inputSchema: {
      type: 'object',
      required: ['inputJsonPath'],
      properties: {
        inputJsonPath: { type: 'string' },
        outputJsonPath: { type: 'string', description: 'Defaults to overwriting inputJsonPath.' },
        outputSvgPath: { type: 'string' },
        title: { type: 'string' },
        duration: { type: 'number' },
        snap: { type: 'number' },
        unit: { type: 'string', enum: ['ps', 'ns', 'us', 'ms', 'UI', 'cyc'] },
        signalNameColor: { type: 'string', description: 'Set global signal-name column font color (named color or #rrggbb, or "" to reset to theme default).' },
        signalNameBold: { type: 'boolean', description: 'Set or clear global bold for the signal-name column.' },
        signalNameItalic: { type: 'boolean', description: 'Set or clear global italic for the signal-name column.' },
        addSignals: { type: 'array', items: { type: 'object' } },
        signalEdits: {
          type: 'array',
          description: 'Apply in sequence. Supports nameColor/nameBold/nameItalic (per-signal font style). BIT: bitEdgeStyle. CLK: left/right merge same-level neighbors around at, split there, hold low/high or restore original slots intersecting [at,until), or reset whole clock.',
          items: { type: 'object', required: ['signal'], properties: {
            signal: { type: 'string', description: 'Signal name or ID.' },
            nameColor: { type: 'string', description: 'Per-signal name font color (named color or #rrggbb, or "" to inherit global).' },
            nameBold: { type: 'boolean', description: 'Per-signal bold override.' },
            nameItalic: { type: 'boolean', description: 'Per-signal italic override.' },
            bitEdgeStyle: { enum: ['vertical', 'slanted'] },
            action: { enum: ['left', 'right', 'split', 'low', 'high', 'restore', 'reset'] },
            at: { type: 'number' }, until: { type: 'number' },
          } },
        },
        removeSignals: { type: 'array', items: { type: 'string' }, description: 'Signal names or IDs to remove.' },
        addAnnotations: { type: 'array', items: { type: 'object' } },
        addGaps: { type: 'array', items: { type: 'object' } },
        setCursors: { type: 'array', items: { type: 'object' } },
        theme: { type: 'string', enum: ['light', 'dark'] },
      },
    },
  },
  {
    name: 'wavebench_create_bitfield_diagram',
    description:
      'Create a WaveBench Register / Instruction Bitfield diagram (WaveDrom reg style) with automatic [msb:lsb] numbering, binary opcode spread, Reserved hatching, RW/RO + reset row, and multi-line notes. Optionally saves editable JSON and standalone SVG.',
    inputSchema: {
      type: 'object',
      required: ['fields'],
      properties: {
        title: { type: 'string' },
        totalBits: { type: 'integer', minimum: 4, maximum: 128, description: 'Register width (e.g. 8, 16, 32, 64).' },
        lanes: { type: 'integer', minimum: 1, maximum: 4, description: 'Number of stacked bitfield rows (default 1, or 2 for 64-bit).' },
        msbLeft: { type: 'boolean', description: 'True for standard MSB..LSB left-to-right (default true).' },
        showAttrRow: { type: 'boolean', description: 'Show RW/RO and reset value row below boxes (default true).' },
        annotationMode: { type: 'string', enum: ['callout', 'table'], description: 'Bitfield layout mode: "callout" (default, smart vertical labels + anti-overlap staggered leaders) or "table" (clean boxes + Datasheet field table below).' },
        scaleMode: { type: 'string', enum: ['proportional', 'free'], description: '"proportional" (strict bit widths, default) or "free" (readability-weighted packet/frame widths).' },
        topLabelMode: { type: 'string', enum: ['bits', 'length', 'none'], description: 'Top label style: "bits" (pure bit indices), "length" (minimal short length tags like 1b/1B/N B), or "none" (blank top).' },
        textOrientation: { type: 'string', enum: ['auto', 'horizontal', 'vertical'], description: 'Box label orientation: "auto" (default), "horizontal" (all horizontal), or "vertical" (all -90 deg).' },
        fieldTextColor: { type: 'string', description: 'Optional global default font color for box labels (named color or #rrggbb).' },
        fieldTextBold: { type: 'boolean', description: 'Bold box labels globally.' },
        fieldTextItalic: { type: 'boolean', description: 'Italicize box labels globally.' },
        attrTextColor: { type: 'string', description: 'Optional global default font color for RO/RW access attributes (named color or #rrggbb).' },
        attrTextBold: { type: 'boolean', description: 'Bold RO/RW access attributes globally.' },
        attrTextItalic: { type: 'boolean', description: 'Italicize RO/RW access attributes globally.' },
        fields: {
          type: 'array',
          description: 'Ordered list of bitfields from MSB to LSB (when msbLeft=true).',
          items: {
            type: 'object',
            required: ['bits'],
            properties: {
              bits: { type: 'integer', minimum: 1 },
              name: { type: 'string', description: 'Field name or fixed binary string (e.g. "0000111").' },
              attr: { type: 'string', description: 'Access attribute (e.g. RW, RO, W1C).' },
              reset: { type: 'string', description: 'Reset value (e.g. 0x00, 1\'b0).' },
              note: { type: 'string', description: 'Description text below the box (supports \\n newlines).' },
              color: { type: 'string', enum: ['white', 'cyan', 'rose', 'blue', 'green', 'yellow', 'purple'] },
              reserved: { type: 'boolean', description: 'Draw hatched Reserved field.' },
              lengthLabel: { type: 'string', description: 'Optional short custom length label (e.g. "1b", "7b", "N B").' },
              variable: { type: 'boolean', description: 'Draw double S-wave variable-length break ticks (//) on top & bottom borders.' },
              widthWeight: { type: 'number', description: 'Optional positive visual width weight (does not alter bit counts).' },
              textColor: { type: 'string', description: 'Optional per-field font color override for the box label (named color or #rrggbb).' },
              textBold: { type: 'boolean', description: 'Optional per-field bold override for box label.' },
              textItalic: { type: 'boolean', description: 'Optional per-field italic override for box label.' },
              attrColor: { type: 'string', description: 'Optional per-field color override for RO/RW access attribute.' },
              attrBold: { type: 'boolean', description: 'Optional per-field bold override for RO/RW access attribute.' },
              attrItalic: { type: 'boolean', description: 'Optional per-field italic override for RO/RW access attribute.' },
            },
          },
        },
        outputJsonPath: { type: 'string' },
        outputSvgPath: { type: 'string' },
        theme: { type: 'string', enum: ['light', 'dark'] },
        includeTitle: { type: 'boolean' },
        returnSvg: { type: 'boolean' },
        returnJson: { type: 'boolean' },
      },
    },
  },
  {
    name: 'wavebench_render_svg',
    description:
      'Render any existing WaveBench Timing Diagram (v0.4/v0.5/v0.6) or Register Bitfield JSON file into a standalone publication-grade SVG.',
    inputSchema: {
      type: 'object',
      required: ['inputJsonPath'],
      properties: {
        inputJsonPath: { type: 'string' },
        outputSvgPath: { type: 'string' },
        theme: { type: 'string', enum: ['light', 'dark'] },
        includeTitle: { type: 'boolean' },
        includeCursors: { type: 'boolean' },
        includeGrid: { type: 'boolean' },
        viewStart: { type: 'number' },
        viewEnd: { type: 'number' },
        width: { type: 'number' },
        returnSvg: { type: 'boolean' },
      },
    },
  },
  {
    name: 'wavebench_list_templates',
    description:
      'List built-in IC timing and register bitfield templates, or instantiate a specific templateId directly to JSON and/or SVG.',
    inputSchema: {
      type: 'object',
      properties: {
        templateId: { type: 'string', description: 'Optional template ID (serdes, spi, axi, blank, rvv, pll-csr, spi-frame).' },
        outputJsonPath: { type: 'string' },
        outputSvgPath: { type: 'string' },
        theme: { type: 'string', enum: ['light', 'dark'] },
      },
    },
  },
  {
    name: 'wavebench_validate_json',
    description:
      'Validate a WaveBench Timing Diagram or Bitfield JSON file/string and inspect its signals or computed [msb:lsb] bitfield layout.',
    inputSchema: {
      type: 'object',
      properties: {
        inputJsonPath: { type: 'string' },
        jsonText: { type: 'string' },
      },
    },
  },
];

async function dispatchTool(name, args) {
  switch (name) {
    case 'wavebench_create_timing_diagram':
      return handleCreateTimingDiagram(args);
    case 'wavebench_edit_timing_diagram':
      return handleEditTimingDiagram(args);
    case 'wavebench_create_bitfield_diagram':
      return handleCreateBitfieldDiagram(args);
    case 'wavebench_render_svg':
      return handleRenderSvg(args);
    case 'wavebench_list_templates':
      return handleListTemplates(args);
    case 'wavebench_validate_json':
      return handleValidateJson(args);
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

function sendMessage(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

async function handleRequest(msg) {
  const { id, method, params } = msg;
  const isNotification = id === undefined || id === null;

  try {
    if (method === 'initialize') {
      const requestedVersion = typeof params?.protocolVersion === 'string' ? params.protocolVersion : '2024-11-05';
      sendMessage({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: requestedVersion,
          capabilities: { tools: {} },
          serverInfo: {
            name: 'wavebench-mcp',
            version: SERVER_VERSION,
          },
          instructions:
            'Use wavebench_create_timing_diagram to draw digital waveforms (clocks, bit controls, data buses, // time breaks, t_su/t_co annotations) and wavebench_create_bitfield_diagram to draw register/instruction bitfields. Both can write editable WaveBench JSON and standalone SVG files.',
        },
      });
      return;
    }

    if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
      return;
    }

    if (method === 'ping') {
      if (!isNotification) sendMessage({ jsonrpc: '2.0', id, result: {} });
      return;
    }

    if (method === 'tools/list') {
      sendMessage({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
      return;
    }

    if (method === 'tools/call') {
      const toolName = params?.name;
      const toolArgs = params?.arguments && typeof params.arguments === 'object' ? params.arguments : {};
      try {
        const result = await dispatchTool(toolName, toolArgs);
        sendMessage({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
          },
        });
      } catch (err) {
        sendMessage({
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
          },
        });
      }
      return;
    }

    if (!isNotification) {
      sendMessage({
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      });
    }
  } catch (err) {
    if (!isNotification) {
      sendMessage({
        jsonrpc: '2.0',
        id,
        error: { code: -32603, message: err instanceof Error ? err.message : String(err) },
      });
    }
  }
}

// Stdio framing loop (supports standard MCP newline-delimited JSON-RPC)
let buffer = '';
let queue = Promise.resolve();

process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  while (true) {
    const newlineIdx = buffer.indexOf('\n');
    if (newlineIdx === -1) break;
    const rawLine = buffer.slice(0, newlineIdx).trim();
    buffer = buffer.slice(newlineIdx + 1);
    if (!rawLine) continue;
    try {
      const parsed = JSON.parse(rawLine);
      queue = queue.then(() => handleRequest(parsed));
    } catch (err) {
      sendMessage({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: `Parse error: ${err instanceof Error ? err.message : String(err)}` },
      });
    }
  }
});

process.stdin.on('error', (err) => {
  process.stderr.write(`[wavebench-mcp] stdin error: ${err.message}\n`);
});
