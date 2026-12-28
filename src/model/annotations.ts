import { buildClockEdges, isSuppressedClockEdge } from './clock-edges.ts';
import { buildDataBoundaries } from './data-cells.ts';
import { buildBitSegments } from './logic-signal.ts';
import { formatTime } from './timing-cursors.ts';
import { unitLabel, type Signal, type TimeUnit, type TimingAnnotation } from './types.ts';

const VALID_HEX = /^#[0-9a-f]{6}$/i;

// Mark endpoints that were intentionally placed on an already-suppressed clock edge
// so manually added annotations stay visible instead of vanishing immediately.
export function markFreeAnnotationEndpoints<T extends Pick<TimingAnnotation, 'fromSignalId' | 'fromTime' | 'toSignalId' | 'toTime' | 'freeFrom' | 'freeTo'>>(
  ann: T,
  signals: Signal[],
  duration: number,
): T {
  const fromSignal = signals.find((s) => s.id === ann.fromSignalId);
  const toSignal = signals.find((s) => s.id === ann.toSignalId);
  const freeFrom = ann.freeFrom || Boolean(fromSignal?.kind === 'clock' && isSuppressedClockEdge(fromSignal, duration, ann.fromTime));
  const freeTo = ann.freeTo || Boolean(toSignal?.kind === 'clock' && isSuppressedClockEdge(toSignal, duration, ann.toTime));
  return {
    ...ann,
    ...(freeFrom ? { freeFrom: true } : { freeFrom: undefined }),
    ...(freeTo ? { freeTo: true } : { freeTo: undefined }),
  };
}

// Hiding (not deleting) a previously-existing clock edge also hides annotations
// originally attached to it. Free timestamps and newly added annotations remain visible.
export function visibleAnnotations(annotations: TimingAnnotation[], signals: Signal[], duration: number) {
  if (!annotations.length) return annotations;
  const clockById = new Map<string, Signal>();
  for (const signal of signals) {
    if (signal.kind === 'clock' && signal.clockLevels) {
      clockById.set(signal.id, signal);
    }
  }
  if (!clockById.size) return annotations;
  return annotations.filter((a) => {
    const fromClk = !a.freeFrom ? clockById.get(a.fromSignalId) : undefined;
    if (fromClk && isSuppressedClockEdge(fromClk, duration, a.fromTime)) return false;
    const toClk = !a.freeTo ? clockById.get(a.toSignalId) : undefined;
    if (toClk && isSuppressedClockEdge(toClk, duration, a.toTime)) return false;
    return true;
  });
}

export const ANNOTATION_COLORS = [
  { name: '蓝', value: '#0f62fe' },
  { name: '红', value: '#cc3b3b' },
  { name: '绿', value: '#2a8f4c' },
  { name: '橙', value: '#c96a12' },
  { name: '紫', value: '#7442b8' },
  { name: '灰', value: '#374151' },
] as const;

export function normalizeAnnotations(
  value: unknown,
  signals: Signal[],
  duration: number,
): TimingAnnotation[] {
  if (!Array.isArray(value)) return [];
  const validSignalIds = new Set(signals.map((s) => s.id));
  const seenIds = new Set<string>();
  const range = Number.isFinite(duration) && duration > 0 ? duration : 32;

  return value.flatMap((item, index) => {
    if (!item || typeof item !== 'object') return [];
    const rec = item as Partial<TimingAnnotation>;
    if (rec.kind !== 'dimension' && rec.kind !== 'causal') return [];
    if (typeof rec.fromSignalId !== 'string' || !validSignalIds.has(rec.fromSignalId)) return [];
    if (typeof rec.toSignalId !== 'string' || !validSignalIds.has(rec.toSignalId)) return [];
    if (typeof rec.fromTime !== 'number' || !Number.isFinite(rec.fromTime)) return [];
    if (typeof rec.toTime !== 'number' || !Number.isFinite(rec.toTime)) return [];

    let id = typeof rec.id === 'string' && rec.id.trim() ? rec.id : `ann-${index}`;
    while (seenIds.has(id)) id = `${id}-${index}`;
    seenIds.add(id);

    const color =
      typeof rec.color === 'string' && VALID_HEX.test(rec.color)
        ? rec.color.toLowerCase()
        : ANNOTATION_COLORS[0].value;

    const offset = typeof rec.offset === 'number' && Number.isFinite(rec.offset)
      ? Math.max(-120, Math.min(120, rec.offset))
      : 0;

    return [
      {
        id,
        kind: rec.kind,
        fromSignalId: rec.fromSignalId,
        fromTime: Math.min(range, Math.max(0, Number(rec.fromTime.toFixed(9)))),
        toSignalId: rec.toSignalId,
        toTime: Math.min(range, Math.max(0, Number(rec.toTime.toFixed(9)))),
        label: typeof rec.label === 'string' ? rec.label : '',
        showDelta: rec.showDelta !== false,
        color,
        offset,
        ...(rec.freeFrom === true ? { freeFrom: true } : {}),
        ...(rec.freeTo === true ? { freeTo: true } : {}),
      } satisfies TimingAnnotation,
    ];
  });
}

export function formatAnnotationText(ann: TimingAnnotation, unit: TimeUnit): string {
  const delta = Math.abs(ann.toTime - ann.fromTime);
  const deltaText = `${formatTime(delta)} ${unitLabel(unit)}`;
  const trimmed = ann.label.trim();
  if (ann.kind === 'causal') {
    if (!trimmed && ann.showDelta) return deltaText;
    if (trimmed && ann.showDelta && delta > 1e-9) return `${trimmed} (${deltaText})`;
    return trimmed;
  }
  if (!trimmed) return deltaText;
  return ann.showDelta ? `${trimmed} = ${deltaText}` : trimmed;
}

/**
 * Collects all notable transition/edge times on a signal so the Annotation tool
 * can magnetically snap to exact waveform edges!
 */
export function getSignalEdgeTimes(
  signal: Signal,
  duration: number,
  windowStart = 0,
  windowEnd = duration,
): number[] {
  if (signal.kind === 'clock') {
    return buildClockEdges(signal, duration, windowStart, windowEnd)
      .filter((e) => e.key !== 'seed')
      .map((e) => e.time);
  }
  if (signal.kind === 'bit') {
    return buildBitSegments(signal.transitions, duration)
      .slice(1)
      .map((seg) => seg.start);
  }
  const boundaries = buildDataBoundaries(signal, duration);
  return boundaries.slice(1, -1);
}

export function snapToNearestEdgeOrGrid(
  signal: Signal,
  rawTime: number,
  duration: number,
  snap: number,
  edgeTolerance: number,
): number {
  const windowPad = Math.max(edgeTolerance * 4, signal.period * 2, 1);
  const edges = getSignalEdgeTimes(
    signal,
    duration,
    Math.max(0, rawTime - windowPad),
    Math.min(duration, rawTime + windowPad),
  );
  let bestEdge: number | null = null;
  let bestDist = edgeTolerance;
  for (const t of edges) {
    const dist = Math.abs(t - rawTime);
    if (dist <= bestDist) {
      bestDist = dist;
      bestEdge = t;
    }
  }
  if (bestEdge !== null) return bestEdge;
  const snapped = snap > 0 ? Math.round(rawTime / snap) * snap : rawTime;
  return Number(Math.min(duration, Math.max(0, snapped)).toFixed(9));
}

export function buildCausalArcPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  bowOffset = 0,
): { path: string; labelX: number; labelY: number; angleDeg: number } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy) || 1;
  const sign = dy >= 0 ? 1 : -1;
  const curveDepth = Math.min(44, Math.max(16, dist * 0.22)) + bowOffset;
  // Control point bowed horizontally/vertically for clear IC timing causal arc
  const cx = (x1 + x2) / 2 + (Math.abs(dx) < 18 ? 24 * sign : dx * 0.12);
  const cy = (y1 + y2) / 2 - curveDepth * 0.65;
  const path = `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`;
  // Midpoint of quadratic bezier at t=0.5
  const labelX = 0.25 * x1 + 0.5 * cx + 0.25 * x2;
  const labelY = 0.25 * y1 + 0.5 * cy + 0.25 * y2;
  // Tangent at t=1 is (x2 - cx, y2 - cy)
  const angleDeg = (Math.atan2(y2 - cy, x2 - cx) * 180) / Math.PI;
  return { path, labelX, labelY, angleDeg };
}
