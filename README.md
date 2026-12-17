# WaveBench

WaveBench is a local-first, visual digital timing-diagram editor built for IC and digital hardware engineers. It runs as a crisp, full-viewport EDA-style workstation with light/dark theme switching, direct waveform manipulation, timing constraint annotations, and publication-grade SVG/PNG export.

## Highlights (v0.7.0)

- **Zero-Dependency AI Agent / MCP Server (`mcp/server.mjs`)**:
  - Connect **Antigravity, Cursor, Claude Code, Codex, Windsurf**, or any stdio MCP client directly to WaveBench to generate editable `.json` and publication-grade `.svg` timing & register bitfield diagrams from natural language or RTL code.
  - 📖 **[AI 大模型 / MCP 接入指南 (`docs/MCP-GUIDE.md`)](docs/MCP-GUIDE.md)**

- **Multi-Tab IC Drafting Studio (Analog Canvas Chrome + WaveDrom Canvas)**:
  - Open and edit multiple **Timing Diagrams** and **Register / Instruction Bitfield Diagrams** side by side.
  - Centered Datasheet Artboard with lossless overall zoom (`Ctrl+Wheel`), independent time-axis zoom (`Alt+Wheel`), Light/Dark theme switch, and background grid toggle.
- **Three Timing Signal Primitives + Time Breaks**:
  - **Clock (`CLK`)**: Period, high time, delay, drag handles, and per-edge rising/falling arrow markers.
  - **Single-bit Control (`BIT`)**: Non-periodic arbitrary `0 / 1 / X / Z` segments with WaveDrom sloped transitions, click-to-insert edges, double-click flip, and draggable edges.
  - **Data Bus (`BUS`)**: WaveDrom soft pastel fills, per-cell vector `<tspan>` subscripts (`D0₁`, `tₛᵤ`), `Data / X / Z` bus states, and non-destructive merge/split.
  - **Time Break / Gap (`//`)**: Double-S-wave omission markers slicing cleanly across all rows.
- **Visual Register / Bitfield Editor (`reg` mode)**:
  - `8 / 16 / 32 / 64-bit` widths, multi-lane layout, `MSB`-left/right toggle, automatic `[msb:lsb]` numbering, per-bit ticks, binary opcode spread, `Reserved` hatching, `RW/RO` + reset values, multi-line notes, and merge/split/reorder.
- **Inter-Edge Timing Annotations & Cursors**:
  - **Dimension bars** (`t_su`, `t_h`, `t_pd`) and **causal curved arrows** (`t_co`) with magnetic edge snapping.
  - Arbitrary colored **Cursors** with `Δt` and reciprocal frequency (`MHz` / `GHz`) readout, **60-step Undo / Redo**, and switchable time units (`ps`, `ns`, `μs`, `ms`, `UI`, `cyc`).
- **Datasheet / PPT Export**:
  - Export standalone vector **SVG**, high-DPI **PNG (`2x/3x/4x`)**, or **copy PNG directly to clipboard** for both timing and bitfield diagrams.
- **Local-First & v0.4 Compatible**:
  - Built-in IC templates (`SerDes 4:1 Mux`, `SPI Mode-0`, `AXI4-Lite Write`, `Blank`) and JSON archive import/export compatible with WaveBench v0.4.

## AI Agent / MCP Server Integration

> 📖 **完整中文接入说明、各客户端配置、参数示例与 IC 提示词模板请见：[docs/MCP-GUIDE.md](docs/MCP-GUIDE.md)**

WaveBench ships a **zero-dependency stdio MCP Server** (`mcp/server.mjs`, requires Node.js 22.13+) so AI LLMs and coding agents (Antigravity, Cursor, Claude Code, Codex, Windsurf) can directly draw timing diagrams and register bitfields from natural language, specs, or RTL code.

Add to your MCP client config (e.g. `mcp_config.json` / `.cursor/mcp.json` / Claude Code):

```json
{
  "mcpServers": {
    "wavebench": {
      "command": "node",
      "args": ["--experimental-strip-types", "/absolute/path/to/wavebench-timing-editor/mcp/server.mjs"]
    }
  }
}
```

### Exposed MCP Tools

- `wavebench_create_timing_diagram`: Create clocks, non-periodic `BIT` controls (`0/1/X/Z`), `BUS` cells (with spans & `X/Z`), `//` time breaks, cursors, and `t_su`/`t_co` annotations; save editable `.json` and/or standalone `.svg`.
- `wavebench_edit_timing_diagram`: Incrementally add/remove signals, annotations, gaps, or cursors in an existing WaveBench JSON file.
- `wavebench_create_bitfield_diagram`: Create `8/16/32/64-bit` register or instruction bitfield diagrams with automatic `[msb:lsb]` numbering, binary opcode spread, `Reserved` hatching, and `RW/RO` + reset rows.
- `wavebench_render_svg`: Render any existing WaveBench Timing (v0.4–v0.7) or Bitfield JSON to Light/Dark standalone SVG.
- `wavebench_list_templates`: List or instantiate built-in IC templates (`serdes`, `spi`, `axi`, `blank`, `rvv`, `pll-csr`, `spi-frame`).
- `wavebench_validate_json`: Validate schemas and inspect computed `[msb:lsb]` bitfield layouts.

## Run Locally

Requires Node.js 22.13 or newer.

```bash
npm install
npm run dev
```

Validation & production build:

```bash
npm test
npm run build
```

Build the Windows x64 portable ZIP:

```bash
npm run build:portable
```

## License

Copyright © 2026 WaveBench contributors.

Licensed under the [GNU Affero General Public License v3.0 only](LICENSE.md) (`AGPL-3.0-only`).
Source repository: https://github.com/JesseWang-IC/wavebench-timing-editor
