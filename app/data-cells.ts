export const DATA_CELL_COLORS = [
  { name: '绿', value: '#2f9e44' },
  { name: '红', value: '#d64545' },
  { name: '蓝', value: '#1f92c9' },
  { name: '紫', value: '#7b42b6' },
  { name: '黑', value: '#111111' },
] as const;

export type CellLabels = Record<string, string>;
export type CellMergeGroup = { start: number; end: number; label: string; color: string };
export type CellMergeGroups = CellMergeGroup[];
type CellSignal = {
  id: string;
  color: string;
  labels?: string[];
  cellLabels?: CellLabels;
  cellColors?: string[];
  cellGroups?: CellMergeGroups;
  locked?: boolean;
};

const LEGACY_DOUT_LABELS = [
  'D0₋₁', 'D1₋₁', 'D2₋₁', 'D3₋₁',
  'D0₀', 'D1₀', 'D2₀', 'D3₀',
  'D0₁', 'D1₁', 'D2₁', 'D3₁',
  'D0₂', 'D1₂', 'D2₂', 'D3₂',
];

function isCellIndex(key: string) {
  return /^(0|[1-9]\d{0,3})$/.test(key) && Number(key) < 2002;
}

function isCellColor(color: unknown): color is string {
  return typeof color === 'string' && DATA_CELL_COLORS.some((option) => option.value === color);
}

export function normalizeCellGroups(value: unknown): CellMergeGroups | undefined {
  if (!Array.isArray(value)) return undefined;
  const candidates: CellMergeGroups = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const group = item as Partial<CellMergeGroup>;
    if (!Number.isInteger(group.start) || !Number.isInteger(group.end)
      || group.start! < 0 || group.end! > 2002 || group.end! - group.start! < 2
      || typeof group.label !== 'string' || !isCellColor(group.color)) continue;
    candidates.push({ start: group.start!, end: group.end!, label: group.label, color: group.color });
  }
  candidates.sort((a, b) => a.start - b.start || a.end - b.end);
  const groups = candidates.reduce<CellMergeGroups>((accepted, group) => {
    if (!accepted.length || group.start >= accepted[accepted.length - 1].end) accepted.push(group);
    return accepted;
  }, []);
  return groups.length ? groups : undefined;
}

export function getCellGroup(signal: CellSignal, index: number) {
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

export function normalizeCellLabels(value: unknown): CellLabels | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const entries = Object.entries(value).filter(
    (entry): entry is [string, string] => isCellIndex(entry[0]) && typeof entry[1] === 'string',
  );
  return entries.length ? Object.fromEntries(entries) : undefined;
}

export function getDataCellLabel(signal: CellSignal, index: number) {
  const group = getCellGroup(signal, index);
  if (group) return group.label;
  if (Object.hasOwn(signal.cellLabels ?? {}, index)) return signal.cellLabels![index];
  const legacy = signal.labels?.[index] ?? '';
  // Hide only the old built-in Dout examples, retaining their stored values.
  // Explicit new names (even identical ones) always win via cellLabels.
  if (signal.id === 'dout' && legacy === LEGACY_DOUT_LABELS[index]) return '';
  return legacy;
}

export function getDataCellColor(signal: CellSignal, index: number) {
  const group = getCellGroup(signal, index);
  if (group) return group.color;
  return signal.cellColors?.[index]
    || (signal.locked ? DATA_CELL_COLORS[index % 4].value : signal.color);
}

export function updateDataCell<T extends CellSignal>(signal: T, index: number, value: string, color: string): T {
  if (!isCellIndex(String(index))) return signal;
  const groupIndex = signal.cellGroups?.findIndex((group) => group.start === index) ?? -1;
  if (groupIndex >= 0) {
    const cellGroups = signal.cellGroups!.map((group, current) => current === groupIndex
      ? { ...group, label: value, color: isCellColor(color) ? color : group.color }
      : { ...group });
    return { ...signal, cellGroups };
  }
  const cellColors = [...(signal.cellColors ?? [])];
  cellColors[index] = DATA_CELL_COLORS.some((option) => option.value === color)
    ? color : getDataCellColor(signal, index);
  return {
    ...signal,
    // Empty strings explicitly hide the label and must survive JSON export.
    cellLabels: { ...signal.cellLabels, [index]: value },
    cellColors,
  };
}

export function mergeDataCell<T extends CellSignal>(signal: T, index: number, direction: 'left' | 'right', visibleCount: number): T {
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
    start, end,
    // The cell being edited owns the combined region's presentation. Original
    // per-cell values remain underneath and reappear if the group is split.
    label: getDataCellLabel(signal, current.start),
    color: getDataCellColor(signal, current.start),
  });
  cellGroups.sort((a, b) => a.start - b.start);
  return { ...signal, cellGroups };
}

export function splitDataCell<T extends CellSignal>(signal: T, index: number): T {
  const group = getCellGroup(signal, index);
  if (!group) return signal;
  const cellGroups = signal.cellGroups!.filter((candidate) => candidate.start !== index).map((candidate) => ({ ...candidate }));
  const cellColors = [...(signal.cellColors ?? [])];
  cellColors[index] = group.color;
  return {
    ...signal,
    cellGroups: cellGroups.length ? cellGroups : undefined,
    // Keep the merged region's latest visible edit on its first natural cell;
    // all other covered cells recover their original contents.
    cellLabels: { ...signal.cellLabels, [index]: group.label },
    cellColors,
  };
}

export function subscriptSelection(value: string, start: number, end: number) {
  const digits: Record<string, string> = {
    '-': '₋', '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
    '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
  };
  return value.slice(0, start)
    + value.slice(start, end).replace(/[-\d]/g, (character) => digits[character])
    + value.slice(end);
}
