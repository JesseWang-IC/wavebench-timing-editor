import type { CellColors, CellKinds, CellLabels, CellMergeGroup, CellMergeGroups, DataCellKind } from './types.ts';

export const DATA_CELL_COLORS = [
  { name: '蓝', value: '#1f77b4', fillLight: '#d4ecff', fillDark: '#1b3552' },
  { name: '绿', value: '#2a8f4c', fillLight: '#d5f7d0', fillDark: '#1a3a26' },
  { name: '红', value: '#cc3b3b', fillLight: '#fad8d7', fillDark: '#472124' },
  { name: '紫', value: '#7442b8', fillLight: '#efd8fc', fillDark: '#36234d' },
  { name: '黄', value: '#c96a12', fillLight: '#fff3ba', fillDark: '#453618' },
  { name: '白', value: '#1a202c', fillLight: '#ffffff', fillDark: '#1c222d' },
] as const;

export function getDataCellFill(color: string, theme: 'light' | 'dark'): string {
  const lower = color.toLowerCase();
  const preset = DATA_CELL_COLORS.find((opt) => opt.value === lower);
  if (preset) return theme === 'dark' ? preset.fillDark : preset.fillLight;
  return theme === 'dark' ? '#1c222d' : '#ffffff';
}

// Legacy v0.4 palette values remain accepted on JSON import so old files preserve colors.
const LEGACY_PALETTE: Record<string, string> = {
  '#2f9e44': '#2a8f4c',
  '#d64545': '#cc3b3b',
  '#1f92c9': '#1f77b4',
  '#7b42b6': '#7442b8',
  '#111111': '#1a202c',
};

const VALID_HEX = /^#[0-9a-f]{6}$/i;

type CellSignal = {
  id: string;
  color: string;
  labels?: string[];
  cellLabels?: CellLabels;
  cellColors?: CellColors | string[];
  cellKinds?: CellKinds;
  cellGroups?: CellMergeGroups;
  locked?: boolean;
};

const LEGACY_DOUT_LABELS = [
  'D0₋₁', 'D1₋₁', 'D2₋₁', 'D3₋₁',
  'D0₀', 'D1₀', 'D2₀', 'D3₀',
  'D0₁', 'D1₁', 'D2₁', 'D3₁',
  'D0₂', 'D1₂', 'D2₂', 'D3₂',
];

function isCellIndex(key: string): boolean {
  return /^(0|[1-9]\d{0,3})$/.test(key) && Number(key) < 2002;
}

export function normalizeHexColor(color: unknown): string | null {
  if (typeof color !== 'string') return null;
  const lower = color.toLowerCase();
  if (LEGACY_PALETTE[lower]) return LEGACY_PALETTE[lower];
  if (VALID_HEX.test(lower)) return lower;
  return null;
}

function isDataCellKind(value: unknown): value is DataCellKind {
  return value === 'data' || value === 'X' || value === 'Z';
}

export function normalizeCellColors(value: unknown): CellColors | undefined {
  if (!value) return undefined;
  const entries: [string, string][] = [];
  if (Array.isArray(value)) {
    // Migrate legacy v0.4 sparse/dense arrays safely: skip null/undefined holes
    // so uncolored cells inherit their row color instead of turning rainbow!
    value.forEach((item, index) => {
      if (index >= 2002) return;
      const hex = normalizeHexColor(item);
      if (hex) entries.push([String(index), hex]);
    });
  } else if (typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (!isCellIndex(key)) continue;
      const hex = normalizeHexColor(item);
      if (hex) entries.push([key, hex]);
    }
  }
  return entries.length ? Object.fromEntries(entries) : undefined;
}

export function normalizeCellLabels(value: unknown): CellLabels | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const entries = Object.entries(value).filter(
    (entry): entry is [string, string] => isCellIndex(entry[0]) && typeof entry[1] === 'string',
  );
  return entries.length ? Object.fromEntries(entries) : undefined;
}

export function normalizeCellKinds(value: unknown): CellKinds | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const entries = Object.entries(value).filter(
    (entry): entry is [string, DataCellKind] => isCellIndex(entry[0]) && isDataCellKind(entry[1]),
  );
  return entries.length ? Object.fromEntries(entries) : undefined;
}

export function normalizeCellGroups(value: unknown): CellMergeGroups | undefined {
  if (!Array.isArray(value)) return undefined;
  const candidates: CellMergeGroups = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const group = item as Partial<CellMergeGroup>;
    const color = normalizeHexColor(group.color);
    if (
      !Number.isInteger(group.start)
      || !Number.isInteger(group.end)
      || group.start! < 0
      || group.end! > 2002
      || group.end! - group.start! < 2
      || typeof group.label !== 'string'
      || !color
    ) {
      continue;
    }
    candidates.push({
      start: group.start!,
      end: group.end!,
      label: group.label,
      color,
      cellKind: isDataCellKind(group.cellKind) ? group.cellKind : 'data',
    });
  }
  candidates.sort((a, b) => a.start - b.start || a.end - b.end);
  const groups = candidates.reduce<CellMergeGroups>((accepted, group) => {
    if (!accepted.length || group.start >= accepted[accepted.length - 1].end) accepted.push(group);
    return accepted;
  }, []);
  return groups.length ? groups : undefined;
}

export function getCellGroup(signal: CellSignal, index: number): CellMergeGroup | undefined {
  return signal.cellGroups?.find((group) => group.start === index);
}

export function buildDataCellRuns(signal: CellSignal, count: number) {
  const groups = normalizeCellGroups(signal.cellGroups) ?? [];
  const result: { start: number; end: number; merged: boolean }[] = [];
  for (let index = 0; index < count;) {
    const group = groups.find((candidate) => candidate.start === index);
    if (group) {
      const end = Math.min(count, group.end);
      result.push({ start: index, end, merged: group.end - group.start > 1 });
      index = end;
    } else {
      result.push({ start: index, end: index + 1, merged: false });
      index += 1;
    }
  }
  return result;
}

export function getDataCellLabel(signal: CellSignal, index: number): string {
  const group = getCellGroup(signal, index);
  if (group) return group.label;
  if (signal.cellLabels && Object.hasOwn(signal.cellLabels, index)) return signal.cellLabels[index];
  const legacy = signal.labels?.[index] ?? '';
  if (signal.id === 'dout' && legacy === LEGACY_DOUT_LABELS[index]) return '';
  return legacy;
}

export function getDataCellColor(signal: CellSignal, index: number): string {
  const group = getCellGroup(signal, index);
  if (group) return group.color;
  if (Array.isArray(signal.cellColors)) {
    const legacy = normalizeHexColor(signal.cellColors[index]);
    if (legacy) return legacy;
  } else if (signal.cellColors && Object.hasOwn(signal.cellColors, index)) {
    const hex = normalizeHexColor(signal.cellColors[index]);
    if (hex) return hex;
  }
  return signal.color;
}

export function getDataCellKind(signal: CellSignal, index: number): DataCellKind {
  const group = getCellGroup(signal, index);
  if (group) return group.cellKind ?? 'data';
  return signal.cellKinds?.[index] ?? 'data';
}

export function updateDataCell<T extends CellSignal>(
  signal: T,
  index: number,
  value: string,
  color: string,
  cellKind?: DataCellKind,
): T {
  if (!isCellIndex(String(index))) return signal;
  const safeColor = normalizeHexColor(color) ?? getDataCellColor(signal, index);
  const safeKind = cellKind ?? getDataCellKind(signal, index);

  const groupIndex = signal.cellGroups?.findIndex((group) => group.start === index) ?? -1;
  if (groupIndex >= 0) {
    const cellGroups = signal.cellGroups!.map((group, current) =>
      current === groupIndex
        ? { ...group, label: value, color: safeColor, cellKind: safeKind }
        : { ...group },
    );
    return { ...signal, cellGroups };
  }

  const normalizedColors = normalizeCellColors(signal.cellColors) ?? {};
  const nextCellColors: CellColors = { ...normalizedColors, [index]: safeColor };
  const nextCellKinds: CellKinds = { ...signal.cellKinds };
  if (safeKind === 'data') delete nextCellKinds[index];
  else nextCellKinds[index] = safeKind;

  return {
    ...signal,
    cellLabels: { ...signal.cellLabels, [index]: value },
    cellColors: nextCellColors,
    cellKinds: Object.keys(nextCellKinds).length ? nextCellKinds : undefined,
  };
}

export function mergeDataCell<T extends CellSignal>(
  signal: T,
  index: number,
  direction: 'left' | 'right',
  visibleCount: number,
): T {
  if (!isCellIndex(String(index)) || visibleCount < 2) return signal;
  const runs = buildDataCellRuns(signal, visibleCount);
  const position = runs.findIndex((run) => run.start === index);
  if (position < 0) return signal;
  const neighborPosition = direction === 'left' ? position - 1 : position + 1;
  const neighbor = runs[neighborPosition];
  if (!neighbor) return signal;
  const current = runs[position];
  const start = Math.min(current.start, neighbor.start);
  const end = Math.max(current.end, neighbor.end);
  const cellGroups = (signal.cellGroups ?? [])
    .filter((group) => group.end <= start || group.start >= end)
    .map((group) => ({ ...group }));
  cellGroups.push({
    start,
    end,
    label: getDataCellLabel(signal, current.start),
    color: getDataCellColor(signal, current.start),
    cellKind: getDataCellKind(signal, current.start),
  });
  cellGroups.sort((a, b) => a.start - b.start);
  return { ...signal, cellGroups };
}

export function splitDataCell<T extends CellSignal>(signal: T, index: number): T {
  const group = getCellGroup(signal, index);
  if (!group) return signal;
  const cellGroups = signal.cellGroups!
    .filter((candidate) => candidate.start !== index)
    .map((candidate) => ({ ...candidate }));
  const normalizedColors = normalizeCellColors(signal.cellColors) ?? {};
  const nextCellColors: CellColors = { ...normalizedColors, [index]: group.color };
  const nextCellKinds: CellKinds = { ...signal.cellKinds };
  if (group.cellKind && group.cellKind !== 'data') nextCellKinds[index] = group.cellKind;
  else delete nextCellKinds[index];

  return {
    ...signal,
    cellGroups: cellGroups.length ? cellGroups : undefined,
    cellLabels: { ...signal.cellLabels, [index]: group.label },
    cellColors: nextCellColors,
    cellKinds: Object.keys(nextCellKinds).length ? nextCellKinds : undefined,
  };
}

export function buildDataBoundaries(
  signal: { delay: number; period: number },
  duration: number,
): number[] {
  const boundaries = [0];
  if (signal.delay > 0 && signal.delay < duration) boundaries.push(signal.delay);
  let count = 0;
  for (
    let boundary = signal.delay > 0 ? signal.delay + signal.period : signal.period;
    boundary < duration - 1e-9 && count < 2000;
    boundary += signal.period, count += 1
  ) {
    boundaries.push(Number(boundary.toFixed(9)));
  }
  boundaries.push(duration);
  return boundaries;
}

export function subscriptSelection(value: string, start: number, end: number): string {
  const map: Record<string, string> = {
    '-': '₋', '+': '₊',
    '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
    '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
    a: 'ₐ', e: 'ₑ', h: 'ₕ', i: 'ᵢ', j: 'ⱼ', k: 'ₖ', l: 'ₗ', m: 'ₘ',
    n: 'ₙ', o: 'ₒ', p: 'ₚ', r: 'ᵣ', s: 'ₛ', t: 'ₜ', u: 'ᵤ', v: 'ᵥ', x: 'ₓ',
  };
  return (
    value.slice(0, start)
    + value.slice(start, end).replace(/[-+0-9aehijklmnoprstuvx]/g, (ch) => map[ch] ?? ch)
    + value.slice(end)
  );
}
