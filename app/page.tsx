'use client';

import {
  ChangeEvent,
  CSSProperties,
  DragEvent as ReactDragEvent,
  PointerEvent as ReactPointerEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import ClockEdgeLayer from './ClockEdgeLayer';
import DataCellEditor from './DataCellEditor';
import TimingCursor from './TimingCursor';
import CursorControls from './CursorControls';
import {
  normalizeCursorState, serializeCursorState, addTimingCursor, deleteTimingCursor,
  updateTimingCursor, selectCursorPair, layoutCursorMarkers, formatTime,
  type CursorState,
} from './timing-cursors';
import { version as APP_VERSION } from '../package.json';
import {
  DATA_CELL_COLORS,
  buildDataCellRuns,
  getDataCellLabel,
  getDataCellColor,
  mergeDataCell,
  normalizeCellGroups,
  normalizeCellLabels,
  splitDataCell,
  updateDataCell,
  type CellLabels,
  type CellMergeGroups,
} from './data-cells';
import {
  buildClockEdges,
  normalizeClockArrows,
  setClockArrow,
  type ClockArrows,
  type ClockArrowTool,
  type ClockEdge,
} from './clock-edges';

type Signal = {
  id: string;
  name: string;
  kind: 'clock' | 'data';
  period: number;
  high: number;
  delay: number;
  color: string;
  labels?: string[];
  cellLabels?: CellLabels;
  cellColors?: string[];
  cellGroups?: CellMergeGroups;
  clockArrows?: ClockArrows;
  locked?: boolean;
};

type WaveSnapshot = {
  id: string;
  name: string;
  createdAt: string;
  signals: Signal[];
  duration: number;
  snap: number;
  cursorTime: number;
  cursorTime2: number;
  cursors: CursorState['cursors'];
  cursorPair: CursorState['cursorPair'];
};

type DragMode = 'shift' | 'delay' | 'high' | 'period';

type DragState = {
  pointerId: number;
  signalId: string;
  mode: DragMode;
  startTime: number;
  original: Signal;
};

type RowOrderDrag = {
  signalId: string;
  overId: string | null;
  edge: 'before' | 'after' | null;
};

type CellEdit = {
  signalId: string;
  segmentIndex: number;
  initialValue: string;
  initialColor: string;
};

const VIEWBOX_WIDTH = 1280;
const LABEL_WIDTH = 150;
const PLOT_WIDTH = 1070;
const ROW_HEIGHT = 88;
const HEADER_HEIGHT = 62;
const CLOCK_COLOR = '#111111';
const DATA_COLORS = DATA_CELL_COLORS;
const DATA_COLOR_VALUES = DATA_COLORS.map((option) => option.value);
const DOUT_DEFAULT_COLOR_VALUES = DATA_COLORS.slice(0, 4).map((option) => option.value);

const DOUT_SIGNAL: Signal = {
  id: 'dout',
  name: 'Dout',
  kind: 'data',
  period: 2,
  high: 1,
  delay: 0,
  color: DATA_COLOR_VALUES[0],
  locked: true,
  cellColors: Array.from(
    { length: 16 },
    (_, index) => DOUT_DEFAULT_COLOR_VALUES[index % DOUT_DEFAULT_COLOR_VALUES.length],
  ),
};

const INITIAL_SIGNALS: Signal[] = [
  { id: 'clk2', name: 'clk/2', kind: 'clock', period: 4, high: 2, delay: 0, color: CLOCK_COLOR },
  { id: 'd02', name: 'D02', kind: 'data', period: 8, high: 4, delay: 1, color: DATA_COLOR_VALUES[0] },
  { id: 'd13', name: 'D13', kind: 'data', period: 8, high: 4, delay: 3, color: DATA_COLOR_VALUES[1] },
  { id: 'fclk', name: 'FCLK', kind: 'clock', period: 16, high: 8, delay: 0, color: CLOCK_COLOR },
  DOUT_SIGNAL,
];

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function ensureDoutSignal(signals: Signal[]) {
  const existing = signals.find((signal) => signal.id === DOUT_SIGNAL.id);
  const dout: Signal = {
    ...DOUT_SIGNAL,
    ...existing,
    id: DOUT_SIGNAL.id,
    name: DOUT_SIGNAL.name,
    kind: 'data',
    locked: true,
    labels: existing?.labels?.length ? [...existing.labels] : [...(DOUT_SIGNAL.labels ?? [])],
    cellGroups: existing?.cellGroups?.map((group) => ({ ...group })),
    cellColors: existing?.cellColors?.length
      ? existing.cellColors.map((color, index) =>
        DATA_COLOR_VALUES.includes(color as (typeof DATA_COLOR_VALUES)[number])
          ? color
          : DOUT_DEFAULT_COLOR_VALUES[index % DOUT_DEFAULT_COLOR_VALUES.length])
      : [...(DOUT_SIGNAL.cellColors ?? [])],
  };
  if (!existing) return [...signals, dout];
  return signals.map((signal) => signal.id === DOUT_SIGNAL.id ? dout : signal);
}

function normalizeSignals(value: unknown): Signal[] {
  if (!Array.isArray(value)) return [];

  const normalized = value.flatMap((item, index) => {
    if (!item || typeof item !== 'object') return [];
    const candidate = item as Partial<Signal>;
    if (
      typeof candidate.name !== 'string' ||
      typeof candidate.period !== 'number' ||
      candidate.period <= 0 ||
      typeof candidate.high !== 'number' ||
      candidate.high <= 0 ||
      typeof candidate.delay !== 'number' ||
      candidate.delay < 0
    ) {
      return [];
    }

    const kind: Signal['kind'] =
      candidate.kind === 'clock' || candidate.kind === 'data'
        ? candidate.kind
        : /clk|clock|fclk/i.test(candidate.name)
          ? 'clock'
          : 'data';

    return [{
      id: typeof candidate.id === 'string' ? candidate.id : `imported-${Date.now()}-${index}`,
      name: candidate.name,
      kind,
      period: candidate.period,
      high: candidate.high,
      delay: candidate.delay,
      color: kind === 'clock'
        ? CLOCK_COLOR
        : typeof candidate.color === 'string'
          && DATA_COLOR_VALUES.includes(candidate.color as (typeof DATA_COLOR_VALUES)[number])
          ? candidate.color
          : DATA_COLOR_VALUES[index % DATA_COLOR_VALUES.length],
      labels: Array.isArray(candidate.labels)
        ? candidate.labels.map((label) => typeof label === 'string' ? label : '')
        : undefined,
      cellLabels: normalizeCellLabels(candidate.cellLabels),
      cellGroups: normalizeCellGroups(candidate.cellGroups),
      cellColors: Array.isArray(candidate.cellColors)
        ? candidate.cellColors.map((color, colorIndex) =>
          typeof color === 'string'
            && DATA_COLOR_VALUES.includes(color as (typeof DATA_COLOR_VALUES)[number])
            ? color
            : DOUT_DEFAULT_COLOR_VALUES[colorIndex % DOUT_DEFAULT_COLOR_VALUES.length])
        : undefined,
      locked: candidate.locked === true,
      clockArrows: kind === 'clock' ? normalizeClockArrows(candidate.clockArrows) : undefined,
    } satisfies Signal];
  });

  return ensureDoutSignal(normalized);
}

function normalizeSnapshot(value: unknown): WaveSnapshot | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<WaveSnapshot>;
  const signals = normalizeSignals(candidate.signals);
  if (
    !signals.length ||
    typeof candidate.duration !== 'number' ||
    candidate.duration <= 0 ||
    typeof candidate.snap !== 'number' ||
    candidate.snap <= 0
  ) {
    return null;
  }

  return {
    id: typeof candidate.id === 'string' ? candidate.id : `snapshot-${Date.now()}`,
    name: typeof candidate.name === 'string' && candidate.name.trim() ? candidate.name.trim() : '导入的波形',
    createdAt:
      typeof candidate.createdAt === 'string' && !Number.isNaN(Date.parse(candidate.createdAt))
        ? candidate.createdAt
        : new Date().toISOString(),
    signals,
    duration: candidate.duration,
    snap: candidate.snap,
    ...serializeCursorState(normalizeCursorState(candidate, candidate.duration)),
  };
}

function getNiceTickStep(duration: number) {
  const roughStep = duration / 8;
  const magnitude = 10 ** Math.floor(Math.log10(roughStep));
  const normalized = roughStep / magnitude;
  const nice = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return nice * magnitude;
}

function buildWavePath(transitions: ClockEdge[], duration: number, rowTop: number) {
  const x = (time: number) => LABEL_WIDTH + (time / duration) * PLOT_WIDTH;
  const highY = rowTop + 29;
  const lowY = rowTop + 59;
  let level: 0 | 1 = 0;
  let path = `M ${x(0)} ${lowY}`;

  for (const transition of transitions) {
    const tx = x(transition.time);
    path += ` H ${tx}`;
    if (transition.level !== level) {
      path += ` V ${transition.level ? highY : lowY}`;
      level = transition.level;
    }
  }

  path += ` H ${x(duration)}`;
  return path;
}

function buildDataSegments(signal: Signal, duration: number, rowTop: number) {
  const x = (time: number) => LABEL_WIDTH + (time / duration) * PLOT_WIDTH;
  const topY = rowTop + 30;
  const middleY = rowTop + 44;
  const bottomY = rowTop + 58;
  const boundaries = [0];

  if (signal.delay > 0 && signal.delay < duration) boundaries.push(signal.delay);
  let boundaryCount = 0;
  for (
    let boundary = signal.delay > 0 ? signal.delay + signal.period : signal.period;
    boundary < duration && boundaryCount < 2000;
    boundary += signal.period, boundaryCount += 1
  ) {
    boundaries.push(boundary);
  }
  boundaries.push(duration);

  const cellCount = boundaries.length - 1;
  return buildDataCellRuns(signal, cellCount).map((run) => {
    const start = boundaries[run.start];
    const end = boundaries[run.end];
    const startX = x(start);
    const endX = x(end);
    const labelInset = Math.min(12, Math.max(4, (endX - startX) / 4));
    // Keep transitions compact so short data cells retain a wide label area.
    const shoulder = Math.min((bottomY - topY) * 0.15, (endX - startX) / 4);
    const leftX = start === 0 ? startX : startX + shoulder;
    const rightX = end === duration ? endX : endX - shoulder;
    const upperStartY = start === 0 ? topY : middleY;
    const lowerStartY = start === 0 ? bottomY : middleY;
    const upperEndY = end === duration ? topY : middleY;
    const lowerEndY = end === duration ? bottomY : middleY;
    const path = [
      `M ${startX} ${upperStartY} L ${leftX} ${topY} H ${rightX} L ${endX} ${upperEndY}`,
      `M ${startX} ${lowerStartY} L ${leftX} ${bottomY} H ${rightX} L ${endX} ${lowerEndY}`,
    ].join(' ');

    return {
      path,
      startX,
      endX,
      segmentIndex: run.start,
      cellEnd: run.end,
      cellCount,
      merged: run.merged,
      label: getDataCellLabel(signal, run.start),
      color: getDataCellColor(signal, run.start),
      showLabel: endX - startX >= 32,
      labelX: (startX + (start === 0 ? 0 : labelInset) + endX - (end === duration ? 0 : labelInset)) / 2,
      labelY: middleY + 5,
    };
  });
}

export default function Home() {
  const [signals, setSignals] = useState<Signal[]>(INITIAL_SIGNALS);
  const [selectedId, setSelectedId] = useState(INITIAL_SIGNALS[1].id);
  const [duration, setDuration] = useState(32);
  const [snap, setSnap] = useState(0.5);
  const [cursorState, setCursorState] = useState<CursorState>(() => normalizeCursorState({}, 32));
  const [dragging, setDragging] = useState<DragMode | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [snapshots, setSnapshots] = useState<WaveSnapshot[]>([]);
  const [snapshotName, setSnapshotName] = useState('');
  const [archiveMessage, setArchiveMessage] = useState('');
  const [cellEdit, setCellEdit] = useState<CellEdit | null>(null);
  const [rowOrderDrag, setRowOrderDrag] = useState<RowOrderDrag | null>(null);
  const [clockArrowTool, setClockArrowTool] = useState<ClockArrowTool>('move');
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const pendingCellDragRef = useRef<(DragState & { clientX: number }) | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedSignal = signals.find((signal) => signal.id === selectedId) ?? signals[0];
  const cursorLayout = layoutCursorMarkers(cursorState.cursors, duration, LABEL_WIDTH, PLOT_WIDTH);
  const headerHeight = HEADER_HEIGHT + (cursorLayout.laneCount - 1) * 26;
  const svgHeight = headerHeight + signals.length * ROW_HEIGHT + 24;
  const tickStep = getNiceTickStep(duration);
  const editedRowIndex = cellEdit ? signals.findIndex((signal) => signal.id === cellEdit.signalId) : -1;
  const editedSignal = signals[editedRowIndex];
  const editedRowTop = headerHeight + editedRowIndex * ROW_HEIGHT;
  const editedSegment = editedSignal?.kind === 'data' && cellEdit
    ? buildDataSegments(editedSignal, duration, editedRowTop)
      .find((segment) => segment.segmentIndex === cellEdit.segmentIndex)
    : undefined;

  useEffect(() => {
    const restoreTimer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem('wavebench-state-v1');
        if (saved) {
          const parsed = JSON.parse(saved) as {
            signals?: Signal[];
            duration?: number;
            snap?: number;
            cursorTime?: number;
            cursorTime2?: number;
            cursors?: unknown;
            cursorPair?: unknown;
          };
          if (Array.isArray(parsed.signals) && parsed.signals.length) {
            const restoredSignals = normalizeSignals(parsed.signals);
            if (restoredSignals.length) {
              setSignals(restoredSignals);
              setSelectedId(restoredSignals[0].id);
            }
          }
          const restoredDuration = typeof parsed.duration === 'number' && parsed.duration > 0
            ? parsed.duration
            : 32;
          setDuration(restoredDuration);
          if (typeof parsed.snap === 'number' && parsed.snap > 0) setSnap(parsed.snap);
          setCursorState(normalizeCursorState(parsed, restoredDuration));
        }

        const savedSnapshots = window.localStorage.getItem('wavebench-snapshots-v1');
        if (savedSnapshots) {
          const parsedSnapshots = JSON.parse(savedSnapshots) as unknown;
          if (Array.isArray(parsedSnapshots)) {
            setSnapshots(
              parsedSnapshots
                .map(normalizeSnapshot)
                .filter((snapshot): snapshot is WaveSnapshot => snapshot !== null),
            );
          }
        }
      } catch {
        // Keep the built-in example when local data is malformed.
      }
      setHydrated(true);
    }, 0);

    return () => window.clearTimeout(restoreTimer);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    window.localStorage.setItem(
      'wavebench-state-v1',
      JSON.stringify({ signals, duration, snap, ...serializeCursorState(cursorState) }),
    );
  }, [signals, duration, snap, cursorState, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    window.localStorage.setItem('wavebench-snapshots-v1', JSON.stringify(snapshots));
  }, [snapshots, hydrated]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.key === 'Escape') setClockArrowTool('move');
      if (target.matches('input, select, textarea, button')) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const delta = event.key === 'ArrowRight' ? snap : -snap;
      setSignals((current) =>
        current.map((signal) =>
          signal.id === selectedId
            ? { ...signal, delay: clamp(Number((signal.delay + delta).toFixed(9)), 0, duration) }
            : signal,
        ),
      );
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedId, snap, duration]);

  const ticks = useMemo(() => {
    const result: number[] = [];
    for (let index = 0; index < 20; index += 1) {
      const tick = index * tickStep;
      if (tick > duration + tickStep * 0.001) break;
      result.push(tick);
    }
    if (result[result.length - 1] < duration - tickStep * 0.001) result.push(duration);
    return result;
  }, [duration, tickStep]);

  const snapValue = (value: number) => Number((Math.round(value / snap) * snap).toFixed(9));

  const updateDuration = (value: number) => {
    if (!Number.isFinite(value) || value <= 0) return;
    const nextDuration = clamp(value, 0.0001, 1_000_000_000);
    setDuration(nextDuration);
    setSnap((current) => Math.min(current, nextDuration));
    setCursorState((current) => normalizeCursorState(current, nextDuration));
  };

  const updateSnap = (value: number) => {
    if (!Number.isFinite(value) || value <= 0) return;
    setSnap(clamp(value, 0.0001, duration));
  };

  const clientXToTime = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg) return 0;
    const rect = svg.getBoundingClientRect();
    const svgX = ((clientX - rect.left) / rect.width) * VIEWBOX_WIDTH;
    return clamp(((svgX - LABEL_WIDTH) / PLOT_WIDTH) * duration, 0, duration);
  };

  const updateSignal = (id: string, patch: Partial<Signal>) => {
    setSignals((current) =>
      current.map((signal) => {
        if (signal.id !== id) return signal;
        const next = { ...signal, ...patch };
        next.color = next.kind === 'clock'
          ? CLOCK_COLOR
          : DATA_COLOR_VALUES.includes(next.color as (typeof DATA_COLOR_VALUES)[number])
            ? next.color
            : DATA_COLOR_VALUES[0];
        next.period = clamp(next.period, snap, duration);
        next.high = clamp(next.high, snap, Math.max(snap, next.period - snap));
        next.delay = clamp(next.delay, 0, duration);
        return next;
      }),
    );
  };

  const editClockArrow = (id: string, key: string, direction: Exclude<ClockArrowTool, 'move'>) => {
    // Do not pass through updateSignal: annotation edits must not clamp timing
    // values against the currently selected snap or visible time range.
    setSignals((current) => current.map((signal) => signal.id === id && signal.kind === 'clock'
      ? { ...signal, clockArrows: setClockArrow(signal.clockArrows, key, direction) }
      : signal));
  };

  const moveSignal = (signalId: string, targetId: string, edge: 'before' | 'after') => {
    if (signalId === targetId) return;
    setSignals((current) => {
      const fromIndex = current.findIndex((signal) => signal.id === signalId);
      if (fromIndex < 0) return current;

      const next = [...current];
      const [moved] = next.splice(fromIndex, 1);
      const targetIndex = next.findIndex((signal) => signal.id === targetId);
      if (targetIndex < 0) return current;
      next.splice(targetIndex + (edge === 'after' ? 1 : 0), 0, moved);

      return next.every((signal, index) => signal.id === current[index]?.id) ? current : next;
    });
  };

  const beginRowOrderDrag = (event: ReactDragEvent<HTMLButtonElement>, signalId: string) => {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', signalId);
    setSelectedId(signalId);
    setRowOrderDrag({ signalId, overId: null, edge: null });
  };

  const updateRowOrderDrag = (event: ReactDragEvent<HTMLDivElement>, targetId: string) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (!rowOrderDrag || rowOrderDrag.signalId === targetId) return;

    const rect = event.currentTarget.getBoundingClientRect();
    const edge = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
    if (rowOrderDrag.overId === targetId && rowOrderDrag.edge === edge) return;

    moveSignal(rowOrderDrag.signalId, targetId, edge);
    setRowOrderDrag((current) => current ? { ...current, overId: targetId, edge } : current);
  };

  const endRowOrderDrag = () => setRowOrderDrag(null);

  const moveSignalByKeyboard = (signalId: string, direction: -1 | 1) => {
    setSignals((current) => {
      const fromIndex = current.findIndex((signal) => signal.id === signalId);
      const toIndex = fromIndex + direction;
      if (fromIndex < 0 || toIndex < 0 || toIndex >= current.length) return current;
      const next = [...current];
      [next[fromIndex], next[toIndex]] = [next[toIndex], next[fromIndex]];
      return next;
    });
  };

  const startCellEdit = (signal: Signal, segmentIndex: number, currentValue: string, currentColor: string) => {
    if (signal.kind !== 'data') return;
    setSelectedId(signal.id);
    setCellEdit({
      signalId: signal.id,
      segmentIndex,
      initialValue: currentValue,
      initialColor: currentColor,
    });
  };

  const commitCellEdit = (value: string, color: string) => {
    if (!cellEdit) return;
    // Save only this cell; never clamp timing values while editing text.
    setSignals((current) => current.map((signal) => signal.id === cellEdit.signalId && signal.kind === 'data'
      ? updateDataCell(signal, cellEdit.segmentIndex, value, color) : signal));
    setCellEdit(null);
  };

  const mergeEditedCell = (direction: 'left' | 'right', value: string, color: string) => {
    if (!cellEdit || !editedSegment) return;
    setSignals((current) => current.map((signal) => {
      if (signal.id !== cellEdit.signalId || signal.kind !== 'data') return signal;
      const updated = updateDataCell(signal, cellEdit.segmentIndex, value, color);
      return mergeDataCell(updated, cellEdit.segmentIndex, direction, editedSegment.cellCount);
    }));
    setCellEdit(null);
  };

  const splitEditedCell = (value: string, color: string) => {
    if (!cellEdit) return;
    setSignals((current) => current.map((signal) => {
      if (signal.id !== cellEdit.signalId || signal.kind !== 'data') return signal;
      const updated = updateDataCell(signal, cellEdit.segmentIndex, value, color);
      return splitDataCell(updated, cellEdit.segmentIndex);
    }));
    setCellEdit(null);
  };

  const beginCellPointer = (event: ReactPointerEvent<SVGRectElement>, signal: Signal) => {
    event.stopPropagation();
    if (event.button !== 0) return;
    setSelectedId(signal.id);
    pendingCellDragRef.current = {
      pointerId: event.pointerId, signalId: signal.id, mode: 'shift',
      startTime: clientXToTime(event.clientX), original: { ...signal }, clientX: event.clientX,
    };
    // Keep a click on its cell so a double-click can open an empty label.
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const beginDrag = (event: ReactPointerEvent<SVGElement>, signal: Signal, mode: DragMode) => {
    event.preventDefault();
    event.stopPropagation();
    pendingCellDragRef.current = null;
    setSelectedId(signal.id);
    if (signal.kind === 'clock' && clockArrowTool !== 'move') return;
    setDragging(mode);
    dragRef.current = {
      pointerId: event.pointerId,
      signalId: signal.id,
      mode,
      startTime: clientXToTime(event.clientX),
      original: { ...signal },
    };
    svgRef.current?.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const pending = pendingCellDragRef.current;
    if (pending?.pointerId === event.pointerId && Math.abs(event.clientX - pending.clientX) >= 4) {
      dragRef.current = pending;
      pendingCellDragRef.current = null;
      setDragging('shift');
      svgRef.current?.setPointerCapture(event.pointerId);
    }
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const time = snapValue(clientXToTime(event.clientX));
    const delta = time - drag.startTime;

    if (drag.mode === 'shift') {
      updateSignal(drag.signalId, { delay: snapValue(drag.original.delay + delta) });
    } else if (drag.mode === 'delay') {
      updateSignal(drag.signalId, { delay: time });
    } else if (drag.mode === 'high') {
      updateSignal(drag.signalId, { high: snapValue(time - drag.original.delay) });
    } else {
      updateSignal(drag.signalId, { period: snapValue(time - drag.original.delay) });
    }
  };

  const endDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (pendingCellDragRef.current?.pointerId === event.pointerId) pendingCellDragRef.current = null;
    if (!dragRef.current || dragRef.current.pointerId !== event.pointerId) return;
    if (svgRef.current?.hasPointerCapture(event.pointerId)) svgRef.current.releasePointerCapture(event.pointerId);
    dragRef.current = null;
    setDragging(null);
  };

  const addSignal = (kind: Signal['kind']) => {
    const id = `sig-${Date.now()}`;
    const index = signals.length;
    const next: Signal = {
      id,
      name: kind === 'clock' ? `CLK${index + 1}` : `DATA${index + 1}`,
      kind,
      period: 8,
      high: 4,
      delay: index % 4,
      color: kind === 'clock'
        ? CLOCK_COLOR
        : DATA_COLOR_VALUES[
          signals.filter((signal) => signal.kind === 'data' && !signal.locked).length % DATA_COLOR_VALUES.length
        ],
    };
    setSignals((current) => [...current, next]);
    setSelectedId(id);
  };

  const deleteSelected = () => {
    const selected = signals.find((signal) => signal.id === selectedId);
    if (signals.length <= 1 || selected?.locked) return;
    const selectedIndex = signals.findIndex((signal) => signal.id === selectedId);
    const remaining = signals.filter((signal) => signal.id !== selectedId);
    setSignals(remaining);
    setSelectedId(remaining[Math.max(0, selectedIndex - 1)].id);
  };

  const restoreExample = () => {
    setSignals(INITIAL_SIGNALS.map((signal) => ({
      ...signal,
      labels: signal.labels ? [...signal.labels] : undefined,
      cellLabels: signal.cellLabels ? { ...signal.cellLabels } : undefined,
      cellColors: signal.cellColors ? [...signal.cellColors] : undefined,
      cellGroups: signal.cellGroups?.map((group) => ({ ...group })),
      clockArrows: signal.clockArrows ? { ...signal.clockArrows } : undefined,
    })));
    setSelectedId(INITIAL_SIGNALS[1].id);
    setDuration(32);
    setSnap(0.5);
    setCursorState(normalizeCursorState({}, 32));
  };

  const saveSnapshot = () => {
    const now = new Date();
    const snapshot: WaveSnapshot = {
      id: `snapshot-${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`,
      name: snapshotName.trim() || `波形存档 ${snapshots.length + 1}`,
      createdAt: now.toISOString(),
      signals: signals.map((signal) => ({
        ...signal,
        labels: signal.labels ? [...signal.labels] : undefined,
        cellLabels: signal.cellLabels ? { ...signal.cellLabels } : undefined,
        cellColors: signal.cellColors ? [...signal.cellColors] : undefined,
        cellGroups: signal.cellGroups?.map((group) => ({ ...group })),
        clockArrows: signal.clockArrows ? { ...signal.clockArrows } : undefined,
      })),
      duration,
      snap,
      ...serializeCursorState(cursorState),
    };
    setSnapshots((current) => [snapshot, ...current].slice(0, 100));
    setSnapshotName('');
    setArchiveMessage(`已保存“${snapshot.name}”`);
  };

  const loadSnapshot = (snapshot: WaveSnapshot) => {
    const restoredSignals = ensureDoutSignal(
      snapshot.signals.map((signal) => ({
        ...signal,
        labels: signal.labels ? [...signal.labels] : undefined,
        cellLabels: signal.cellLabels ? { ...signal.cellLabels } : undefined,
        cellColors: signal.cellColors ? [...signal.cellColors] : undefined,
        cellGroups: signal.cellGroups?.map((group) => ({ ...group })),
        clockArrows: signal.clockArrows ? { ...signal.clockArrows } : undefined,
      })),
    );
    setSignals(restoredSignals);
    setSelectedId(restoredSignals[0].id);
    setDuration(snapshot.duration);
    setSnap(snapshot.snap);
    setCursorState(normalizeCursorState(snapshot, snapshot.duration));
    setArchiveMessage(`已导入“${snapshot.name}”到画布`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const deleteSnapshot = (id: string) => {
    setSnapshots((current) => current.filter((snapshot) => snapshot.id !== id));
    setArchiveMessage('已删除该存档');
  };

  const exportSnapshot = (snapshot: WaveSnapshot) => {
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${snapshot.name.replace(/[\\/:*?"<>|]/g, '-') || 'waveform'}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    setArchiveMessage(`已导出“${snapshot.name}”`);
  };

  const importSnapshotFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      const candidates = Array.isArray(parsed) ? parsed : [parsed];
      const imported = candidates
        .map(normalizeSnapshot)
        .filter((snapshot): snapshot is WaveSnapshot => snapshot !== null)
        .map((snapshot, index) => ({
          ...snapshot,
          id: `snapshot-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`,
        }));

      if (!imported.length) {
        setArchiveMessage('导入失败：文件中没有有效的波形数据');
        return;
      }

      setSnapshots((current) => [...imported, ...current].slice(0, 100));
      loadSnapshot(imported[0]);
      setArchiveMessage(`成功导入 ${imported.length} 个波形存档`);
    } catch {
      setArchiveMessage('导入失败：请选择有效的 WaveBench JSON 文件');
    }
  };

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-block">
          <span className="brand-mark" aria-hidden="true">W</span>
          <div>
            <p className="eyebrow">WaveBench <span className="app-version">v{APP_VERSION}</span></p>
            <h1>时序图编辑器</h1>
          </div>
        </div>
        <div className="top-actions">
          <button className="button button-ghost" type="button" onClick={restoreExample}>恢复示例</button>
          <button className="button button-primary" type="button" onClick={() => addSignal('clock')}>＋ 添加时钟</button>
          <button className="button button-primary" type="button" onClick={() => addSignal('data')}>＋ 添加数据</button>
        </div>
      </header>

      <section className="intro-strip" aria-label="使用提示">
        <strong>拖动左侧行手柄可调整上下顺序</strong>
        <span>画布会同步重排；直接拖动波形可调整延时，双击数据格可设置名称、颜色以及合并范围。</span>
      </section>

      <div className="workspace">
        <aside className="control-panel" aria-label="信号控制面板">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">Signals</p>
              <h2>信号列表</h2>
            </div>
            <span className="count-badge">{signals.length} 行</span>
          </div>

          <div className="signal-list">
            {signals.map((signal) => (
              <div
                key={signal.id}
                className={`signal-item ${selectedId === signal.id ? 'is-selected' : ''} ${rowOrderDrag?.signalId === signal.id ? 'is-dragging' : ''} ${rowOrderDrag?.overId === signal.id && rowOrderDrag.edge ? `drop-${rowOrderDrag.edge}` : ''}`}
                onDragOver={(event) => updateRowOrderDrag(event, signal.id)}
                onDrop={(event) => {
                  event.preventDefault();
                  endRowOrderDrag();
                }}
              >
                <button
                  type="button"
                  className="signal-select-button"
                  onClick={() => setSelectedId(signal.id)}
                >
                  <span className="signal-swatch" style={{ backgroundColor: signal.color }} />
                  <span className="signal-item-name">{signal.name}</span>
                  <span className="signal-item-meta">
                    <b>{signal.locked ? 'OUT' : signal.kind === 'clock' ? 'CLK' : 'DATA'}</b>
                    {signal.kind === 'clock' ? ' T=' : ' W='}{formatTime(signal.period)} ns
                  </span>
                </button>
                <button
                  type="button"
                  className="signal-order-handle"
                  draggable
                  aria-label={`拖动调整 ${signal.name} 的上下顺序`}
                  title="按住拖动调整上下顺序；聚焦后可用上下方向键移动"
                  onDragStart={(event) => beginRowOrderDrag(event, signal.id)}
                  onDragEnd={endRowOrderDrag}
                  onKeyDown={(event) => {
                    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                    event.preventDefault();
                    moveSignalByKeyboard(signal.id, event.key === 'ArrowUp' ? -1 : 1);
                  }}
                >
                  <span aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>

          {selectedSignal && (
            <div className="property-editor">
              <div className="property-title-row">
                <h3>{selectedSignal.locked ? '固定输出 Dout' : '当前信号'}</h3>
                <button
                  className="text-button danger"
                  type="button"
                  disabled={signals.length <= 1 || selectedSignal.locked}
                  onClick={deleteSelected}
                >
                  删除
                </button>
              </div>

              <label className="field field-wide">
                <span>名称</span>
                <input
                  value={selectedSignal.name}
                  disabled={selectedSignal.locked}
                  title={selectedSignal.locked ? 'Dout 名称固定；请双击画布中的单个数据名称进行编辑' : undefined}
                  onChange={(event) => updateSignal(selectedSignal.id, { name: event.target.value })}
                />
              </label>

              <div className="field-grid">
                <label className="field">
                  <span>{selectedSignal.kind === 'clock' ? '周期 T（ns）' : '数据间隔（ns）'}</span>
                  <input
                    type="number"
                    min={snap}
                    step={snap}
                    value={selectedSignal.period}
                    onChange={(event) => updateSignal(selectedSignal.id, { period: Number(event.target.value) || snap })}
                  />
                </label>
                {selectedSignal.kind === 'clock' && (
                  <label className="field">
                    <span>高电平（ns）</span>
                    <input
                      type="number"
                      min={snap}
                      step={snap}
                      value={selectedSignal.high}
                      onChange={(event) => updateSignal(selectedSignal.id, { high: Number(event.target.value) || snap })}
                    />
                  </label>
                )}
                <label className="field">
                  <span>{selectedSignal.kind === 'clock' ? '延时（ns）' : '首个边界延时（ns）'}</span>
                  <input
                    type="number"
                    min="0"
                    step={snap}
                    value={selectedSignal.delay}
                    onChange={(event) => updateSignal(selectedSignal.id, { delay: Number(event.target.value) || 0 })}
                  />
                </label>
                {selectedSignal.kind === 'clock' ? (
                  <label className="field">
                    <span>占空比</span>
                    <output>{Math.round((selectedSignal.high / selectedSignal.period) * 100)}%</output>
                  </label>
                ) : (
                  <label className="field">
                    <span>波形类型</span>
                    <output>数据总线</output>
                  </label>
                )}
              </div>
              {selectedSignal.kind === 'data' && !selectedSignal.locked && (
                <fieldset className="data-color-field">
                  <legend>数据颜色</legend>
                  <div className="data-color-options">
                    {DATA_COLORS.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        className={`data-color-option ${selectedSignal.color === option.value ? 'is-active' : ''}`}
                        aria-label={`将 ${selectedSignal.name} 设置为${option.name}色`}
                        aria-pressed={selectedSignal.color === option.value}
                        title={`${option.name}色`}
                        style={{ '--option-color': option.value } as CSSProperties}
                        onClick={() => updateSignal(selectedSignal.id, { color: option.value })}
                      >
                        <span />
                        {option.name}
                      </button>
                    ))}
                  </div>
                </fieldset>
              )}
              {selectedSignal.kind === 'clock' && (
                <>
                  <p className="fixed-color-note"><i />CLK 统一使用黑色</p>
                  <fieldset className="clock-arrow-field">
                    <legend>时钟沿箭头</legend>
                    <div className="clock-arrow-tools">
                      {([
                        ['move', '↔ 拖动波形'],
                        ['up', '↑ 上箭头'],
                        ['down', '↓ 下箭头'],
                        ['erase', '× 移除箭头'],
                      ] as const).map(([tool, label]) => (
                        <button
                          key={tool}
                          type="button"
                          aria-pressed={clockArrowTool === tool}
                          onClick={() => setClockArrowTool(tool)}
                        >{label}</button>
                      ))}
                    </div>
                    <p>先选箭头方向，再点击画布中的任意时钟沿。可连续添加；选择“移除箭头”后点击即可删除。Esc 返回拖动。</p>
                  </fieldset>
                </>
              )}
              {selectedSignal.kind === 'data' && (
                <p className="fixed-color-note dout-note">每个数据格独立命名，与行名无关。双击数据格后可输入任意名称、选择字体颜色；清空后保存即可隐藏。需要下标时，选中数字再点“₁ 下标”。</p>
              )}
            </div>
          )}
        </aside>

        <section className="canvas-panel" aria-label="时序图画布">
          <div className="canvas-toolbar">
            <div>
              <p className="eyebrow">Timeline</p>
              <h2>波形画布</h2>
            </div>
            <div className="timeline-settings">
              <label>
                <span>时间范围（ns）</span>
                <input
                  type="number"
                  min="0.0001"
                  step="any"
                  value={duration}
                  onChange={(event) => updateDuration(Number(event.target.value))}
                />
              </label>
              <label>
                <span>吸附步长（ns）</span>
                <input
                  type="number"
                  min="0.0001"
                  step="any"
                  value={snap}
                  onChange={(event) => updateSnap(Number(event.target.value))}
                />
              </label>
            </div>
          </div>

          <CursorControls
            state={cursorState} duration={duration} snap={snap}
            onAdd={() => {
              const id = `cursor-${crypto.randomUUID()}`;
              setCursorState((current) => addTimingCursor(current, duration, id, snap));
            }}
            onDelete={(id) => setCursorState((current) => deleteTimingCursor(current, id))}
            onTime={(id, time) => setCursorState((current) => updateTimingCursor(current, id, { time }, duration))}
            onColor={(id, color) => setCursorState((current) => updateTimingCursor(current, id, { color }, duration))}
            onPair={(side, id) => setCursorState((current) => selectCursorPair(current, side, id))}
          />
          {selectedSignal?.kind === 'clock' && clockArrowTool !== 'move' && (
            <div className="clock-arrow-banner" role="status">
              <span>{clockArrowTool === 'erase' ? '移除箭头' : clockArrowTool === 'up' ? '↑ 上箭头' : '↓ 下箭头'}：点击 {selectedSignal.name} 的任意时钟沿，可连续操作。</span>
              <button type="button" onClick={() => setClockArrowTool('move')}>完成标注 · 返回拖动</button>
            </div>
          )}
          <div className={`waveform-frame ${dragging ? 'is-dragging' : ''} ${selectedSignal?.kind === 'clock' && clockArrowTool !== 'move' ? 'is-arrow-editing' : ''}`}>
            <svg
              ref={svgRef}
              viewBox={`0 0 ${VIEWBOX_WIDTH} ${svgHeight}`}
              role="img"
              aria-label="可拖动的多行数字时序图"
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            >
              <rect width={VIEWBOX_WIDTH} height={svgHeight} className="svg-background" />

              {ticks.map((tick) => {
                const x = LABEL_WIDTH + (tick / duration) * PLOT_WIDTH;
                return (
                  <g key={tick}>
                    <line x1={x} y1={38} x2={x} y2={svgHeight - 14} className="time-grid" />
                    <text x={x} y={25} textAnchor="middle" className="tick-label">{formatTime(tick)}</text>
                  </g>
                );
              })}
              <text x={LABEL_WIDTH + PLOT_WIDTH + 14} y={25} className="unit-label">ns</text>
              <line x1={LABEL_WIDTH} y1={38} x2={LABEL_WIDTH} y2={svgHeight - 14} className="label-divider" />
              <line x1={LABEL_WIDTH} y1={headerHeight - 9} x2={LABEL_WIDTH + PLOT_WIDTH} y2={headerHeight - 9} className="time-axis" />

              {signals.map((signal, index) => {
                const rowTop = headerHeight + index * ROW_HEIGHT;
                const selected = signal.id === selectedId;
                const firstRiseX = LABEL_WIDTH + (signal.delay / duration) * PLOT_WIDTH;
                const firstFallX = LABEL_WIDTH + ((signal.delay + signal.high) / duration) * PLOT_WIDTH;
                const secondRiseX = LABEL_WIDTH + ((signal.delay + signal.period) / duration) * PLOT_WIDTH;
                const dataSegments = signal.kind === 'data' ? buildDataSegments(signal, duration, rowTop) : [];
                const dataPath = dataSegments.map((segment) => segment.path).join(' ');
                const clockEdges = signal.kind === 'clock' ? buildClockEdges(signal, duration) : [];
                const editingArrows = selected && signal.kind === 'clock' && clockArrowTool !== 'move';

                return (
                  <g
                    key={signal.id}
                    className={`wave-row ${selected ? 'is-selected' : ''} ${signal.locked ? 'is-fixed' : ''} ${editingArrows ? 'is-arrow-editing' : ''}`}
                    onPointerDown={(event) => beginDrag(event, signal, 'shift')}
                  >
                    <rect x={8} y={rowTop + 4} width={VIEWBOX_WIDTH - 24} height={ROW_HEIGHT - 8} rx={10} className="row-hit-area" />
                    <circle cx={24} cy={rowTop + 43} r={4} fill={signal.color} className="row-color-dot" />
                    <text x={40} y={rowTop + 39} className="row-name">{signal.name}</text>
                    <text x={40} y={rowTop + 58} className="row-meta">
                      {signal.kind === 'clock' ? 'CLK · T' : 'DATA · W'} {formatTime(signal.period)} · Δ {formatTime(signal.delay)}
                    </text>
                    <line x1={LABEL_WIDTH} y1={rowTop + 73} x2={LABEL_WIDTH + PLOT_WIDTH} y2={rowTop + 73} className="row-baseline" />
                    {signal.kind === 'clock' ? (
                      <>
                        <path d={buildWavePath(clockEdges, duration, rowTop)} fill="none" stroke={signal.color} className="wave-path" />
                        <ClockEdgeLayer
                          signalName={signal.name}
                          edges={clockEdges}
                          arrows={signal.clockArrows}
                          tool={editingArrows ? clockArrowTool : 'move'}
                          rowTop={rowTop}
                          toX={(time) => LABEL_WIDTH + (time / duration) * PLOT_WIDTH}
                          formatTime={formatTime}
                          onChange={(key, direction) => editClockArrow(signal.id, key, direction)}
                        />
                      </>
                    ) : (
                      <g className="data-wave">
                        <path d={dataPath} className="data-segment-path" />
                        {dataSegments.map((segment) => {
                          const clipId = `cell-label-${index}-${segment.segmentIndex}`;
                          return (
                            <g key={`${signal.id}-${segment.segmentIndex}`}>
                              <rect
                                x={segment.startX} y={rowTop + 31}
                                width={segment.endX - segment.startX} height={26}
                                className="data-cell-hit-area"
                                role="button" tabIndex={selected ? 0 : -1}
                                aria-label={`${signal.name} 第 ${segment.segmentIndex + 1}${segment.cellEnd > segment.segmentIndex + 1 ? ` 至 ${segment.cellEnd}` : ''} 个数据格：${segment.label || '未命名'}，双击编辑、合并或拆分`}
                                onPointerDown={(event) => beginCellPointer(event, signal)}
                                onDoubleClick={(event) => {
                                  event.preventDefault();
                                  event.stopPropagation();
                                  startCellEdit(signal, segment.segmentIndex, segment.label, segment.color);
                                }}
                                onKeyDown={(event) => {
                                  if (event.key !== 'Enter' && event.key !== ' ') return;
                                  event.preventDefault();
                                  event.stopPropagation();
                                  startCellEdit(signal, segment.segmentIndex, segment.label, segment.color);
                                }}
                              >
                                <title>{segment.label || '双击编辑名称、颜色、合并或拆分'}</title>
                              </rect>
                              {segment.showLabel && segment.label && (
                                <>
                                  <clipPath id={clipId}>
                                    <rect x={segment.startX + 5} y={rowTop + 30} width={Math.max(0, segment.endX - segment.startX - 10)} height={28} />
                                  </clipPath>
                                  <text
                                    x={segment.labelX} y={segment.labelY}
                                    textAnchor="middle" className="data-segment-label"
                                    fill={segment.color} clipPath={`url(#${clipId})`}
                                  >{segment.label}</text>
                                </>
                              )}
                            </g>
                          );
                        })}
                      </g>
                    )}

                    {selected && !editingArrows && (
                      <g className="handle-layer" onPointerDown={(event) => event.stopPropagation()}>
                        <g className="drag-handle delay-handle" onPointerDown={(event) => beginDrag(event, signal, 'delay')}>
                          <rect className="handle-hitbox" x={firstRiseX - 9} y={rowTop + 5} width={18} height={signal.kind === 'data' ? 21 : 68} />
                          <line x1={firstRiseX} y1={rowTop + 12} x2={firstRiseX} y2={rowTop + 23} />
                          <circle cx={firstRiseX} cy={rowTop + 12} r={6} />
                          <title>拖动调整延时</title>
                        </g>
                        {signal.kind === 'clock' && signal.delay + signal.high <= duration && (
                          <g className="drag-handle high-handle" onPointerDown={(event) => beginDrag(event, signal, 'high')}>
                            <rect className="handle-hitbox" x={firstFallX - 9} y={rowTop + 5} width={18} height={68} />
                            <line x1={firstFallX} y1={rowTop + 12} x2={firstFallX} y2={rowTop + 23} />
                            <rect x={firstFallX - 5} y={rowTop + 7} width={10} height={10} rx={2} />
                            <title>拖动调整高电平宽度</title>
                          </g>
                        )}
                        {signal.delay + signal.period <= duration && (
                          <g className="drag-handle period-handle" onPointerDown={(event) => beginDrag(event, signal, 'period')}>
                            <rect className="handle-hitbox" x={secondRiseX - 9} y={rowTop + 5} width={18} height={signal.kind === 'data' ? 21 : 68} />
                            <line x1={secondRiseX} y1={rowTop + 12} x2={secondRiseX} y2={rowTop + 23} />
                            <path d={`M ${secondRiseX} ${rowTop + 5} l 7 7 l -7 7 l -7 -7 z`} />
                            <title>拖动调整周期</title>
                          </g>
                        )}
                      </g>
                    )}
                  </g>
                );
              })}

              {cursorState.cursors.map((cursor, index) => (
                <TimingCursor
                  key={cursor.id} name={cursor.name} color={cursor.color} value={cursor.time}
                  duration={duration} snap={snap} svgHeight={svgHeight} headerHeight={headerHeight}
                  lane={cursorLayout.markers[index].lane} side={cursorLayout.markers[index].side}
                  markerWidth={cursorLayout.markers[index].markerWidth} toTime={clientXToTime}
                  onCommit={(time) => setCursorState((current) => updateTimingCursor(current, cursor.id, { time }, duration))}
                  onDelete={() => setCursorState((current) => deleteTimingCursor(current, cursor.id))}
                />
              ))}
              {cellEdit && editedSignal && editedSegment && (
                <DataCellEditor
                  key={`${cellEdit.signalId}-${cellEdit.segmentIndex}`}
                  x={clamp(editedSegment.labelX - 220, LABEL_WIDTH, LABEL_WIDTH + PLOT_WIDTH - 440)}
                  y={editedRowTop + 4}
                  signalName={editedSignal.name}
                  segmentIndex={cellEdit.segmentIndex}
                  initialValue={cellEdit.initialValue}
                  initialColor={cellEdit.initialColor}
                  canMergeLeft={editedSegment.segmentIndex > 0}
                  canMergeRight={editedSegment.cellEnd < editedSegment.cellCount}
                  canSplit={editedSegment.merged}
                  onSave={commitCellEdit}
                  onMerge={mergeEditedCell}
                  onSplit={splitEditedCell}
                  onCancel={() => setCellEdit(null)}
                />
              )}
            </svg>
          </div>

          <footer className="canvas-footer">
            <span><i className="legend-dot delay" />圆点：延时</span>
            <span><i className="legend-dot high" />方块：时钟高电平</span>
            <span><i className="legend-dot period" />菱形：周期 / 数据间隔</span>
            <span><i className="legend-cursor" />虚线：可拖动 Cursor；上方添加、改色或删除</span>
            <span>↑ / ↓：选中时钟后，在左侧“时钟沿箭头”中添加</span>
            <span className="keyboard-hint">双击任意数据格可编辑名称与颜色、向左/向右合并或拆分 · 留空不显示</span>
            <span className="keyboard-hint">名称按原文保存；需要下标时选中数字，再点“₁ 下标”</span>
            <span className="keyboard-hint">数据格过密时请缩短时间范围以显示名称</span>
          </footer>
        </section>
      </div>

      <section className="archive-panel" aria-label="波形存档">
        <div className="archive-header">
          <div>
            <p className="eyebrow">Waveform Library</p>
            <h2>波形存档</h2>
            <p className="archive-description">保存当前画布，稍后可一键导入查看。</p>
          </div>
          <span className="count-badge">{snapshots.length} 个存档</span>
        </div>

        <div className="archive-toolbar">
          <label className="archive-name-field">
            <span>存档名称</span>
            <input
              value={snapshotName}
              placeholder={`例如：DDR 时序方案 ${snapshots.length + 1}`}
              onChange={(event) => setSnapshotName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') saveSnapshot();
              }}
            />
          </label>
          <button className="button button-primary" type="button" onClick={saveSnapshot}>保存当前画布</button>
          <button className="button" type="button" onClick={() => fileInputRef.current?.click()}>导入 JSON 文件</button>
          <input
            ref={fileInputRef}
            className="hidden-file-input"
            type="file"
            accept="application/json,.json"
            onChange={importSnapshotFile}
          />
        </div>

        {archiveMessage && <p className="archive-message" role="status">{archiveMessage}</p>}

        {snapshots.length ? (
          <div className="archive-list">
            {snapshots.map((snapshot) => (
              <article key={snapshot.id} className="archive-item">
                <div className="archive-item-heading">
                  <div>
                    <h3>{snapshot.name}</h3>
                    <time dateTime={snapshot.createdAt}>
                      {new Date(snapshot.createdAt).toLocaleString('zh-CN', {
                        month: '2-digit',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </time>
                  </div>
                  <span className="archive-kind-badge">{snapshot.signals.length} 行</span>
                </div>
                <p className="archive-item-meta">
                  范围 {formatTime(snapshot.duration)} ns · 吸附 {formatTime(snapshot.snap)} ns
                </p>
                <div className="archive-item-actions">
                  <button className="button button-small button-primary" type="button" onClick={() => loadSnapshot(snapshot)}>
                    导入查看
                  </button>
                  <button className="button button-small" type="button" onClick={() => exportSnapshot(snapshot)}>
                    导出 JSON
                  </button>
                  <button className="text-button danger" type="button" onClick={() => deleteSnapshot(snapshot.id)}>
                    删除
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="archive-empty">
            <strong>还没有存档</strong>
            <span>调整好波形后，输入名称并点击“保存当前画布”。</span>
          </div>
        )}
      </section>
      <footer className="legal-footer">
        <span>Copyright © 2026 WaveBench contributors.</span>
        <span>AGPL-3.0-only · 不提供任何担保</span>
        <a href="https://github.com/wangtudou624-code/wavebench-timing-editor" target="_blank" rel="noreferrer">源代码与许可证</a>
      </footer>
    </main>
  );
}
