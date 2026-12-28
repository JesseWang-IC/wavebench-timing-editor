import { buildClockEdges } from './clock-edges.ts';
import {
  buildDataBoundaries,
  buildDataCellRuns,
  getDataCellColor,
  getDataCellKind,
  getDataCellLabel,
} from './data-cells.ts';
import { buildBitSegments } from './logic-signal.ts';
import type { ClockEdge, DataCellKind, Signal } from './types.ts';

// WaveDrom-inspired balanced vertical rhythm: crisp 24px waveform height inside a 56px row.
export const ROW_HEIGHT = 56;
export const BASE_HEADER_HEIGHT = 44;
export const LABEL_WIDTH = 128;
export const RIGHT_PAD = 36;
export const BOTTOM_PAD = 24;

export type TimeMapper = (time: number) => number;

export function makeTimeMapper(
  viewStart: number,
  viewEnd: number,
  plotLeft: number,
  plotWidth: number,
): TimeMapper {
  const span = Math.max(1e-9, viewEnd - viewStart);
  return (time: number) => plotLeft + ((time - viewStart) / span) * plotWidth;
}

export function getNiceTickStep(span: number, targetTicks = 10): number {
  const safeSpan = Math.max(1e-9, span);
  const roughStep = safeSpan / Math.max(2, targetTicks);
  const magnitude = 10 ** Math.floor(Math.log10(roughStep));
  const normalized = roughStep / magnitude;
  const nice = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return nice * magnitude;
}

export function buildTicks(viewStart: number, viewEnd: number, targetTicks = 10): number[] {
  const step = getNiceTickStep(viewEnd - viewStart, targetTicks);
  const firstIndex = Math.ceil(viewStart / step - 1e-9);
  const ticks: number[] = [];
  for (let i = firstIndex; i < firstIndex + 40; i += 1) {
    const t = Number((i * step).toFixed(9));
    if (t > viewEnd + step * 0.001) break;
    if (t >= viewStart - step * 0.001) ticks.push(t);
  }
  return ticks;
}

export function buildClockWavePath(
  transitions: ClockEdge[],
  duration: number,
  rowTop: number,
  toX: TimeMapper,
  viewStart = 0,
  viewEnd = duration,
): string {
  const highY = rowTop + 16;
  const lowY = rowTop + 40;
  let level: 0 | 1 = 0;
  let path = '';

  for (const transition of transitions) {
    if (transition.time < viewStart) {
      level = transition.level;
      continue;
    }
    if (transition.time > viewEnd) break;
    if (!path) path = `M ${toX(viewStart)} ${level ? highY : lowY}`;
    const tx = toX(transition.time);
    path += ` H ${tx}`;
    if (transition.level !== level) {
      path += ` V ${transition.level ? highY : lowY}`;
      level = transition.level;
    }
  }
  if (!path) path = `M ${toX(viewStart)} ${level ? highY : lowY}`;
  path += ` H ${toX(viewEnd)}`;
  return path;
}

export type RenderedDataSegment = {
  segmentIndex: number;
  cellEnd: number;
  cellCount: number;
  startTime: number;
  endTime: number;
  startX: number;
  endX: number;
  merged: boolean;
  label: string;
  color: string;
  cellKind: DataCellKind;
  envelopePath: string;
  fillPolygon: string;
  zLinePath: string;
  showLabel: boolean;
  labelX: number;
  labelY: number;
};

export function buildDataSegments(
  signal: Signal,
  duration: number,
  rowTop: number,
  toX: TimeMapper,
  viewStart = 0,
  viewEnd = duration,
): RenderedDataSegment[] {
  const topY = rowTop + 16;
  const middleY = rowTop + 28;
  const bottomY = rowTop + 40;
  const boundaries = buildDataBoundaries(signal, duration);
  const cellCount = boundaries.length - 1;

  const visible = buildDataCellRuns(signal, cellCount)
    .filter(run => boundaries[run.end] > viewStart && boundaries[run.start] < viewEnd);
  return visible.map((run) => {
    const startTime = boundaries[run.start];
    const endTime = boundaries[run.end];
    // Only draw a small bleed outside the clip; labels belong in the visible
    // portion even when the original cell centre is many screens away.
    const visibleLeft = toX(Math.max(viewStart, startTime));
    const visibleRight = toX(Math.min(viewEnd, endTime));
    const startX = Math.max(visibleLeft - 10, toX(startTime));
    const endX = Math.min(visibleRight + 10, toX(endTime));
    const width = Math.max(0, endX - startX);
    const cellKind = getDataCellKind(signal, run.start);
    // WaveDrom-style clean 4.5px chamfered bus transitions
    const shoulder = Math.min(4.8, width / 4);
    const leftX = startTime === 0 ? startX : startX + shoulder;
    const rightX = endTime === duration ? endX : endX - shoulder;
    const upperStartY = startTime === 0 ? topY : middleY;
    const lowerStartY = startTime === 0 ? bottomY : middleY;
    const upperEndY = endTime === duration ? topY : middleY;
    const lowerEndY = endTime === duration ? bottomY : middleY;

    const envelopePath =
      cellKind === 'Z'
        ? ''
        : [
            `M ${startX} ${upperStartY} L ${leftX} ${topY} H ${rightX} L ${endX} ${upperEndY}`,
            `M ${startX} ${lowerStartY} L ${leftX} ${bottomY} H ${rightX} L ${endX} ${lowerEndY}`,
          ].join(' ');

    const fillPolygon =
      cellKind === 'Z'
        ? ''
        : `M ${startX} ${upperStartY} L ${leftX} ${topY} H ${rightX} L ${endX} ${upperEndY} L ${endX} ${lowerEndY} L ${rightX} ${bottomY} H ${leftX} L ${startX} ${lowerStartY} Z`;

    const zLinePath = cellKind === 'Z' ? `M ${startX} ${middleY} H ${endX}` : '';
    const labelInset = Math.min(9, Math.max(3, width / 4));

    return {
      segmentIndex: run.start,
      cellEnd: run.end,
      cellCount,
      startTime,
      endTime,
      startX,
      endX,
      merged: run.merged,
      label: getDataCellLabel(signal, run.start),
      color: getDataCellColor(signal, run.start),
      cellKind,
      envelopePath,
      fillPolygon,
      zLinePath,
      showLabel: visibleRight - visibleLeft >= 24,
      labelX: (visibleLeft + (startTime <= viewStart ? 0 : labelInset)
        + visibleRight - (endTime >= viewEnd ? 0 : labelInset)) / 2,
      labelY: middleY,
    };
  });
}

export type RenderedBitGeometry = {
  segments: {
    index: number;
    startTime: number;
    endTime: number;
    startX: number;
    endX: number;
    level: '0' | '1' | 'X' | 'Z';
  }[];
  strokePath: string;
  zPath: string;
  xRects: { x: number; y: number; width: number; height: number; index: number }[];
  transitions: { index: number; time: number; x: number }[];
};

export function buildBitGeometry(
  signal: Signal,
  duration: number,
  rowTop: number,
  toX: TimeMapper,
  viewStart = 0,
  viewEnd = duration,
): RenderedBitGeometry {
  const highY = rowTop + 16;
  const midY = rowTop + 28;
  const lowY = rowTop + 40;
  const minX = toX(viewStart) - 10;
  const maxX = toX(viewEnd) + 10;
  const rawSegments = buildBitSegments(signal.transitions, duration)
    .filter(seg => toX(seg.end) >= minX && toX(seg.start) <= maxX);
  const strokeParts: string[] = [];
  const zParts: string[] = [];
  const xRects: { x: number; y: number; width: number; height: number; index: number }[] = [];
  const transitions: { index: number; time: number; x: number }[] = [];

  const levelY = (level: '0' | '1' | 'X' | 'Z') => (level === '1' ? highY : level === '0' ? lowY : midY);

  const segments = rawSegments.map((seg, i) => {
    const startX = Math.max(minX, toX(seg.start));
    const endX = Math.min(maxX, toX(seg.end));
    const prev = i > 0 ? rawSegments[i - 1] : null;
    const next = i + 1 < rawSegments.length ? rawSegments[i + 1] : null;
    const segW = Math.max(0, endX - startX);

    if (i > 0) {
      transitions.push({ index: seg.index, time: seg.start, x: startX });
    }

    // Both sides must agree on the slope even when one pulse is very narrow.
    const sloped = signal.bitEdgeStyle !== 'vertical' && seg.level !== 'X';
    const slantIn = sloped && prev && prev.level !== 'X'
      ? Math.min(3, segW / 3, Math.max(0, startX - toX(prev.start)) / 3) : 0;
    const slantOut = sloped && next && next.level !== 'X'
      ? Math.min(3, segW / 3, Math.max(0, toX(next.end) - endX) / 3) : 0;

    if (seg.level === '0' || seg.level === '1') {
      const y = levelY(seg.level);
      if (prev && (prev.level === '0' || prev.level === '1' || prev.level === 'Z')) {
        const py = levelY(prev.level);
        strokeParts.push(`M ${startX - slantIn} ${py} L ${startX + slantIn} ${y} H ${endX - slantOut}`);
      } else {
        strokeParts.push(`M ${startX} ${y} H ${endX - slantOut}`);
      }
      if (!next) {
        strokeParts.push(`M ${endX - slantOut} ${y} H ${endX}`);
      }
    } else if (seg.level === 'Z') {
      if (prev && (prev.level === '0' || prev.level === '1')) {
        strokeParts.push(`M ${startX - slantIn} ${levelY(prev.level)} L ${startX + slantIn} ${midY}`);
      }
      zParts.push(`M ${startX + slantIn} ${midY} H ${endX - slantOut}`);
      if (!next) {
        zParts.push(`M ${endX - slantOut} ${midY} H ${endX}`);
      }
    } else if (seg.level === 'X') {
      xRects.push({
        x: startX,
        y: highY,
        width: segW,
        height: lowY - highY,
        index: seg.index,
      });
    }

    return {
      index: seg.index,
      startTime: seg.start,
      endTime: seg.end,
      startX,
      endX,
      level: seg.level,
    };
  });

  return {
    segments,
    strokePath: strokeParts.join(' '),
    zPath: zParts.join(' '),
    xRects,
    transitions,
  };
}

export function getAllClockEdgesForSignal(signal: Signal, duration: number): ClockEdge[] {
  return signal.kind === 'clock' ? buildClockEdges(signal, duration) : [];
}
