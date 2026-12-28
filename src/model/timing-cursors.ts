import { TIME_UNITS, type CursorPair, type CursorState, type TimeUnit, type TimingCursorData } from './types.ts';

const COLORS = ['#0f62fe', '#d9480f', '#2a8f4c', '#7442b8', '#b45309', '#1f2937'];
const clamp = (value: number, duration: number) => Math.min(duration, Math.max(0, value));
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const validColor = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

export function cursorName(index: number): string {
  let name = '';
  for (let value = index + 1; value > 0; value = Math.floor((value - 1) / 26)) {
    name = String.fromCharCode(65 + ((value - 1) % 26)) + name;
  }
  return name;
}

export function resolveCursorPair(cursors: TimingCursorData[], value: unknown): CursorPair {
  const pair = Array.isArray(value) ? value : [];
  const ids = new Set(cursors.map((cursor) => cursor.id));
  const first = typeof pair[0] === 'string' && ids.has(pair[0]) ? pair[0] : null;
  const second = typeof pair[1] === 'string' && ids.has(pair[1]) && pair[1] !== first ? pair[1] : null;
  const a = first ?? cursors.find((cursor) => cursor.id !== second)?.id ?? null;
  const b = second ?? cursors.find((cursor) => cursor.id !== a)?.id ?? null;
  return [a, b];
}

export function normalizeCursorState(value: unknown, duration: number): CursorState {
  const source = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const range = finite(duration) && duration > 0 ? duration : 32;
  let cursors: TimingCursorData[];

  if (Array.isArray(source.cursors)) {
    const ids = new Set<string>();
    const names = new Set<string>();
    cursors = source.cursors.flatMap((item, index) => {
      if (!item || typeof item !== 'object') return [];
      const rec = item as Record<string, unknown>;
      if (!finite(rec.time)) return [];
      let id =
        typeof rec.id === 'string' && rec.id.length > 0 && rec.id.length <= 120
          ? rec.id
          : `cursor-${index}`;
      while (ids.has(id)) id = `${id}-${index}`;
      ids.add(id);
      let name =
        typeof rec.name === 'string' && /^[A-Z]{1,6}$/.test(rec.name)
          ? rec.name
          : cursorName(index);
      for (let next = 0; names.has(name); next += 1) name = cursorName(next);
      names.add(name);
      return [
        {
          id,
          name,
          time: clamp(rec.time, range),
          color: validColor(rec.color) ? rec.color.toLowerCase() : COLORS[index % COLORS.length],
        },
      ];
    });
  } else {
    const a = finite(source.cursorTime) ? clamp(source.cursorTime, range) : range / 2;
    const defaultB = a + range / 4 <= range ? a + range / 4 : Math.max(0, a - range / 4);
    cursors = [
      { id: 'cursor-a', name: 'A', time: a, color: COLORS[0] },
      {
        id: 'cursor-b',
        name: 'B',
        time: finite(source.cursorTime2) ? clamp(source.cursorTime2, range) : defaultB,
        color: COLORS[1],
      },
    ];
  }
  return { cursors, cursorPair: resolveCursorPair(cursors, source.cursorPair) };
}

export function serializeCursorState(state: CursorState) {
  return {
    cursors: state.cursors.map((cursor) => ({ ...cursor })),
    cursorPair: [...state.cursorPair] as CursorPair,
    cursorTime: state.cursors[0]?.time ?? 0,
    cursorTime2: state.cursors[1]?.time ?? state.cursors[0]?.time ?? 0,
  };
}

export function addTimingCursor(
  state: CursorState,
  duration: number,
  id: string,
  snap: number,
  preferredTime?: number,
): CursorState {
  if (!finite(duration) || duration <= 0 || state.cursors.some((cursor) => cursor.id === id)) return state;
  let time: number;
  if (finite(preferredTime)) {
    time = clamp(preferredTime, duration);
  } else {
    const occupied = [0, ...state.cursors.map((cursor) => clamp(cursor.time, duration)), duration].sort((a, b) => a - b);
    let gap = -1;
    time = duration / 2;
    for (let index = 1; index < occupied.length; index += 1) {
      if (occupied[index] - occupied[index - 1] > gap) {
        gap = occupied[index] - occupied[index - 1];
        time = (occupied[index] + occupied[index - 1]) / 2;
      }
    }
  }
  if (finite(snap) && snap > 0) {
    time = clamp(Number((Math.round(time / snap) * snap).toFixed(9)), duration);
  }
  const names = new Set(state.cursors.map((cursor) => cursor.name));
  let index = 0;
  while (names.has(cursorName(index))) index += 1;
  const cursors = [
    ...state.cursors,
    { id, name: cursorName(index), time, color: COLORS[index % COLORS.length] },
  ];
  return { cursors, cursorPair: resolveCursorPair(cursors, state.cursorPair) };
}

export function updateTimingCursor(
  state: CursorState,
  id: string,
  patch: Partial<Pick<TimingCursorData, 'time' | 'color'>>,
  duration: number,
): CursorState {
  return {
    ...state,
    cursors: state.cursors.map((cursor) =>
      cursor.id !== id
        ? cursor
        : {
            ...cursor,
            time: finite(patch.time) ? clamp(patch.time, duration) : cursor.time,
            color: validColor(patch.color) ? patch.color.toLowerCase() : cursor.color,
          },
    ),
  };
}

export function deleteTimingCursor(state: CursorState, id: string): CursorState {
  const cursors = state.cursors.filter((cursor) => cursor.id !== id);
  return { cursors, cursorPair: resolveCursorPair(cursors, state.cursorPair) };
}

export function selectCursorPair(state: CursorState, side: 0 | 1, id: string): CursorState {
  if (!state.cursors.some((cursor) => cursor.id === id)) return state;
  const pair: CursorPair = [...state.cursorPair];
  const other = side === 0 ? 1 : 0;
  if (pair[other] === id) pair[other] = pair[side];
  pair[side] = id;
  return { ...state, cursorPair: resolveCursorPair(state.cursors, pair) };
}

export function cursorDelta(state: CursorState): number | null {
  const a = state.cursors.find((cursor) => cursor.id === state.cursorPair[0]);
  const b = state.cursors.find((cursor) => cursor.id === state.cursorPair[1]);
  return a && b && a.id !== b.id ? Math.abs(b.time - a.time) : null;
}

export function formatFrequency(delta: number | null, unit: TimeUnit): string | null {
  if (delta === null || delta <= 0) return null;
  const meta = TIME_UNITS.find((u) => u.value === unit);
  if (!meta?.secondsPerUnit) return null;
  const hz = 1 / (delta * meta.secondsPerUnit);
  if (!Number.isFinite(hz)) return null;
  if (hz >= 1e9) return `${formatTime(hz / 1e9)} GHz`;
  if (hz >= 1e6) return `${formatTime(hz / 1e6)} MHz`;
  if (hz >= 1e3) return `${formatTime(hz / 1e3)} kHz`;
  return `${formatTime(hz)} Hz`;
}

export function cursorTextColor(color: string): string {
  const rgb = [1, 3, 5]
    .map((start) => parseInt(color.slice(start, start + 2), 16) / 255)
    .map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722 > 0.179 ? '#111111' : '#ffffff';
}

export function formatTime(value: number, viewSpan?: number): string {
  if (Math.abs(value) < 1e-12) return '0';
  if (Number.isInteger(value)) return `${value}`;
  const absolute = Math.abs(value);
  const basePrecision = absolute > 0 && absolute < 0.01 ? 6 : absolute < 1 ? 5 : 4;
  const spanPrecision =
    typeof viewSpan === 'number' && Number.isFinite(viewSpan) && viewSpan > 0
      ? Math.min(9, Math.max(3, 3 - Math.floor(Math.log10(Math.max(1e-9, viewSpan)))))
      : 0;
  const precision = Math.max(basePrecision, spanPrecision);
  return value.toFixed(precision).replace(/0+$/, '').replace(/\.$/, '');
}

export function layoutCursorMarkers(
  cursors: TimingCursorData[],
  viewStart: number,
  viewEnd: number,
  left: number,
  width: number,
  unitText = 'ns',
) {
  const span = Math.max(1e-9, viewEnd - viewStart);
  const lanes: { start: number; end: number }[][] = [];
  const markers = cursors.map((cursor, index) => {
    const text = `${cursor.name} ${formatTime(cursor.time, span)} ${unitText}`;
    const markerWidth = Math.max(76, text.length * 6.8 + 14);
    const x = left + ((cursor.time - viewStart) / span) * width;
    const visible = cursor.time >= viewStart - 1e-9 && cursor.time <= viewEnd + 1e-9;
    const side = index % 2 === 0 ? ('left' as const) : ('right' as const);
    const start = Math.max(left, Math.min(left + width - markerWidth, side === 'left' ? x - markerWidth : x));
    const end = start + markerWidth;
    let lane = 0;
    if (visible) {
      lane = lanes.findIndex((occupied) => occupied.every((entry) => end + 4 <= entry.start || start >= entry.end + 4));
      if (lane < 0) {
        lane = lanes.length;
        lanes.push([]);
      }
      lanes[lane].push({ start, end });
    }
    return { id: cursor.id, lane, markerWidth, side, x, visible };
  });
  return { markers, laneCount: Math.max(1, lanes.length) };
}
