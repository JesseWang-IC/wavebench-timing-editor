export type TimeRange = [number, number];
export type ViewAction = 'zoom' | 'wheel' | 'pan';

export function timeWindow(duration: number, a: number, b: number): TimeRange {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return [0, duration];
  // Independent of the editing snap. Keep the finest ticks above 1e-9 and
  // remote SVG coordinates bounded, even after many consecutive zooms.
  const width = Math.min(duration, Math.max(1e-6, duration / 1e7, Math.abs(b - a)));
  const left = Math.min(duration - width, Math.max(0, (a + b - width) / 2));
  return [Number(left.toFixed(9)), Number((left + width).toFixed(9))];
}

export function zoomAt(duration: number, [start, end]: TimeRange, pivot: number, factor: number): TimeRange {
  const t = Math.max(start, Math.min(end, pivot));
  const [, nextSpan] = timeWindow(duration, 0, (end - start) * factor);
  const x = t - (t - start) / (end - start) * nextSpan;
  return timeWindow(duration, x, x + nextSpan);
}

export function viewLabel(value: number, span: number): string {
  const digits = Math.min(9, Math.max(3, 3 - Math.floor(Math.log10(span))));
  return String(Number(value.toFixed(digits)));
}

export type TimeView = { range: TimeRange; previous: TimeRange[]; wheelAt?: number };

export function moveView(view: TimeView, range: TimeRange, action: ViewAction, now: number): TimeView {
  if (range[0] === view.range[0] && range[1] === view.range[1]) return view;
  const coalesce = action === 'wheel' && view.wheelAt !== undefined && now - view.wheelAt < 320;
  return {
    range,
    previous: action === 'pan' || coalesce ? view.previous : [...view.previous.slice(-39), view.range],
    wheelAt: action === 'wheel' ? now : undefined,
  };
}

export function previousView(view: TimeView): TimeView {
  const range = view.previous.at(-1);
  return range ? { range, previous: view.previous.slice(0, -1) } : view;
}
