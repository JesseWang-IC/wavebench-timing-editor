import { normalizeAnnotations } from './annotations.ts';
import { clampClockHigh, normalizeClockArrows, normalizeClockLevels } from './clock-edges.ts';
import {
  DATA_CELL_COLORS,
  normalizeCellColors,
  normalizeCellGroups,
  normalizeCellKinds,
  normalizeCellLabels,
  normalizeHexColor,
} from './data-cells.ts';
import { CLOCK_COLOR, BIT_DEFAULT_COLOR } from './defaults.ts';
import { normalizeBitTransitions } from './logic-signal.ts';
import { normalizeCursorState, serializeCursorState } from './timing-cursors.ts';
import {
  TIME_UNITS,
  type DiagramDocument,
  type Signal,
  type TimeBreak,
  type TimeUnit,
  type WaveSnapshot,
} from './types.ts';

const VALID_UNITS = new Set<string>(TIME_UNITS.map((u) => u.value));
const VALID_HEX = /^#[0-9a-f]{6}$/i;

function normalizeExactHexColor(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return VALID_HEX.test(trimmed) ? trimmed.toLowerCase() : undefined;
}

export function normalizeUnit(value: unknown): TimeUnit {
  if (typeof value === 'string' && VALID_UNITS.has(value)) return value as TimeUnit;
  return 'ns';
}

export function normalizeSignals(value: unknown, duration: number): Signal[] {
  if (!Array.isArray(value)) return [];
  const seenIds = new Set<string>();

  return value.flatMap((item, index) => {
    if (!item || typeof item !== 'object') return [];
    const candidate = item as Partial<Signal>;
    if (typeof candidate.name !== 'string') return [];

    const kind: Signal['kind'] =
      candidate.kind === 'clock' || candidate.kind === 'data' || candidate.kind === 'bit'
        ? candidate.kind
        : /clk|clock|fclk|sclk/i.test(candidate.name)
          ? 'clock'
          : 'data';

    const period =
      typeof candidate.period === 'number' && Number.isFinite(candidate.period) && candidate.period > 0
        ? candidate.period
        : kind === 'bit'
          ? 4
          : null;

    if (period === null) return [];

    const rawHigh =
      typeof candidate.high === 'number' && Number.isFinite(candidate.high) && candidate.high > 0
        ? candidate.high
        : period / 2;
    const high = kind === 'clock' ? clampClockHigh(rawHigh, period) : rawHigh;

    const delay =
      typeof candidate.delay === 'number' && Number.isFinite(candidate.delay) && candidate.delay >= 0
        ? candidate.delay
        : kind === 'bit'
          ? 0
          : null;

    if (delay === null) return [];

    let id = typeof candidate.id === 'string' && candidate.id.trim() ? candidate.id : `sig-${Date.now()}-${index}`;
    while (seenIds.has(id)) id = `${id}-${index}`;
    seenIds.add(id);

    const color =
      kind === 'clock'
        ? CLOCK_COLOR
        : normalizeHexColor(candidate.color)
          ?? (kind === 'bit' ? BIT_DEFAULT_COLOR : DATA_CELL_COLORS[index % DATA_CELL_COLORS.length].value);

    const nameColor = normalizeExactHexColor(candidate.nameColor);
    const nameBold = typeof candidate.nameBold === 'boolean' ? candidate.nameBold : undefined;
    const nameItalic = typeof candidate.nameItalic === 'boolean' ? candidate.nameItalic : undefined;

    // Note: No longer forces a locked Dout row; users own every row!
    const signal: Signal = {
      id,
      name: candidate.name,
      kind,
      period,
      high,
      delay,
      color,
      ...(nameColor ? { nameColor } : {}),
      ...(nameBold !== undefined ? { nameBold } : {}),
      ...(nameItalic !== undefined ? { nameItalic } : {}),
      hidden: candidate.hidden === true ? true : undefined,
      locked: candidate.locked === true ? true : undefined,
    };

    if (kind === 'clock') {
      signal.clockArrows = normalizeClockArrows(candidate.clockArrows);
      signal.clockLevels = normalizeClockLevels(candidate.clockLevels);
    } else if (kind === 'data') {
      if (Array.isArray(candidate.labels)) {
        signal.labels = candidate.labels.map((label) => (typeof label === 'string' ? label : ''));
      }
      signal.cellLabels = normalizeCellLabels(candidate.cellLabels);
      signal.cellColors = normalizeCellColors(candidate.cellColors);
      signal.cellKinds = normalizeCellKinds(candidate.cellKinds);
      signal.cellGroups = normalizeCellGroups(candidate.cellGroups);
    } else {
      signal.transitions = normalizeBitTransitions(candidate.transitions, duration);
      signal.bitEdgeStyle = candidate.bitEdgeStyle === 'vertical' ? 'vertical' : 'slanted';
    }

    return [signal];
  });
}

export function normalizeGaps(value: unknown, duration: number): TimeBreak[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const range = Number.isFinite(duration) && duration > 0 ? duration : 32;
  return value.flatMap((item, idx) => {
    if (!item || typeof item !== 'object') return [];
    const rec = item as Partial<TimeBreak>;
    if (typeof rec.time !== 'number' || !Number.isFinite(rec.time)) return [];
    let id = typeof rec.id === 'string' && rec.id.trim() ? rec.id : `gap-${idx}`;
    while (seen.has(id)) id = `${id}-${idx}`;
    seen.add(id);
    const time = Number(Math.min(range, Math.max(0, rec.time)).toFixed(9));
    return [{ id, time, ...(typeof rec.label === 'string' && rec.label.trim() ? { label: rec.label } : {}) }];
  });
}

export function normalizeDocument(value: unknown): DiagramDocument | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<DiagramDocument & { name?: string }>;
  const duration =
    typeof candidate.duration === 'number' && Number.isFinite(candidate.duration) && candidate.duration > 0
      ? Math.min(1_000_000_000, Math.max(0.0001, candidate.duration))
      : null;
  if (duration === null) return null;

  const snap =
    typeof candidate.snap === 'number' && Number.isFinite(candidate.snap) && candidate.snap > 0
      ? Math.min(duration, Math.max(0.0001, candidate.snap))
      : Math.min(duration, 0.5);

  const signals = normalizeSignals(candidate.signals, duration);
  if (!signals.length) return null;

  const cursorState = normalizeCursorState(candidate, duration);
  const annotations = normalizeAnnotations(candidate.annotations, signals, duration);
  const gaps = normalizeGaps(candidate.gaps, duration);
  const title =
    typeof candidate.title === 'string' && candidate.title.trim()
      ? candidate.title.trim()
      : typeof candidate.name === 'string' && candidate.name.trim()
        ? candidate.name.trim()
        : 'Timing Diagram';

  const signalNameColor = normalizeExactHexColor(candidate.signalNameColor);
  const signalNameBold = candidate.signalNameBold === true ? true : undefined;
  const signalNameItalic = candidate.signalNameItalic === true ? true : undefined;

  return {
    title,
    signals,
    duration,
    snap,
    unit: normalizeUnit(candidate.unit),
    cursors: cursorState.cursors,
    cursorPair: cursorState.cursorPair,
    annotations,
    gaps,
    ...(signalNameColor ? { signalNameColor } : {}),
    ...(signalNameBold ? { signalNameBold } : {}),
    ...(signalNameItalic ? { signalNameItalic } : {}),
  };
}

export function normalizeSnapshot(value: unknown): WaveSnapshot | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<WaveSnapshot>;
  const doc = normalizeDocument(candidate);
  if (!doc) return null;

  return {
    ...doc,
    id: typeof candidate.id === 'string' && candidate.id.trim() ? candidate.id : `snapshot-${Date.now()}`,
    name:
      typeof candidate.name === 'string' && candidate.name.trim()
        ? candidate.name.trim()
        : doc.title || '导入的波形',
    createdAt:
      typeof candidate.createdAt === 'string' && !Number.isNaN(Date.parse(candidate.createdAt))
        ? candidate.createdAt
        : new Date().toISOString(),
  };
}

export function serializeSnapshot(snapshot: WaveSnapshot): Record<string, unknown> {
  return {
    ...snapshot,
    ...serializeCursorState({ cursors: snapshot.cursors, cursorPair: snapshot.cursorPair }),
  };
}

export function cloneDocument(doc: DiagramDocument): DiagramDocument {
  return structuredClone(doc);
}

export function safeStorageGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeStorageSet(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
