import type { BitLevel, BitTransition } from './types.ts';

export const BIT_LEVELS: readonly BitLevel[] = ['0', '1', 'X', 'Z'] as const;

export function isBitLevel(value: unknown): value is BitLevel {
  return value === '0' || value === '1' || value === 'X' || value === 'Z';
}

export function normalizeBitTransitions(value: unknown, duration: number): BitTransition[] {
  const maxTime = Number.isFinite(duration) && duration > 0 ? duration : 32;
  if (!Array.isArray(value) || value.length === 0) {
    return [{ time: 0, level: '0' }];
  }

  const valid: BitTransition[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Partial<BitTransition>;
    if (typeof candidate.time !== 'number' || !Number.isFinite(candidate.time)) continue;
    if (!isBitLevel(candidate.level)) continue;
    const clamped = Number(Math.min(maxTime, Math.max(0, candidate.time)).toFixed(9));
    valid.push({ time: clamped, level: candidate.level });
  }

  if (!valid.length) return [{ time: 0, level: '0' }];

  // Sort by time; if duplicate times exist, the later entry wins.
  valid.sort((a, b) => a.time - b.time);
  const dedupByTime: BitTransition[] = [];
  for (const entry of valid) {
    if (dedupByTime.length && Math.abs(dedupByTime[dedupByTime.length - 1].time - entry.time) < 1e-9) {
      dedupByTime[dedupByTime.length - 1] = entry;
    } else {
      dedupByTime.push(entry);
    }
  }

  if (dedupByTime[0].time > 0) {
    dedupByTime.unshift({ time: 0, level: '0' });
  } else {
    dedupByTime[0].time = 0;
  }

  // Coalesce adjacent segments with identical levels.
  const coalesced: BitTransition[] = [dedupByTime[0]];
  for (let i = 1; i < dedupByTime.length; i += 1) {
    const prev = coalesced[coalesced.length - 1];
    const curr = dedupByTime[i];
    if (curr.time >= maxTime - 1e-9) continue;
    if (curr.level !== prev.level) coalesced.push(curr);
  }
  return coalesced;
}

export type BitSegment = {
  index: number;
  start: number;
  end: number;
  level: BitLevel;
};

export function buildBitSegments(transitions: BitTransition[] | undefined, duration: number): BitSegment[] {
  const safe = normalizeBitTransitions(transitions, duration);
  const result: BitSegment[] = [];
  for (let i = 0; i < safe.length; i += 1) {
    const start = safe[i].time;
    const end = i + 1 < safe.length ? safe[i + 1].time : duration;
    if (end <= start + 1e-9) continue;
    result.push({ index: i, start, end, level: safe[i].level });
  }
  return result;
}

export function setBitSegmentLevel(
  transitions: BitTransition[] | undefined,
  segmentIndex: number,
  level: BitLevel,
  duration: number,
): BitTransition[] {
  const safe = normalizeBitTransitions(transitions, duration);
  if (segmentIndex < 0 || segmentIndex >= safe.length) return safe;
  const next = safe.map((item, idx) => (idx === segmentIndex ? { ...item, level } : { ...item }));
  return normalizeBitTransitions(next, duration);
}

export function toggleBitSegmentLevel(
  transitions: BitTransition[] | undefined,
  segmentIndex: number,
  duration: number,
): BitTransition[] {
  const safe = normalizeBitTransitions(transitions, duration);
  if (segmentIndex < 0 || segmentIndex >= safe.length) return safe;
  const current = safe[segmentIndex].level;
  const nextLevel: BitLevel = current === '0' ? '1' : '0';
  return setBitSegmentLevel(safe, segmentIndex, nextLevel, duration);
}

export function insertBitTransition(
  transitions: BitTransition[] | undefined,
  time: number,
  duration: number,
  level?: BitLevel,
): BitTransition[] {
  const safe = normalizeBitTransitions(transitions, duration);
  const t = Number(Math.min(duration, Math.max(0, time)).toFixed(9));
  if (t <= 1e-9 || t >= duration - 1e-9) return safe;

  // Find containing segment
  let segIndex = 0;
  for (let i = 0; i < safe.length; i += 1) {
    if (safe[i].time <= t + 1e-9) segIndex = i;
  }
  if (Math.abs(safe[segIndex].time - t) < 1e-9) return safe;

  const currentLevel = safe[segIndex].level;
  const newLevel: BitLevel = level ?? (currentLevel === '1' ? '0' : '1');
  if (newLevel === currentLevel) return safe;

  const next = [...safe.slice(0, segIndex + 1), { time: t, level: newLevel }, ...safe.slice(segIndex + 1)];
  return normalizeBitTransitions(next, duration);
}

export function moveBitTransition(
  transitions: BitTransition[] | undefined,
  transitionIndex: number,
  newTime: number,
  duration: number,
): BitTransition[] {
  const safe = normalizeBitTransitions(transitions, duration);
  if (transitionIndex <= 0 || transitionIndex >= safe.length) return safe;
  const prevTime = safe[transitionIndex - 1].time;
  const nextTime = transitionIndex + 1 < safe.length ? safe[transitionIndex + 1].time : duration;
  const clamped = Number(Math.min(nextTime, Math.max(prevTime, newTime)).toFixed(9));

  // If dragged completely onto a neighbor edge, remove this transition and coalesce.
  if (clamped <= prevTime + 1e-9 || clamped >= nextTime - 1e-9) {
    const filtered = safe.filter((_, idx) => idx !== transitionIndex);
    return normalizeBitTransitions(filtered, duration);
  }

  const next = safe.map((item, idx) => (idx === transitionIndex ? { ...item, time: clamped } : { ...item }));
  return normalizeBitTransitions(next, duration);
}

export function deleteBitTransition(
  transitions: BitTransition[] | undefined,
  transitionIndex: number,
  duration: number,
): BitTransition[] {
  const safe = normalizeBitTransitions(transitions, duration);
  if (transitionIndex <= 0 || transitionIndex >= safe.length) return safe;
  return normalizeBitTransitions(safe.filter((_, idx) => idx !== transitionIndex), duration);
}

export function shiftBitTransitions(
  transitions: BitTransition[] | undefined,
  delta: number,
  duration: number,
): BitTransition[] {
  const safe = normalizeBitTransitions(transitions, duration);
  if (!Number.isFinite(delta) || Math.abs(delta) < 1e-9) return safe;
  const shifted = safe.map((entry, idx) =>
    idx === 0
      ? entry
      : { ...entry, time: Number(Math.min(duration, Math.max(0, entry.time + delta)).toFixed(9)) },
  );
  return normalizeBitTransitions(shifted, duration);
}
