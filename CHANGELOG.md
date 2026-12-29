# Changelog

## v0.8.3 — 2026-12-29

- **Free-Frame Mode & Variable-Length Break (`//`)**:
  - Added **`scaleMode: 'proportional' | 'free'`** toggle (`等比对齐` / `自由帧段`) for packet and protocol frame diagrams with mixed `bit`/`Byte` widths or variable payloads.
  - Added per-field **`variable`** double S-wave break marks (`//`) on top & bottom box borders, optional custom short length labels (`lengthLabel`, e.g., `1b`, `7b`, `1B`, `N B`), and a built-in **`SPI 变长突发帧（自由帧段）`** template.
- **Minimal Top Labels & Direct Divider Drag-to-Resize**:
  - Added clean bracket-free **`topLabelMode: 'bits' | 'length' | 'none'`** (`数字` / `短标` / `隐藏`).
  - Drag any vertical divider between adjacent bitfield/frame boxes directly on canvas to resize their visual widths (`widthWeight`) without altering bit counts; double-click a divider or click **`↺ 恢复比例`** to reset cleanly to the default ratio.
  - All interactive header pills, reset buttons, and drag handles live strictly in the editor UI and never appear in exported SVG/PNG.
- **Customizable Box Label, `RO / RW` Attribute Colors, Orientation & Bold/Italic Styles**:
  - Added global default box-label font color (`fieldTextColor`) and per-field override (`textColor`), plus global/per-field **`RO / RW` access attribute colors** (`attrTextColor` / `attrColor`) synced across both `callout` and `table` modes.
  - Added **Bold (`B`)** and **Italic (`I`)** toggles beside every font-color picker (timing signal names, bitfield box labels, and `RO / RW` access attributes), preserving exact `#rrggbb` and styles across canvas, JSON, SVG/PNG export, and MCP.
  - Added global box text orientation control (**`自动` / `统一横排` / `统一竖排`**, `textOrientation`) and improved `'auto'` horizontal shrinking tolerance before rotating `-90°`.
  - Fixed top bit-number (`msb` / `lsb`) overlap across dividers on large/multi-digit fields (e.g., `122 | 121`, `15 | 14`, `5 | 4`) with edge-aligned padding and adaptive font sizing, and prevented Bitfield header controls from clipping the right card edge.
  - Unified all 5 Bitfield table data columns to the same sans-serif font (`11.5px` regular, `tabular-nums` for `Bits`/`Reset`), and enabled click-blank / `Esc` deselection on both Bitfield and Timing canvases.

## v0.8.2 — 2026-12-29

- **Register Bitfield Smart Layout & Anti-Overlap Callouts**:
  - Extracted a shared layout engine (`src/model/bitfield-layout.ts`) used by both the live editor canvas (`BitfieldCanvas.tsx`) and standalone SVG/PNG export (`bitfield-export.ts`) so rendered output is always identical.
  - Narrow bitfield labels that cannot fit horizontally (e.g., 1-bit `LOCK`, `BYPASS`) now automatically shrink or rotate `-90°` vertically while expanding that lane's box height cleanly without clipping.
  - Added automatic collision detection and staggered L-elbow leader callouts (`callout` mode, default) so adjacent attribute/reset and note blocks never overlap each other or cross leader stems — even for consecutive 1-bit CSR flags.
- **Datasheet Register Field Table Mode (One-Click Toggle)**:
  - Added a segmented toggle (`阶梯折线` / `说明表`) in the Bitfield artboard header and Inspector panel (`annotationMode: 'callout' | 'table'`).
  - Table mode keeps the upper bitfield bar crisp and renders an aligned, clickable Datasheet field table below (5 columns `Bits | Field | Access | Reset | Description` with color/hatch swatches, or compact 3 columns when no access/reset metadata is shown), automatically wrapped and exported inside SVG/PNG.
- **Customizable Signal-Name Column Font Color (Global + Per-Signal Override)**:
  - Added global default signal-name font color (`signalNameColor`) under **时间轴全局** and per-signal override (`nameColor`) under **信号属性**, with curated presets (classic black, slate gray, cobalt blue, green, red, purple, amber), custom color picker, and one-click reset (`默认` / `跟随全局`).
  - Synced across live canvas, JSON save/import, standalone SVG/PNG export, and MCP tools (`wavebench_create_timing_diagram` / `wavebench_edit_timing_diagram`).
- **MCP Server Update**:
  - Added optional `annotationMode` (`"callout"` | `"table"`) to `wavebench_create_bitfield_diagram` and `signalNameColor` / `nameColor` to timing diagram MCP tools; refreshed the standalone Node 18+ bundle (`dist-mcp/wavebench-mcp.mjs`).

## v0.8.1 — 2026-12-28

- **Upgraded Navigation & Zoom Ergonomics**:
  - Added **`Shift + Wheel`** (plus touchpad horizontal swipe) horizontal time-axis panning when zoomed in or artboard scrolling when wider than viewport.
  - Added **hover-zone `Ctrl + Wheel` scaling**: `Ctrl + Wheel` inside the waveform plot area zooms the local time axis around the pointer; `Ctrl + Wheel` outside on the desk, header, or label column scales the whole artboard proportionally.
  - Added **right-click horizontal drag box-zoom** anywhere in the waveform plot area without switching tools, plus **double-clicking the top time ruler** to fit full range (`F`).
- **Deep-Zoom & Long-Clock Bug Fixes**:
  - Raised clock cycle capacity to `1,000,000` with $O(1)$ windowed edge/slot/run calculations so clocks exceeding 2,000 cycles (e.g., `period=1ns, duration=5000ns`) edit, render, and export accurately at any cycle.
  - Fixed manually added or MCP-added annotations disappearing when placed on a timestamp matching a previously suppressed `CLK` edge (`freeFrom` / `freeTo` endpoint tracking), while preserving hide/restore behavior for edge-bound annotations.
  - Made cursor timestamps (`formatTime(value, viewSpan)`) and cursor badge widths scale precision dynamically with zoom span so closely spaced cursors (e.g., `4 ns` vs `4.0001 ns`) stay distinct across canvas, toolbar, status bar, and SVG export.
- **Automated Dual-Edition Windows Releases**:
  - Updated `.github/workflows/release-windows.yml` to automatically build, self-check, and publish both the **Standard Desktop Portable ZIP** and the **Windows x64 Offline Server MCP Kit (`*-Offline-MCP.zip`)** on every `v*` release, and made `portable/offline/app/setup.mjs` read its expected version dynamically from `app/build-info.json`.

## v0.8.0 — 2026-12-28

- **Box-Select Deep Time Zoom (`Z` / `Shift+Z` / `F`)**:
  - Press `Z` and drag horizontally to zoom into any time window with live `Δt` preview; supports multi-level deep zoom (independent of editing snap), `Shift+Z` step-back history (separate from `Ctrl+Z` waveform undo), `F` fit-full-range, `Esc` cancel, higher-precision tick/mouse labels, and automatic centering of clipped BUS cell labels in the visible viewport.
- **Per-Signal BIT Edge Style (`vertical` / `slanted`)**:
  - Added per-row vertical (`直沿`) and slanted (`斜沿`) transition rendering for `BIT` control signals. New `BIT` signals and built-in templates default to vertical edges, while legacy JSON files retain slanted edges; switching styles preserves exact transition times.
- **Free CLK Editing (Gated & Burst Clocks)**:
  - Double-click any `CLK` segment to merge left/right across same-level pulses, repeatedly suppress pulses, split back, or reset the whole row; `Shift + drag` to batch-hold high, batch-hold low, or restore periodic cycles over a selected range. Preserves downstream clock phase and automatically hides/restores arrows and edge annotations on suppressed edges.
- **MCP Server, Export & Offline Server Kit Updates**:
  - Extended `wavebench_create_timing_diagram` and `wavebench_edit_timing_diagram` (`bitEdgeStyle`, `clockLevels`, `signalEdits`) and refreshed the standalone Node 18+ bundle (`dist-mcp/wavebench-mcp.mjs`).
  - Added optional `--offline` server kit packaging (`portable/offline/` with `01-Setup-MCP.cmd`, sandboxed Node `--permission` MCP runner, and SAR ADC reference examples).

## v0.7.2 — 2026-12-24

- Bundled the MCP Server into a standalone, zero-dependency Node 18+ single-file executable (`dist-mcp/wavebench-mcp.mjs`, built via `npm run build:mcp`) so users can connect via `npx -y github:JesseWang-IC/wavebench-timing-editor` without downloading source code or needing Node 22.13+ `--experimental-strip-types`.
- Bundled `mcp/wavebench-mcp.mjs`, `生成MCP配置.cmd`, and `AI大模型接入说明.md` into the Windows x64 Portable ZIP so offline / no-Node / no-admin users can double-click once to generate and copy their ready-to-paste MCP client configuration.
- Updated `docs/MCP-GUIDE.md`, `README.md`, and added isolated standalone-bundle + portable-config tests in `tests/mcp-server.test.mjs`.

## v0.7.1 — 2026-12-17

- Added direct inline document renaming for both Timing and Register Bitfield diagrams across three synchronized entry points: artboard header click-to-edit, document tab double-click / `F2` inline rename, and global Inspector title field.

## v0.7.0 — 2026-12-17

- Added a zero-dependency **MCP Server (`mcp/server.mjs`)** over stdio JSON-RPC 2.0 so AI coding agents (Antigravity, Claude Code, Cursor, Codex, Windsurf) can directly create and edit digital timing diagrams and register bitfields, validate schemas, instantiate IC templates, and render standalone SVGs.
- Added LLM-friendly shorthand `cells` expansion, signal-name annotation binding, end-to-end MCP stdio integration tests (`tests/mcp-server.test.mjs`), and a dedicated LLM integration guide (`docs/MCP-GUIDE.md`).

## v0.6.0 — 2026-12-17

- Redesigned the editor into an Analog Canvas-inspired multi-tab workstation with a 2-tier pure-white toolbar, document tab strip, searchable sidebars, soft-card property inspector, Light/Dark theme toggle, and bottom-right grid & zoom pills.
- Adopted WaveDrom-inspired waveform rendering and typography (Helvetica/Arial regular, cobalt right-aligned signal names, crisp `1.15px` strokes, soft pastel data fills, sloped single-bit transitions, fine neutral `X` hatching, and vector `<tspan>` subscripts).
- Added a full visual **Register / Instruction Bitfield Editor** (`8/16/32/64-bit`, multi-lane layout, `MSB`-left toggle, automatic `[msb:lsb]` numbering, binary opcode spread, `Reserved` hatching, `RW/RO` + reset row, notes, merge/split/reorder, and built-in RVV / PLL CSR / SPI frame templates).
- Added **Time Break / Gap (`//`)** double-S-wave omission markers for timing diagrams.
- Added **Single-bit Control (`BIT`)** non-periodic `0/1/X/Z` waveforms, **`X` / `Z` bus states**, inter-edge **Timing Annotations** (`t_su`/`t_h` dimension bars & `t_co` causal arcs with magnetic edge snapping), **60-step Undo/Redo**, global time units (`ps/ns/μs/ms/UI/cyc`), lossless overall Artboard zoom (`60%–250%`), and independent time-axis zoom/pan.
- Added standalone **SVG**, high-DPI **PNG (`2x/3x/4x`)**, and **Clipboard PNG** export for both timing and bitfield diagrams.
- Simplified the build toolchain to pure **Vite + React + TypeScript** while retaining full v0.4 JSON import compatibility and the hardened Windows x64 portable package builder.
- Fixed v0.4 issues: sparse `cellColors` rainbow corruption on reload/import, bottom-row cell editor clipping, unintended timing clamping on rename/recolor, `high >= period` clock glitch spikes, unguarded `localStorage` writes, forced `Dout` locking, and stale repository links.

## v0.4.0 — 2026-09-14

- Published the visual timing-diagram editor as a standalone open-source project under `AGPL-3.0-only`.
- Added row reordering, arbitrary cursors, clock-edge arrows, independent data labels and colors, adjacent data-cell merge/split, automated tests, and the Windows x64 portable ZIP builder.
