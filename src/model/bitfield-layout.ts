import {
  computeBitfieldLayout,
  formatBitfieldLengthLong,
  formatBitfieldLengthShort,
  hasCustomBitfieldWidths,
  type BitfieldAnnotationMode,
  type BitfieldColorKey,
  type BitfieldDocument,
  type BitfieldScaleMode,
  type BitfieldTextOrientation,
  type BitfieldTopLabelMode,
  type ComputedBitfieldCell,
} from './bitfield.ts';

export type BitfieldLabelMode = 'horizontal' | 'vertical' | 'binary' | 'none';

export type BitfieldCalloutKind = 'direct' | 'left-elbow' | 'right-elbow' | 'centered';

export type BitfieldTopBitLabel = {
  text: string;
  x: number;
  textAnchor: 'start' | 'middle' | 'end';
  fontSize: number;
  /** Occupied horizontal interval [left, right] for overlap verification tests. */
  interval: [number, number];
};

export type BitfieldCellRenderPlan = {
  cell: ComputedBitfieldCell;
  x: number;
  w: number;
  cx: number;
  boxY: number;
  boxH: number;
  rawName: string;
  labelMode: BitfieldLabelMode;
  labelFontSize: number;
  topLabel: string;
  topLabelFontSize: number;
  topBitLabels: BitfieldTopBitLabel[];
  variable: boolean;
  showBitTicks: boolean;
  textColor?: string;
  textBold: boolean;
  textItalic: boolean;
  attrColor?: string;
  attrBold: boolean;
  attrItalic: boolean;
  attrText: string;
  noteLines: string[];
};

export type BitfieldDividerPlan = {
  leftFieldId: string;
  rightFieldId: string;
  x: number;
  boxY: number;
  boxH: number;
  leftW: number;
  rightW: number;
};

export type BitfieldCalloutPlan = {
  fieldId: string;
  cellIndex: number;
  kind: BitfieldCalloutKind;
  tier: number;
  anchorX: number;
  boxBottom: number;
  elbowY: number;
  elbowEndX: number;
  textAnchor: 'start' | 'middle' | 'end';
  textX: number;
  topY: number;
  attrText: string;
  attrColor?: string;
  attrBold: boolean;
  attrItalic: boolean;
  noteLines: string[];
  /** Occupied horizontal text interval (used for layout & overlap verification tests). */
  interval: [number, number];
  /** Vertical extent [topY, bottomY]. */
  verticalSpan: [number, number];
  /** Whether a vertical stem / leader should be drawn from boxBottom. */
  hasLeader: boolean;
  /** Whether to draw an elbow anchor dot at (anchorX, boxBottom). */
  hasDot: boolean;
};

export type BitfieldStemPlan = {
  fieldId: string;
  x: number;
  fromY: number;
  toY: number;
  toTier: number;
};

export type BitfieldLaneRenderPlan = {
  laneIndex: number;
  topY: number;
  boxY: number;
  boxH: number;
  height: number;
  cells: BitfieldCellRenderPlan[];
  dividers: BitfieldDividerPlan[];
  callouts: BitfieldCalloutPlan[];
  stems: BitfieldStemPlan[];
};

export type BitfieldTableColumnLayout = {
  showAttrCols: boolean;
  bitsX: number;
  fieldSwatchX: number;
  fieldNameX: number;
  accessX: number;
  resetX: number;
  descX: number;
  descMaxW: number;
};

export type BitfieldTableRowPlan = {
  fieldId: string;
  index: number;
  rangeText: string;
  name: string;
  color: BitfieldColorKey;
  reserved: boolean;
  attr: string;
  attrColor?: string;
  attrBold: boolean;
  attrItalic: boolean;
  reset: string;
  descLines: string[];
  y: number;
  height: number;
};

export type BitfieldTablePlan = {
  firstColHeader: 'Bits' | 'Length';
  x: number;
  y: number;
  width: number;
  headerHeight: number;
  columns: BitfieldTableColumnLayout;
  rows: BitfieldTableRowPlan[];
  totalHeight: number;
};

export type BitfieldRenderPlan = {
  annotationMode: BitfieldAnnotationMode;
  scaleMode: BitfieldScaleMode;
  topLabelMode: BitfieldTopLabelMode;
  textOrientation: BitfieldTextOrientation;
  hasCustomWidths: boolean;
  totalWidth: number;
  padX: number;
  plotW: number;
  bitW: number;
  usedBits: number;
  overflow: boolean;
  lanes: BitfieldLaneRenderPlan[];
  table: BitfieldTablePlan | null;
  totalHeight: number;
};

const BASE_BOX_H = 40;
const MIN_VERT_BOX_H = 58;
const MAX_BOX_H = 112;
const H_GAP = 8;
const STEM_PAD = 6;
const ELBOW_DX = 13;
const TEXT_GAP = 5;
const LINE_H = 15;
const TABLE_LINE_H = 16;
const TABLE_HEADER_H = 30;
const TIER_TOP_PAD = 10;
const TIER_GAP = 12;

const CJK_RE =
  /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe10-\ufe19\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]/;

export function estimateTextWidth(text: string, fontSize: number): number {
  let units = 0;
  for (const ch of text) {
    if (CJK_RE.test(ch)) {
      units += 1.02;
    } else if ("ijlI1.,:;'|! ".includes(ch)) {
      units += 0.34;
    } else if ('mwMW@#%&'.includes(ch)) {
      units += 0.86;
    } else if (ch >= 'A' && ch <= 'Z') {
      units += 0.68;
    } else {
      units += 0.56;
    }
  }
  return units * fontSize;
}

function clamp(value: number, min: number, max: number): number {
  if (min > max) return (min + max) / 2;
  return Math.min(max, Math.max(min, value));
}

function intervalsOverlap(a: [number, number], b: [number, number], gap = 0): boolean {
  return a[1] + gap > b[0] && b[1] + gap > a[0];
}

function wrapLineToWidth(line: string, maxW: number, fontSize: number): string[] {
  const trimmed = line.trim();
  if (!trimmed) return [];
  if (estimateTextWidth(trimmed, fontSize) <= maxW) return [trimmed];

  const out: string[] = [];
  const hasSpaces = trimmed.includes(' ');

  if (hasSpaces) {
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (estimateTextWidth(candidate, fontSize) <= maxW) {
        current = candidate;
        continue;
      }
      if (current) {
        out.push(current);
        current = '';
      }
      if (estimateTextWidth(word, fontSize) <= maxW) {
        current = word;
      } else {
        let chunk = '';
        for (const ch of word) {
          const next = chunk + ch;
          if (chunk && estimateTextWidth(next, fontSize) > maxW) {
            out.push(chunk);
            chunk = ch;
          } else {
            chunk = next;
          }
        }
        current = chunk;
      }
    }
    if (current) out.push(current);
    return out;
  }

  let chunk = '';
  for (const ch of trimmed) {
    const next = chunk + ch;
    if (chunk && estimateTextWidth(next, fontSize) > maxW) {
      out.push(chunk);
      chunk = ch;
    } else {
      chunk = next;
    }
  }
  if (chunk) out.push(chunk);
  return out;
}

function wrapNoteForTable(note: string | undefined, maxW: number, fontSize: number): string[] {
  const rawLines = (note ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (rawLines.length === 0) return ['—'];
  const wrapped: string[] = [];
  for (const raw of rawLines) {
    wrapped.push(...wrapLineToWidth(raw, maxW, fontSize));
  }
  return wrapped.length > 0 ? wrapped : ['—'];
}

type PendingCalloutItem = {
  fieldId: string;
  cellIndex: number;
  anchorX: number;
  cellW: number;
  attrText: string;
  noteLines: string[];
  blockW: number;
  blockH: number;
  naturalInterval: [number, number];
  naturalTextX: number;
  attrColor?: string;
  attrBold: boolean;
  attrItalic: boolean;
};

type PlacementCandidate = {
  kind: BitfieldCalloutKind;
  textAnchor: 'start' | 'middle' | 'end';
  elbowEndX: number;
  textX: number;
  interval: [number, number];
};

type PlacedCalloutDraft = {
  item: PendingCalloutItem;
  tier: number;
  kind: BitfieldCalloutKind;
  textAnchor: 'start' | 'middle' | 'end';
  elbowEndX: number;
  textX: number;
  interval: [number, number];
  hasLeader: boolean;
  hasDot: boolean;
};

function makeCandidate(
  item: PendingCalloutItem,
  kind: BitfieldCalloutKind,
  minX: number,
  maxX: number,
): PlacementCandidate {
  if (kind === 'left-elbow') {
    const elbowEndX = item.anchorX - ELBOW_DX;
    const textX = elbowEndX - TEXT_GAP;
    return {
      kind,
      textAnchor: 'end',
      elbowEndX,
      textX,
      interval: [textX - item.blockW, item.anchorX - 2],
    };
  }
  if (kind === 'right-elbow') {
    const elbowEndX = item.anchorX + ELBOW_DX;
    const textX = elbowEndX + TEXT_GAP;
    return {
      kind,
      textAnchor: 'start',
      elbowEndX,
      textX,
      interval: [item.anchorX + 2, textX + item.blockW],
    };
  }
  const textX = clamp(item.anchorX, minX + item.blockW / 2, maxX - item.blockW / 2);
  return {
    kind: kind === 'direct' ? 'direct' : 'centered',
    textAnchor: 'middle',
    elbowEndX: item.anchorX,
    textX,
    interval: [textX - item.blockW / 2, textX + item.blockW / 2],
  };
}

function layoutLaneCallouts(
  cells: BitfieldCellRenderPlan[],
  boxBottom: number,
  minX: number,
  maxX: number,
): { callouts: BitfieldCalloutPlan[]; stems: BitfieldStemPlan[]; bottomY: number } {
  const items: PendingCalloutItem[] = [];

  for (const c of cells) {
    if (!c.attrText && c.noteLines.length === 0) continue;
    const attrW = c.attrText ? estimateTextWidth(c.attrText, 10.5) : 0;
    const maxNoteW = c.noteLines.reduce((m, line) => Math.max(m, estimateTextWidth(line, 11)), 0);
    const blockW = Math.ceil(Math.max(attrW, maxNoteW));
    const blockH = (c.attrText ? LINE_H : 0) + c.noteLines.length * LINE_H;
    const naturalTextX = clamp(c.cx, minX + blockW / 2, maxX - blockW / 2);
    items.push({
      fieldId: c.cell.field.id,
      cellIndex: c.cell.index,
      anchorX: c.cx,
      cellW: c.w,
      attrText: c.attrText,
      attrColor: c.attrColor,
      attrBold: c.attrBold,
      attrItalic: c.attrItalic,
      noteLines: c.noteLines,
      blockW,
      blockH,
      naturalInterval: [naturalTextX - blockW / 2, naturalTextX + blockW / 2],
      naturalTextX,
    });
  }

  if (items.length === 0) {
    return { callouts: [], stems: [], bottomY: boxBottom + 6 };
  }

  const collides = new Array<boolean>(items.length).fill(false);
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      if (intervalsOverlap(items[i].naturalInterval, items[j].naturalInterval, H_GAP)) {
        collides[i] = true;
        collides[j] = true;
      }
    }
  }

  const tiers: Array<{ height: number; intervals: Array<[number, number]> }> = [
    { height: 0, intervals: [] },
  ];
  const recordedStems: Array<{ x: number; toTier: number }> = [];
  const drafts: PlacedCalloutDraft[] = [];

  const collidingIndices: number[] = [];
  items.forEach((item, idx) => {
    if (!collides[idx]) {
      tiers[0].intervals.push(item.naturalInterval);
      tiers[0].height = Math.max(tiers[0].height, item.blockH);
      drafts.push({
        item,
        tier: 0,
        kind: 'direct',
        textAnchor: 'middle',
        elbowEndX: item.anchorX,
        textX: item.naturalTextX,
        interval: item.naturalInterval,
        hasLeader: false,
        hasDot: false,
      });
    } else {
      collidingIndices.push(idx);
    }
  });

  const clusters: number[][] = [];
  for (const idx of collidingIndices) {
    const prevCluster = clusters[clusters.length - 1];
    if (!prevCluster) {
      clusters.push([idx]);
      continue;
    }
    const lastIdx = prevCluster[prevCluster.length - 1];
    if (intervalsOverlap(items[lastIdx].naturalInterval, items[idx].naturalInterval, H_GAP)) {
      prevCluster.push(idx);
    } else {
      clusters.push([idx]);
    }
  }

  const queueEntries: Array<{ idx: number; side: 'left' | 'right' }> = [];
  for (const cluster of clusters) {
    const split = Math.ceil(cluster.length / 2);
    const leftHalf = cluster.slice(0, split);
    const rightHalf = cluster.slice(split).reverse();
    for (const idx of leftHalf) queueEntries.push({ idx, side: 'left' });
    for (const idx of rightHalf) queueEntries.push({ idx, side: 'right' });
  }

  const ensureTier = (t: number) => {
    while (tiers.length <= t) {
      tiers.push({ height: 0, intervals: [] });
    }
  };

  const canPlace = (
    itemIdx: number,
    t: number,
    cand: PlacementCandidate,
    remainingSet: Set<number>,
    checkFutureStems: boolean,
  ): boolean => {
    if (cand.interval[0] < minX || cand.interval[1] > maxX) return false;
    const tierObj = tiers[t];
    if (tierObj) {
      for (const occ of tierObj.intervals) {
        if (intervalsOverlap(cand.interval, occ, H_GAP)) return false;
      }
    }
    for (const stem of recordedStems) {
      if (stem.toTier > t) {
        const corridor: [number, number] = [stem.x - STEM_PAD, stem.x + STEM_PAD];
        if (intervalsOverlap(cand.interval, corridor, 0)) return false;
      }
    }
    if (checkFutureStems) {
      for (const otherIdx of remainingSet) {
        if (otherIdx === itemIdx) continue;
        const ox = items[otherIdx].anchorX;
        const corridor: [number, number] = [ox - STEM_PAD, ox + STEM_PAD];
        if (intervalsOverlap(cand.interval, corridor, 0)) return false;
      }
    }
    return true;
  };

  const remainingSet = new Set<number>(queueEntries.map((e) => e.idx));

  for (const entry of queueEntries) {
    const item = items[entry.idx];
    const maxTier = queueEntries.length + 4;
    let placed: { t: number; cand: PlacementCandidate } | null = null;

    for (const checkFuture of [true, false]) {
      for (let t = 0; t <= maxTier; t += 1) {
        const kinds: BitfieldCalloutKind[] =
          entry.side === 'left'
            ? t === 0
              ? ['left-elbow', 'centered', 'right-elbow']
              : ['left-elbow', 'right-elbow', 'centered']
            : t === 0
              ? ['right-elbow', 'centered', 'left-elbow']
              : ['right-elbow', 'left-elbow', 'centered'];

        for (const kind of kinds) {
          const cand = makeCandidate(item, kind, minX, maxX);
          if (canPlace(entry.idx, t, cand, remainingSet, checkFuture)) {
            placed = { t, cand };
            break;
          }
        }
        if (placed) break;
      }
      if (placed) break;
    }

    if (!placed) {
      const t = tiers.length;
      placed = { t, cand: makeCandidate(item, 'centered', minX, maxX) };
    }

    const { t, cand } = placed;
    ensureTier(t);
    tiers[t].intervals.push(cand.interval);
    tiers[t].height = Math.max(tiers[t].height, item.blockH);

    const isDirectCentered =
      cand.kind === 'centered' && t === 0 && Math.abs(cand.textX - item.anchorX) < 1;
    const finalKind: BitfieldCalloutKind = isDirectCentered ? 'direct' : cand.kind;
    const hasLeader = finalKind !== 'direct';
    const hasDot = finalKind === 'left-elbow' || finalKind === 'right-elbow' || (finalKind === 'centered' && t > 0);

    if (hasLeader) {
      recordedStems.push({ x: item.anchorX, toTier: t });
    }

    drafts.push({
      item,
      tier: t,
      kind: finalKind,
      textAnchor: cand.textAnchor,
      elbowEndX: cand.elbowEndX,
      textX: cand.textX,
      interval: cand.interval,
      hasLeader,
      hasDot,
    });
    remainingSet.delete(entry.idx);
  }

  const tierTopY: number[] = [];
  let y = boxBottom + TIER_TOP_PAD;
  for (let t = 0; t < tiers.length; t += 1) {
    tierTopY.push(y);
    if (tiers[t].height > 0) {
      y += tiers[t].height + TIER_GAP;
    }
  }
  const bottomY = tiers.some((ti) => ti.height > 0) ? y - TIER_GAP + 6 : boxBottom + 6;

  drafts.sort((a, b) => a.item.cellIndex - b.item.cellIndex);

  const callouts: BitfieldCalloutPlan[] = [];
  const stems: BitfieldStemPlan[] = [];

  for (const d of drafts) {
    const topY = tierTopY[d.tier];
    const elbowY = topY + 7;
    const toY = d.kind === 'centered' ? topY - 4 : elbowY;
    callouts.push({
      fieldId: d.item.fieldId,
      cellIndex: d.item.cellIndex,
      kind: d.kind,
      tier: d.tier,
      anchorX: d.item.anchorX,
      boxBottom,
      elbowY,
      elbowEndX: d.elbowEndX,
      textAnchor: d.textAnchor,
      textX: d.textX,
      topY,
      attrText: d.item.attrText,
      attrColor: d.item.attrColor,
      attrBold: d.item.attrBold,
      attrItalic: d.item.attrItalic,
      noteLines: d.item.noteLines,
      interval: d.interval,
      verticalSpan: [topY, topY + d.item.blockH],
      hasLeader: d.hasLeader,
      hasDot: d.hasDot,
    });
    if (d.hasLeader) {
      stems.push({
        fieldId: d.item.fieldId,
        x: d.item.anchorX,
        fromY: boxBottom,
        toY,
        toTier: d.tier,
      });
    }
  }

  return { callouts, stems, bottomY };
}

function defaultFreeWeight(cell: ComputedBitfieldCell): number {
  const rawName = cell.field.name.trim();
  const base = Math.max(48, estimateTextWidth(rawName || 'Field', 13) + 28);
  return base + Math.log2(Math.max(1, cell.field.bits)) * 10 + (cell.field.variable ? 76 : 0);
}

function buildTopBitLabels(cell: ComputedBitfieldCell, x: number, w: number, cx: number): BitfieldTopBitLabel[] {
  const edgePad = 4;
  if (cell.field.bits === 1) {
    const text = String(cell.msb);
    const maxW = Math.max(6, w - 4);
    const fontSize = [11, 10, 9, 8.5].find((sz) => estimateTextWidth(text, sz) <= maxW) ?? 8.5;
    const tw = estimateTextWidth(text, fontSize);
    return [
      {
        text,
        x: cx,
        textAnchor: 'middle',
        fontSize,
        interval: [cx - tw / 2, cx + tw / 2],
      },
    ];
  }

  const msbStr = String(cell.msb);
  const lsbStr = String(cell.lsb);
  const availW = Math.max(0, w - edgePad * 2);
  const pairFontSize = [11, 10, 9.5].find(
    (sz) => estimateTextWidth(msbStr, sz) + estimateTextWidth(lsbStr, sz) + 6 <= availW,
  );
  if (pairFontSize !== undefined) {
    const msbW = estimateTextWidth(msbStr, pairFontSize);
    const lsbW = estimateTextWidth(lsbStr, pairFontSize);
    return [
      {
        text: msbStr,
        x: x + edgePad,
        textAnchor: 'start',
        fontSize: pairFontSize,
        interval: [x + edgePad, x + edgePad + msbW],
      },
      {
        text: lsbStr,
        x: x + w - edgePad,
        textAnchor: 'end',
        fontSize: pairFontSize,
        interval: [x + w - edgePad - lsbW, x + w - edgePad],
      },
    ];
  }

  const rangeText = `${msbStr}:${lsbStr}`;
  if (estimateTextWidth(rangeText, 9.5) <= Math.max(6, w - 4)) {
    const tw = estimateTextWidth(rangeText, 9.5);
    return [
      {
        text: rangeText,
        x: cx,
        textAnchor: 'middle',
        fontSize: 9.5,
        interval: [cx - tw / 2, cx + tw / 2],
      },
    ];
  }

  const fallbackW = estimateTextWidth(msbStr, 9);
  return [
    {
      text: msbStr,
      x: cx,
      textAnchor: 'middle',
      fontSize: 9,
      interval: [cx - fallbackW / 2, cx + fallbackW / 2],
    },
  ];
}

export function buildBitfieldRenderPlan(
  doc: BitfieldDocument,
  options?: { width?: number; topOffset?: number },
): BitfieldRenderPlan {
  const annotationMode: BitfieldAnnotationMode = doc.annotationMode === 'table' ? 'table' : 'callout';
  const scaleMode: BitfieldScaleMode = doc.scaleMode === 'free' ? 'free' : 'proportional';
  const topLabelMode: BitfieldTopLabelMode =
    doc.topLabelMode === 'bits' || doc.topLabelMode === 'length' || doc.topLabelMode === 'none'
      ? doc.topLabelMode
      : scaleMode === 'free'
        ? 'length'
        : 'bits';
  const textOrientation: BitfieldTextOrientation =
    doc.textOrientation === 'horizontal' || doc.textOrientation === 'vertical'
      ? doc.textOrientation
      : 'auto';
  const hasCustomWidths = hasCustomBitfieldWidths(doc);

  const totalWidth = Math.max(760, options?.width ?? 960);
  const padX = 28;
  const plotW = totalWidth - padX * 2;
  const layout = computeBitfieldLayout(doc);
  const lanesCount = Math.max(1, doc.lanes);
  const bitW = plotW / Math.max(1, layout.bitsPerLane);
  const topOffset = options?.topOffset ?? 16;
  const minX = 10;
  const maxX = totalWidth - 10;

  const lanes: BitfieldLaneRenderPlan[] = [];
  let currentY = topOffset;

  for (let laneIdx = 0; laneIdx < lanesCount; laneIdx += 1) {
    const laneCells = layout.cells.filter((c) => c.laneIndex === laneIdx);
    const hasVariable = laneCells.some((c) => Boolean(c.field.variable));
    const topPad =
      topLabelMode === 'none'
        ? 10
        : topLabelMode === 'length' && hasVariable
          ? 24
          : 20;
    const boxY = currentY + topPad;

    const hasLaneCustomWidth = laneCells.some(
      (c) => typeof c.field.widthWeight === 'number' && Number.isFinite(c.field.widthWeight) && c.field.widthWeight > 0,
    );

    // Compute per-cell X & W for this lane
    const geometry: Array<{ x: number; w: number }> = [];
    if (scaleMode === 'proportional' && !hasLaneCustomWidth) {
      for (const cell of laneCells) {
        geometry.push({
          x: padX + cell.laneOffsetBits * bitW,
          w: cell.field.bits * bitW,
        });
      }
    } else if (scaleMode === 'proportional' && hasLaneCustomWidth) {
      const laneUsedBits = laneCells.reduce((s, c) => s + c.field.bits, 0);
      const laneOccupiedW =
        laneUsedBits >= layout.bitsPerLane ? plotW : Math.min(plotW, laneUsedBits * bitW);
      const weights = laneCells.map((c) =>
        typeof c.field.widthWeight === 'number' && c.field.widthWeight > 0
          ? c.field.widthWeight
          : Math.max(1, c.field.bits),
      );
      const sumW = weights.reduce((s, v) => s + v, 0) || 1;
      let cursorX = padX;
      laneCells.forEach((_, idx) => {
        const w = (weights[idx] / sumW) * laneOccupiedW;
        geometry.push({ x: cursorX, w });
        cursorX += w;
      });
    } else {
      // Free-frame mode (readability-weighted by default, overridable via widthWeight)
      const weights = laneCells.map((c) =>
        typeof c.field.widthWeight === 'number' && c.field.widthWeight > 0
          ? c.field.widthWeight
          : defaultFreeWeight(c),
      );
      const sumW = weights.reduce((s, v) => s + v, 0) || 1;
      let cursorX = padX;
      laneCells.forEach((_, idx) => {
        const w = (weights[idx] / sumW) * plotW;
        geometry.push({ x: cursorX, w });
        cursorX += w;
      });
    }

    // Decide each cell's label mode & required box height
    let hasVertical = false;
    let maxVertReqH = MIN_VERT_BOX_H;

    const prelim = laneCells.map((cell, idx) => {
      const { x, w } = geometry[idx];
      const cx = x + w / 2;
      const rawName = cell.field.name.trim();
      const isBinarySpread =
        scaleMode === 'proportional' &&
        !hasLaneCustomWidth &&
        /^[01xXzZ]+$/.test(rawName) &&
        rawName.length === cell.field.bits &&
        cell.field.bits > 1;

      let labelMode: BitfieldLabelMode = 'none';
      let labelFontSize = 13;

      if (isBinarySpread) {
        labelMode = 'binary';
        labelFontSize = Math.min(13, Math.max(9.5, bitW * 0.62));
      } else if (rawName) {
        const innerW = Math.max(6, w - 6);
        if (textOrientation === 'horizontal') {
          labelMode = 'horizontal';
          labelFontSize =
            [13, 12, 11, 10, 9, 8.5].find((sz) => estimateTextWidth(rawName, sz) <= innerW) ?? 8.5;
        } else if (textOrientation === 'vertical') {
          labelMode = 'vertical';
          const vertSize = w < 20 || estimateTextWidth(rawName, 11.5) > 96 ? 10.5 : 11.5;
          labelFontSize = vertSize;
          hasVertical = true;
          maxVertReqH = Math.max(maxVertReqH, Math.ceil(estimateTextWidth(rawName, vertSize) + 16));
        } else {
          // Improved 'auto': allow shrinking down to 9.5px horizontally before rotating vertically
          const fitSize = [13, 12, 11, 10, 9.5].find(
            (sz) => estimateTextWidth(rawName, sz) <= Math.max(6, w - 8),
          );
          if (fitSize !== undefined) {
            labelMode = 'horizontal';
            labelFontSize = fitSize;
          } else {
            labelMode = 'vertical';
            const vertSize = w < 20 || estimateTextWidth(rawName, 11.5) > 96 ? 10.5 : 11.5;
            labelFontSize = vertSize;
            hasVertical = true;
            maxVertReqH = Math.max(maxVertReqH, Math.ceil(estimateTextWidth(rawName, vertSize) + 16));
          }
        }
      }

      const attrText = doc.showAttrRow
        ? [cell.field.attr?.trim(), cell.field.reset?.trim() ? `rst=${cell.field.reset.trim()}` : '']
            .filter(Boolean)
            .join(' · ')
        : '';
      const noteLines = (cell.field.note ?? '')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);

      const topLabel = topLabelMode === 'length' ? formatBitfieldLengthShort(cell.field) : '';
      const topLabelFontSize =
        topLabel && topLabelMode === 'length'
          ? ([11, 10, 9.5].find((sz) => estimateTextWidth(topLabel, sz) <= Math.max(8, w - 6)) ?? 9.5)
          : 11;
      const topBitLabels = topLabelMode === 'bits' ? buildTopBitLabels(cell, x, w, cx) : [];

      return {
        cell,
        x,
        w,
        cx,
        rawName,
        labelMode,
        labelFontSize,
        topLabel,
        topLabelFontSize,
        topBitLabels,
        variable: Boolean(cell.field.variable),
        showBitTicks: scaleMode === 'proportional' && !hasLaneCustomWidth && !cell.field.variable,
        textColor: cell.field.textColor ?? doc.fieldTextColor,
        textBold: cell.field.textBold ?? doc.fieldTextBold ?? false,
        textItalic: cell.field.textItalic ?? doc.fieldTextItalic ?? false,
        attrColor: cell.field.attrColor ?? doc.attrTextColor,
        attrBold: cell.field.attrBold ?? doc.attrTextBold ?? false,
        attrItalic: cell.field.attrItalic ?? doc.attrTextItalic ?? false,
        attrText,
        noteLines,
      };
    });

    const boxH = hasVertical
      ? Math.min(MAX_BOX_H, Math.max(MIN_VERT_BOX_H, maxVertReqH))
      : scaleMode === 'free'
        ? 44
        : BASE_BOX_H;

    const cellPlans: BitfieldCellRenderPlan[] = prelim.map((p) => ({
      ...p,
      boxY,
      boxH,
    }));

    const dividers: BitfieldDividerPlan[] = [];
    for (let i = 0; i < cellPlans.length - 1; i += 1) {
      const left = cellPlans[i];
      const right = cellPlans[i + 1];
      dividers.push({
        leftFieldId: left.cell.field.id,
        rightFieldId: right.cell.field.id,
        x: left.x + left.w,
        boxY,
        boxH,
        leftW: left.w,
        rightW: right.w,
      });
    }

    const boxBottom = boxY + boxH;
    if (annotationMode === 'callout') {
      const { callouts, stems, bottomY } = layoutLaneCallouts(cellPlans, boxBottom, minX, maxX);
      const laneHeight = bottomY - currentY + 12;
      lanes.push({
        laneIndex: laneIdx,
        topY: currentY,
        boxY,
        boxH,
        height: laneHeight,
        cells: cellPlans,
        dividers,
        callouts,
        stems,
      });
      currentY += laneHeight;
    } else {
      const laneHeight = topPad + boxH + (hasVariable ? 18 : 14);
      lanes.push({
        laneIndex: laneIdx,
        topY: currentY,
        boxY,
        boxH,
        height: laneHeight,
        cells: cellPlans,
        dividers,
        callouts: [],
        stems: [],
      });
      currentY += laneHeight;
    }
  }

  let table: BitfieldTablePlan | null = null;
  let totalHeight = currentY + 12;

  if (annotationMode === 'table') {
    const firstColHeader: 'Bits' | 'Length' =
      scaleMode === 'free' || topLabelMode === 'length' ? 'Length' : 'Bits';
    const showAttrCols =
      doc.showAttrRow ||
      doc.fields.some((f) => Boolean(f.attr?.trim()) || Boolean(f.reset?.trim()));
    const columns: BitfieldTableColumnLayout = showAttrCols
      ? {
          showAttrCols: true,
          bitsX: padX + 14,
          fieldSwatchX: padX + 108,
          fieldNameX: padX + 125,
          accessX: padX + 308,
          resetX: padX + 408,
          descX: padX + 516,
          descMaxW: Math.max(160, plotW - 530),
        }
      : {
          showAttrCols: false,
          bitsX: padX + 14,
          fieldSwatchX: padX + 114,
          fieldNameX: padX + 131,
          accessX: padX + 131,
          resetX: padX + 131,
          descX: padX + 328,
          descMaxW: Math.max(200, plotW - 342),
        };

    const tableTop = currentY + 10;
    let rowY = tableTop + TABLE_HEADER_H;
    const rows: BitfieldTableRowPlan[] = layout.cells.map((cell) => {
      const rangeText =
        firstColHeader === 'Length'
          ? formatBitfieldLengthLong(cell.field)
          : cell.msb === cell.lsb
            ? `[${cell.msb}]`
            : `[${cell.msb}:${cell.lsb}]`;
      const name = cell.field.name.trim() || (cell.field.reserved ? 'Reserved' : '—');
      const descLines = wrapNoteForTable(cell.field.note, columns.descMaxW, 11.5);
      const height = Math.max(28, 12 + descLines.length * TABLE_LINE_H);
      const row: BitfieldTableRowPlan = {
        fieldId: cell.field.id,
        index: cell.index,
        rangeText,
        name,
        color: cell.field.color,
        reserved: Boolean(cell.field.reserved),
        attr: cell.field.attr?.trim() || '—',
        attrColor: cell.field.attrColor ?? doc.attrTextColor,
        attrBold: cell.field.attrBold ?? doc.attrTextBold ?? false,
        attrItalic: cell.field.attrItalic ?? doc.attrTextItalic ?? false,
        reset: cell.field.reset?.trim() || '—',
        descLines,
        y: rowY,
        height,
      };
      rowY += height;
      return row;
    });

    const tableTotalH = TABLE_HEADER_H + rows.reduce((s, r) => s + r.height, 0);
    table = {
      firstColHeader,
      x: padX,
      y: tableTop,
      width: plotW,
      headerHeight: TABLE_HEADER_H,
      columns,
      rows,
      totalHeight: tableTotalH,
    };
    totalHeight = tableTop + tableTotalH + 18;
  }

  return {
    annotationMode,
    scaleMode,
    topLabelMode,
    textOrientation,
    hasCustomWidths,
    totalWidth,
    padX,
    plotW,
    bitW,
    usedBits: layout.usedBits,
    overflow: layout.overflow,
    lanes,
    table,
    totalHeight,
  };
}
