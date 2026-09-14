export type TimingCursorData = { id: string; name: string; time: number; color: string };
export type CursorPair = [string | null, string | null];
export type CursorState = { cursors: TimingCursorData[]; cursorPair: CursorPair };

const COLORS = ['#202020', '#1f92c9', '#d64545', '#2f9e44', '#7b42b6', '#e58a16'];
const clamp = (value: number, duration: number) => Math.min(duration, Math.max(0, value));
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const validColor = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

export function cursorName(index: number): string {
  let name = '';
  for (let value = index + 1; value > 0; value = Math.floor((value - 1) / 26)) name = String.fromCharCode(65 + (value - 1) % 26) + name;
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
  const source = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const range = finite(duration) && duration > 0 ? duration : 32;
  let cursors: TimingCursorData[];
  if (Array.isArray(source.cursors)) {
    const ids = new Set<string>();
    const names = new Set<string>();
    cursors = source.cursors.flatMap((item, index) => {
      if (!item || typeof item !== 'object' || !finite(item.time)) return [];
      let id = typeof item.id === 'string' && item.id.length > 0 && item.id.length <= 120 ? item.id : `cursor-${index}`;
      while (ids.has(id)) id = `${id}-${index}`;
      ids.add(id);
      let name = typeof item.name === 'string' && /^[A-Z]{1,6}$/.test(item.name) ? item.name : cursorName(index);
      for (let next = 0; names.has(name); next++) name = cursorName(next);
      names.add(name);
      return [{ id, name, time: clamp(item.time, range), color: validColor(item.color) ? item.color.toLowerCase() : COLORS[index % COLORS.length] }];
    });
  } else {
    // Old files had two scalar positions. An explicit new empty array means
    // "all cursors deleted" and must never take this legacy fallback.
    const a = finite(source.cursorTime) ? clamp(source.cursorTime, range) : range / 2;
    const defaultB = a + range / 4 <= range ? a + range / 4 : Math.max(0, a - range / 4);
    cursors = [
      { id: 'cursor-a', name: 'A', time: a, color: COLORS[0] },
      { id: 'cursor-b', name: 'B', time: finite(source.cursorTime2) ? clamp(source.cursorTime2, range) : defaultB, color: COLORS[1] },
    ];
  }
  return { cursors, cursorPair: resolveCursorPair(cursors, source.cursorPair) };
}

export function serializeCursorState(state: CursorState) {
  return {
    cursors: state.cursors.map((cursor) => ({ ...cursor })),
    cursorPair: [...state.cursorPair] as CursorPair,
    // Retain a useful two-cursor view if a JSON is opened in an older version.
    cursorTime: state.cursors[0]?.time ?? 0,
    cursorTime2: state.cursors[1]?.time ?? state.cursors[0]?.time ?? 0,
  };
}

export function addTimingCursor(state: CursorState, duration: number, id: string, snap: number): CursorState {
  if (!finite(duration) || duration <= 0 || state.cursors.some((cursor) => cursor.id === id)) return state;
  const occupied = [0, ...state.cursors.map((cursor) => clamp(cursor.time, duration)), duration].sort((a, b) => a - b);
  let gap = -1;
  let time = duration / 2;
  for (let index = 1; index < occupied.length; index++) {
    if (occupied[index] - occupied[index - 1] > gap) {
      gap = occupied[index] - occupied[index - 1];
      time = (occupied[index] + occupied[index - 1]) / 2;
    }
  }
  if (finite(snap) && snap > 0) time = clamp(Number((Math.round(time / snap) * snap).toFixed(9)), duration);
  const names = new Set(state.cursors.map((cursor) => cursor.name));
  let index = 0;
  while (names.has(cursorName(index))) index++;
  const cursors = [...state.cursors, { id, name: cursorName(index), time, color: COLORS[index % COLORS.length] }];
  return { cursors, cursorPair: resolveCursorPair(cursors, state.cursorPair) };
}

export function updateTimingCursor(state: CursorState, id: string, patch: Partial<Pick<TimingCursorData, 'time' | 'color'>>, duration: number): CursorState {
  return { ...state, cursors: state.cursors.map((cursor) => cursor.id !== id ? cursor : {
    ...cursor,
    time: finite(patch.time) ? clamp(patch.time, duration) : cursor.time,
    color: validColor(patch.color) ? patch.color.toLowerCase() : cursor.color,
  }) };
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

export function cursorTextColor(color: string) {
  const rgb = [1, 3, 5].map((start) => parseInt(color.slice(start, start + 2), 16) / 255)
    .map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722 > 0.179 ? '#111111' : '#ffffff';
}

export function formatTime(value: number) {
  if (Number.isInteger(value)) return `${value}`;
  const absolute = Math.abs(value);
  const precision = absolute > 0 && absolute < 0.01 ? 5 : absolute < 1 ? 4 : 3;
  return value.toFixed(precision).replace(/0+$/, '').replace(/\.$/, '');
}

export function layoutCursorMarkers(cursors: TimingCursorData[], duration: number, left: number, width: number) {
  const lanes: { start: number; end: number }[][] = [];
  const markers = cursors.map((cursor, index) => {
    const markerWidth = Math.max(86, (cursor.name.length + formatTime(cursor.time).length + 4) * 7);
    const x = left + cursor.time / duration * width;
    const side = index % 2 === 0 ? 'left' as const : 'right' as const;
    const start = Math.max(left, Math.min(left + width - markerWidth, side === 'left' ? x - markerWidth : x));
    const end = start + markerWidth;
    let lane = lanes.findIndex((occupied) => occupied.every((entry) => end + 3 <= entry.start || start >= entry.end + 3));
    if (lane < 0) { lane = lanes.length; lanes.push([]); }
    lanes[lane].push({ start, end });
    return { id: cursor.id, lane, markerWidth, side };
  });
  return { markers, laneCount: Math.max(1, lanes.length) };
}
