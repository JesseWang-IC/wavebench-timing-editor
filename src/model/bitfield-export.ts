import {
  computeBitfieldLayout,
  getBitfieldFill,
  type BitfieldDocument,
} from './bitfield.ts';
import type { ThemeMode } from './types.ts';

export type BitfieldExportOptions = {
  theme: ThemeMode;
  includeTitle: boolean;
  width?: number;
};

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function buildBitfieldExportSvg(doc: BitfieldDocument, options: BitfieldExportOptions): string {
  const layout = computeBitfieldLayout(doc);
  const totalWidth = Math.max(760, options.width ?? 960);
  const padX = 28;
  const plotW = totalWidth - padX * 2;
  const lanes = Math.max(1, doc.lanes);
  const bitW = plotW / Math.max(1, layout.bitsPerLane);
  const boxH = 40;
  const titleH = options.includeTitle && doc.title.trim() ? 38 : 12;

  // Measure max note lines per lane so spacing never overlaps
  const laneHeights = Array.from({ length: lanes }, (_, laneIdx) => {
    const laneCells = layout.cells.filter((c) => c.laneIndex === laneIdx);
    const maxNoteLines = laneCells.reduce((max, c) => {
      const lines = (c.field.note ?? '').split('\n').filter((l) => l.trim().length > 0).length;
      return Math.max(max, lines);
    }, 0);
    const attrH = doc.showAttrRow ? 18 : 0;
    const notesH = maxNoteLines > 0 ? maxNoteLines * 15 + 8 : 6;
    return 24 + boxH + attrH + notesH + 14;
  });

  const totalHeight = titleH + laneHeights.reduce((a, b) => a + b, 0) + 12;
  const isDark = options.theme === 'dark';
  const pal = isDark
    ? {
        bg: '#141820',
        stroke: '#dfe5ee',
        tick: '#8592a6',
        text: '#f3f6fa',
        muted: '#9aa6b8',
        attr: '#7eb6ff',
        rsvdFill: '#1b212c',
        rsvdHatch: 'rgba(255,255,255,0.35)',
      }
    : {
        bg: '#ffffff',
        stroke: '#000000',
        tick: '#556070',
        text: '#111111',
        muted: '#4b5563',
        attr: '#0041c4',
        rsvdFill: '#f5f6f8',
        rsvdHatch: 'rgba(0,0,0,0.35)',
      };

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="${totalHeight}" viewBox="0 0 ${totalWidth} ${totalHeight}">`,
  );
  parts.push(`<defs>`);
  parts.push(
    `<pattern id="bf-rsvd-hatch" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">`
      + `<rect width="6" height="6" fill="${pal.rsvdFill}" />`
      + `<line x1="0" y1="0" x2="0" y2="6" stroke="${pal.rsvdHatch}" stroke-width="0.7" />`
      + `</pattern>`,
  );
  parts.push(`</defs>`);
  parts.push(`<style>`);
  parts.push(
    `.bf-title{font:500 14px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;fill:${pal.text}}`
      + `.bf-bit{font:400 11px "Helvetica Neue",Helvetica,Arial,sans-serif;fill:${pal.tick}}`
      + `.bf-name{font:400 13px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;fill:${pal.text}}`
      + `.bf-attr{font:500 10.5px "Helvetica Neue",Helvetica,Arial,sans-serif;fill:${pal.attr}}`
      + `.bf-note{font:400 11px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;fill:${pal.muted}}`,
  );
  parts.push(`</style>`);

  parts.push(`<rect width="${totalWidth}" height="${totalHeight}" fill="${pal.bg}" />`);

  if (options.includeTitle && doc.title.trim()) {
    parts.push(`<text x="${padX}" y="24" class="bf-title">${escapeXml(doc.title)}</text>`);
    parts.push(
      `<text x="${totalWidth - padX}" y="24" text-anchor="end" class="bf-bit">${doc.totalBits}-bit · WaveBench</text>`,
    );
  }

  let currentY = titleH;
  for (let laneIdx = 0; laneIdx < lanes; laneIdx += 1) {
    const boxY = currentY + 20;
    const laneCells = layout.cells.filter((c) => c.laneIndex === laneIdx);

    for (const cell of laneCells) {
      const x = padX + cell.laneOffsetBits * bitW;
      const w = cell.field.bits * bitW;
      const fill = cell.field.reserved ? 'url(#bf-rsvd-hatch)' : getBitfieldFill(cell.field.color, options.theme);

      // Bit index numbers above field
      if (cell.field.bits === 1) {
        parts.push(`<text x="${x + w / 2}" y="${boxY - 6}" text-anchor="middle" class="bf-bit">${cell.msb}</text>`);
      } else {
        parts.push(`<text x="${x + Math.min(bitW / 2, 12)}" y="${boxY - 6}" text-anchor="middle" class="bf-bit">${cell.msb}</text>`);
        parts.push(`<text x="${x + w - Math.min(bitW / 2, 12)}" y="${boxY - 6}" text-anchor="middle" class="bf-bit">${cell.lsb}</text>`);
      }

      // Field box
      parts.push(`<rect x="${x}" y="${boxY}" width="${w}" height="${boxH}" fill="${fill}" stroke="${pal.stroke}" stroke-width="1.15" />`);

      // Subtle inner per-bit ticks along top & bottom edges (WaveDrom reg signature!)
      for (let b = 1; b < cell.field.bits; b += 1) {
        const tx = x + b * bitW;
        parts.push(`<line x1="${tx}" y1="${boxY}" x2="${tx}" y2="${boxY + 4}" stroke="${pal.stroke}" stroke-width="0.7" stroke-opacity="0.45" />`);
        parts.push(`<line x1="${tx}" y1="${boxY + boxH - 4}" x2="${tx}" y2="${boxY + boxH}" stroke="${pal.stroke}" stroke-width="0.7" stroke-opacity="0.45" />`);
      }

      // Field label: if pure binary string matching bit width (e.g. "0000111"), spread digits per bit!
      const rawName = cell.field.name.trim();
      if (/^[01xXzZ]+$/.test(rawName) && rawName.length === cell.field.bits && cell.field.bits > 1) {
        for (let b = 0; b < rawName.length; b += 1) {
          parts.push(
            `<text x="${x + (b + 0.5) * bitW}" y="${boxY + boxH / 2}" text-anchor="middle" dominant-baseline="central" class="bf-name">${escapeXml(rawName[b])}</text>`,
          );
        }
      } else if (rawName) {
        const clipId = `bf-clip-${cell.index}`;
        parts.push(`<clipPath id="${clipId}"><rect x="${x + 3}" y="${boxY + 2}" width="${Math.max(0, w - 6)}" height="${boxH - 4}" /></clipPath>`);
        parts.push(
          `<text x="${x + w / 2}" y="${boxY + boxH / 2}" text-anchor="middle" dominant-baseline="central" class="bf-name" clip-path="url(#${clipId})">${escapeXml(rawName)}</text>`,
        );
      }

      // Optional attr + reset line
      let noteStartY = boxY + boxH + 15;
      if (doc.showAttrRow) {
        const metaText = [cell.field.attr?.trim(), cell.field.reset?.trim() ? `rst=${cell.field.reset.trim()}` : '']
          .filter(Boolean)
          .join(' · ');
        if (metaText) {
          parts.push(`<text x="${x + w / 2}" y="${boxY + boxH + 14}" text-anchor="middle" class="bf-attr">${escapeXml(metaText)}</text>`);
        }
        noteStartY = boxY + boxH + 30;
      }

      // Multi-line notes below cell
      const noteLines = (cell.field.note ?? '')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      noteLines.forEach((line, lineIdx) => {
        parts.push(
          `<text x="${x + w / 2}" y="${noteStartY + lineIdx * 15}" text-anchor="middle" class="bf-note">${escapeXml(line)}</text>`,
        );
      });
    }

    currentY += laneHeights[laneIdx];
  }

  parts.push(`</svg>`);
  return parts.join('\n');
}
