export type ClockArrowDirection = 'up' | 'down';
export type ClockArrowTool = 'move' | ClockArrowDirection | 'erase';
export type ClockArrows = Record<string, ClockArrowDirection>;

export type ClockEdge = {
  key: string;
  cycle: number;
  time: number;
  level: 0 | 1;
};

type ClockTiming = { delay: number; period: number; high: number };

// Keep the existing clock renderer's limit, including for very small periods.
const MAX_CLOCK_CYCLES = 2000;

function isClockEdgeKey(key: string) {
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
  const next = { ...arrows };
  if (direction === 'erase') delete next[key];
  else next[key] = direction;
  return Object.keys(next).length ? next : undefined;
}

export function buildClockEdges(signal: ClockTiming, duration: number): ClockEdge[] {
  if (
    ![signal.delay, signal.period, signal.high, duration].every(Number.isFinite)
    || signal.period <= 0 || signal.high <= 0 || signal.delay < 0 || duration <= 0
  ) return [];

  const transitions: ClockEdge[] = [];
  for (
    let rise = signal.delay, cycle = 0;
    rise <= duration && cycle < MAX_CLOCK_CYCLES;
    rise += signal.period, cycle += 1
  ) {
    // Identify the cycle and polarity, not its time or row, so annotations
    // follow delay, duty-cycle, period and row-order changes.
    transitions.push({ key: `r${cycle}`, cycle, time: rise, level: 1 });
    const fall = rise + signal.high;
    if (fall <= duration) transitions.push({ key: `f${cycle}`, cycle, time: fall, level: 0 });
  }
  transitions.sort((a, b) => a.time - b.time);
  let level: 0 | 1 = 0;
  return transitions.filter((edge) => {
    if (edge.level === level) return false;
    level = edge.level;
    return true;
  });
}

export function buildClockArrowPath(direction: ClockArrowDirection) {
  // Compact arrowhead proportions in a 20-unit-high clock row.
  // The existing vertical clock edge is the shaft; only add the black head.
  return direction === 'up'
    ? 'M -3 12 L 0 3 L 3 12 C 1 11 -1 11 -3 12 Z'
    : 'M -3 8 L 0 17 L 3 8 C 1 9 -1 9 -3 8 Z';
}
