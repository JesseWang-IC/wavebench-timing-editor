import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { markFreeAnnotationEndpoints } from '../src/model/annotations.ts';
import {
  BITFIELD_TEMPLATES,
  computeBitfieldLayout,
  normalizeBitfieldColor,
  normalizeBitfieldDocument,
  type BitfieldDocument,
  type BitfieldField,
} from '../src/model/bitfield.ts';
import { buildBitfieldExportSvg } from '../src/model/bitfield-export.ts';
import { clampClockHigh, editClock, normalizeClockArrows, normalizeClockLevels } from '../src/model/clock-edges.ts';
import {
  DATA_CELL_COLORS,
  normalizeHexColor,
} from '../src/model/data-cells.ts';
import {
  BIT_DEFAULT_COLOR,
  CLOCK_COLOR,
  TEMPLATE_PRESETS,
} from '../src/model/defaults.ts';
import { buildExportSvg } from '../src/model/export.ts';
import { normalizeBitTransitions } from '../src/model/logic-signal.ts';
import {
  normalizeDocument,
  normalizeGaps,
  normalizeUnit,
} from '../src/model/normalize.ts';
import {
  normalizeCursorState,
  serializeCursorState,
} from '../src/model/timing-cursors.ts';
import type {
  CellColors,
  CellKinds,
  CellLabels,
  CellMergeGroup,
  DataCellKind,
  Signal,
  ThemeMode,
  TimingAnnotation,
} from '../src/model/types.ts';

const NAMED_COLOR_MAP: Record<string, string> = {
  blue: '#1f77b4',
  green: '#2a8f4c',
  red: '#cc3b3b',
  purple: '#7442b8',
  yellow: '#c96a12',
  orange: '#c96a12',
  white: '#1a202c',
  black: '#1a202c',
  ink: '#1a202c',
};

function resolveColor(input: unknown, fallback: string): string {
  if (typeof input === 'string') {
    const named = NAMED_COLOR_MAP[input.trim().toLowerCase()];
    if (named) return named;
    const hex = normalizeHexColor(input.trim());
    if (hex) return hex;
  }
  return fallback;
}

function resolveOptionalColor(input: unknown): string | undefined {
  if (typeof input !== 'string') return undefined;
  const trimmed = input.trim();
  if (!trimmed) return undefined;
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.toLowerCase();
  const named = NAMED_COLOR_MAP[trimmed.toLowerCase()];
  if (named) return named;
  return undefined;
}

type ShorthandCell = {
  label?: string;
  color?: string;
  kind?: DataCellKind;
  span?: number;
};

type ShorthandSignal = {
  id?: string;
  name: string;
  kind: 'clock' | 'bit' | 'data';
  period?: number;
  high?: number;
  delay?: number;
  color?: string;
  nameColor?: string;
  nameBold?: boolean;
  nameItalic?: boolean;
  clockArrows?: Record<string, 'up' | 'down'>;
  clockLevels?: Record<string, 0 | 1>;
  bitEdgeStyle?: 'vertical' | 'slanted';
  transitions?: { time: number; level: '0' | '1' | 'X' | 'Z' }[];
  cells?: ShorthandCell[];
  cellLabels?: CellLabels;
  cellColors?: CellColors;
  cellKinds?: CellKinds;
  cellGroups?: CellMergeGroup[];
};

function buildSignalFromSpec(spec: ShorthandSignal, index: number, duration: number): Signal {
  const id =
    typeof spec.id === 'string' && spec.id.trim()
      ? spec.id.trim()
      : `sig-${spec.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || index}-${index}`;
  const kind = spec.kind === 'clock' || spec.kind === 'bit' || spec.kind === 'data' ? spec.kind : 'data';
  const period = typeof spec.period === 'number' && Number.isFinite(spec.period) && spec.period > 0 ? spec.period : 4;
  const rawHigh = typeof spec.high === 'number' && Number.isFinite(spec.high) && spec.high > 0 ? spec.high : period / 2;
  const high = kind === 'clock' ? clampClockHigh(rawHigh, period) : rawHigh;
  const delay = typeof spec.delay === 'number' && Number.isFinite(spec.delay) && spec.delay >= 0 ? spec.delay : 0;
  const defaultColor =
    kind === 'clock'
      ? CLOCK_COLOR
      : kind === 'bit'
        ? BIT_DEFAULT_COLOR
        : DATA_CELL_COLORS[index % DATA_CELL_COLORS.length].value;
  const color = kind === 'clock' ? CLOCK_COLOR : resolveColor(spec.color, defaultColor);
  const nameColor = resolveOptionalColor(spec.nameColor);
  const nameBold = typeof spec.nameBold === 'boolean' ? spec.nameBold : undefined;
  const nameItalic = typeof spec.nameItalic === 'boolean' ? spec.nameItalic : undefined;

  const signal: Signal = {
    id,
    name: spec.name,
    kind,
    period,
    high,
    delay,
    color,
    ...(nameColor ? { nameColor } : {}),
    ...(nameBold !== undefined ? { nameBold } : {}),
    ...(nameItalic !== undefined ? { nameItalic } : {}),
  };

  if (kind === 'clock') {
    signal.clockArrows = normalizeClockArrows(spec.clockArrows);
    signal.clockLevels = normalizeClockLevels(spec.clockLevels);
    return signal;
  }

  if (kind === 'bit') {
    signal.transitions = normalizeBitTransitions(spec.transitions, duration);
    signal.bitEdgeStyle = spec.bitEdgeStyle === 'slanted' ? 'slanted' : 'vertical';
    return signal;
  }

  // Expand LLM-friendly shorthand `cells` array into WaveBench cellLabels/cellColors/cellKinds/cellGroups
  if (Array.isArray(spec.cells) && spec.cells.length > 0) {
    const cellLabels: CellLabels = {};
    const cellColors: CellColors = {};
    const cellKinds: CellKinds = {};
    const cellGroups: CellMergeGroup[] = [];
    let cursor = 0;

    for (const cell of spec.cells) {
      const span =
        typeof cell.span === 'number' && Number.isInteger(cell.span) && cell.span >= 1
          ? Math.min(cell.span, 200)
          : 1;
      const cellKind: DataCellKind = cell.kind === 'X' || cell.kind === 'Z' ? cell.kind : 'data';
      const cellColor = resolveColor(cell.color, color);
      const label = typeof cell.label === 'string' ? cell.label : '';

      if (span > 1) {
        cellGroups.push({ start: cursor, end: cursor + span, label, color: cellColor, cellKind });
      } else {
        cellLabels[cursor] = label;
        cellColors[cursor] = cellColor;
        if (cellKind !== 'data') cellKinds[cursor] = cellKind;
      }
      cursor += span;
    }

    if (Object.keys(cellLabels).length) signal.cellLabels = cellLabels;
    if (Object.keys(cellColors).length) signal.cellColors = cellColors;
    if (Object.keys(cellKinds).length) signal.cellKinds = cellKinds;
    if (cellGroups.length) signal.cellGroups = cellGroups;
  } else {
    if (spec.cellLabels) signal.cellLabels = spec.cellLabels;
    if (spec.cellColors) signal.cellColors = spec.cellColors;
    if (spec.cellKinds) signal.cellKinds = spec.cellKinds;
    if (spec.cellGroups) signal.cellGroups = spec.cellGroups;
  }

  return signal;
}

type ShorthandAnnotation = {
  id?: string;
  kind?: 'dimension' | 'causal';
  fromSignal: string;
  fromTime: number;
  toSignal: string;
  toTime: number;
  label?: string;
  showDelta?: boolean;
  color?: string;
  offset?: number;
};

function resolveSignalId(signals: Signal[], idOrName: string): string | null {
  const byId = signals.find((s) => s.id === idOrName);
  if (byId) return byId.id;
  const byExactName = signals.find((s) => s.name === idOrName);
  if (byExactName) return byExactName.id;
  const lower = idOrName.toLowerCase();
  const byCiName = signals.find((s) => s.name.toLowerCase() === lower);
  return byCiName ? byCiName.id : null;
}

function buildAnnotationsFromSpec(
  specs: ShorthandAnnotation[] | undefined,
  signals: Signal[],
  duration: number,
): { annotations: TimingAnnotation[]; warnings: string[] } {
  if (!Array.isArray(specs)) return { annotations: [], warnings: [] };
  const annotations: TimingAnnotation[] = [];
  const warnings: string[] = [];

  specs.forEach((item, idx) => {
    const fromId = resolveSignalId(signals, String(item.fromSignal ?? ''));
    const toId = resolveSignalId(signals, String(item.toSignal ?? ''));
    if (!fromId || !toId) {
      warnings.push(`Skipped annotation #${idx + 1}: unknown signal "${!fromId ? item.fromSignal : item.toSignal}".`);
      return;
    }
    const kind = item.kind === 'causal' ? 'causal' : 'dimension';
    annotations.push(markFreeAnnotationEndpoints({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `ann-${idx + 1}`,
      kind,
      fromSignalId: fromId,
      fromTime: Math.min(duration, Math.max(0, Number(item.fromTime) || 0)),
      toSignalId: toId,
      toTime: Math.min(duration, Math.max(0, Number(item.toTime) || 0)),
      label: typeof item.label === 'string' ? item.label : '',
      showDelta: item.showDelta !== undefined ? Boolean(item.showDelta) : kind === 'dimension',
      color: resolveColor(item.color, kind === 'causal' ? '#cc3b3b' : '#0041c4'),
      offset: typeof item.offset === 'number' && Number.isFinite(item.offset) ? item.offset : 0,
    }, signals, duration));
  });

  return { annotations, warnings };
}

async function writeTextFile(targetPath: string, content: string): Promise<string> {
  const abs = resolve(targetPath);
  await mkdir(dirname(abs), { recursive: true });
  await writeFile(abs, content, 'utf8');
  return abs;
}

function parseTheme(value: unknown): ThemeMode {
  return value === 'dark' ? 'dark' : 'light';
}

export async function handleCreateTimingDiagram(args: Record<string, unknown>) {
  const rawSignals = args.signals;
  if (!Array.isArray(rawSignals) || rawSignals.length === 0) {
    throw new Error('`signals` must be a non-empty array of clock, bit, or data signal specs.');
  }

  const duration =
    typeof args.duration === 'number' && Number.isFinite(args.duration) && args.duration > 0
      ? args.duration
      : 32;
  const snap =
    typeof args.snap === 'number' && Number.isFinite(args.snap) && args.snap > 0
      ? Math.min(duration, args.snap)
      : Math.min(duration, 0.5);
  const unit = normalizeUnit(args.unit);
  const title = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : 'Timing Diagram';
  const signalNameColor = resolveOptionalColor(args.signalNameColor);
  const signalNameBold = args.signalNameBold === true ? true : undefined;
  const signalNameItalic = args.signalNameItalic === true ? true : undefined;

  const signals = (rawSignals as ShorthandSignal[]).map((spec, idx) =>
    buildSignalFromSpec(spec, idx, duration),
  );
  const cursorState = normalizeCursorState(
    Array.isArray(args.cursors) ? { cursors: args.cursors } : { cursors: [] },
    duration,
  );
  const { annotations, warnings } = buildAnnotationsFromSpec(
    args.annotations as ShorthandAnnotation[] | undefined,
    signals,
    duration,
  );
  const gaps = normalizeGaps(args.gaps, duration);

  const doc = normalizeDocument({
    title,
    signals,
    duration,
    snap,
    unit,
    ...cursorState,
    annotations,
    gaps,
    ...(signalNameColor ? { signalNameColor } : {}),
    ...(signalNameBold !== undefined ? { signalNameBold } : {}),
    ...(signalNameItalic !== undefined ? { signalNameItalic } : {}),
  });
  if (!doc) throw new Error('Failed to normalize timing diagram document.');

  const writtenFiles: Record<string, string> = {};
  const serialized = {
    ...doc,
    ...serializeCursorState({ cursors: doc.cursors, cursorPair: doc.cursorPair }),
  };

  if (typeof args.outputJsonPath === 'string' && args.outputJsonPath.trim()) {
    writtenFiles.json = await writeTextFile(args.outputJsonPath, `${JSON.stringify(serialized, null, 2)}\n`);
  }

  let svg: string | undefined;
  const needSvg = Boolean(args.returnSvg) || (typeof args.outputSvgPath === 'string' && args.outputSvgPath.trim().length > 0);
  if (needSvg) {
    svg = buildExportSvg(doc, {
      theme: parseTheme(args.theme),
      includeTitle: args.includeTitle !== false,
      includeCursors: args.includeCursors !== false,
      includeGrid: args.includeGrid !== false,
      width: typeof args.width === 'number' && args.width >= 760 ? args.width : undefined,
    });
    if (typeof args.outputSvgPath === 'string' && args.outputSvgPath.trim()) {
      writtenFiles.svg = await writeTextFile(args.outputSvgPath, svg);
    }
  }

  return {
    kind: 'timing',
    title: doc.title,
    duration: doc.duration,
    unit: doc.unit,
    signalCount: doc.signals.length,
    signals: doc.signals.map((s) => ({ id: s.id, name: s.name, kind: s.kind })),
    annotationCount: doc.annotations.length,
    gapCount: doc.gaps?.length ?? 0,
    cursorCount: doc.cursors.length,
    writtenFiles,
    warnings,
    ...(args.returnJson ? { document: serialized } : {}),
    ...(args.returnSvg && svg ? { svg } : {}),
  };
}

export async function handleEditTimingDiagram(args: Record<string, unknown>) {
  if (typeof args.inputJsonPath !== 'string' || !args.inputJsonPath.trim()) {
    throw new Error('`inputJsonPath` is required.');
  }
  const absIn = resolve(args.inputJsonPath);
  const parsed = JSON.parse(await readFile(absIn, 'utf8')) as unknown;
  const base = normalizeDocument(parsed);
  if (!base) throw new Error(`File "${absIn}" is not a valid WaveBench timing diagram JSON.`);

  const duration =
    typeof args.duration === 'number' && Number.isFinite(args.duration) && args.duration > 0
      ? args.duration
      : base.duration;
  const snap =
    typeof args.snap === 'number' && Number.isFinite(args.snap) && args.snap > 0
      ? Math.min(duration, args.snap)
      : Math.min(duration, base.snap);
  const unit = args.unit !== undefined ? normalizeUnit(args.unit) : base.unit;
  const title = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : base.title;
  const signalNameColor =
    args.signalNameColor === ''
      ? undefined
      : args.signalNameColor !== undefined
        ? resolveOptionalColor(args.signalNameColor) ?? base.signalNameColor
        : base.signalNameColor;
  const signalNameBold =
    typeof args.signalNameBold === 'boolean' ? (args.signalNameBold ? true : undefined) : base.signalNameBold;
  const signalNameItalic =
    typeof args.signalNameItalic === 'boolean' ? (args.signalNameItalic ? true : undefined) : base.signalNameItalic;

  let signals = [...base.signals];
  if (Array.isArray(args.removeSignals) && args.removeSignals.length > 0) {
    const removeSet = new Set(args.removeSignals.map((x) => String(x).toLowerCase()));
    signals = signals.filter(
      (s) => !removeSet.has(s.id.toLowerCase()) && !removeSet.has(s.name.toLowerCase()),
    );
  }
  if (Array.isArray(args.addSignals) && args.addSignals.length > 0) {
    const added = (args.addSignals as ShorthandSignal[]).map((spec, idx) =>
      buildSignalFromSpec(spec, signals.length + idx, duration),
    );
    signals = [...signals, ...added];
  }
  if (!signals.length) throw new Error('Cannot remove all signals from a timing diagram.');

  if (Array.isArray(args.signalEdits)) {
    for (const op of args.signalEdits) {
      if (!op || typeof op.signal !== 'string') throw new Error('signalEdits requires a signal name or id.');
      const id = resolveSignalId(signals, op.signal);
      const idx = signals.findIndex(s => s.id === id);
      const signal = signals[idx];
      if (!signal || signal.locked) throw new Error(`Signal missing or locked: ${op.signal}`);
      let nextSignal: Signal = signal;
      let handled = false;
      if (op.nameColor !== undefined) {
        const nc = op.nameColor === '' ? undefined : resolveOptionalColor(op.nameColor);
        nextSignal = { ...nextSignal, nameColor: nc };
        handled = true;
      }
      if (typeof op.nameBold === 'boolean') {
        nextSignal = { ...nextSignal, nameBold: op.nameBold };
        handled = true;
      }
      if (typeof op.nameItalic === 'boolean') {
        nextSignal = { ...nextSignal, nameItalic: op.nameItalic };
        handled = true;
      }
      if (signal.kind === 'bit' && (op.bitEdgeStyle === 'slanted' || op.bitEdgeStyle === 'vertical')) {
        nextSignal = { ...nextSignal, bitEdgeStyle: op.bitEdgeStyle };
        handled = true;
      } else if (signal.kind === 'clock' && op.action !== undefined) {
        if (!['left', 'right', 'split', 'low', 'high', 'restore', 'reset'].includes(op.action)) {
          throw new Error(`Invalid clock action for ${op.signal}`);
        }
        if (op.action !== 'reset' && (!Number.isFinite(op.at) || op.at < 0 || op.at >= duration)) {
          throw new Error('Clock edit requires at in [0, duration).');
        }
        if (['low', 'high', 'restore'].includes(op.action)
            && (!Number.isFinite(op.until) || op.until <= op.at || op.until > duration)) {
          throw new Error('Clock range requires at < until <= duration.');
        }
        nextSignal = { ...nextSignal, clockLevels: editClock(nextSignal, duration, op.action, op.at, op.until) };
        handled = true;
      }
      if (!handled) {
        throw new Error(`Invalid signal edit for ${op.signal}`);
      }
      signals[idx] = nextSignal;
    }
  }

  const { annotations: addedAnns, warnings } = buildAnnotationsFromSpec(
    args.addAnnotations as ShorthandAnnotation[] | undefined,
    signals,
    duration,
  );
  const validIds = new Set(signals.map((s) => s.id));
  const annotations = [
    ...base.annotations.filter((a) => validIds.has(a.fromSignalId) && validIds.has(a.toSignalId)),
    ...addedAnns,
  ];

  const addedGaps = normalizeGaps(args.addGaps, duration).map((g, i) => ({
    ...g,
    id: `gap-${Date.now()}-${i}`,
  }));
  const gaps = [...(base.gaps ?? []), ...addedGaps];

  const cursorState = Array.isArray(args.setCursors)
    ? normalizeCursorState({ cursors: args.setCursors }, duration)
    : normalizeCursorState({ cursors: base.cursors, cursorPair: base.cursorPair }, duration);

  const updated = normalizeDocument({
    title,
    signals,
    duration,
    snap,
    unit,
    ...cursorState,
    annotations,
    gaps,
    ...(signalNameColor ? { signalNameColor } : {}),
    ...(signalNameBold !== undefined ? { signalNameBold } : {}),
    ...(signalNameItalic !== undefined ? { signalNameItalic } : {}),
  });
  if (!updated) throw new Error('Failed to normalize updated timing diagram.');

  const outJsonPath =
    typeof args.outputJsonPath === 'string' && args.outputJsonPath.trim() ? args.outputJsonPath : absIn;
  const serialized = {
    ...updated,
    ...serializeCursorState({ cursors: updated.cursors, cursorPair: updated.cursorPair }),
  };
  const writtenFiles: Record<string, string> = {
    json: await writeTextFile(outJsonPath, `${JSON.stringify(serialized, null, 2)}\n`),
  };

  if (typeof args.outputSvgPath === 'string' && args.outputSvgPath.trim()) {
    const svg = buildExportSvg(updated, {
      theme: parseTheme(args.theme),
      includeTitle: args.includeTitle !== false,
      includeCursors: args.includeCursors !== false,
      includeGrid: args.includeGrid !== false,
    });
    writtenFiles.svg = await writeTextFile(args.outputSvgPath, svg);
  }

  return {
    kind: 'timing',
    title: updated.title,
    signalCount: updated.signals.length,
    annotationCount: updated.annotations.length,
    gapCount: updated.gaps?.length ?? 0,
    writtenFiles,
    warnings,
  };
}

export async function handleCreateBitfieldDiagram(args: Record<string, unknown>) {
  const rawFields = args.fields;
  if (!Array.isArray(rawFields) || rawFields.length === 0) {
    throw new Error('`fields` must be a non-empty array of bitfield definitions.');
  }

  const totalBits =
    typeof args.totalBits === 'number' && Number.isInteger(args.totalBits) && args.totalBits >= 4 && args.totalBits <= 128
      ? args.totalBits
      : 32;
  const lanes =
    typeof args.lanes === 'number' && Number.isInteger(args.lanes) && args.lanes >= 1 && args.lanes <= 4
      ? args.lanes
      : totalBits >= 64
        ? 2
        : 1;

  const fields: BitfieldField[] = (rawFields as Record<string, unknown>[]).map((f, idx) => {
    const textColor = resolveOptionalColor(f.textColor);
    const attrColor = resolveOptionalColor(f.attrColor);
    const lengthLabel = typeof f.lengthLabel === 'string' && f.lengthLabel.trim() ? f.lengthLabel.trim() : undefined;
    const widthWeight =
      typeof f.widthWeight === 'number' && Number.isFinite(f.widthWeight) && f.widthWeight > 0
        ? f.widthWeight
        : undefined;
    return {
      id: typeof f.id === 'string' && f.id.trim() ? f.id.trim() : `bf-${idx + 1}`,
      bits: typeof f.bits === 'number' && Number.isInteger(f.bits) && f.bits >= 1 ? f.bits : 1,
      name: typeof f.name === 'string' ? f.name : '',
      attr: typeof f.attr === 'string' ? f.attr : '',
      reset: typeof f.reset === 'string' ? f.reset : '',
      note: typeof f.note === 'string' ? f.note : '',
      color: normalizeBitfieldColor(f.color),
      reserved: f.reserved === true ? true : undefined,
      ...(lengthLabel !== undefined ? { lengthLabel } : {}),
      ...(f.variable === true ? { variable: true } : {}),
      ...(widthWeight !== undefined ? { widthWeight } : {}),
      ...(textColor ? { textColor } : {}),
      ...(typeof f.textBold === 'boolean' ? { textBold: f.textBold } : {}),
      ...(typeof f.textItalic === 'boolean' ? { textItalic: f.textItalic } : {}),
      ...(attrColor ? { attrColor } : {}),
      ...(typeof f.attrBold === 'boolean' ? { attrBold: f.attrBold } : {}),
      ...(typeof f.attrItalic === 'boolean' ? { attrItalic: f.attrItalic } : {}),
    };
  });

  const fieldTextColor = resolveOptionalColor(args.fieldTextColor);
  const attrTextColor = resolveOptionalColor(args.attrTextColor);
  const scaleMode = args.scaleMode === 'free' ? 'free' : 'proportional';
  const topLabelMode =
    args.topLabelMode === 'bits' || args.topLabelMode === 'length' || args.topLabelMode === 'none'
      ? args.topLabelMode
      : scaleMode === 'free'
        ? 'length'
        : 'bits';
  const textOrientation =
    args.textOrientation === 'horizontal' || args.textOrientation === 'vertical'
      ? args.textOrientation
      : 'auto';

  const doc = normalizeBitfieldDocument({
    title: typeof args.title === 'string' && args.title.trim() ? args.title.trim() : 'Register Bitfield',
    totalBits,
    lanes,
    msbLeft: args.msbLeft !== false,
    showAttrRow: args.showAttrRow !== false,
    annotationMode: args.annotationMode === 'table' ? 'table' : 'callout',
    scaleMode,
    topLabelMode,
    textOrientation,
    ...(fieldTextColor ? { fieldTextColor } : {}),
    ...(args.fieldTextBold === true ? { fieldTextBold: true } : {}),
    ...(args.fieldTextItalic === true ? { fieldTextItalic: true } : {}),
    ...(attrTextColor ? { attrTextColor } : {}),
    ...(args.attrTextBold === true ? { attrTextBold: true } : {}),
    ...(args.attrTextItalic === true ? { attrTextItalic: true } : {}),
    fields,
  });
  if (!doc) throw new Error('Failed to normalize bitfield document.');

  const layout = computeBitfieldLayout(doc);
  const warnings: string[] = [];
  if (layout.overflow) {
    warnings.push(`Field bits (${layout.usedBits}) exceed declared totalBits (${doc.totalBits}).`);
  } else if (layout.usedBits < doc.totalBits) {
    warnings.push(`Fields cover ${layout.usedBits}/${doc.totalBits} bits (${doc.totalBits - layout.usedBits} bits unallocated).`);
  }

  const writtenFiles: Record<string, string> = {};
  const serialized = { kind: 'bitfield', ...doc };
  if (typeof args.outputJsonPath === 'string' && args.outputJsonPath.trim()) {
    writtenFiles.json = await writeTextFile(args.outputJsonPath, `${JSON.stringify(serialized, null, 2)}\n`);
  }

  let svg: string | undefined;
  const needSvg = Boolean(args.returnSvg) || (typeof args.outputSvgPath === 'string' && args.outputSvgPath.trim().length > 0);
  if (needSvg) {
    svg = buildBitfieldExportSvg(doc, {
      theme: parseTheme(args.theme),
      includeTitle: args.includeTitle !== false,
      width: typeof args.width === 'number' && args.width >= 760 ? args.width : undefined,
    });
    if (typeof args.outputSvgPath === 'string' && args.outputSvgPath.trim()) {
      writtenFiles.svg = await writeTextFile(args.outputSvgPath, svg);
    }
  }

  return {
    kind: 'bitfield',
    title: doc.title,
    totalBits: doc.totalBits,
    usedBits: layout.usedBits,
    overflow: layout.overflow,
    annotationMode: doc.annotationMode,
    scaleMode: doc.scaleMode,
    topLabelMode: doc.topLabelMode,
    fields: layout.cells.map((c) => ({
      name: c.field.name || (c.field.reserved ? 'Reserved' : ''),
      range: c.msb === c.lsb ? `[${c.msb}]` : `[${c.msb}:${c.lsb}]`,
      bits: c.field.bits,
      attr: c.field.attr || undefined,
      reset: c.field.reset || undefined,
    })),
    writtenFiles,
    warnings,
    ...(args.returnJson ? { document: serialized } : {}),
    ...(args.returnSvg && svg ? { svg } : {}),
  };
}

export async function handleRenderSvg(args: Record<string, unknown>) {
  if (typeof args.inputJsonPath !== 'string' || !args.inputJsonPath.trim()) {
    throw new Error('`inputJsonPath` is required.');
  }
  const absIn = resolve(args.inputJsonPath);
  const raw = JSON.parse(await readFile(absIn, 'utf8')) as Record<string, unknown>;
  const theme = parseTheme(args.theme);
  const includeTitle = args.includeTitle !== false;
  const width = typeof args.width === 'number' && args.width >= 760 ? args.width : undefined;

  let kind: 'timing' | 'bitfield';
  let svg: string;

  if (raw && typeof raw === 'object' && !Array.isArray(raw) && raw.kind === 'bitfield') {
    const bf = normalizeBitfieldDocument(raw);
    if (!bf) throw new Error('Invalid bitfield JSON.');
    kind = 'bitfield';
    svg = buildBitfieldExportSvg(bf, { theme, includeTitle, width });
  } else {
    const timing = normalizeDocument(raw);
    if (!timing) throw new Error('Invalid timing diagram JSON.');
    kind = 'timing';
    svg = buildExportSvg(timing, {
      theme,
      includeTitle,
      includeCursors: args.includeCursors !== false,
      includeGrid: args.includeGrid !== false,
      viewStart: typeof args.viewStart === 'number' ? args.viewStart : undefined,
      viewEnd: typeof args.viewEnd === 'number' ? args.viewEnd : undefined,
      width,
    });
  }

  const writtenFiles: Record<string, string> = {};
  if (typeof args.outputSvgPath === 'string' && args.outputSvgPath.trim()) {
    writtenFiles.svg = await writeTextFile(args.outputSvgPath, svg);
  }

  return {
    kind,
    inputJsonPath: absIn,
    svgBytes: Buffer.byteLength(svg, 'utf8'),
    writtenFiles,
    ...(args.returnSvg ? { svg } : {}),
  };
}

export async function handleListTemplates(args: Record<string, unknown>) {
  const all = [
    ...TEMPLATE_PRESETS.map((t) => ({ id: t.id, kind: 'timing' as const, name: t.name, subtitle: t.subtitle })),
    ...BITFIELD_TEMPLATES.map((t) => ({ id: t.id, kind: 'bitfield' as const, name: t.name, subtitle: t.subtitle })),
  ];

  if (typeof args.templateId !== 'string' || !args.templateId.trim()) {
    return { templates: all };
  }

  const tid = args.templateId.trim();
  const timingPreset = TEMPLATE_PRESETS.find((t) => t.id === tid);
  const bitfieldPreset = BITFIELD_TEMPLATES.find((t) => t.id === tid);
  if (!timingPreset && !bitfieldPreset) {
    throw new Error(`Unknown templateId "${tid}". Available: ${all.map((t) => t.id).join(', ')}`);
  }

  const writtenFiles: Record<string, string> = {};
  if (timingPreset) {
    const doc = timingPreset.document();
    const serialized = {
      ...doc,
      ...serializeCursorState({ cursors: doc.cursors, cursorPair: doc.cursorPair }),
    };
    if (typeof args.outputJsonPath === 'string' && args.outputJsonPath.trim()) {
      writtenFiles.json = await writeTextFile(args.outputJsonPath, `${JSON.stringify(serialized, null, 2)}\n`);
    }
    if (typeof args.outputSvgPath === 'string' && args.outputSvgPath.trim()) {
      const svg = buildExportSvg(doc, {
        theme: parseTheme(args.theme),
        includeTitle: true,
        includeCursors: true,
        includeGrid: true,
      });
      writtenFiles.svg = await writeTextFile(args.outputSvgPath, svg);
    }
    return { instantiated: { id: tid, kind: 'timing', title: doc.title }, writtenFiles };
  }

  const bfDoc: BitfieldDocument = bitfieldPreset!.document();
  if (typeof args.outputJsonPath === 'string' && args.outputJsonPath.trim()) {
    writtenFiles.json = await writeTextFile(
      args.outputJsonPath,
      `${JSON.stringify({ kind: 'bitfield', ...bfDoc }, null, 2)}\n`,
    );
  }
  if (typeof args.outputSvgPath === 'string' && args.outputSvgPath.trim()) {
    const svg = buildBitfieldExportSvg(bfDoc, {
      theme: parseTheme(args.theme),
      includeTitle: true,
    });
    writtenFiles.svg = await writeTextFile(args.outputSvgPath, svg);
  }
  return { instantiated: { id: tid, kind: 'bitfield', title: bfDoc.title }, writtenFiles };
}

export async function handleValidateJson(args: Record<string, unknown>) {
  let raw: unknown;
  if (typeof args.inputJsonPath === 'string' && args.inputJsonPath.trim()) {
    raw = JSON.parse(await readFile(resolve(args.inputJsonPath), 'utf8'));
  } else if (typeof args.jsonText === 'string' && args.jsonText.trim()) {
    raw = JSON.parse(args.jsonText);
  } else {
    throw new Error('Provide either `inputJsonPath` or `jsonText`.');
  }

  if (raw && typeof raw === 'object' && !Array.isArray(raw) && (raw as Record<string, unknown>).kind === 'bitfield') {
    const doc = normalizeBitfieldDocument(raw);
    if (!doc) return { valid: false, kind: 'bitfield', error: 'Invalid bitfield schema.' };
    const layout = computeBitfieldLayout(doc);
    return {
      valid: !layout.overflow,
      kind: 'bitfield',
      title: doc.title,
      totalBits: doc.totalBits,
      usedBits: layout.usedBits,
      overflow: layout.overflow,
      fields: layout.cells.map((c) => ({
        name: c.field.name || (c.field.reserved ? 'Reserved' : ''),
        range: c.msb === c.lsb ? `[${c.msb}]` : `[${c.msb}:${c.lsb}]`,
      })),
    };
  }

  const doc = normalizeDocument(raw);
  if (!doc) return { valid: false, kind: 'timing', error: 'Invalid timing diagram schema.' };
  return {
    valid: true,
    kind: 'timing',
    title: doc.title,
    duration: doc.duration,
    unit: doc.unit,
    signalCount: doc.signals.length,
    annotationCount: doc.annotations.length,
    gapCount: doc.gaps?.length ?? 0,
    cursorCount: doc.cursors.length,
  };
}
