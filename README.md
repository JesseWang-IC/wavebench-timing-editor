# WaveBench

WaveBench is a local-first, visual digital timing-diagram and register-bitfield editor built for IC and digital hardware engineers. It runs as a crisp, full-viewport EDA-style workstation with light/dark theme switching, direct waveform manipulation, timing constraint annotations, publication-grade SVG/PNG export, and zero-dependency AI Agent MCP integration.

- 🌐 **Online Web App**: https://jessewang-ic.github.io/wavebench-timing-editor/
- 📦 **Windows x64 Portable Releases**: https://github.com/JesseWang-IC/wavebench-timing-editor/releases
- 📖 **AI Agent / MCP Integration Guide**: [docs/MCP-GUIDE.md](docs/MCP-GUIDE.md)

## Highlights (v0.8.3)

- **Free-Frame Mode, Divider Drag-Resize & Minimal Top Labels**:
  - Switch seamlessly between strict bit-proportional **`等比对齐`** and readability-weighted **`自由帧段`** (`scaleMode: "free"`), with optional double S-wave variable-length breaks (`//`) and clean bracket-free top labels (`数字` / `短标` / `隐藏`).
  - Drag any vertical divider between adjacent fields/frames to tune visual widths freely (without changing bit counts), double-click or click **`↺ 恢复比例`** to reset, and customize box-label font colors globally or per field.

- **Smart Register Bitfield Layout & Datasheet Table Mode (`callout` / `table`)**:
  - Narrow fields (e.g., 1-bit `LOCK`, `BYPASS`) automatically shrink or rotate `-90°` vertically with adaptive lane box height so labels are never clipped.
  - Default **`callout`** mode runs collision-free staggered L-elbow leader lines below narrow adjacent fields; one-click **`table`** mode (`阶梯折线` / `说明表`) adds a crisp Datasheet field table (`Bits | Field | Access | Reset | Description` with color swatches) exported identically into SVG/PNG.
- **Customizable Signal-Name Column Font Color**:
  - Set a global default color for the entire left signal-name column (e.g., classic black Datasheet style) and optionally override individual signal names with presets or a custom color picker — synced across canvas, JSON, SVG/PNG export, and MCP.

- **Effortless Mouse Zoom & Pan (`Right-Drag` / `Shift+Wheel` / Hover `Ctrl+Wheel`)**:
  - **Right-click drag** anywhere in the waveform plot area to box-zoom immediately without switching tools (or press `Z` + left-drag); **double-click the top time ruler** (or press `F`) to fit full range; `Shift+Z` steps back through independent zoom history.
  - **`Shift + Wheel`** (plus touchpad horizontal swipe) pans smoothly left/right across zoomed waveforms.
  - **Hover-aware `Ctrl + Wheel`**: zooms the local time axis around the cursor while hovering over waveforms, and scales the entire Datasheet Artboard while hovering outside on the desk or header.
  - High-precision dynamic cursor & tick labels (distinguishing `4 ns` vs `4.0001 ns` under deep zoom) and automatic centering of clipped `BUS` labels in the visible viewport.
- **Free `CLK` Editing (Gated & Burst Clocks)**:
  - Double-click any `CLK` segment to merge left/right across same-level pulses, suppress multiple pulses cumulatively, split back, or reset the row; hold `Shift` and drag horizontally to batch-hold high, batch-hold low, or restore periodic cycles over a selected range. Downstream clock phase is preserved, and arrows/annotations on suppressed edges automatically hide and restore.
- **Per-Signal `BIT` Edge Style (`vertical` / `slanted`)**:
  - Switch each `BIT` row independently between crisp vertical edges (`直沿`, default for new signals) and slanted edges (`斜沿`, preserved automatically for legacy JSON files) without altering transition timestamps.
- **Zero-Install AI Agent / MCP Server (`npx` + Windows Portable Built-in)**:
  - Connect **Antigravity, Cursor, Claude Code, Codex, Windsurf**, or any stdio MCP client directly via `npx -y github:JesseWang-IC/wavebench-timing-editor` (Node 18+, no source download required) — or offline via the Windows Portable ZIP's one-click `生成MCP配置.cmd` (no Node.js / Git / admin rights needed).
  - Full support for `bitEdgeStyle`, `clockLevels`, and sequential `signalEdits` in `wavebench_edit_timing_diagram`.
- **Multi-Tab IC Drafting Studio**:
  - Open, rename inline, and edit multiple **Timing Diagrams** and **Register / Instruction Bitfield Diagrams** side by side.
  - Centered Datasheet Artboard with lossless overall zoom (`Ctrl+Wheel`), independent time-axis zoom (`Alt+Wheel`), Light/Dark theme switch, and background grid toggle.
- **Three Timing Signal Primitives + Time Breaks**:
  - **Clock (`CLK`)**: Period, high time, delay, drag handles, per-edge rising/falling arrow markers, and free pulse merge/split/batch hold.
  - **Single-bit Control (`BIT`)**: Non-periodic arbitrary `0 / 1 / X / Z` segments with selectable vertical/slanted edges, click-to-insert edges, double-click flip, and draggable edges.
  - **Data Bus (`BUS`)**: Soft pastel fills, per-cell vector `<tspan>` subscripts (`D0₁`, `tₛᵤ`), `Data / X / Z` bus states, and non-destructive merge/split.
  - **Time Break / Gap (`//`)**: Double-S-wave omission markers slicing cleanly across all rows.
- **Visual Register / Bitfield Editor (`reg` mode)**:
  - `8 / 16 / 32 / 64-bit` widths, multi-lane layout, `MSB`-left/right toggle, automatic `[msb:lsb]` numbering, binary opcode spread, `Reserved` hatching, `RW/RO` + reset values, multi-line notes, and merge/split/reorder.
- **Inter-Edge Timing Annotations, Cursors & Datasheet/PPT Export**:
  - **Dimension bars** (`t_su`, `t_h`, `t_pd`) and **causal curved arrows** (`t_co`) with magnetic edge snapping, arbitrary colored **Cursors** with `Δt` and frequency (`MHz` / `GHz`) readout, **60-step Undo / Redo**, switchable time units (`ps`, `ns`, `μs`, `ms`, `UI`, `cyc`), and standalone **SVG**, high-DPI **PNG (`2x/3x/4x`)**, or **Clipboard PNG** export.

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

Download the latest `WaveBench-*-Windows-x64-*.zip` from [GitHub Releases](https://github.com/JesseWang-IC/wavebench-timing-editor/releases), extract it, and double-click **`生成MCP配置.cmd`** to generate and copy your ready-to-paste local MCP config using the bundled `runtime/node.exe` and `mcp/wavebench-mcp.mjs`.

For air-gapped Windows x64 servers requiring Node `--permission` workspace sandboxing, automated self-check (`01-Setup-MCP.cmd`), and built-in SAR ADC examples, download the **`*-Offline-MCP.zip`** asset directly from [GitHub Releases](https://github.com/JesseWang-IC/wavebench-timing-editor/releases) (or build locally with `node portable/build.mjs --offline`; see [docs/MCP-GUIDE.md#offline-kit](docs/MCP-GUIDE.md#offline-kit)).

### Exposed MCP Tools

- `wavebench_create_timing_diagram`: Create clocks (including `clockLevels` gated/burst overrides), non-periodic `BIT` controls (`0/1/X/Z` + `bitEdgeStyle`), `BUS` cells (with spans & `X/Z`), `//` time breaks, cursors, and `t_su`/`t_co` annotations; save editable `.json` and/or standalone `.svg`.
- `wavebench_edit_timing_diagram`: Incrementally add/remove signals, apply `signalEdits` (`bitEdgeStyle`, `CLK` merge/split/batch hold/restore/reset), add annotations or gaps, or update cursors in an existing WaveBench JSON file.
- `wavebench_create_bitfield_diagram`: Create `8/16/32/64-bit` register or variable-length protocol frame diagrams with automatic `[msb:lsb]` numbering, `scaleMode: "proportional" | "free"`, minimal `topLabelMode: "bits" | "length" | "none"`, variable-length `//` breaks, divider `widthWeight`, `fieldTextColor` / per-field `textColor`, and optional `annotationMode: "table"` Datasheet field tables.
- `wavebench_render_svg`: Render any existing WaveBench Timing (v0.4–v0.8) or Bitfield JSON to Light/Dark standalone SVG.
- `wavebench_list_templates`: List or instantiate built-in IC templates (`serdes`, `spi`, `axi`, `blank`, `rvv`, `pll-csr`, `spi-frame`).
- `wavebench_validate_json`: Validate schemas and inspect computed `[msb:lsb]` bitfield layouts.

## Run Locally

Requires Node.js 22.13+ for local development & tests (the prebuilt MCP bundle `dist-mcp/wavebench-mcp.mjs` runs on Node.js 18+).

```bash
npm install
npm run dev
```

Validation & production build:

```bash
npm test
npm run build
```

Build Windows x64 portable packages:

```bash
# Standard Windows x64 portable ZIP
npm run build:portable

# Optional: Offline Server MCP Kit (with Node --permission sandbox & ADC examples)
node portable/build.mjs --offline
```

## License

Copyright © 2026 WaveBench contributors.

Licensed under the [GNU Affero General Public License v3.0 only](LICENSE.md) (`AGPL-3.0-only`).
Source repository: https://github.com/JesseWang-IC/wavebench-timing-editor
