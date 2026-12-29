import { useCallback, useEffect, useRef, useState } from 'react';
import ArchiveDrawer from './components/ArchiveDrawer.tsx';
import BitfieldCanvas from './components/BitfieldCanvas.tsx';
import BitfieldInspector from './components/BitfieldInspector.tsx';
import BitfieldList from './components/BitfieldList.tsx';
import CellPopover from './components/CellPopover.tsx';
import ExportModal from './components/ExportModal.tsx';
import { FitIcon, GridIcon, ZoomInIcon, ZoomOutIcon } from './components/Icons.tsx';
import Inspector from './components/Inspector.tsx';
import SignalList from './components/SignalList.tsx';
import TimingCanvas from './components/TimingCanvas.tsx';
import TopToolbar from './components/TopToolbar.tsx';
import {
  createPllCsrBitfieldTemplate,
  createRvvLoadBitfieldTemplate,
  mergeBitfieldWithNeighbor,
  normalizeBitfieldDocument,
  resetBitfieldWidths,
  splitBitfieldField,
  type BitfieldDocument,
  type BitfieldField,
} from './model/bitfield.ts';
import { markFreeAnnotationEndpoints } from './model/annotations.ts';
import { clampClockHigh, editClock, setClockArrow } from './model/clock-edges.ts';
import { moveView, previousView, timeWindow, viewLabel, type TimeRange, type TimeView, type ViewAction } from './model/time-view.ts';
import {
  DATA_CELL_COLORS,
  buildDataBoundaries,
  getCellGroup,
  getDataCellColor,
  getDataCellKind,
  getDataCellLabel,
  mergeDataCell,
  splitDataCell,
  updateDataCell,
} from './model/data-cells.ts';
import { BIT_DEFAULT_COLOR, CLOCK_COLOR, createBlankTemplate, createSerdesTemplate } from './model/defaults.ts';
import {
  createHistory,
  pushHistory,
  redoHistory,
  replacePresent,
  undoHistory,
  type HistoryState,
} from './model/history.ts';
import {
  deleteBitTransition,
  insertBitTransition,
  moveBitTransition,
  setBitSegmentLevel,
  toggleBitSegmentLevel,
} from './model/logic-signal.ts';
import {
  cloneDocument,
  normalizeDocument,
  normalizeSnapshot,
  safeStorageGet,
  safeStorageSet,
  serializeSnapshot,
} from './model/normalize.ts';
import {
  addTimingCursor,
  cursorDelta,
  deleteTimingCursor,
  formatFrequency,
  formatTime,
  normalizeCursorState,
  selectCursorPair,
  serializeCursorState,
  updateTimingCursor,
} from './model/timing-cursors.ts';
import {
  unitLabel,
  type BitLevel,
  type ClockArrowDirection,
  type DataCellKind,
  type DiagramDocument,
  type EditorTool,
  type SelectionState,
  type Signal,
  type SignalKind,
  type ThemeMode,
  type TimeUnit,
  type TimingAnnotation,
  type WaveSnapshot,
} from './model/types.ts';

const WORKSPACE_KEY = 'wavebench-workspace-v3';
const LEGACY_STATE_KEY_V2 = 'wavebench-state-v2';
const LEGACY_STATE_KEY_V1 = 'wavebench-state-v1';
const SNAPSHOTS_KEY = 'wavebench-snapshots-v1';
const THEME_KEY = 'wavebench-theme-v1';

type WorkspaceTab =
  | { id: string; kind: 'timing'; doc: DiagramDocument }
  | { id: string; kind: 'bitfield'; doc: BitfieldDocument };

type WorkspaceState = {
  tabs: WorkspaceTab[];
  activeTabId: string;
};

type CellPopoverState = {
  signalId: string;
  segmentIndex: number;
  clientX: number;
  clientY: number;
};

function createDefaultWorkspace(): WorkspaceState {
  const timingDoc = createSerdesTemplate();
  const bitfieldDoc = createRvvLoadBitfieldTemplate();
  return {
    tabs: [
      { id: 'tab-timing-1', kind: 'timing', doc: timingDoc },
      { id: 'tab-bf-1', kind: 'bitfield', doc: bitfieldDoc },
    ],
    activeTabId: 'tab-timing-1',
  };
}

function loadInitialWorkspace(): WorkspaceState {
  const savedV3 = safeStorageGet(WORKSPACE_KEY);
  if (savedV3) {
    try {
      const parsed = JSON.parse(savedV3) as { tabs?: unknown[]; activeTabId?: string };
      if (Array.isArray(parsed.tabs) && parsed.tabs.length > 0) {
        const tabs: WorkspaceTab[] = parsed.tabs.flatMap<WorkspaceTab>((raw, idx) => {
          if (!raw || typeof raw !== 'object') return [];
          const rec = raw as { id?: string; kind?: string; doc?: unknown };
          const id = typeof rec.id === 'string' && rec.id ? rec.id : `tab-${idx}`;
          if (rec.kind === 'bitfield') {
            const doc = normalizeBitfieldDocument(rec.doc);
            return doc ? [{ id, kind: 'bitfield' as const, doc }] : [];
          }
          const doc = normalizeDocument(rec.doc);
          return doc ? [{ id, kind: 'timing' as const, doc }] : [];
        });
        if (tabs.length > 0) {
          const activeTabId = tabs.some((t) => t.id === parsed.activeTabId) ? parsed.activeTabId! : tabs[0].id;
          return { tabs, activeTabId };
        }
      }
    } catch {
      // Fallback below
    }
  }

  // Migrate v2 / v1 timing state smoothly while adding the RVV Bitfield demo tab!
  const legacyRaw = safeStorageGet(LEGACY_STATE_KEY_V2) ?? safeStorageGet(LEGACY_STATE_KEY_V1);
  if (legacyRaw) {
    try {
      const migrated = normalizeDocument(JSON.parse(legacyRaw));
      if (migrated) {
        return {
          tabs: [
            { id: 'tab-timing-1', kind: 'timing', doc: migrated },
            { id: 'tab-bf-1', kind: 'bitfield', doc: createRvvLoadBitfieldTemplate() },
          ],
          activeTabId: 'tab-timing-1',
        };
      }
    } catch {
      // Fallback to fresh default
    }
  }

  return createDefaultWorkspace();
}

function loadInitialSnapshots(): WaveSnapshot[] {
  const raw = safeStorageGet(SNAPSHOTS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.map(normalizeSnapshot).filter((s): s is WaveSnapshot => s !== null);
    }
  } catch {
    // Ignore corrupted storage
  }
  return [];
}

function loadInitialTheme(): ThemeMode {
  return safeStorageGet(THEME_KEY) === 'dark' ? 'dark' : 'light';
}

export default function App() {
  const [history, setHistory] = useState<HistoryState<WorkspaceState>>(() => createHistory(loadInitialWorkspace()));
  const ws = history.present;
  const activeTab = ws.tabs.find((t) => t.id === ws.activeTabId) ?? ws.tabs[0];

  const [snapshots, setSnapshots] = useState<WaveSnapshot[]>(loadInitialSnapshots);
  const [theme, setTheme] = useState<ThemeMode>(loadInitialTheme);
  const [tool, setTool] = useState<EditorTool>('select');
  const [selection, setSelection] = useState<SelectionState>(() =>
    activeTab.kind === 'timing' && activeTab.doc.signals[0]
      ? { type: 'signal', signalId: activeTab.doc.signals[0].id }
      : null,
  );
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(() =>
    activeTab.kind === 'bitfield' ? activeTab.doc.fields[0]?.id ?? null : null,
  );
  const [view, setView] = useState<TimeView>(() => ({
    range: [0, activeTab.kind === 'timing' ? activeTab.doc.duration : 32], previous: [],
  }));
  const setViewRange = useCallback((range: TimeRange) => setView({ range, previous: [] }), []);
  const [artboardZoom, setArtboardZoom] = useState(1);
  const [showGrid, setShowGrid] = useState(true);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [hintsOpen, setHintsOpen] = useState(false);
  const [cellPopover, setCellPopover] = useState<CellPopoverState | null>(null);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const dragBaselineRef = useRef<WorkspaceState | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const hiddenImportRef = useRef<HTMLInputElement>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    safeStorageSet(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    const serialized = {
      activeTabId: ws.activeTabId,
      tabs: ws.tabs.map((tab) =>
        tab.kind === 'timing'
          ? {
              ...tab,
              doc: {
                ...tab.doc,
                ...serializeCursorState({ cursors: tab.doc.cursors, cursorPair: tab.doc.cursorPair }),
              },
            }
          : tab,
      ),
    };
    safeStorageSet(WORKSPACE_KEY, JSON.stringify(serialized));
  }, [ws]);

  useEffect(() => {
    const ok = safeStorageSet(SNAPSHOTS_KEY, JSON.stringify(snapshots.map(serializeSnapshot)));
    if (!ok && snapshots.length > 0) {
      notify('浏览器本地存储空间不足，请导出 JSON 文件备份');
    }
  }, [snapshots, notify]);

  const commitWs = useCallback((updater: (prev: WorkspaceState) => WorkspaceState) => {
    setHistory((prev) => pushHistory(prev, updater(prev.present)));
  }, []);

  const liveWs = useCallback((updater: (prev: WorkspaceState) => WorkspaceState) => {
    setHistory((prev) => replacePresent(prev, updater(prev.present)));
  }, []);

  const updateActiveTiming = useCallback(
    (updater: (doc: DiagramDocument) => DiagramDocument, live = false) => {
      const fn = live ? liveWs : commitWs;
      fn((prev) => ({
        ...prev,
        tabs: prev.tabs.map((tab) =>
          tab.id === prev.activeTabId && tab.kind === 'timing'
            ? { ...tab, doc: updater(tab.doc) }
            : tab,
        ),
      }));
    },
    [commitWs, liveWs],
  );

  const updateActiveBitfield = useCallback(
    (updater: (doc: BitfieldDocument) => BitfieldDocument, live = false) => {
      const fn = live ? liveWs : commitWs;
      fn((prev) => ({
        ...prev,
        tabs: prev.tabs.map((tab) =>
          tab.id === prev.activeTabId && tab.kind === 'bitfield'
            ? { ...tab, doc: updater(tab.doc) }
            : tab,
        ),
      }));
    },
    [commitWs, liveWs],
  );

  const handleBeginDragHistory = useCallback(() => {
    dragBaselineRef.current = ws;
  }, [ws]);

  const handleCommitDragHistory = useCallback(() => {
    const baseline = dragBaselineRef.current;
    dragBaselineRef.current = null;
    if (!baseline) return;
    setHistory((prev) => {
      if (Object.is(prev.present, baseline)) return prev;
      return pushHistory({ ...prev, present: baseline }, prev.present);
    });
  }, []);

  const handleUndo = useCallback(() => {
    setCellPopover(null);
    setHistory((prev) => undoHistory(prev));
  }, []);

  const handleRedo = useCallback(() => {
    setCellPopover(null);
    setHistory((prev) => redoHistory(prev));
  }, []);

  const handleArtboardZoomStep = useCallback((delta: number) => {
    setArtboardZoom((z) => Number(Math.min(2.5, Math.max(0.6, z + delta)).toFixed(2)));
  }, []);

  const activeTimingDoc = activeTab.kind === 'timing' ? activeTab.doc : null;
  const activeBitfieldDoc = activeTab.kind === 'bitfield' ? activeTab.doc : null;

  const duration = activeTimingDoc?.duration ?? 32;
  const [viewStart, viewEnd] = timeWindow(duration, ...view.range);
  useEffect(() => {
    setViewRange([0, duration]);
    setTool('select');
  }, [activeTab.id, duration, setViewRange]);
  const changeView = useCallback((start: number, end: number, action: ViewAction = 'zoom') => {
    const now = performance.now();
    const range = timeWindow(duration, start, end);
    setView((cur) => moveView(cur, range, action, now));
  }, [duration]);
  const backView = useCallback(() => {
    setTool('select');
    setView(previousView);
  }, []);
  const zoomPercent = Math.round(artboardZoom * 100);

  const handleZoomFit = useCallback(() => {
    setArtboardZoom(1);
    changeView(0, duration);
    setTool('select');
  }, [duration, changeView]);

  // Tab operations
  const handleSelectTab = (id: string) => {
    const target = ws.tabs.find((t) => t.id === id);
    if (!target) return;
    setCellPopover(null);
    setTool('select');
    liveWs((prev) => ({ ...prev, activeTabId: id }));
    if (target.kind === 'timing') {
      setViewRange([0, target.doc.duration]);
      setSelection(target.doc.signals[0] ? { type: 'signal', signalId: target.doc.signals[0].id } : null);
    } else {
      setSelectedFieldId(target.doc.fields[0]?.id ?? null);
    }
  };

  const handleNewTab = (kind: 'timing' | 'bitfield') => {
    const id = `tab-${kind}-${crypto.randomUUID().slice(0, 6)}`;
    const newTab: WorkspaceTab =
      kind === 'timing'
        ? { id, kind: 'timing', doc: createBlankTemplate() }
        : { id, kind: 'bitfield', doc: createPllCsrBitfieldTemplate() };
    commitWs((prev) => ({
      tabs: [...prev.tabs, newTab],
      activeTabId: id,
    }));
    setTool('select');
    setArtboardZoom(1);
    if (newTab.kind === 'timing') {
      setViewRange([0, newTab.doc.duration]);
      setSelection(newTab.doc.signals[0] ? { type: 'signal', signalId: newTab.doc.signals[0].id } : null);
    } else {
      setSelectedFieldId(newTab.doc.fields[0]?.id ?? null);
    }
    notify(kind === 'timing' ? '已新建时序波形图标签' : '已新建寄存器位域图标签');
  };

  const handleCloseTab = (id: string) => {
    if (ws.tabs.length <= 1) return;
    commitWs((prev) => {
      const idx = prev.tabs.findIndex((t) => t.id === id);
      const remaining = prev.tabs.filter((t) => t.id !== id);
      const nextActive =
        prev.activeTabId === id
          ? remaining[Math.max(0, idx - 1)].id
          : prev.activeTabId;
      return { tabs: remaining, activeTabId: nextActive };
    });
  };

  const handleRenameTab = (id: string, title: string) => {
    commitWs((prev) => ({
      ...prev,
      tabs: prev.tabs.map((tab) =>
        tab.id === id
          ? tab.kind === 'timing'
            ? { ...tab, doc: { ...tab.doc, title } }
            : { ...tab, doc: { ...tab.doc, title } }
          : tab,
      ),
    }));
  };

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTyping = Boolean(target && target.matches('input, textarea, select, [contenteditable]'));

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !isTyping) {
        event.preventDefault();
        if (event.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y' && !isTyping) {
        event.preventDefault();
        handleRedo();
        return;
      }
      if (event.key === 'Escape') {
        const hadOverlay = Boolean(cellPopover || libraryOpen || exportOpen || hintsOpen);
        const hadNonSelectTool = tool !== 'select';
        setCellPopover(null);
        setLibraryOpen(false);
        setExportOpen(false);
        setHintsOpen(false);
        setTool('select');
        if (!isTyping && !hadOverlay && !hadNonSelectTool) {
          setSelectedFieldId(null);
          setSelection(null);
        }
        return;
      }
      if (isTyping || event.isComposing || event.ctrlKey || event.metaKey || event.altKey
          || libraryOpen || hintsOpen || exportOpen || cellPopover) return;

      if (event.code === 'Space') {
        event.preventDefault();
        setSpacePressed(true);
        return;
      }

      if (event.key === '0') { handleZoomFit(); return; }
      if (event.key === '=' || event.key === '+') { handleArtboardZoomStep(0.15); return; }
      if (event.key === '-') { handleArtboardZoomStep(-0.15); return; }

      if (!activeTimingDoc) return;

      const lower = event.key.toLowerCase();
      if (lower === 'z' || lower === 'f') {
        event.preventDefault();
        if (event.repeat) return;
        if (lower === 'z' && event.shiftKey) backView();
        else if (lower === 'z') setTool('zoom');
        else { changeView(0, duration); setTool('select'); }
        return;
      }
      if (lower === 'v') { setTool('select'); return; }
      if (lower === 'b') { setTool('bit'); return; }
      if (lower === 'd') { setTool('annotate-dim'); return; }
      if (lower === 'a') { setTool('annotate-causal'); return; }
      if (lower === 'c') { setTool('cursor'); return; }
      if (lower === 'g') { setTool('gap'); return; }

      if ((event.key === 'Delete' || event.key === 'Backspace') && selection) {
        if (selection.type === 'annotation') {
          event.preventDefault();
          updateActiveTiming((prev) => ({
            ...prev,
            annotations: prev.annotations.filter((a) => a.id !== selection.annotationId),
          }));
          setSelection(null);
        } else if (selection.type === 'cursor') {
          event.preventDefault();
          updateActiveTiming((prev) => {
            const nextCur = deleteTimingCursor({ cursors: prev.cursors, cursorPair: prev.cursorPair }, selection.cursorId);
            return { ...prev, ...nextCur };
          });
          setSelection(null);
        } else if (selection.type === 'gap') {
          event.preventDefault();
          updateActiveTiming((prev) => ({
            ...prev,
            gaps: (prev.gaps ?? []).filter((g) => g.id !== selection.gapId),
          }));
          setSelection(null);
        }
        return;
      }

      if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && selection?.type === 'signal') {
        const sig = activeTimingDoc.signals.find((s) => s.id === selection.signalId);
        if (!sig || sig.locked || sig.kind === 'bit') return;
        event.preventDefault();
        const delta = event.key === 'ArrowRight' ? activeTimingDoc.snap : -activeTimingDoc.snap;
        updateActiveTiming((prev) => ({
          ...prev,
          signals: prev.signals.map((s) =>
            s.id === sig.id
              ? { ...s, delay: Math.min(prev.duration, Math.max(0, Number((s.delay + delta).toFixed(9)))) }
              : s,
          ),
        }));
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') setSpacePressed(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [handleUndo, handleRedo, handleZoomFit, handleArtboardZoomStep, activeTimingDoc, selection, tool, updateActiveTiming,
    duration, changeView, backView, libraryOpen, hintsOpen, exportOpen, cellPopover]);

  // ==================== TIMING HANDLERS ====================
  const handleAddSignal = (kind: SignalKind) => {
    if (!activeTimingDoc) return;
    const id = `sig-${crypto.randomUUID().slice(0, 8)}`;
    const count = activeTimingDoc.signals.filter((s) => s.kind === kind).length + 1;
    const next: Signal =
      kind === 'clock'
        ? { id, name: `CLK_${count}`, kind: 'clock', period: 4, high: 2, delay: 0, color: CLOCK_COLOR }
        : kind === 'bit'
          ? {
              id,
              name: `CTRL_${count}`,
              kind: 'bit',
              bitEdgeStyle: 'vertical',
              period: 4,
              high: 2,
              delay: 0,
              color: BIT_DEFAULT_COLOR,
              transitions: [
                { time: 0, level: '0' },
                { time: Number(Math.min(activeTimingDoc.duration / 4, 4).toFixed(9)), level: '1' },
                { time: Number(Math.min((activeTimingDoc.duration * 3) / 4, 16).toFixed(9)), level: '0' },
              ],
            }
          : {
              id,
              name: `DATA_${count}`,
              kind: 'data',
              period: 8,
              high: 4,
              delay: 0,
              color: DATA_CELL_COLORS[(count - 1) % DATA_CELL_COLORS.length].value,
              cellLabels: { 0: 'D0', 1: 'D1' },
            };
    updateActiveTiming((prev) => ({ ...prev, signals: [...prev.signals, next] }));
    setSelection({ type: 'signal', signalId: id });
  };

  const applyTimingPatch = (
    prev: DiagramDocument,
    id: string,
    patch: Partial<Pick<Signal, 'period' | 'high' | 'delay'>>,
  ): DiagramDocument => ({
    ...prev,
    signals: prev.signals.map((s) => {
      if (s.id !== id) return s;
      const period = patch.period !== undefined
        ? Math.min(prev.duration, Math.max(Math.min(prev.snap, 0.001), patch.period))
        : s.period;
      const rawHigh = patch.high !== undefined ? patch.high : s.high;
      const high = s.kind === 'clock' ? clampClockHigh(rawHigh, period) : rawHigh;
      const delay = patch.delay !== undefined ? Math.min(prev.duration, Math.max(0, patch.delay)) : s.delay;
      return { ...s, period, high, delay };
    }),
  });

  const handleAddCursor = (preferredTime?: number) => {
    const id = `cursor-${crypto.randomUUID().slice(0, 8)}`;
    updateActiveTiming((prev) => {
      const nextCur = addTimingCursor(
        { cursors: prev.cursors, cursorPair: prev.cursorPair },
        prev.duration,
        id,
        prev.snap,
        preferredTime,
      );
      return { ...prev, ...nextCur };
    });
    setSelection({ type: 'cursor', cursorId: id });
  };

  const handlePlaceGap = (time: number) => {
    const id = `gap-${crypto.randomUUID().slice(0, 8)}`;
    updateActiveTiming((prev) => ({
      ...prev,
      gaps: [...(prev.gaps ?? []), { id, time }],
    }));
    setSelection({ type: 'gap', gapId: id });
    setTool('select');
    notify(`已在 ${formatTime(time)} ${unitLabel(activeTimingDoc?.unit ?? 'ns')} 添加省略断层 //`);
  };

  // ==================== BITFIELD HANDLERS ====================
  const handleAddBitfieldField = (reserved = false) => {
    if (!activeBitfieldDoc) return;
    const id = `bf-${crypto.randomUUID().slice(0, 8)}`;
    const used = activeBitfieldDoc.fields.reduce((s, f) => s + f.bits, 0);
    const remaining = Math.max(1, Math.min(4, activeBitfieldDoc.totalBits - used || 2));
    const nextField: BitfieldField = {
      id,
      bits: remaining,
      name: reserved ? 'Reserved' : `F_${activeBitfieldDoc.fields.length + 1}`,
      attr: reserved ? 'RO' : 'RW',
      reset: '0',
      note: '',
      color: reserved ? 'white' : 'blue',
      reserved: reserved || undefined,
    };
    updateActiveBitfield((prev) => ({ ...prev, fields: [...prev.fields, nextField] }));
    setSelectedFieldId(id);
  };

  // ==================== SAVE / IMPORT / EXPORT JSON ====================
  const handleSaveSnapshot = (name = '') => {
    if (!activeTimingDoc) {
      notify('位域图已自动保存在标签页，可通过“文件 → 导出当前 JSON”备份');
      return;
    }
    const snap: WaveSnapshot = {
      ...cloneDocument(activeTimingDoc),
      id: `snapshot-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: name.trim() || `${activeTimingDoc.title || '波形存档'} ${snapshots.length + 1}`,
      createdAt: new Date().toISOString(),
    };
    setSnapshots((prev) => [snap, ...prev].slice(0, 100));
    notify(`已保存存档「${snap.name}」`);
  };

  const handleExportCurrentJson = () => {
    const payload =
      activeTab.kind === 'timing'
        ? {
            ...activeTab.doc,
            ...serializeCursorState({ cursors: activeTab.doc.cursors, cursorPair: activeTab.doc.cursorPair }),
          }
        : { kind: 'bitfield', ...activeTab.doc };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeTab.doc.title.replace(/[\\/:*?"<>|]/g, '-') || 'wavebench'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('已导出 JSON 文件');
  };

  const handleImportFile = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
      // Support importing Bitfield JSON too!
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed.kind === 'bitfield') {
        const bf = normalizeBitfieldDocument(parsed);
        if (bf) {
          const id = `tab-bf-${crypto.randomUUID().slice(0, 6)}`;
          commitWs((prev) => ({ tabs: [...prev.tabs, { id, kind: 'bitfield', doc: bf }], activeTabId: id }));
          setSelectedFieldId(bf.fields[0]?.id ?? null);
          notify(`已导入位域图「${bf.title}」`);
          setLibraryOpen(false);
          return;
        }
      }
      const candidates = Array.isArray(parsed) ? parsed : [parsed];
      const imported = candidates
        .map(normalizeSnapshot)
        .filter((s): s is WaveSnapshot => s !== null)
        .map((s, idx) => ({
          ...s,
          id: `snapshot-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        }));
      if (!imported.length) {
        notify('导入失败：文件中无有效波形或位域数据');
        return;
      }
      setSnapshots((prev) => [...imported, ...prev].slice(0, 100));
      const id = `tab-timing-${crypto.randomUUID().slice(0, 6)}`;
      commitWs((prev) => ({
        tabs: [...prev.tabs, { id, kind: 'timing', doc: cloneDocument(imported[0]) }],
        activeTabId: id,
      }));
      setViewRange([0, imported[0].duration]);
      setLibraryOpen(false);
      notify(`已导入「${imported[0].name}」`);
    } catch {
      notify('导入失败：请选择有效的 WaveBench JSON 文件');
    }
  };

  const selectedSignalId =
    selection?.type === 'signal' || selection?.type === 'cell' || selection?.type === 'bit-segment'
      ? selection.signalId
      : null;

  const popoverSignal =
    activeTimingDoc && cellPopover
      ? activeTimingDoc.signals.find((s) => s.id === cellPopover.signalId && s.kind === 'data') ?? null
      : null;
  const popoverCellCount =
    activeTimingDoc && popoverSignal ? buildDataBoundaries(popoverSignal, activeTimingDoc.duration).length - 1 : 0;
  const popoverGroup = popoverSignal && cellPopover ? getCellGroup(popoverSignal, cellPopover.segmentIndex) : undefined;
  const popoverEnd = popoverGroup ? popoverGroup.end : (cellPopover?.segmentIndex ?? 0) + 1;

  const activeBitfieldField = activeBitfieldDoc?.fields.find((f) => f.id === selectedFieldId) ?? null;
  const uLabel = activeTimingDoc ? unitLabel(activeTimingDoc.unit) : 'ns';
  const delta = activeTimingDoc ? cursorDelta({ cursors: activeTimingDoc.cursors, cursorPair: activeTimingDoc.cursorPair }) : null;
  const freq = activeTimingDoc ? formatFrequency(delta, activeTimingDoc.unit) : null;

  return (
    <div className="wb-shell">
      <TopToolbar
        tabs={ws.tabs.map((t) => ({ id: t.id, kind: t.kind, title: t.doc.title }))}
        activeTabId={activeTab.id}
        activeKind={activeTab.kind}
        tool={tool}
        unit={activeTimingDoc?.unit ?? 'ns'}
        theme={theme}
        canUndo={history.past.length > 0}
        canRedo={history.future.length > 0}
        leftOpen={leftOpen}
        rightOpen={rightOpen}
        showGrid={showGrid}
        cursorState={
          activeTimingDoc
            ? { cursors: activeTimingDoc.cursors, cursorPair: activeTimingDoc.cursorPair }
            : undefined
        }
        selectedCursorId={selection?.type === 'cursor' ? selection.cursorId : null}
        viewSpan={activeTimingDoc ? viewEnd - viewStart : undefined}
        bitfieldTotalBits={activeBitfieldDoc?.totalBits}
        bitfieldMsbLeft={activeBitfieldDoc?.msbLeft}
        bitfieldShowAttr={activeBitfieldDoc?.showAttrRow}
        canSplitBitfield={Boolean(activeBitfieldField && activeBitfieldField.bits >= 2)}
        onSelectTab={handleSelectTab}
        onCloseTab={handleCloseTab}
        onNewTab={handleNewTab}
        onRenameTab={handleRenameTab}
        onToolChange={setTool}
        onUnitChange={(unit: TimeUnit) => updateActiveTiming((prev) => ({ ...prev, unit }))}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onToggleGrid={() => setShowGrid((v) => !v)}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onZoomFit={handleZoomFit}
        onToggleLeft={() => setLeftOpen((v) => !v)}
        onToggleRight={() => setRightOpen((v) => !v)}
        onOpenLibrary={() => setLibraryOpen(true)}
        onQuickSave={() => handleSaveSnapshot('')}
        onOpenExport={() => setExportOpen(true)}
        onImportJson={() => hiddenImportRef.current?.click()}
        onExportJson={handleExportCurrentJson}
        onSelectCursor={(cursorId) => setSelection({ type: 'cursor', cursorId })}
        onAddCursor={() => handleAddCursor()}
        onDeleteCursor={(cursorId) => {
          updateActiveTiming((prev) => ({
            ...prev,
            ...deleteTimingCursor({ cursors: prev.cursors, cursorPair: prev.cursorPair }, cursorId),
          }));
          if (selection?.type === 'cursor' && selection.cursorId === cursorId) setSelection(null);
        }}
        onPairChange={(side, id) =>
          updateActiveTiming((prev) => ({
            ...prev,
            ...selectCursorPair({ cursors: prev.cursors, cursorPair: prev.cursorPair }, side, id),
          }))
        }
        onAddBitfieldField={handleAddBitfieldField}
        onSplitBitfieldField={() => {
          if (selectedFieldId) updateActiveBitfield((prev) => splitBitfieldField(prev, selectedFieldId));
        }}
        onBitfieldPresetBits={(bw) => updateActiveBitfield((prev) => ({ ...prev, totalBits: bw, lanes: bw >= 64 ? 2 : 1 }))}
        onBitfieldToggleMsb={() => updateActiveBitfield((prev) => ({ ...prev, msbLeft: !prev.msbLeft }))}
        onBitfieldToggleAttr={() => updateActiveBitfield((prev) => ({ ...prev, showAttrRow: !prev.showAttrRow }))}
      />

      <input
        ref={hiddenImportRef}
        type="file"
        accept="application/json,.json"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) handleImportFile(f);
        }}
      />

      {/* MAIN 3-PANE WORKSPACE */}
      <div className={`wb-workspace ${leftOpen ? '' : 'left-collapsed'} ${rightOpen ? '' : 'right-collapsed'}`}>
        {activeTimingDoc ? (
          <>
            <SignalList
              signals={activeTimingDoc.signals}
              selectedSignalId={selectedSignalId}
              onSelect={(signalId) => setSelection({ type: 'signal', signalId })}
              onAdd={handleAddSignal}
              onReorder={(signalId, targetId, edge) => {
                if (signalId === targetId) return;
                updateActiveTiming((prev) => {
                  const from = prev.signals.findIndex((s) => s.id === signalId);
                  if (from < 0) return prev;
                  const next = [...prev.signals];
                  const [moved] = next.splice(from, 1);
                  const to = next.findIndex((s) => s.id === targetId);
                  if (to < 0) return prev;
                  next.splice(to + (edge === 'after' ? 1 : 0), 0, moved);
                  return { ...prev, signals: next };
                });
              }}
              onMoveByKeyboard={(signalId, dir) => {
                updateActiveTiming((prev) => {
                  const from = prev.signals.findIndex((s) => s.id === signalId);
                  const to = from + dir;
                  if (from < 0 || to < 0 || to >= prev.signals.length) return prev;
                  const next = [...prev.signals];
                  [next[from], next[to]] = [next[to], next[from]];
                  return { ...prev, signals: next };
                });
              }}
              onToggleHidden={(id) =>
                updateActiveTiming((prev) => ({
                  ...prev,
                  signals: prev.signals.map((s) => (s.id === id ? { ...s, hidden: !s.hidden } : s)),
                }))
              }
              onDuplicate={(id) => {
                const src = activeTimingDoc.signals.find((s) => s.id === id);
                if (!src) return;
                const copy: Signal = {
                  ...structuredClone(src),
                  id: `sig-${crypto.randomUUID().slice(0, 8)}`,
                  name: `${src.name}_copy`,
                  locked: undefined,
                };
                updateActiveTiming((prev) => {
                  const idx = prev.signals.findIndex((s) => s.id === id);
                  const next = [...prev.signals];
                  next.splice(idx + 1, 0, copy);
                  return { ...prev, signals: next };
                });
                setSelection({ type: 'signal', signalId: copy.id });
              }}
              onDelete={(id) => {
                const t = activeTimingDoc.signals.find((s) => s.id === id);
                if (!t || t.locked || activeTimingDoc.signals.length <= 1) return;
                updateActiveTiming((prev) => ({
                  ...prev,
                  signals: prev.signals.filter((s) => s.id !== id),
                  annotations: prev.annotations.filter((a) => a.fromSignalId !== id && a.toSignalId !== id),
                }));
                setSelection(null);
              }}
            />

            <div className="wb-canvas-column">
              <TimingCanvas
                key={activeTab.id}
                doc={activeTimingDoc}
                theme={theme}
                tool={tool}
                selection={selection}
                viewStart={viewStart}
                viewEnd={viewEnd}
                artboardZoom={artboardZoom}
                showGrid={showGrid}
                spacePressed={spacePressed}
                onSelect={setSelection}
                onHoverTime={setHoverTime}
                onViewportChange={changeView}
                onZoomTool={() => setTool((t) => t === 'zoom' ? 'select' : 'zoom')}
                onBackView={backView}
                canBackView={view.previous.length > 0}
                onClockEdit={(id, action, start, end) => updateActiveTiming((prev) => ({
                  ...prev,
                  signals: prev.signals.map((signal) =>
                    signal.id === id && signal.kind === 'clock' && !signal.locked
                      ? { ...signal, clockLevels: editClock(signal, prev.duration, action, start, end) }
                      : signal),
                }))}
                onArtboardZoomChange={setArtboardZoom}
                onBeginDragHistory={handleBeginDragHistory}
                onCommitDragHistory={handleCommitDragHistory}
                onSignalTimingLive={(id, patch) => updateActiveTiming((prev) => applyTimingPatch(prev, id, patch), true)}
                onBitTransitionMoveLive={(id, idx, t) =>
                  updateActiveTiming(
                    (prev) => ({
                      ...prev,
                      signals: prev.signals.map((s) =>
                        s.id === id && s.kind === 'bit'
                          ? { ...s, transitions: moveBitTransition(s.transitions, idx, t, prev.duration) }
                          : s,
                      ),
                    }),
                    true,
                  )
                }
                onBitTransitionInsert={(id, t) =>
                  updateActiveTiming((prev) => ({
                    ...prev,
                    signals: prev.signals.map((s) =>
                      s.id === id && s.kind === 'bit'
                        ? { ...s, transitions: insertBitTransition(s.transitions, t, prev.duration) }
                        : s,
                    ),
                  }))
                }
                onBitSegmentToggle={(id, idx) =>
                  updateActiveTiming((prev) => ({
                    ...prev,
                    signals: prev.signals.map((s) =>
                      s.id === id && s.kind === 'bit'
                        ? { ...s, transitions: toggleBitSegmentLevel(s.transitions, idx, prev.duration) }
                        : s,
                    ),
                  }))
                }
                onClockArrowEdit={(signalId, edgeKey, action: ClockArrowDirection | 'erase') =>
                  updateActiveTiming((prev) => ({
                    ...prev,
                    signals: prev.signals.map((s) =>
                      s.id === signalId && s.kind === 'clock'
                        ? { ...s, clockArrows: setClockArrow(s.clockArrows, edgeKey, action) }
                        : s,
                    ),
                  }))
                }
                onOpenCellPopover={(signalId, segmentIndex, clientX, clientY) =>
                  setCellPopover({ signalId, segmentIndex, clientX, clientY })
                }
                onCursorCommit={(id, time) =>
                  updateActiveTiming((prev) => ({
                    ...prev,
                    ...updateTimingCursor({ cursors: prev.cursors, cursorPair: prev.cursorPair }, id, { time }, prev.duration),
                  }))
                }
                onCursorDelete={(id) =>
                  updateActiveTiming((prev) => ({
                    ...prev,
                    ...deleteTimingCursor({ cursors: prev.cursors, cursorPair: prev.cursorPair }, id),
                  }))
                }
                onCursorPlace={(t) => {
                  handleAddCursor(t);
                  setTool('select');
                }}
                onGapPlace={handlePlaceGap}
                onGapMoveLive={(gapId, time) =>
                  updateActiveTiming(
                    (prev) => ({
                      ...prev,
                      gaps: (prev.gaps ?? []).map((g) => (g.id === gapId ? { ...g, time } : g)),
                    }),
                    true,
                  )
                }
                onAnnotationCreate={(ann: Omit<TimingAnnotation, 'id'>) => {
                  const id = `ann-${crypto.randomUUID().slice(0, 8)}`;
                  updateActiveTiming((prev) => ({
                    ...prev,
                    annotations: [
                      ...prev.annotations,
                      markFreeAnnotationEndpoints({ ...ann, id }, prev.signals, prev.duration),
                    ],
                  }));
                  setSelection({ type: 'annotation', annotationId: id });
                  setTool('select');
                  notify('已添加时序标注，可在右侧面板微调文字或拖动偏移');
                }}
                onAnnotationOffsetLive={(id, offset) =>
                  updateActiveTiming(
                    (prev) => ({
                      ...prev,
                      annotations: prev.annotations.map((a) => (a.id === id ? { ...a, offset } : a)),
                    }),
                    true,
                  )
                }
                onAddSignal={handleAddSignal}
                onUpdateTitle={(title) => updateActiveTiming((prev) => ({ ...prev, title }))}
                onExitTool={() => setTool('select')}
              />
            </div>

            <Inspector
              doc={activeTimingDoc}
              selection={selection}
              onUpdateTitle={(title) => updateActiveTiming((prev) => ({ ...prev, title }))}
              onUpdateDuration={(nextDuration) => {
                updateActiveTiming((prev) => {
                  const cur = normalizeCursorState({ cursors: prev.cursors, cursorPair: prev.cursorPair }, nextDuration);
                  return { ...prev, duration: nextDuration, snap: Math.min(prev.snap, nextDuration), ...cur };
                });
                setViewRange([0, nextDuration]);
              }}
              onUpdateSnap={(snap) => updateActiveTiming((prev) => ({ ...prev, snap }))}
              onUpdateSignalNameStyle={(patch) =>
                updateActiveTiming((prev) => ({ ...prev, ...patch }))
              }
              onUpdateSignalMeta={(id, patch) =>
                updateActiveTiming((prev) => ({
                  ...prev,
                  signals: prev.signals.map((s) => (s.id === id ? { ...s, ...patch } : s)),
                }))
              }
              onUpdateSignalTiming={(id, patch) => updateActiveTiming((prev) => applyTimingPatch(prev, id, patch))}
              onDeleteSignal={(id) => {
                const t = activeTimingDoc.signals.find((s) => s.id === id);
                if (!t || t.locked || activeTimingDoc.signals.length <= 1) return;
                updateActiveTiming((prev) => ({
                  ...prev,
                  signals: prev.signals.filter((s) => s.id !== id),
                  annotations: prev.annotations.filter((a) => a.fromSignalId !== id && a.toSignalId !== id),
                }));
                setSelection(null);
              }}
              onUpdateCell={(signalId, segmentIndex, label, color, kind: DataCellKind) =>
                updateActiveTiming((prev) => ({
                  ...prev,
                  signals: prev.signals.map((s) =>
                    s.id === signalId && s.kind === 'data' ? updateDataCell(s, segmentIndex, label, color, kind) : s,
                  ),
                }))
              }
              onMergeCell={(signalId, segmentIndex, direction) =>
                updateActiveTiming((prev) => ({
                  ...prev,
                  signals: prev.signals.map((s) => {
                    if (s.id !== signalId || s.kind !== 'data') return s;
                    const visibleCount = buildDataBoundaries(s, prev.duration).length - 1;
                    return mergeDataCell(s, segmentIndex, direction, visibleCount);
                  }),
                }))
              }
              onSplitCell={(signalId, segmentIndex) =>
                updateActiveTiming((prev) => ({
                  ...prev,
                  signals: prev.signals.map((s) =>
                    s.id === signalId && s.kind === 'data' ? splitDataCell(s, segmentIndex) : s,
                  ),
                }))
              }
              onSetBitLevel={(signalId, segIndex, level: BitLevel) =>
                updateActiveTiming((prev) => ({
                  ...prev,
                  signals: prev.signals.map((s) =>
                    s.id === signalId && s.kind === 'bit'
                      ? { ...s, transitions: setBitSegmentLevel(s.transitions, segIndex, level, prev.duration) }
                      : s,
                  ),
                }))
              }
              onMoveBitTransition={(signalId, transIndex, time) =>
                updateActiveTiming((prev) => ({
                  ...prev,
                  signals: prev.signals.map((s) =>
                    s.id === signalId && s.kind === 'bit'
                      ? { ...s, transitions: moveBitTransition(s.transitions, transIndex, time, prev.duration) }
                      : s,
                  ),
                }))
              }
              onDeleteBitTransition={(signalId, transIndex) =>
                updateActiveTiming((prev) => ({
                  ...prev,
                  signals: prev.signals.map((s) =>
                    s.id === signalId && s.kind === 'bit'
                      ? { ...s, transitions: deleteBitTransition(s.transitions, transIndex, prev.duration) }
                      : s,
                  ),
                }))
              }
              onInsertBitTransition={(signalId, time) =>
                updateActiveTiming((prev) => ({
                  ...prev,
                  signals: prev.signals.map((s) =>
                    s.id === signalId && s.kind === 'bit'
                      ? { ...s, transitions: insertBitTransition(s.transitions, time, prev.duration) }
                      : s,
                  ),
                }))
              }
              onUpdateAnnotation={(id, patch) =>
                updateActiveTiming((prev) => ({
                  ...prev,
                  annotations: prev.annotations.map((a) => {
                    if (a.id !== id) return a;
                    const updated = { ...a, ...patch };
                    if (patch.fromTime !== undefined || patch.toTime !== undefined) {
                      return markFreeAnnotationEndpoints(
                        {
                          ...updated,
                          freeFrom: patch.fromTime !== undefined ? undefined : updated.freeFrom,
                          freeTo: patch.toTime !== undefined ? undefined : updated.freeTo,
                        },
                        prev.signals,
                        prev.duration,
                      );
                    }
                    return updated;
                  }),
                }))
              }
              onDeleteAnnotation={(id) => {
                updateActiveTiming((prev) => ({ ...prev, annotations: prev.annotations.filter((a) => a.id !== id) }));
                setSelection(null);
              }}
              onUpdateCursor={(id, patch) =>
                updateActiveTiming((prev) => ({
                  ...prev,
                  ...updateTimingCursor({ cursors: prev.cursors, cursorPair: prev.cursorPair }, id, patch, prev.duration),
                }))
              }
              onDeleteCursor={(id) => {
                updateActiveTiming((prev) => ({
                  ...prev,
                  ...deleteTimingCursor({ cursors: prev.cursors, cursorPair: prev.cursorPair }, id),
                }));
                setSelection(null);
              }}
              onUpdateGap={(id, patch) =>
                updateActiveTiming((prev) => ({
                  ...prev,
                  gaps: (prev.gaps ?? []).map((g) => (g.id === id ? { ...g, ...patch } : g)),
                }))
              }
              onDeleteGap={(id) => {
                updateActiveTiming((prev) => ({
                  ...prev,
                  gaps: (prev.gaps ?? []).filter((g) => g.id !== id),
                }));
                setSelection(null);
              }}
            />
          </>
        ) : activeBitfieldDoc ? (
          <>
            <BitfieldList
              doc={activeBitfieldDoc}
              theme={theme}
              selectedFieldId={selectedFieldId}
              onSelectField={setSelectedFieldId}
              onAddField={handleAddBitfieldField}
              onDeleteField={(id) => {
                if (activeBitfieldDoc.fields.length <= 1) return;
                updateActiveBitfield((prev) => ({ ...prev, fields: prev.fields.filter((f) => f.id !== id) }));
                setSelectedFieldId(null);
              }}
            />

            <div className="wb-canvas-column">
              <BitfieldCanvas
                doc={activeBitfieldDoc}
                theme={theme}
                artboardZoom={artboardZoom}
                selectedFieldId={selectedFieldId}
                showGrid={showGrid}
                onSelectField={setSelectedFieldId}
                onAddField={handleAddBitfieldField}
                onUpdateTitle={(title) => updateActiveBitfield((prev) => ({ ...prev, title }))}
                onUpdateDoc={(patch, live) => updateActiveBitfield((prev) => ({ ...prev, ...patch }), live)}
                onResizeLaneWidths={(weightsById, live) =>
                  updateActiveBitfield(
                    (prev) => ({
                      ...prev,
                      fields: prev.fields.map((f) =>
                        weightsById[f.id] !== undefined ? { ...f, widthWeight: weightsById[f.id] } : f,
                      ),
                    }),
                    live,
                  )
                }
                onResetWidths={() => {
                  updateActiveBitfield((prev) => resetBitfieldWidths(prev));
                  notify('已恢复默认比例');
                }}
                onArtboardZoomChange={setArtboardZoom}
              />
            </div>

            <BitfieldInspector
              doc={activeBitfieldDoc}
              selectedFieldId={selectedFieldId}
              onUpdateDoc={(patch) => updateActiveBitfield((prev) => ({ ...prev, ...patch }))}
              onUpdateField={(id, patch) =>
                updateActiveBitfield((prev) => ({
                  ...prev,
                  fields: prev.fields.map((f) => (f.id === id ? { ...f, ...patch } : f)),
                }))
              }
              onSplitField={(id) => updateActiveBitfield((prev) => splitBitfieldField(prev, id))}
              onMergeField={(id, dir) => updateActiveBitfield((prev) => mergeBitfieldWithNeighbor(prev, id, dir))}
              onMoveField={(id, dir) =>
                updateActiveBitfield((prev) => {
                  const idx = prev.fields.findIndex((f) => f.id === id);
                  const to = idx + dir;
                  if (idx < 0 || to < 0 || to >= prev.fields.length) return prev;
                  const next = [...prev.fields];
                  [next[idx], next[to]] = [next[to], next[idx]];
                  return { ...prev, fields: next };
                })
              }
              onDeleteField={(id) => {
                if (activeBitfieldDoc.fields.length <= 1) return;
                updateActiveBitfield((prev) => ({ ...prev, fields: prev.fields.filter((f) => f.id !== id) }));
                setSelectedFieldId(null);
              }}
            />
          </>
        ) : null}
      </div>

      {/* ANALOG CANVAS BOTTOM STATUS BAR WITH FLOATING RIGHT PILLS */}
      <footer className="wb-statusbar">
        <div className="wb-status-group">
          <span>
            {activeTimingDoc ? (
              hoverTime !== null ? (
                <>t = {viewLabel(hoverTime, viewEnd - viewStart)} {uLabel}</>
              ) : (
                `${activeTimingDoc.title} · 本地已自动保存 · Snap ${formatTime(activeTimingDoc.snap)} ${uLabel}`
              )
            ) : (
              `${activeBitfieldDoc?.title ?? 'Bitfield'} · ${activeBitfieldDoc?.totalBits ?? 32}-bit 位域模式`
            )}
          </span>
          {delta !== null && (
            <span>
              · Δt = {formatTime(delta, viewEnd - viewStart)} {uLabel}
              {freq ? ` (${freq})` : ''}
            </span>
          )}
        </div>

        <div className="wb-status-group">
          <a href="https://github.com/JesseWang-IC/wavebench-timing-editor" target="_blank" rel="noreferrer">
            GitHub · AGPL-3.0
          </a>

          <button type="button" className="wb-status-pill" onClick={() => setHintsOpen((v) => !v)}>
            快捷键
          </button>

          <button
            type="button"
            className={`wb-status-pill ${showGrid ? 'is-active' : ''}`}
            onClick={() => setShowGrid((v) => !v)}
          >
            <GridIcon size={11} /> 网格 {showGrid ? '开' : '关'}
          </button>

          <div className="wb-status-zoom-group" aria-label="画板整体缩放">
            <button
              type="button"
              className="wb-status-zoom-btn"
              title="缩小画板 (Ctrl+滚轮 / -)"
              aria-label="缩小画板"
              onClick={() => handleArtboardZoomStep(-0.2)}
            >
              <ZoomOutIcon size={11} />
            </button>
            <span className="wb-status-zoom-val">{zoomPercent}%</span>
            <button
              type="button"
              className="wb-status-zoom-btn"
              title="放大画板 (Ctrl+滚轮 / +)"
              aria-label="放大画板"
              onClick={() => handleArtboardZoomStep(0.2)}
            >
              <ZoomInIcon size={11} />
            </button>
            <button
              type="button"
              className="wb-status-zoom-btn"
              title="重置缩放为 100% (0)"
              aria-label="重置缩放"
              onClick={handleZoomFit}
            >
              <FitIcon size={11} />
            </button>
          </div>
        </div>
      </footer>

      {/* Viewport-clamped floating Data Cell Popover */}
      {activeTimingDoc && cellPopover && popoverSignal && (
        <CellPopover
          key={`${cellPopover.signalId}-${cellPopover.segmentIndex}`}
          anchorX={cellPopover.clientX}
          anchorY={cellPopover.clientY}
          signalName={popoverSignal.name}
          segmentIndex={cellPopover.segmentIndex}
          initialValue={getDataCellLabel(popoverSignal, cellPopover.segmentIndex)}
          initialColor={getDataCellColor(popoverSignal, cellPopover.segmentIndex)}
          initialKind={getDataCellKind(popoverSignal, cellPopover.segmentIndex)}
          canMergeLeft={cellPopover.segmentIndex > 0}
          canMergeRight={popoverEnd < popoverCellCount}
          canSplit={Boolean(popoverGroup)}
          onSave={(label, color, kind) => {
            updateActiveTiming((prev) => ({
              ...prev,
              signals: prev.signals.map((s) =>
                s.id === popoverSignal.id && s.kind === 'data'
                  ? updateDataCell(s, cellPopover.segmentIndex, label, color, kind)
                  : s,
              ),
            }));
            setCellPopover(null);
          }}
          onMerge={(dir, label, color, kind) => {
            updateActiveTiming((prev) => ({
              ...prev,
              signals: prev.signals.map((s) => {
                if (s.id !== popoverSignal.id || s.kind !== 'data') return s;
                const updated = updateDataCell(s, cellPopover.segmentIndex, label, color, kind);
                const visibleCount = buildDataBoundaries(updated, prev.duration).length - 1;
                return mergeDataCell(updated, cellPopover.segmentIndex, dir, visibleCount);
              }),
            }));
            setCellPopover(null);
          }}
          onSplit={(label, color, kind) => {
            updateActiveTiming((prev) => ({
              ...prev,
              signals: prev.signals.map((s) => {
                if (s.id !== popoverSignal.id || s.kind !== 'data') return s;
                const updated = updateDataCell(s, cellPopover.segmentIndex, label, color, kind);
                return splitDataCell(updated, cellPopover.segmentIndex);
              }),
            }));
            setCellPopover(null);
          }}
          onCancel={() => setCellPopover(null)}
        />
      )}

      {libraryOpen && (
        <ArchiveDrawer
          snapshots={snapshots}
          onClose={() => setLibraryOpen(false)}
          onLoadTimingTemplate={(nextDoc, name) => {
            const id = `tab-timing-${crypto.randomUUID().slice(0, 6)}`;
            commitWs((prev) => ({
              tabs: [...prev.tabs, { id, kind: 'timing', doc: cloneDocument(nextDoc) }],
              activeTabId: id,
            }));
            setViewRange([0, nextDoc.duration]);
            setSelection(nextDoc.signals[0] ? { type: 'signal', signalId: nextDoc.signals[0].id } : null);
            notify(`已在新标签打开「${name}」`);
          }}
          onLoadBitfieldTemplate={(nextDoc, name) => {
            const id = `tab-bf-${crypto.randomUUID().slice(0, 6)}`;
            commitWs((prev) => ({
              tabs: [...prev.tabs, { id, kind: 'bitfield', doc: structuredClone(nextDoc) }],
              activeTabId: id,
            }));
            setSelectedFieldId(null);
            notify(`已在新标签打开「${name}」`);
          }}
          onSaveSnapshot={handleSaveSnapshot}
          onLoadSnapshot={(s) => {
            const id = `tab-timing-${crypto.randomUUID().slice(0, 6)}`;
            commitWs((prev) => ({
              tabs: [...prev.tabs, { id, kind: 'timing', doc: cloneDocument(s) }],
              activeTabId: id,
            }));
            setViewRange([0, s.duration]);
            notify(`已载入存档「${s.name}」`);
          }}
          onExportSnapshot={(snapshot) => {
            const blob = new Blob([JSON.stringify(serializeSnapshot(snapshot), null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${snapshot.name.replace(/[\\/:*?"<>|]/g, '-') || 'waveform'}.json`;
            a.click();
            URL.revokeObjectURL(url);
            notify(`已导出 JSON「${snapshot.name}」`);
          }}
          onDeleteSnapshot={(id) => {
            setSnapshots((prev) => prev.filter((s) => s.id !== id));
            notify('已删除该存档');
          }}
          onImportFile={handleImportFile}
        />
      )}

      {exportOpen && (
        <ExportModal
          target={
            activeTimingDoc
              ? { kind: 'timing', doc: activeTimingDoc, viewStart, viewEnd }
              : { kind: 'bitfield', doc: activeBitfieldDoc! }
          }
          onClose={() => setExportOpen(false)}
          onNotify={notify}
        />
      )}

      {hintsOpen && (
        <div className="wb-backdrop centered" role="dialog" aria-label="快捷键一览" onClick={() => setHintsOpen(false)}>
          <div className="wb-modal" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="wb-modal-header">
              <span>快捷键与操作提示</span>
              <button type="button" className="wb-btn" onClick={() => setHintsOpen(false)}>关闭</button>
            </div>
            <div className="wb-modal-body" style={{ fontSize: 12, gap: 6 }}>
              <div><strong>V / B / D / A / C / G</strong>：切换 选择 / 画位 / 时序标注 / 因果箭头 / 标尺 / 断层</div>
              <div><strong>Ctrl + 滚轮</strong>：鼠标在波形区内缩放局部时间轴；移到画布外或标题栏缩放整体画板</div>
              <div><strong>Shift + 滚轮</strong>：左右平移时间轴（兼容触摸板横滑、中键 / 空格 + 拖动）</div>
              <div><strong>右键横拖 / Z + 左键横拖</strong>：框选放大；<strong>Shift + Z</strong>：上个范围；<strong>双击顶部刻度尺 / F</strong>：全程；<strong>Esc</strong>：取消</div>
              <div><strong>Alt + 滚轮</strong>：同样支持以鼠标为中心缩放局部时间轴；<strong>+ / − / 0</strong>：缩放或重置画板</div>
              <div><strong>CLK</strong>：双击水平段合并或拆分；<strong>Shift + 横拖</strong>：批量保持高、低电平或恢复周期</div>
              <div><strong>BIT</strong>：选中信号，在右侧「跳变沿样式」切换直沿 / 斜沿</div>
              <div><strong>Ctrl + Z / Ctrl + Y</strong>：撤销与重做（最多 60 步）</div>
              <div><strong>双击数据格</strong>：编辑文字、下标、Data / X / Z 状态与合并/拆分</div>
              <div><strong>Delete</strong>：删除当前选中的标尺、时序标注或省略断层</div>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="wb-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
