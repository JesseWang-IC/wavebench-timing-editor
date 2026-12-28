import type { ClockArrowDirection, ClockArrows, ClockEdge, ClockLevels } from './types.ts';

export type ClockArrowTool = 'move' | ClockArrowDirection | 'erase';

type ClockTiming = { delay: number; period: number; high: number; clockLevels?: ClockLevels };

const MAX_CLOCK_CYCLES = 2000;

function isSlotKey(key: string): boolean {
  if (!/^[rf](0|[1-9]\d{0,3})$/.test(key)) return false;
  return Number(key.slice(1)) < MAX_CLOCK_CYCLES;
}

function isClockEdgeKey(key: string): boolean {
  return key === 'pre' || isSlotKey(key.startsWith('!') ? key.slice(1) : key);
}

export function normalizeClockLevels(value: unknown): ClockLevels | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const levels: ClockLevels = {};
  for (const [key, level] of Object.entries(value)) {
    if ((key === 'pre' || isSlotKey(key)) && (level === 0 || level === 1)
      && level !== (key.startsWith('r') ? 1 : 0)) levels[key] = level;
  }
  return Object.keys(levels).length ? levels : undefined;
}

export function normalizeClockArrows(value: unknown): ClockArrows | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const entries = Object.entries(value).filter(
    (entry): entry is [string, ClockArrowDirection] =>
      isClockEdgeKey(entry[0]) && (entry[1] === 'up' || entry[1] === 'down'),
  );
  return entries.length ? Object.fromEntries(entries) : undefined;
}

export function setClockArrow(
  arrows: ClockArrows | undefined,
  key: string,
  direction: ClockArrowDirection | 'erase',
): ClockArrows | undefined {
  if (!isClockEdgeKey(key)) return arrows;
  const next: ClockArrows = { ...arrows };
  if (direction === 'erase') delete next[key];
  else next[key] = direction;
  return Object.keys(next).length ? next : undefined;
}

export function clampClockHigh(high: number, period: number): number {
  if (!Number.isFinite(period) || period <= 0) return 1;
  const minHigh = Math.min(period * 0.05, 0.0001);
  const maxHigh = period * 0.9999;
  const safeHigh = Number.isFinite(high) && high > 0 ? high : period / 2;
  return Math.min(maxHigh, Math.max(minHigh, safeHigh));
}

function periodicEdges(signal: ClockTiming, duration: number): ClockEdge[] {
  if (
    ![signal.delay, signal.period, signal.high, duration].every(Number.isFinite)
    || signal.period <= 0
    || signal.high <= 0
    || signal.delay < 0
    || duration <= 0
  ) {
    return [];
  }

  // Prevent zero-width spikes when high >= period.
  const effectiveHigh = Math.min(signal.high, signal.period * 0.999999);
  const transitions: ClockEdge[] = [];

  for (
    let rise = signal.delay, cycle = 0;
    rise <= duration + 1e-9 && cycle < MAX_CLOCK_CYCLES;
    rise += signal.period, cycle += 1
  ) {
    const rTime = Math.min(duration, Number(rise.toFixed(9)));
    transitions.push({ key: `r${cycle}`, cycle, time: rTime, level: 1 });
    const fall = rise + effectiveHigh;
    if (fall <= duration + 1e-9 && effectiveHigh < signal.period - 1e-9) {
      const fTime = Math.min(duration, Number(fall.toFixed(9)));
      if (fTime > rTime + 1e-9) {
        transitions.push({ key: `f${cycle}`, cycle, time: fTime, level: 0 });
      }
    }
  }

  return transitions;
}

export function buildClockEdges(signal: ClockTiming, duration: number): ClockEdge[] {
  const transitions = periodicEdges(signal, duration);
  const overrides = signal.clockLevels;
  if (overrides) {
    if (signal.delay > 0 && overrides.pre === 1 && duration > 0) {
      transitions.unshift({ key: 'pre', time: 0, cycle: -1, level: 1 });
    }
    for (const edge of transitions) {
      const override = overrides[edge.key];
      if (override !== undefined && override !== edge.level) {
        edge.level = override;
        // Don't transfer an arrow from a hidden rise to a new fall (or vice versa).
        edge.key = '!' + edge.key;
      }
    }
  }
  let level: 0 | 1 = 0;
  return transitions.filter((edge) => {
    if (edge.level === level) return false;
    level = edge.level;
    return true;
  });
}

export type ClockRange = { start: number; end: number };
type ClockSlot = ClockRange & { key: string; original: 0 | 1; level: 0 | 1 };
export type ClockRun = ClockRange & { level: 0 | 1; modified: boolean };
export type ClockEdit = 'left' | 'right' | 'split' | 'high' | 'low' | 'restore' | 'reset';

// Slot identity follows the cycle, not its absolute time. Retiming a clock
// therefore preserves the edit pattern, including asymmetric duty cycles.
function clockSlots(signal: ClockTiming, duration: number): ClockSlot[] {
  const edges = periodicEdges(signal, duration);
  if (signal.delay > 0) edges.unshift({ key: 'pre', time: 0, cycle: -1, level: 0 });
  const slots: ClockSlot[] = [];
  for (const [i, edge] of edges.entries()) {
    const end = edges[i + 1]?.time ?? duration;
    if (end <= edge.time) continue;
    slots.push({ key: edge.key, start: edge.time, end, original: edge.level,
      level: signal.clockLevels?.[edge.key] ?? edge.level });
  }
  return slots;
}

export function clockRuns(signal: ClockTiming, duration: number): ClockRun[] {
  const runs: ClockRun[] = [];
  for (const slot of clockSlots(signal, duration)) {
    const prev = runs[runs.length - 1];
    if (prev && prev.level === slot.level) {
      prev.end = slot.end;
      prev.modified ||= slot.original !== slot.level;
    } else {
      runs.push({ start: slot.start, end: slot.end, level: slot.level, modified: slot.original !== slot.level });
    }
  }
  return runs;
}

export function clockRangeBetween(signal: ClockTiming, duration: number, a: number, b: number): ClockRange | null {
  const min = Math.min(a, b);
  const max = Math.max(a, b);
  const slots = clockSlots(signal, duration);
  const start = slots.find((s) => s.end > min + 1e-9)?.start;
  const end = slots.reverse().find((s) => s.start < max - 1e-9)?.end;
  return start !== undefined && end !== undefined && end > start ? { start, end } : null;
}

export function editClock(signal: ClockTiming, duration: number, edit: ClockEdit, at: number, until = at): ClockLevels | undefined {
  if (edit === 'reset') return undefined;
  let start = Math.min(at, until);
  let end = Math.max(at, until);
  let value: 0 | 1 | undefined = edit === 'high' ? 1 : edit === 'low' ? 0 : undefined;
  if (edit === 'left' || edit === 'right' || edit === 'split') {
    const runs = clockRuns(signal, duration);
    const index = runs.findIndex((run) => run.start <= at && at < run.end);
    const run = runs[index];
    if (!run) return signal.clockLevels;
    const other = runs[index + (edit === 'left' ? -2 : edit === 'right' ? 2 : 0)];
    if (!other) return signal.clockLevels;
    start = Math.min(run.start, other.start);
    end = Math.max(run.end, other.end);
    if (edit !== 'split') value = run.level;
  }
  const next = { ...signal.clockLevels };
  for (const slot of clockSlots(signal, duration)) {
    if (slot.end <= start + 1e-9 || slot.start >= end - 1e-9) continue;
    if (value === undefined || value === slot.original) delete next[slot.key];
    else next[slot.key] = value;
  }
  return normalizeClockLevels(next);
}

export function buildClockArrowPath(direction: ClockArrowDirection): string {
  return direction === 'up'
    ? 'M -3.2 11.5 L 0 2.5 L 3.2 11.5 C 1 10.4 -1 10.4 -3.2 11.5 Z'
    : 'M -3.2 8.5 L 0 17.5 L 3.2 8.5 C 1 9.6 -1 9.6 -3.2 8.5 Z';
}
