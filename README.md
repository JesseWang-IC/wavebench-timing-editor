# WaveBench

WaveBench is a local-first, visual digital timing-diagram editor built for IC and digital hardware engineers. It runs as a crisp, full-viewport EDA-style workstation with light/dark theme switching, direct waveform manipulation, timing constraint annotations, and publication-grade SVG/PNG export.

## Windows x64 离线服务器版 · Offline MCP kit

[下载 v0.7.2 离线包（33.5 MiB）](https://github.com/JesseWang-IC/wavebench-timing-editor/releases/download/v0.7.2/WaveBench-v0.7.2-Windows-x64-Offline-MCP.zip) · [SHA-256](https://github.com/JesseWang-IC/wavebench-timing-editor/releases/download/v0.7.2/WaveBench-v0.7.2-Windows-x64-Offline-MCP-SHA256.txt) · [部署与调用示例](docs/MCP-GUIDE.md#offline-kit)

适合在内网 Windows x64 服务器或工作站上使用本地模型生成时序图、寄存器位域图，再在编辑器中查看和修改。包内含 Node.js、6 个 MCP 工具、离线编辑器和 ADC 示例，无需在线安装依赖。不含模型、推理服务或 Agent。

Extract the ZIP on the **same Windows x64 host as your stdio MCP client**. Run `01-Setup-MCP.cmd`, then merge the generated JSON or TOML into your client. Run `02-Start-Editor.cmd` to edit the JSON locally. The editor listens on loopback only, not a remote MCP endpoint.

## Highlights (v0.7.2)

- **Zero-Install AI Agent / MCP Server (`npx` + Windows Portable Built-in)**:
  - Connect **Antigravity, Cursor, Claude Code, Codex, Windsurf**, or any stdio MCP client directly via `npx -y github:JesseWang-IC/wavebench-timing-editor` (Node 18+, no source download required) — or offline via the Windows Portable ZIP's one-click `生成MCP配置.cmd` (no Node.js / Git / admin rights needed).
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

> 📖 **完整中文接入说明、便携版免 Node 方案、参数示例与 IC 提示词模板请见：[docs/MCP-GUIDE.md](docs/MCP-GUIDE.md)**

WaveBench ships a **zero-dependency, standalone single-file stdio MCP Server** (`dist-mcp/wavebench-mcp.mjs`, Node.js 18+) so AI LLMs and coding agents (Antigravity, Cursor, Claude Code, Codex, Windsurf) can directly draw timing diagrams and register bitfields **without cloning the repository**.

### Option 1: One-Line `npx` Config (No Source Download Required)

Add to your MCP client config (e.g. `mcp_config.json` / `.cursor/mcp.json` / `.mcp.json`):

```json
{
  "mcpServers": {
    "wavebench": {
      "command": "npx",
      "args": ["-y", "github:JesseWang-IC/wavebench-timing-editor"]
    }
  }
}
```

### Option 2: Windows Offline Portable ZIP (No Node.js, Git, or Admin Rights)

Choose the [standard portable ZIP](https://github.com/JesseWang-IC/wavebench-timing-editor/releases/download/v0.7.2/WaveBench-v0.7.2-Windows-x64-20261224044301864.zip) for desktop use. Extract it and run **`生成MCP配置.cmd`** to copy the local configuration. For the **Offline MCP kit** above, use **`01-Setup-MCP.cmd`** instead.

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
