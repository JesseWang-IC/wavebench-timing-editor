import type { ClockArrowDirection, ClockArrows, ClockEdge, ClockLevels } from './types.ts';

export type ClockArrowTool = 'move' | ClockArrowDirection | 'erase';

type ClockTiming = { delay: number; period: number; high: number; clockLevels?: ClockLevels };

const MAX_CLOCK_CYCLES = 1_000_000;
const MAX_RENDER_CYCLES = 8000;

function isSlotKey(key: string): boolean {
  if (!/^[rf](0|[1-9]\d{0,5})$/.test(key)) return false;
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

function isValidClock(signal: ClockTiming, duration: number): boolean {
  return (
    [signal.delay, signal.period, signal.high, duration].every(Number.isFinite)
    && signal.period > 0
    && signal.high > 0
    && signal.delay >= 0
    && duration > 0
  );
}

function cycleBoundsForWindow(
  signal: ClockTiming,
  duration: number,
  windowStart: number,
  windowEnd: number,
  maxCycles = MAX_CLOCK_CYCLES,
): { startCycle: number; endCycle: number; effectiveHigh: number } {
  const effectiveHigh = Math.min(signal.high, signal.period * 0.999999);
  const maxByDuration = Math.floor((duration + 1e-9 - signal.delay) / signal.period);
  if (maxByDuration < 0) return { startCycle: 0, endCycle: -1, effectiveHigh };
  const startCycle = Math.max(0, Math.floor((windowStart - signal.delay) / signal.period) - 1);
  let endCycle = Math.min(MAX_CLOCK_CYCLES - 1, maxByDuration, Math.ceil((windowEnd - signal.delay) / signal.period) + 1);
  if (endCycle - startCycle + 1 > maxCycles) {
    endCycle = startCycle + maxCycles - 1;
  }
  return { startCycle, endCycle, effectiveHigh };
}

function periodicEdgesWindow(
  signal: ClockTiming,
  duration: number,
  windowStart: number,
  windowEnd: number,
  maxCycles = MAX_CLOCK_CYCLES,
): { transitions: ClockEdge[]; startCycle: number; effectiveHigh: number } {
  if (!isValidClock(signal, duration)) {
    return { transitions: [], startCycle: 0, effectiveHigh: 0 };
  }
  const { startCycle, endCycle, effectiveHigh } = cycleBoundsForWindow(
    signal,
    duration,
    windowStart,
    windowEnd,
    maxCycles,
  );
  const transitions: ClockEdge[] = [];
  const hasFall = effectiveHigh < signal.period - 1e-9;

  for (let cycle = startCycle; cycle <= endCycle; cycle += 1) {
    const rise = signal.delay + cycle * signal.period;
    if (rise > duration + 1e-9) break;
    const rTime = Math.min(duration, Number(rise.toFixed(9)));
    transitions.push({ key: `r${cycle}`, cycle, time: rTime, level: 1 });
    if (hasFall) {
      const fall = rise + effectiveHigh;
      if (fall <= duration + 1e-9) {
        const fTime = Math.min(duration, Number(fall.toFixed(9)));
        if (fTime > rTime + 1e-9) {
          transitions.push({ key: `f${cycle}`, cycle, time: fTime, level: 0 });
        }
      }
    }
  }

  return { transitions, startCycle, effectiveHigh };
}

export function buildClockEdges(
  signal: ClockTiming,
  duration: number,
  windowStart = 0,
  windowEnd = duration,
): ClockEdge[] {
  const { transitions, startCycle, effectiveHigh } = periodicEdgesWindow(
    signal,
    duration,
    windowStart,
    windowEnd,
    MAX_RENDER_CYCLES,
  );
  const overrides = signal.clockLevels;
  const hasFall = effectiveHigh < signal.period - 1e-9;

  // Determine the exact polarity entering startCycle in O(1) without scanning cycles 0..startCycle-1.
  let entryLevel: 0 | 1 = 0;
  if (startCycle > 0) {
    const prevKey = hasFall ? `f${startCycle - 1}` : `r${startCycle - 1}`;
    const prevDefault: 0 | 1 = hasFall ? 0 : 1;
    entryLevel = overrides?.[prevKey] ?? prevDefault;
  }

  if (overrides) {
    if (startCycle === 0 && signal.delay > 0 && overrides.pre === 1 && duration > 0) {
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

  const result: ClockEdge[] = [];
  let level: 0 | 1 = entryLevel;
  if (startCycle > 0 && entryLevel === 1) {
    // Seed transition strictly before windowStart so buildClockWavePath starts at highY.
    const prevTime = Math.max(
      0,
      Number((signal.delay + (startCycle - 1) * signal.period + (hasFall ? effectiveHigh : 0)).toFixed(9)),
    );
    result.push({ key: 'seed', cycle: startCycle - 1, time: prevTime, level: 1 });
  }
  for (const edge of transitions) {
    if (edge.level === level) continue;
    level = edge.level;
    result.push(edge);
  }
  return result;
}

export function isSuppressedClockEdge(signal: ClockTiming, duration: number, time: number): boolean {
  if (!signal.clockLevels || !isValidClock(signal, duration)) return false;
  const lo = Math.max(0, time - signal.period * 1.5);
  const hi = Math.min(duration, time + signal.period * 1.5);
  const original = buildClockEdges({ ...signal, clockLevels: undefined }, duration, lo, hi);
  const wasOriginal = original.some((e) => e.key !== 'seed' && Math.abs(e.time - time) <= 1e-9);
  if (!wasOriginal) return false;
  const visible = buildClockEdges(signal, duration, lo, hi);
  return !visible.some((e) => e.key !== 'seed' && Math.abs(e.time - time) <= 1e-9);
}

export type ClockRange = { start: number; end: number };
type ClockSlot = ClockRange & { key: string; original: 0 | 1; level: 0 | 1 };
export type ClockRun = ClockRange & { level: 0 | 1; modified: boolean };
export type ClockEdit = 'left' | 'right' | 'split' | 'high' | 'low' | 'restore' | 'reset';

// Slot identity follows the cycle, not its absolute time. Retiming a clock
// therefore preserves the edit pattern, including asymmetric duty cycles.
function clockSlotsInRange(
  signal: ClockTiming,
  duration: number,
  rangeStart: number,
  rangeEnd: number,
): ClockSlot[] {
  if (!isValidClock(signal, duration)) return [];
  const { transitions, startCycle } = periodicEdgesWindow(signal, duration, rangeStart, rangeEnd, MAX_CLOCK_CYCLES);
  const edges = transitions.slice();
  if (startCycle === 0 && signal.delay > 0) {
    edges.unshift({ key: 'pre', time: 0, cycle: -1, level: 0 });
  }
  const lastEdge = edges[edges.length - 1];
  const nextCycleRise = lastEdge
    ? Math.min(duration, Number((signal.delay + (lastEdge.cycle + 1) * signal.period).toFixed(9)))
    : duration;

  const slots: ClockSlot[] = [];
  for (let i = 0; i < edges.length; i += 1) {
    const edge = edges[i];
    const end = edges[i + 1]?.time ?? Math.min(duration, Math.max(edge.time, nextCycleRise));
    if (end <= edge.time) continue;
    slots.push({
      key: edge.key,
      start: edge.time,
      end,
      original: edge.level,
      level: signal.clockLevels?.[edge.key] ?? edge.level,
    });
  }
  return slots;
}

function runsFromSlots(slots: ClockSlot[]): ClockRun[] {
  const runs: ClockRun[] = [];
  for (const slot of slots) {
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

export function clockRuns(signal: ClockTiming, duration: number, focusTime?: number): ClockRun[] {
  if (!isValidClock(signal, duration)) return [];
  if (focusTime === undefined) {
    return runsFromSlots(clockSlotsInRange(signal, duration, 0, duration));
  }

  // Expand outward around focusTime until both ends cover any merged run plus >= 3 neighbor cycles.
  let pad = signal.period * 4;
  while (true) {
    const lo = Math.max(0, focusTime - pad);
    const hi = Math.min(duration, focusTime + pad);
    const runs = runsFromSlots(clockSlotsInRange(signal, duration, lo, hi));
    const idx = runs.findIndex((r) => r.start <= focusTime && focusTime < r.end);
    const needLeft = lo > 0 && idx < 3;
    const needRight = hi < duration && (idx < 0 || idx + 3 >= runs.length);
    if ((!needLeft && !needRight) || (lo === 0 && hi === duration)) {
      return runs;
    }
    pad *= 2;
  }
}

export function clockRangeBetween(signal: ClockTiming, duration: number, a: number, b: number): ClockRange | null {
  const min = Math.min(a, b);
  const max = Math.max(a, b);
  const slots = clockSlotsInRange(signal, duration, min, max);
  const start = slots.find((s) => s.end > min + 1e-9)?.start;
  let end: number | undefined;
  for (let i = slots.length - 1; i >= 0; i -= 1) {
    if (slots[i].start < max - 1e-9) {
      end = slots[i].end;
      break;
    }
  }
  return start !== undefined && end !== undefined && end > start ? { start, end } : null;
}

export function editClock(signal: ClockTiming, duration: number, edit: ClockEdit, at: number, until = at): ClockLevels | undefined {
  if (edit === 'reset') return undefined;
  let start = Math.min(at, until);
  let end = Math.max(at, until);
  let value: 0 | 1 | undefined = edit === 'high' ? 1 : edit === 'low' ? 0 : undefined;
  if (edit === 'left' || edit === 'right' || edit === 'split') {
    const runs = clockRuns(signal, duration, at);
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
  for (const slot of clockSlotsInRange(signal, duration, start, end)) {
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
