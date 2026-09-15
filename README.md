# WaveBench

WaveBench is a local-first, visual digital timing-diagram editor for the web. It focuses on direct manipulation: add clock and data rows, drag timing parameters, annotate edges, merge adjacent data cells, and compare events with configurable cursors.

Version **v0.4.0** intentionally contains only the visual editor. The WaveDrom/WaveJSON advanced editor and its runtime dependencies are not included.

![WaveBench visual timing editor](public/og.png)

## Highlights

- Visual timing editing: configure period, high time, delay, total time range, and snap step.
- Clock and data rows: add, rename, reorder by drag-and-drop, and edit with keyboard-accessible controls.
- Data regions: name and color individual cells, merge repeatedly to form wider regions, and split while recovering the underlying cell values.
- Timing analysis: add any number of colored cursors, drag them on the canvas, and compare any selected pair.
- Clock-edge annotations: place upward or downward arrows on individual rising or falling edges.
- Portable projects: save named waveform snapshots in the browser and import or export JSON files.
- Local-first privacy: waveform content stays in the current browser unless the user explicitly exports a JSON file.

## Project ownership and privacy

WaveBench saves the active canvas and named snapshots in browser-local storage. This is device- and browser-profile-specific convenience storage, not a cloud backup. Clearing site data can remove it, so important work should be exported as JSON.

The repository contains source code and sample defaults only. It does not contain a user's saved canvas, browser profile, account data, build output, or private deployment identifiers.

## Run locally

Requires Node.js 22.13 or newer and pnpm 11.19 or newer.

```bash
pnpm install --frozen-lockfile
pnpm dev
```

Open the local URL shown in the terminal. Production validation is available with:

```bash
pnpm test
pnpm lint
pnpm build
```

## Download for Windows

Download the versioned Windows x64 portable ZIP from [GitHub Releases](https://github.com/wangtudou624-code/wavebench-timing-editor/releases). Extract the entire archive, then double-click `启动编辑器.cmd`. It includes its own Node.js runtime, needs no installation or administrator rights, and serves the editor only on `127.0.0.1`.

To build the same portable package from source on Windows x64:

```bash
pnpm build:portable
```

## What the repository contains

- `app/page.tsx`: the visual timing editor and its persisted waveform model.
- `app/data-cells.ts`: data-cell names, colors, merge groups, and split behavior.
- `app/clock-edges.ts`: stable clock-edge identities and arrow annotations.
- `app/timing-cursors.ts`: arbitrary cursors, colors, layout, and pair comparison.
- `tests/`: deterministic tests for editor state and interactive control contracts.
- `public/`: the application icon and social-preview artwork.
- `portable/`: reproducible Windows x64 portable-package builder and local-only server.

## License

Copyright © 2026 WaveBench contributors.

Except where otherwise noted, WaveBench is licensed under the [GNU Affero General Public License v3.0 only](LICENSE.md) (`AGPL-3.0-only`). Modified versions that are distributed or made available for remote network interaction must provide their Corresponding Source under the same license. Third-party dependencies and assets retain their respective copyright and license terms; see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

The interactive editor provides an in-product link to its source and license notice. The software is provided without warranty, as described in the license.

## Citation

If you use WaveBench in research, teaching, or another publication, cite:

> WaveBench contributors. *WaveBench Timing Editor*. 2026. Source code: https://github.com/wangtudou624-code/wavebench-timing-editor

```bibtex
@software{wavebench2026,
  author = {{WaveBench contributors}},
  title = {WaveBench Timing Editor},
  year = {2026},
  url = {https://github.com/wangtudou624-code/wavebench-timing-editor},
  version = {0.4.0}
}
```
