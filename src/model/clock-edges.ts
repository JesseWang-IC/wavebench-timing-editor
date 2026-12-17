import type { ClockArrowDirection, ClockArrows, ClockEdge } from './types.ts';

export type ClockArrowTool = 'move' | ClockArrowDirection | 'erase';

type ClockTiming = { delay: number; period: number; high: number };

const MAX_CLOCK_CYCLES = 2000;

function isClockEdgeKey(key: string): boolean {
  if (!/^[rf](0|[1-9]\d{0,3})$/.test(key)) return false;
  return Number(key.slice(1)) < MAX_CLOCK_CYCLES;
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

export function buildClockEdges(signal: ClockTiming, duration: number): ClockEdge[] {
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

  transitions.sort((a, b) => a.time - b.time);
  let level: 0 | 1 = 0;
  return transitions.filter((edge) => {
    if (edge.level === level) return false;
    level = edge.level;
    return true;
  });
}

export function buildClockArrowPath(direction: ClockArrowDirection): string {
  return direction === 'up'
    ? 'M -3.2 11.5 L 0 2.5 L 3.2 11.5 C 1 10.4 -1 10.4 -3.2 11.5 Z'
    : 'M -3.2 8.5 L 0 17.5 L 3.2 8.5 C 1 9.6 -1 9.6 -3.2 8.5 Z';
}
