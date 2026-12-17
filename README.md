# WaveBench

WaveBench is a local-first, visual digital timing-diagram editor built for IC and digital hardware engineers. It runs as a crisp, full-viewport EDA-style workstation with light/dark theme switching, direct waveform manipulation, timing constraint annotations, and publication-grade SVG/PNG export.

## Highlights (v0.6.0)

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
