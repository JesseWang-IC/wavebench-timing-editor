import { buildCausalArcPath, formatAnnotationText, visibleAnnotations } from './annotations.ts';
import { viewLabel } from './time-view.ts';
import {
  buildClockArrowPath,
  buildClockEdges,
} from './clock-edges.ts';
import { getDataCellFill } from './data-cells.ts';
import {
  BASE_HEADER_HEIGHT,
  BOTTOM_PAD,
  LABEL_WIDTH,
  RIGHT_PAD,
  ROW_HEIGHT,
  buildBitGeometry,
  buildClockWavePath,
  buildDataSegments,
  buildTicks,
  makeTimeMapper,
} from './geometry.ts';
import {
  estimateRichTextWidth,
  renderRichSvgSpans,
} from './rich-text.ts';
import { cursorTextColor, formatTime, layoutCursorMarkers } from './timing-cursors.ts';
import { unitLabel, type DiagramDocument, type ThemeMode } from './types.ts';

export type ExportOptions = {
  theme: ThemeMode;
  includeTitle: boolean;
  includeCursors: boolean;
  includeGrid: boolean;
  viewStart?: number;
  viewEnd?: number;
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

export function buildExportSvg(doc: DiagramDocument, options: ExportOptions): string {
  const visibleSignals = doc.signals.filter((s) => !s.hidden);
  const viewStart = options.viewStart ?? 0;
  const viewEnd = options.viewEnd ?? doc.duration;
  const span = viewEnd - viewStart;
  const totalWidth = Math.max(760, options.width ?? 1200);
  const plotLeft = LABEL_WIDTH;
  const plotWidth = totalWidth - LABEL_WIDTH - RIGHT_PAD;
  const toX = makeTimeMapper(viewStart, viewEnd, plotLeft, plotWidth);
  const uLabel = unitLabel(doc.unit);

  const cursorLayout = options.includeCursors
    ? layoutCursorMarkers(doc.cursors, viewStart, viewEnd, plotLeft, plotWidth, uLabel)
    : { markers: [], laneCount: 1 };

  const titleHeight = options.includeTitle && doc.title.trim() ? 36 : 0;
  const headerHeight = titleHeight + BASE_HEADER_HEIGHT + (options.includeCursors ? (cursorLayout.laneCount - 1) * 24 : 0);
  const totalHeight = headerHeight + Math.max(1, visibleSignals.length) * ROW_HEIGHT + BOTTOM_PAD;

  const isDark = options.theme === 'dark';
  const palette = isDark
    ? {
        bg: '#141820',
        name: '#7eb6ff',
        text: '#e6ebf2',
        cellText: '#f3f6fa',
        muted: '#8592a6',
        grid: '#283142',
        axis: '#525e74',
        rowSep: '#1c222e',
        clock: '#eef2f7',
        busStroke: '#dfe5ee',
        zStroke: '#9aa6b8',
        xFill: '#1b212c',
        xHatch: 'rgba(255, 255, 255, 0.38)',
        xStroke: '#dfe5ee',
        pillBg: '#1a202c',
      }
    : {
        bg: '#ffffff',
        name: '#0041c4',
        text: '#14181f',
        cellText: '#111111',
        muted: '#6c7788',
        grid: '#cfd6e0',
        axis: '#9aa3b2',
        rowSep: '#f1f3f6',
        clock: '#000000',
        busStroke: '#000000',
        zStroke: '#374151',
        xFill: '#f6f7f9',
        xHatch: 'rgba(0, 0, 0, 0.45)',
        xStroke: '#000000',
        pillBg: '#ffffff',
      };

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="${totalHeight}" viewBox="0 0 ${totalWidth} ${totalHeight}">`,
  );
  parts.push(`<defs>`);
  parts.push(
    `<pattern id="wb-hatch-x" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">`
      + `<rect width="6" height="6" fill="${palette.xFill}" />`
      + `<line x1="0" y1="0" x2="0" y2="6" stroke="${palette.xHatch}" stroke-width="0.7" />`
      + `</pattern>`,
  );
  parts.push(
    `<clipPath id="wb-plot-clip"><rect x="${plotLeft}" y="${titleHeight}" width="${plotWidth}" height="${totalHeight - titleHeight}" /></clipPath>`,
  );
  parts.push(`</defs>`);

  parts.push(`<style>`);
  parts.push(
    `.wb-title{font:500 14px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;fill:${palette.text}}`
      + `.wb-tick{font:400 11px "Helvetica Neue",Helvetica,Arial,sans-serif;fill:${palette.muted}}`
      + `.wb-name{font:400 14px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;fill:${palette.name}}`
      + `.wb-meta{font:400 10px "Helvetica Neue",Helvetica,Arial,sans-serif;fill:${palette.muted}}`
      + `.wb-cell{font:400 13px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;fill:${palette.cellText}}`
      + `.wb-ann{font:400 12px "Helvetica Neue",Helvetica,Arial,sans-serif}`
      + `.wb-cur{font:500 11px "Helvetica Neue",Helvetica,Arial,sans-serif}`,
  );
  parts.push(`</style>`);

  parts.push(`<rect width="${totalWidth}" height="${totalHeight}" fill="${palette.bg}" />`);

  if (titleHeight > 0) {
    parts.push(`<text x="18" y="24" class="wb-title">${escapeXml(doc.title)}</text>`);
    parts.push(
      `<text x="${totalWidth - RIGHT_PAD}" y="24" text-anchor="end" class="wb-meta">`
        + `${viewLabel(viewStart, span)}–${viewLabel(viewEnd, span)} ${escapeXml(uLabel)} · WaveBench</text>`,
    );
  }

  // Time grid & axis (WaveDrom delicate 1-3 dotted grid)
  const ticks = buildTicks(viewStart, viewEnd, 10);
  const axisY = headerHeight - 8;
  for (const tick of ticks) {
    const x = toX(tick);
    if (options.includeGrid) {
      parts.push(
        `<line x1="${x}" y1="${axisY}" x2="${x}" y2="${totalHeight - BOTTOM_PAD + 6}" stroke="${palette.grid}" stroke-width="1" stroke-dasharray="1 3" />`,
      );
    }
    parts.push(`<line x1="${x}" y1="${axisY - 4}" x2="${x}" y2="${axisY}" stroke="${palette.axis}" stroke-width="1" />`);
    parts.push(`<text x="${x}" y="${titleHeight + 15}" text-anchor="middle" class="wb-tick">${viewLabel(tick, span)}</text>`);
  }
  parts.push(`<text x="${plotLeft + plotWidth + 8}" y="${titleHeight + 15}" class="wb-tick">${escapeXml(uLabel)}</text>`);
  parts.push(`<line x1="${plotLeft}" y1="${titleHeight + 20}" x2="${plotLeft}" y2="${totalHeight - BOTTOM_PAD + 6}" stroke="${palette.axis}" stroke-width="1" />`);
  parts.push(`<line x1="${plotLeft}" y1="${axisY}" x2="${plotLeft + plotWidth}" y2="${axisY}" stroke="${palette.axis}" stroke-width="1" />`);

  // Signals
  const rowIndexMap = new Map<string, number>();
  visibleSignals.forEach((signal, index) => {
    rowIndexMap.set(signal.id, index);
    const rowTop = headerHeight + index * ROW_HEIGHT;
    const rowMidY = rowTop + 28;

    parts.push(`<line x1="12" y1="${rowTop + ROW_HEIGHT}" x2="${totalWidth - RIGHT_PAD}" y2="${rowTop + ROW_HEIGHT}" stroke="${palette.rowSep}" stroke-width="1" />`);
    const nameFill = signal.nameColor ?? doc.signalNameColor;
    const nameBold = signal.nameBold ?? doc.signalNameBold ?? false;
    const nameItalic = signal.nameItalic ?? doc.signalNameItalic ?? false;
    const nameDecls: string[] = [];
    if (nameFill) nameDecls.push(`fill:${nameFill}`);
    if (nameBold) nameDecls.push('font-weight:700');
    if (nameItalic) nameDecls.push('font-style:italic');
    const nameFillAttr = nameFill ? ` fill="${nameFill}"` : '';
    const nameStyleAttr = nameDecls.length ? ` style="${nameDecls.join(';')}"` : '';
    parts.push(`<text x="${plotLeft - 14}" y="${rowMidY}" text-anchor="end" dominant-baseline="central" class="wb-name"${nameFillAttr}${nameStyleAttr}>${escapeXml(signal.name)}</text>`);

    parts.push(`<g clip-path="url(#wb-plot-clip)">`);
    if (signal.kind === 'clock') {
      const edges = buildClockEdges(signal, doc.duration, viewStart, viewEnd);
      const d = buildClockWavePath(edges, doc.duration, rowTop, toX, viewStart, viewEnd);
      parts.push(`<path d="${d}" fill="none" stroke="${palette.clock}" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="miter" />`);
      if (signal.clockArrows) {
        for (const edge of edges) {
          if (edge.key === 'seed') continue;
          const dir = signal.clockArrows[edge.key];
          if (!dir) continue;
          const ex = toX(edge.time);
          parts.push(
            `<path d="${buildClockArrowPath(dir)}" fill="${palette.clock}" transform="translate(${ex} ${rowTop + 16}) scale(1.2)" />`,
          );
        }
      }
    } else if (signal.kind === 'bit') {
      const geom = buildBitGeometry(signal, doc.duration, rowTop, toX, viewStart, viewEnd);
      for (const rect of geom.xRects) {
        parts.push(
          `<rect x="${rect.x}" y="${rect.y}" width="${rect.width}" height="${rect.height}" fill="url(#wb-hatch-x)" stroke="${palette.xStroke}" stroke-width="1.15" />`,
        );
      }
      if (geom.zPath) {
        parts.push(`<path d="${geom.zPath}" fill="none" stroke="${palette.zStroke}" stroke-width="1.15" stroke-linecap="round" />`);
      }
      if (geom.strokePath) {
        parts.push(`<path d="${geom.strokePath}" fill="none" stroke="${palette.clock}" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="miter" />`);
      }
    } else {
      const segments = buildDataSegments(signal, doc.duration, rowTop, toX, viewStart, viewEnd);
      for (const seg of segments) {
        if (seg.cellKind === 'Z') {
          parts.push(`<path d="${seg.zLinePath}" fill="none" stroke="${palette.zStroke}" stroke-width="1.15" stroke-linecap="round" />`);
          if (seg.showLabel && seg.label) {
            parts.push(
              `<text x="${seg.labelX}" y="${rowMidY - 8}" text-anchor="middle" class="wb-meta">${escapeXml(seg.label)}</text>`,
            );
          }
        } else {
          if (seg.cellKind === 'X') {
            parts.push(`<path d="${seg.fillPolygon}" fill="url(#wb-hatch-x)" />`);
          } else {
            const fill = getDataCellFill(seg.color, options.theme);
            parts.push(`<path d="${seg.fillPolygon}" fill="${fill}" />`);
          }
          parts.push(`<path d="${seg.envelopePath}" fill="none" stroke="${seg.cellKind === 'X' ? palette.xStroke : palette.busStroke}" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="miter" />`);
          if (seg.showLabel && seg.label) {
            const clipId = `wb-c-${index}-${seg.segmentIndex}`;
            const clipW = Math.max(0, seg.endX - seg.startX - 8);
            parts.push(`<clipPath id="${clipId}"><rect x="${seg.startX + 4}" y="${rowTop + 14}" width="${clipW}" height="28" /></clipPath>`);
            parts.push(
              `<text x="${seg.labelX}" y="${seg.labelY}" text-anchor="middle" dominant-baseline="central" class="wb-cell" clip-path="url(#${clipId})">${renderRichSvgSpans(seg.label, false, 2.5)}</text>`,
            );
          }
        }
      }
    }
    parts.push(`</g>`);
  });

  // WaveDrom double-S-wave Time Breaks / Gaps
  if (doc.gaps?.length) {
    parts.push(`<g clip-path="url(#wb-plot-clip)">`);
    for (const gap of doc.gaps) {
      if (gap.time < viewStart - 1e-9 || gap.time > viewEnd + 1e-9) continue;
      const gx = toX(gap.time);
      visibleSignals.forEach((_, rowIdx) => {
        const y1 = headerHeight + rowIdx * ROW_HEIGHT + 11;
        const y2 = headerHeight + rowIdx * ROW_HEIGHT + 45;
        const ym1 = y1 + 11;
        const ym2 = y2 - 11;
        const maskPath = `M ${gx - 2.6} ${y1} C ${gx - 6.6} ${ym1} ${gx + 1.4} ${ym2} ${gx - 2.6} ${y2} L ${gx + 2.6} ${y2} C ${gx + 6.6} ${ym2} ${gx - 1.4} ${ym1} ${gx + 2.6} ${y1} Z`;
        const leftWave = `M ${gx - 2.6} ${y1} C ${gx - 6.6} ${ym1} ${gx + 1.4} ${ym2} ${gx - 2.6} ${y2}`;
        const rightWave = `M ${gx + 2.6} ${y1} C ${gx - 1.4} ${ym1} ${gx + 6.6} ${ym2} ${gx + 2.6} ${y2}`;
        parts.push(`<path d="${maskPath}" fill="${palette.bg}" stroke="none" />`);
        parts.push(`<path d="${leftWave}" fill="none" stroke="${palette.clock}" stroke-width="1.15" stroke-linecap="round" />`);
        parts.push(`<path d="${rightWave}" fill="none" stroke="${palette.clock}" stroke-width="1.15" stroke-linecap="round" />`);
      });
      if (gap.label?.trim()) {
        const pillW = Math.max(36, gap.label.trim().length * 7 + 12);
        parts.push(`<rect x="${gx - pillW / 2}" y="${headerHeight - 16}" width="${pillW}" height="16" rx="3" fill="${palette.pillBg}" stroke="${palette.axis}" stroke-width="0.85" />`);
        parts.push(`<text x="${gx}" y="${headerHeight - 8}" text-anchor="middle" dominant-baseline="central" class="wb-meta">${escapeXml(gap.label.trim())}</text>`);
      }
    }
    parts.push(`</g>`);
  }

  // Optional cursors (drawn below annotation pills so labels remain legible)
  if (options.includeCursors) {
    doc.cursors.forEach((cursor, index) => {
      const marker = cursorLayout.markers[index];
      if (!marker?.visible) return;
      const mx = Math.max(plotLeft, Math.min(plotLeft + plotWidth - marker.markerWidth, marker.side === 'left' ? marker.x - marker.markerWidth : marker.x));
      const my = titleHeight + 22 + marker.lane * 22;
      parts.push(`<line x1="${marker.x}" y1="${my + 19}" x2="${marker.x}" y2="${totalHeight - BOTTOM_PAD + 8}" stroke="${cursor.color}" stroke-width="1.2" stroke-dasharray="4 3" />`);
      parts.push(`<rect x="${mx}" y="${my}" width="${marker.markerWidth}" height="19" rx="3" fill="${cursor.color}" />`);
      parts.push(
        `<text x="${mx + marker.markerWidth / 2}" y="${my + 9.5}" text-anchor="middle" dominant-baseline="central" class="wb-cur" fill="${cursorTextColor(cursor.color)}">`
          + `${escapeXml(cursor.name)} ${escapeXml(formatTime(cursor.time, span))} ${escapeXml(uLabel)}</text>`,
      );
    });
  }

  // Timing annotations (dimension & causal)
  parts.push(`<g clip-path="url(#wb-plot-clip)">`);
  for (const ann of visibleAnnotations(doc.annotations, visibleSignals, doc.duration)) {
    const r1 = rowIndexMap.get(ann.fromSignalId);
    const r2 = rowIndexMap.get(ann.toSignalId);
    if (r1 === undefined || r2 === undefined) continue;
    const x1 = toX(ann.fromTime);
    const x2 = toX(ann.toTime);
    const y1 = headerHeight + r1 * ROW_HEIGHT + 28;
    const y2 = headerHeight + r2 * ROW_HEIGHT + 28;
    const label = formatAnnotationText(ann, doc.unit);

    if (ann.kind === 'dimension') {
      const barY = Math.min(y1, y2) - 22 + (ann.offset ?? 0);
      parts.push(`<line x1="${x1}" y1="${y1}" x2="${x1}" y2="${barY}" stroke="${ann.color}" stroke-width="1" stroke-dasharray="3 2" stroke-opacity="0.75" />`);
      parts.push(`<line x1="${x2}" y1="${y2}" x2="${x2}" y2="${barY}" stroke="${ann.color}" stroke-width="1" stroke-dasharray="3 2" stroke-opacity="0.75" />`);
      parts.push(`<line x1="${x1}" y1="${barY}" x2="${x2}" y2="${barY}" stroke="${ann.color}" stroke-width="1.35" />`);
      const leftX = Math.min(x1, x2);
      const rightX = Math.max(x1, x2);
      if (rightX - leftX >= 10) {
        parts.push(`<path d="M ${leftX} ${barY} L ${leftX + 6} ${barY - 3} L ${leftX + 6} ${barY + 3} Z" fill="${ann.color}" />`);
        parts.push(`<path d="M ${rightX} ${barY} L ${rightX - 6} ${barY - 3} L ${rightX - 6} ${barY + 3} Z" fill="${ann.color}" />`);
      }
      if (label) {
        const midX = (x1 + x2) / 2;
        const pillW = Math.max(38, Math.ceil(estimateRichTextWidth(label, 6.8, true)) + 14);
        parts.push(`<rect x="${midX - pillW / 2}" y="${barY - 10}" width="${pillW}" height="20" rx="3" fill="${palette.pillBg}" stroke="${ann.color}" stroke-width="0.9" />`);
        parts.push(`<text x="${midX}" y="${barY}" text-anchor="middle" dominant-baseline="central" class="wb-ann" fill="${ann.color}">${renderRichSvgSpans(label, true, 2.4)}</text>`);
      }
    } else {
      const arc = buildCausalArcPath(x1, y1, x2, y2, ann.offset ?? 0);
      parts.push(`<path d="${arc.path}" fill="none" stroke="${ann.color}" stroke-width="1.45" />`);
      parts.push(`<circle cx="${x1}" cy="${y1}" r="2.8" fill="${ann.color}" />`);
      parts.push(`<path d="M 0 0 L -7 -3.2 L -5.5 0 L -7 3.2 Z" fill="${ann.color}" transform="translate(${x2} ${y2}) rotate(${arc.angleDeg})" />`);
      if (label) {
        const pillW = Math.max(34, Math.ceil(estimateRichTextWidth(label, 6.8, true)) + 12);
        parts.push(`<rect x="${arc.labelX - pillW / 2}" y="${arc.labelY - 10}" width="${pillW}" height="19" rx="3" fill="${palette.pillBg}" stroke="${ann.color}" stroke-width="0.85" />`);
        parts.push(`<text x="${arc.labelX}" y="${arc.labelY - 0.5}" text-anchor="middle" dominant-baseline="central" class="wb-ann" fill="${ann.color}">${renderRichSvgSpans(label, true, 2.4)}</text>`);
      }
    }
  }
  parts.push(`</g>`);

  parts.push(`</svg>`);
  return parts.join('\n');
}

export function downloadSvgFile(svgMarkup: string, filename: string): void {
  const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${filename.replace(/[\\/:*?"<>|]/g, '-') || 'waveform'}.svg`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export async function renderSvgToPngBlob(svgMarkup: string, scale = 3): Promise<Blob> {
  const widthMatch = svgMarkup.match(/width="(\d+(?:\.\d+)?)"/);
  const heightMatch = svgMarkup.match(/height="(\d+(?:\.\d+)?)"/);
  const width = widthMatch ? Number(widthMatch[1]) : 1200;
  const height = heightMatch ? Number(heightMatch[1]) : 500;

  const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('SVG 渲染失败'));
      image.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法初始化 Canvas 上下文');
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('PNG 编码失败');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function downloadPngFile(svgMarkup: string, filename: string, scale = 3): Promise<void> {
  const blob = await renderSvgToPngBlob(svgMarkup, scale);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${filename.replace(/[\\/:*?"<>|]/g, '-') || 'waveform'}.png`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export async function copyPngToClipboard(svgMarkup: string, scale = 3): Promise<void> {
  if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
    throw new Error('当前浏览器不支持直接写入剪贴板，请使用下载 PNG');
  }
  const blob = await renderSvgToPngBlob(svgMarkup, scale);
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
}
