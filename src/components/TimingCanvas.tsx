import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import {
  buildCausalArcPath,
  formatAnnotationText,
  snapToNearestEdgeOrGrid,
  visibleAnnotations,
} from '../model/annotations.ts';
import { buildClockArrowPath, buildClockEdges, clockRangeBetween, clockRuns, type ClockEdit } from '../model/clock-edges.ts';
import { viewLabel, zoomAt, type ViewAction } from '../model/time-view.ts';
import ClockPopover, { type ClockTarget } from './ClockPopover.tsx';
import { getDataCellFill } from '../model/data-cells.ts';
import {
  BASE_HEADER_HEIGHT,
  BOTTOM_PAD,
  LABEL_WIDTH,
  RIGHT_PAD,
  ROW_HEIGHT,
  buildBitGeometry,
  buildClockWavePath,
  buildDataSegments,
  buildTicks,
  makeTimeMapper,
} from '../model/geometry.ts';
import { estimateRichTextWidth } from '../model/rich-text.ts';
import {
  cursorTextColor,
  formatTime,
  layoutCursorMarkers,
} from '../model/timing-cursors.ts';
import RichSvgText from './RichSvgText.tsx';
import {
  unitLabel,
  type ClockArrowDirection,
  type DiagramDocument,
  type EditorTool,
  type SelectionState,
  type Signal,
  type SignalKind,
  type ThemeMode,
  type TimingAnnotation,
} from '../model/types.ts';
import { BitWaveIcon, BusIcon, ClockIcon } from './Icons.tsx';

type Props = {
  doc: DiagramDocument;
  theme: ThemeMode;
  tool: EditorTool;
  selection: SelectionState;
  viewStart: number;
  viewEnd: number;
  artboardZoom: number;
  showGrid: boolean;
  spacePressed: boolean;
  onSelect: (selection: SelectionState) => void;
  onHoverTime: (time: number | null) => void;
  onViewportChange: (start: number, end: number, action?: ViewAction) => void;
  onZoomTool: () => void;
  onBackView: () => void;
  canBackView: boolean;
  onClockEdit: (id: string, action: ClockEdit, at: number, until?: number) => void;
  onArtboardZoomChange: (zoom: number) => void;
  onBeginDragHistory: () => void;
  onCommitDragHistory: () => void;
  onSignalTimingLive: (id: string, patch: Partial<Pick<Signal, 'delay' | 'high' | 'period'>>) => void;
  onBitTransitionMoveLive: (signalId: string, transIndex: number, newTime: number) => void;
  onBitTransitionInsert: (signalId: string, time: number) => void;
  onBitSegmentToggle: (signalId: string, segIndex: number) => void;
  onClockArrowEdit: (signalId: string, edgeKey: string, action: ClockArrowDirection | 'erase') => void;
  onOpenCellPopover: (signalId: string, segmentIndex: number, clientX: number, clientY: number) => void;
  onCursorCommit: (cursorId: string, time: number) => void;
  onCursorDelete: (cursorId: string) => void;
  onCursorPlace: (time: number) => void;
  onGapPlace: (time: number) => void;
  onGapMoveLive: (gapId: string, time: number) => void;
  onAnnotationCreate: (ann: Omit<TimingAnnotation, 'id'>) => void;
  onAnnotationOffsetLive: (id: string, offset: number) => void;
  onAddSignal: (kind: SignalKind) => void;
  onUpdateTitle: (title: string) => void;
  onExitTool: () => void;
};

const VIEWBOX_WIDTH = 960;
const PLOT_WIDTH = VIEWBOX_WIDTH - LABEL_WIDTH - RIGHT_PAD;

type Brush = { pointer: number; origin: number; start: number; end: number; signalId?: string; button: 0 | 2 };

type ActiveDrag =
  | {
      kind: 'signal';
      pointerId: number;
      signalId: string;
      mode: 'shift' | 'delay' | 'high' | 'period';
      startTime: number;
      pendingX?: number;
      original: Signal;
    }
  | {
      kind: 'bit-edge';
      pointerId: number;
      signalId: string;
      transitionIndex: number;
    }
  | {
      kind: 'cursor';
      pointerId: number;
      cursorId: string;
      offset: number;
    }
  | {
      kind: 'pan';
      pointerId: number;
      startClientX: number;
      startClientY: number;
      origScrollLeft: number;
      origScrollTop: number;
      origStart: number;
      origEnd: number;
    }
  | {
      kind: 'annotation';
      pointerId: number;
      annId: string;
      startClientY: number;
      origOffset: number;
    }
  | {
      kind: 'gap';
      pointerId: number;
      gapId: string;
    };

type PendingCellDrag = {
  pointerId: number;
  signalId: string;
  startClientX: number;
  startTime: number;
  original: Signal;
};

type PendingAnnotationAnchor = {
  signalId: string;
  time: number;
};

export default function TimingCanvas({
  doc,
  theme,
  tool,
  selection,
  viewStart,
  viewEnd,
  artboardZoom,
  showGrid,
  spacePressed,
  onSelect,
  onHoverTime,
  onViewportChange,
  onZoomTool,
  onBackView,
  canBackView,
  onClockEdit,
  onArtboardZoomChange,
  onBeginDragHistory,
  onCommitDragHistory,
  onSignalTimingLive,
  onBitTransitionMoveLive,
  onBitTransitionInsert,
  onBitSegmentToggle,
  onClockArrowEdit,
  onOpenCellPopover,
  onCursorCommit,
  onCursorDelete,
  onCursorPlace,
  onGapPlace,
  onGapMoveLive,
  onAnnotationCreate,
  onAnnotationOffsetLive,
  onAddSignal,
  onUpdateTitle,
  onExitTool,
}: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const panTrackRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<ActiveDrag | null>(null);
  const pendingCellDragRef = useRef<PendingCellDrag | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const [brush, setBrush] = useState<Brush | null>(null);
  const [clockTarget, setClockTarget] = useState<ClockTarget | null>(null);
  const [cursorDraft, setCursorDraft] = useState<{ id: string; time: number } | null>(null);
  const [pendingAnchor, setPendingAnchor] = useState<PendingAnnotationAnchor | null>(null);
  const [hoverAnchor, setHoverAnchor] = useState<{ signalId: string; time: number; y: number } | null>(null);

  useEffect(() => {
    if (tool !== 'annotate-dim' && tool !== 'annotate-causal') {
      setPendingAnchor(null);
      setHoverAnchor(null);
    }
  }, [tool]);

  const visibleSignals = doc.signals.filter((s) => !s.hidden);
  const uLabel = unitLabel(doc.unit);
  const span = Math.max(1e-9, viewEnd - viewStart);
  const toX = makeTimeMapper(viewStart, viewEnd, LABEL_WIDTH, PLOT_WIDTH);

  const effectiveCursors = doc.cursors.map((c) =>
    cursorDraft && cursorDraft.id === c.id ? { ...c, time: cursorDraft.time } : c,
  );
  const cursorLayout = layoutCursorMarkers(effectiveCursors, viewStart, viewEnd, LABEL_WIDTH, PLOT_WIDTH, uLabel);
  const headerHeight = BASE_HEADER_HEIGHT + (cursorLayout.laneCount - 1) * 22;
  const svgHeight = headerHeight + Math.max(1, visibleSignals.length) * ROW_HEIGHT + BOTTOM_PAD;
  const ticks = buildTicks(viewStart, viewEnd, 10);

  const rowIndexMap = new Map<string, number>();
  visibleSignals.forEach((s, idx) => rowIndexMap.set(s.id, idx));

  const clientToSvg = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { svgX: LABEL_WIDTH, svgY: 0 };
    const rect = svg.getBoundingClientRect();
    return {
      svgX: ((clientX - rect.left) / rect.width) * VIEWBOX_WIDTH,
      svgY: ((clientY - rect.top) / rect.height) * svgHeight,
    };
  };

  const clientXToTime = (clientX: number, clampToDoc = true) => {
    const { svgX } = clientToSvg(clientX, 0);
    const raw = viewStart + ((svgX - LABEL_WIDTH) / PLOT_WIDTH) * span;
    if (!clampToDoc) return raw;
    return Math.min(doc.duration, Math.max(0, raw));
  };

  const snapTime = (t: number) => {
    const snapped = doc.snap > 0 ? Math.round(t / doc.snap) * doc.snap : t;
    return Number(Math.min(doc.duration, Math.max(0, snapped)).toFixed(9));
  };

  const handleTimeZoom = (factor: number, pivot = (viewStart + viewEnd) / 2, action: ViewAction = 'zoom') => {
    const [start, end] = zoomAt(doc.duration, [viewStart, viewEnd], pivot, factor);
    onViewportChange(start, end, action);
  };

  const wheelHandlerRef = useRef<(event: WheelEvent) => void>(() => {});
  wheelHandlerRef.current = (event: WheelEvent) => {
    const vp = viewportRef.current;
    if (!vp || brush || dragRef.current) return;
    const isCtrl = event.ctrlKey || event.metaKey;
    const isAlt = event.altKey;
    const isShift = event.shiftKey;
    const isTouchpadHoriz =
      !isCtrl && !isAlt && !isShift
      && Math.abs(event.deltaX) > Math.abs(event.deltaY)
      && Math.abs(event.deltaX) > 2;

    if (isCtrl) {
      event.preventDefault();
      if (event.deltaY === 0) return;
      setClockTarget(null);
      // Hover inside waveform plot area -> zoom local time axis; outside (desk / header / label col) -> zoom artboard.
      const inSvg = Boolean(svgRef.current && svgRef.current.contains(event.target as Node));
      const inPlotArea = inSvg && (() => {
        const { svgX, svgY } = clientToSvg(event.clientX, event.clientY);
        return svgX >= LABEL_WIDTH && svgX <= LABEL_WIDTH + PLOT_WIDTH && svgY >= 0 && svgY <= svgHeight;
      })();
      if (inPlotArea) {
        handleTimeZoom(event.deltaY < 0 ? 0.8 : 1.25, clientXToTime(event.clientX, false), 'wheel');
      } else {
        const step = event.deltaY < 0 ? 0.15 : -0.15;
        onArtboardZoomChange(Number(Math.min(2.5, Math.max(0.6, artboardZoom + step)).toFixed(2)));
      }
      return;
    }

    if (isAlt) {
      event.preventDefault();
      if (event.deltaY === 0) return;
      setClockTarget(null);
      handleTimeZoom(event.deltaY < 0 ? 0.8 : 1.25, clientXToTime(event.clientX, false), 'wheel');
      return;
    }

    if (isShift || isTouchpadHoriz) {
      const rawDelta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (rawDelta === 0) return;
      if (span < doc.duration - 1e-9) {
        event.preventDefault();
        setClockTarget(null);
        const frac = Math.min(0.35, Math.max(0.08, Math.abs(rawDelta) / 600));
        const shift = Math.sign(rawDelta) * frac * span;
        const nextStart = Math.max(0, Math.min(doc.duration - span, viewStart + shift));
        onViewportChange(nextStart, nextStart + span, 'pan');
      } else if (vp.scrollWidth > vp.clientWidth + 2) {
        event.preventDefault();
        vp.scrollLeft += rawDelta;
      }
    }
  };

  // A passive wheel handler lets the browser zoom the entire page as well.
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const wheel = (event: WheelEvent) => wheelHandlerRef.current(event);
    vp.addEventListener('wheel', wheel, { passive: false });
    return () => vp.removeEventListener('wheel', wheel);
  }, []);

  useEffect(() => {
    const cancel = () => {
      setBrush(null);
      setClockTarget(null);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancel();
    };
    window.addEventListener('keydown', escape);
    window.addEventListener('blur', cancel);
    return () => {
      window.removeEventListener('keydown', escape);
      window.removeEventListener('blur', cancel);
    };
  }, []);

  useEffect(() => {
    setBrush(null);
    setClockTarget(null);
  }, [tool, doc.duration, viewStart, viewEnd]);

  const clockSignal = clockTarget
    ? visibleSignals.find(s => s.id === clockTarget.id && s.kind === 'clock' && !s.locked) : null;
  const runs = clockSignal && clockTarget ? clockRuns(clockSignal, doc.duration, clockTarget.at) : [];
  const runIndex = clockTarget ? runs.findIndex(r => clockTarget.at >= r.start && clockTarget.at < r.end) : -1;
  const clockSelection = clockTarget?.batch ?? runs[runIndex];
  const brushClock = brush?.signalId ? visibleSignals.find(s => s.id === brush.signalId) : null;
  const selectedRange = brush
    ? brushClock ? clockRangeBetween(brushClock, doc.duration, brush.start, brush.end)
      : { start: Math.min(brush.start, brush.end), end: Math.max(brush.start, brush.end) }
    : clockSelection;
  const highlightId = brush?.signalId ?? clockSignal?.id;
  const highlightY = highlightId ? headerHeight + (rowIndexMap.get(highlightId) ?? 0) * ROW_HEIGHT : headerHeight - 6;
  const highlightHeight = highlightId ? ROW_HEIGHT : svgHeight - highlightY - BOTTOM_PAD;
  const clampTime = (x: number) => Math.max(viewStart, Math.min(viewEnd, clientXToTime(x)));

  const startPan = (event: ReactPointerEvent<SVGSVGElement>) => {
    event.preventDefault();
    const vp = viewportRef.current;
    dragRef.current = {
      kind: 'pan',
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      origScrollLeft: vp?.scrollLeft ?? 0,
      origScrollTop: vp?.scrollTop ?? 0,
      origStart: viewStart,
      origEnd: viewEnd,
    };
    setIsPanning(true);
    svgRef.current?.setPointerCapture(event.pointerId);
  };

  const clockAt = (event: ReactMouseEvent<SVGSVGElement>) => {
    const { svgX, svgY } = clientToSvg(event.clientX, event.clientY);
    if (svgX < LABEL_WIDTH || svgX >= LABEL_WIDTH + PLOT_WIDTH) return null;
    const signal = visibleSignals[Math.floor((svgY - headerHeight) / ROW_HEIGHT)];
    return signal?.kind === 'clock' && !signal.locked ? signal : null;
  };

  const beginBrush = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.button === 1 || (event.button === 0 && spacePressed)) {
      event.stopPropagation();
      startPan(event);
      return;
    }
    if (dragRef.current || brush || !event.isPrimary) return;

    // R1: Right-click horizontal drag anywhere in the plot area box-zooms directly without switching tools.
    if (event.button === 2 && !spacePressed) {
      const { svgX } = clientToSvg(event.clientX, event.clientY);
      if (svgX < LABEL_WIDTH || svgX > LABEL_WIDTH + PLOT_WIDTH) return;
      event.stopPropagation();
      event.preventDefault();
      const start = clampTime(event.clientX);
      setClockTarget(null);
      setBrush({ pointer: event.pointerId, origin: event.clientX, start, end: start, button: 2 });
      svgRef.current?.setPointerCapture(event.pointerId);
      return;
    }

    if (event.button !== 0) return;
    const clock = tool === 'select' && event.shiftKey ? clockAt(event) : null;
    if (!clock && tool !== 'zoom') return;
    event.stopPropagation();
    event.preventDefault();
    const start = clampTime(event.clientX);
    setClockTarget(null);
    setBrush({ pointer: event.pointerId, origin: event.clientX, start, end: start, signalId: clock?.id, button: 0 });
    svgRef.current?.setPointerCapture(event.pointerId);
  };

  const finishBrush = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!brush || brush.pointer !== event.pointerId) return;
    event.stopPropagation();
    setBrush(null);
    if (Math.abs(event.clientX - brush.origin) < 4) return;
    const end = clampTime(event.clientX);
    if (Math.abs(end - brush.start) < 1e-9) return;
    if (brush.signalId) {
      if (!brushClock || brushClock.locked) return;
      const batch = clockRangeBetween(brushClock, doc.duration, brush.start, end);
      if (!batch) return;
      onSelect({ type: 'signal', signalId: brushClock.id });
      setClockTarget({ id: brushClock.id, at: batch.start, x: event.clientX, y: event.clientY, batch });
    } else {
      onViewportChange(brush.start, end);
      if (brush.button === 0) onExitTool();
    }
  };

  const openClock = (event: ReactMouseEvent<SVGSVGElement>) => {
    if (spacePressed || event.button !== 0) return;
    const { svgX, svgY } = clientToSvg(event.clientX, event.clientY);
    // Double-click the top time ruler to reset back to full timeline range.
    if (svgY >= 0 && svgY < 24 && svgX >= LABEL_WIDTH && svgX <= LABEL_WIDTH + PLOT_WIDTH) {
      event.preventDefault();
      event.stopPropagation();
      onViewportChange(0, doc.duration);
      onExitTool();
      return;
    }
    if (tool !== 'select' || event.shiftKey) return;
    const clock = clockAt(event);
    if (!clock) return;
    event.preventDefault();
    event.stopPropagation();
    onSelect({ type: 'signal', signalId: clock.id });
    setClockTarget({ id: clock.id, at: clampTime(event.clientX), x: event.clientX, y: event.clientY });
  };

  const handleSvgPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;

    if (tool === 'cursor') {
      const t = snapTime(clientXToTime(event.clientX));
      onCursorPlace(t);
      return;
    }

    if (tool === 'gap') {
      const t = snapTime(clientXToTime(event.clientX));
      onGapPlace(t);
      return;
    }

    if (tool === 'annotate-dim' || tool === 'annotate-causal') {
      const { svgY } = clientToSvg(event.clientX, event.clientY);
      const rowIdx = Math.floor((svgY - headerHeight) / ROW_HEIGHT);
      const targetSignal = visibleSignals[rowIdx];
      if (!targetSignal) return;
      const rawTime = clientXToTime(event.clientX);
      const edgeTol = span * 0.018;
      const snappedT = snapToNearestEdgeOrGrid(targetSignal, rawTime, doc.duration, doc.snap, edgeTol);

      if (!pendingAnchor) {
        setPendingAnchor({ signalId: targetSignal.id, time: snappedT });
      } else {
        onAnnotationCreate({
          kind: tool === 'annotate-dim' ? 'dimension' : 'causal',
          fromSignalId: pendingAnchor.signalId,
          fromTime: pendingAnchor.time,
          toSignalId: targetSignal.id,
          toTime: snappedT,
          label: tool === 'annotate-dim' ? 'tₛᵤ' : 't_co',
          showDelta: tool === 'annotate-dim',
          color: tool === 'annotate-dim' ? '#0f62fe' : '#cc3b3b',
          offset: 0,
        });
        setPendingAnchor(null);
      }
      return;
    }
  };

  const beginCellPointerDown = (
    event: ReactPointerEvent<SVGRectElement>,
    signal: Signal,
    segmentIndex: number,
  ) => {
    if (event.button !== 0 || spacePressed || tool !== 'select') return;
    event.stopPropagation();
    onSelect({ type: 'cell', signalId: signal.id, segmentIndex });
    if (signal.locked) return;
    // Defer row-shift capture until pointer moves >= 4px so click & dblclick stay on the cell!
    pendingCellDragRef.current = {
      pointerId: event.pointerId,
      signalId: signal.id,
      startClientX: event.clientX,
      startTime: clientXToTime(event.clientX),
      original: { ...signal },
    };
  };

  const beginSignalDrag = (
    event: ReactPointerEvent<SVGElement>,
    signal: Signal,
    mode: 'shift' | 'delay' | 'high' | 'period',
  ) => {
    if (event.button !== 0 || spacePressed) return;
    if (tool !== 'select') return;
    event.stopPropagation();
    onSelect({ type: 'signal', signalId: signal.id });
    if (signal.locked || signal.kind === 'bit') return;
    event.preventDefault();
    onBeginDragHistory();
    dragRef.current = {
      kind: 'signal',
      pointerId: event.pointerId,
      signalId: signal.id,
      mode,
      startTime: clientXToTime(event.clientX),
      pendingX: signal.kind === 'clock' && mode === 'shift' ? event.clientX : undefined,
      original: { ...signal },
    };
    svgRef.current?.setPointerCapture(event.pointerId);
  };

  const beginBitEdgeDrag = (
    event: ReactPointerEvent<SVGElement>,
    signal: Signal,
    transitionIndex: number,
  ) => {
    if (event.button !== 0 || spacePressed || signal.locked) return;
    event.preventDefault();
    event.stopPropagation();
    onSelect({ type: 'bit-segment', signalId: signal.id, transitionIndex });
    onBeginDragHistory();
    dragRef.current = {
      kind: 'bit-edge',
      pointerId: event.pointerId,
      signalId: signal.id,
      transitionIndex,
    };
    svgRef.current?.setPointerCapture(event.pointerId);
  };

  const beginCursorDrag = (
    event: ReactPointerEvent<SVGGElement>,
    cursorId: string,
    currentTime: number,
  ) => {
    if (event.button !== 0 || spacePressed) return;
    event.preventDefault();
    event.stopPropagation();
    onSelect({ type: 'cursor', cursorId });
    dragRef.current = {
      kind: 'cursor',
      pointerId: event.pointerId,
      cursorId,
      offset: currentTime - clientXToTime(event.clientX),
    };
    setCursorDraft({ id: cursorId, time: currentTime });
    svgRef.current?.setPointerCapture(event.pointerId);
  };

  const beginGapDrag = (event: ReactPointerEvent<SVGGElement>, gapId: string) => {
    if (event.button !== 0 || spacePressed || tool !== 'select') return;
    event.preventDefault();
    event.stopPropagation();
    onSelect({ type: 'gap', gapId });
    onBeginDragHistory();
    dragRef.current = { kind: 'gap', pointerId: event.pointerId, gapId };
    svgRef.current?.setPointerCapture(event.pointerId);
  };

  const beginAnnotationDrag = (
    event: ReactPointerEvent<SVGGElement>,
    ann: TimingAnnotation,
  ) => {
    if (event.button !== 0 || spacePressed || tool !== 'select') return;
    event.preventDefault();
    event.stopPropagation();
    onSelect({ type: 'annotation', annotationId: ann.id });
    onBeginDragHistory();
    dragRef.current = {
      kind: 'annotation',
      pointerId: event.pointerId,
      annId: ann.id,
      startClientY: event.clientY,
      origOffset: ann.offset ?? 0,
    };
    svgRef.current?.setPointerCapture(event.pointerId);
  };

  const handleSvgPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (brush?.pointer === event.pointerId) {
      setBrush({ ...brush, end: clampTime(event.clientX) });
      return;
    }
    const rawTime = clientXToTime(event.clientX);
    onHoverTime(Number(rawTime.toFixed(9)));

    if ((tool === 'annotate-dim' || tool === 'annotate-causal') && !dragRef.current) {
      const { svgY } = clientToSvg(event.clientX, event.clientY);
      const rowIdx = Math.floor((svgY - headerHeight) / ROW_HEIGHT);
      const sig = visibleSignals[rowIdx];
      if (sig) {
        const t = snapToNearestEdgeOrGrid(sig, rawTime, doc.duration, doc.snap, span * 0.018);
        setHoverAnchor({ signalId: sig.id, time: t, y: headerHeight + rowIdx * ROW_HEIGHT + 28 });
      } else {
        setHoverAnchor(null);
      }
    }

    const pending = pendingCellDragRef.current;
    if (pending && pending.pointerId === event.pointerId && Math.abs(event.clientX - pending.startClientX) >= 4) {
      pendingCellDragRef.current = null;
      onBeginDragHistory();
      dragRef.current = {
        kind: 'signal',
        pointerId: pending.pointerId,
        signalId: pending.signalId,
        mode: 'shift',
        startTime: pending.startTime,
        original: pending.original,
      };
      svgRef.current?.setPointerCapture(event.pointerId);
    }

    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    if (drag.kind === 'pan') {
      const vp = viewportRef.current;
      // When the artboard itself is scrollable (zoomed > 100%), pan the scroll viewport smoothly in X & Y!
      if (vp && (vp.scrollWidth > vp.clientWidth + 2 || vp.scrollHeight > vp.clientHeight + 2)) {
        vp.scrollLeft = drag.origScrollLeft - (event.clientX - drag.startClientX);
        vp.scrollTop = drag.origScrollTop - (event.clientY - drag.startClientY);
        if (vp.scrollWidth > vp.clientWidth + 2) return;
      }
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const dxSvg = ((event.clientX - drag.startClientX) / rect.width) * VIEWBOX_WIDTH;
      const dt = (dxSvg / PLOT_WIDTH) * (drag.origEnd - drag.origStart);
      const origSpan = drag.origEnd - drag.origStart;
      let nextStart = drag.origStart - dt;
      if (nextStart < 0) nextStart = 0;
      if (nextStart + origSpan > doc.duration) nextStart = Math.max(0, doc.duration - origSpan);
      onViewportChange(nextStart, nextStart + origSpan, 'pan');
      return;
    }

    if (drag.kind === 'cursor') {
      const next = snapTime(rawTime + drag.offset);
      setCursorDraft({ id: drag.cursorId, time: next });
      return;
    }

    if (drag.kind === 'bit-edge') {
      onBitTransitionMoveLive(drag.signalId, drag.transitionIndex, snapTime(rawTime));
      return;
    }

    if (drag.kind === 'gap') {
      onGapMoveLive(drag.gapId, snapTime(rawTime));
      return;
    }

    if (drag.kind === 'annotation') {
      const dy = event.clientY - drag.startClientY;
      const nextOffset = Math.max(-120, Math.min(120, Math.round(drag.origOffset + dy)));
      onAnnotationOffsetLive(drag.annId, nextOffset);
      return;
    }

    if (drag.kind === 'signal') {
      // Do not quantize the phase on a slightly shaky double click.
      if (drag.pendingX !== undefined) {
        if (Math.abs(event.clientX - drag.pendingX) < 4) return;
        drag.pendingX = undefined;
      }
      // Fixed v0.4 asymmetric shift bug: compute raw delta first, THEN snap!
      if (drag.mode === 'shift') {
        const delta = rawTime - drag.startTime;
        onSignalTimingLive(drag.signalId, { delay: snapTime(drag.original.delay + delta) });
      } else if (drag.mode === 'delay') {
        onSignalTimingLive(drag.signalId, { delay: snapTime(rawTime) });
      } else if (drag.mode === 'high') {
        onSignalTimingLive(drag.signalId, { high: snapTime(rawTime - drag.original.delay) });
      } else {
        onSignalTimingLive(drag.signalId, { period: snapTime(rawTime - drag.original.delay) });
      }
    }
  };

  const endDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (pendingCellDragRef.current?.pointerId === event.pointerId) {
      pendingCellDragRef.current = null;
    }
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (svgRef.current?.hasPointerCapture(event.pointerId)) {
      svgRef.current.releasePointerCapture(event.pointerId);
    }
    dragRef.current = null;
    if (drag.kind === 'pan') {
      setIsPanning(false);
    } else if (drag.kind === 'cursor') {
      const finalTime = cursorDraft?.id === drag.cursorId ? cursorDraft.time : snapTime(clientXToTime(event.clientX) + drag.offset);
      setCursorDraft(null);
      onCursorCommit(drag.cursorId, finalTime);
    } else {
      onCommitDragHistory();
    }
  };

  // Bottom pan rail thumb drag
  const handlePanTrackPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!panTrackRef.current) return;
    const rect = panTrackRef.current.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const targetCenter = ratio * doc.duration;
    const half = span / 2;
    let nextStart = Math.max(0, Math.min(doc.duration - span, targetCenter - half));
    onViewportChange(nextStart, nextStart + span, 'pan');
  };

  const isArrowTool = tool === 'arrow-up' || tool === 'arrow-down' || tool === 'arrow-erase';
  const arrowAction: ClockArrowDirection | 'erase' =
    tool === 'arrow-up' ? 'up' : tool === 'arrow-down' ? 'down' : 'erase';

  const modeBannerText =
    tool === 'zoom'
      ? '框选放大：按住左键横拖，松开后放大所选时间段。Shift + Z 返回上个范围，F 全程，Esc 取消。'
    : tool === 'bit'
      ? '画位模式：点击任意 BIT 信号插入跳变沿；双击已有段翻转 0/1。按 Esc 返回选择。'
      : isArrowTool
        ? `时钟沿标注（${tool === 'arrow-up' ? '↑ 上箭头' : tool === 'arrow-down' ? '↓ 下箭头' : '移除'}）：点击任意时钟边沿即可标注。按 Esc 返回。`
        : tool === 'annotate-dim'
          ? pendingAnchor
            ? '时序标注（第 2/2 步）：点击终点信号边沿完成标注（自动磁吸边沿）。按 Esc 取消。'
            : '时序标注（第 1/2 步）：点击起点信号边沿（自动磁吸时钟/数据/控制沿）。'
          : tool === 'annotate-causal'
            ? pendingAnchor
              ? '因果箭头（第 2/2 步）：点击目标信号边沿完成因果弧线。按 Esc 取消。'
              : '因果箭头（第 1/2 步）：点击源触发边沿（如时钟上升沿）。'
            : tool === 'cursor'
              ? '标尺放置模式：点击画布任意位置添加新 Cursor。按 Esc 返回。'
              : tool === 'gap'
                ? '省略断层模式：点击画布任意时刻放置双波浪省略线（//），表示省略一段等待时间。按 Esc 返回。'
                : null;

  const svgCursorClass = isPanning
    ? 'tool-panning'
    : spacePressed
      ? 'tool-pan'
      : tool !== 'select'
        ? 'tool-crosshair'
        : 'tool-select';

  const thumbLeftPct = (viewStart / doc.duration) * 100;
  const thumbWidthPct = (span / doc.duration) * 100;

  return (
    <>
      {modeBannerText && (
        <div className={`wb-mode-banner ${tool === 'zoom' ? 'wb-zoom-banner' : ''}`} role="status">
            <span>{modeBannerText}</span>
          <button type="button" className="wb-btn wb-btn-bordered" style={{ height: 21, padding: '0 7px' }} onClick={onExitTool}>
            完成 · Esc
          </button>
        </div>
      )}

      <div
        ref={viewportRef}
        className={`wb-canvas-viewport ${showGrid ? '' : 'no-desk-grid'}`}
        onScroll={() => setClockTarget(null)}
        onClick={(e) => {
          if (e.target === e.currentTarget && tool === 'select') onSelect(null);
        }}
      >
        <div
          className="wb-artboard"
          style={{
            width: artboardZoom === 1 ? '100%' : `${Math.round(1040 * artboardZoom)}px`,
            maxWidth: artboardZoom === 1 ? '1080px' : 'none',
          }}
        >
          <div className="wb-artboard-header">
            <input
              className="wb-artboard-title-input"
              aria-label="时序图名称"
              title="点击修改图纸名称"
              value={doc.title}
              placeholder="Untitled Timing Diagram"
              onChange={(e) => onUpdateTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
              }}
            />
            <span className="wb-artboard-meta">
              <span>{viewLabel(viewStart, span)}–{viewLabel(viewEnd, span)} {uLabel} · {visibleSignals.length} 信号 · 缩放 {Math.round(artboardZoom * 100)}%</span>
            </span>
          </div>
          <svg
            ref={svgRef}
            className={`wb-canvas-svg ${svgCursorClass}`}
            viewBox={`0 0 ${VIEWBOX_WIDTH} ${svgHeight}`}
            role="img"
            aria-label="WaveBench 数字时序图画布"
            onPointerDownCapture={beginBrush}
            onDoubleClickCapture={openClock}
            onContextMenu={(event) => event.preventDefault()}
            onPointerDown={handleSvgPointerDown}
            onPointerUpCapture={finishBrush}
            onPointerCancelCapture={() => setBrush(null)}
            onLostPointerCapture={() => setBrush(null)}
            onPointerMove={handleSvgPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onPointerLeave={() => {
              onHoverTime(null);
              setHoverAnchor(null);
            }}
          >
            <defs>
              <pattern id="wb-live-hatch-x" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
                <rect width="6" height="6" fill="var(--wave-x-fill)" />
                <line x1="0" y1="0" x2="0" y2="6" stroke="var(--wave-x-hatch)" strokeWidth="0.7" />
              </pattern>
              <clipPath id="wb-live-plot-clip">
                <rect x={LABEL_WIDTH} y={0} width={PLOT_WIDTH} height={svgHeight} />
              </clipPath>
            </defs>

          <rect
            width={VIEWBOX_WIDTH}
            height={svgHeight}
            className="wb-svg-bg"
            onClick={() => {
              if (tool === 'select') onSelect(null);
            }}
          />

          {/* Time ticks & grid */}
          {ticks.map((tick) => {
            const x = toX(tick);
            if (x < LABEL_WIDTH - 1 || x > LABEL_WIDTH + PLOT_WIDTH + 1) return null;
            return (
              <g key={tick}>
                {showGrid && (
                  <line x1={x} y1={headerHeight - 8} x2={x} y2={svgHeight - BOTTOM_PAD + 6} className="wb-grid-line" />
                )}
                <line x1={x} y1={headerHeight - 12} x2={x} y2={headerHeight - 8} className="wb-axis-line" />
                <text x={x} y={15} textAnchor="middle" className="wb-tick-text">
                  {viewLabel(tick, span)}
                </text>
              </g>
            );
          })}
          <text x={LABEL_WIDTH + PLOT_WIDTH + 8} y={15} className="wb-tick-text">
            {uLabel}
          </text>
          <line x1={LABEL_WIDTH} y1={20} x2={LABEL_WIDTH} y2={svgHeight - BOTTOM_PAD + 6} className="wb-axis-line" />
          <line x1={LABEL_WIDTH} y1={headerHeight - 8} x2={LABEL_WIDTH + PLOT_WIDTH} y2={headerHeight - 8} className="wb-axis-line" />

          {/* Signal rows */}
          {visibleSignals.map((signal, index) => {
            const rowTop = headerHeight + index * ROW_HEIGHT;
            const rowMidY = rowTop + 28;
            const isSelected =
              (selection?.type === 'signal' || selection?.type === 'cell' || selection?.type === 'bit-segment')
              && selection.signalId === signal.id;
            const clockEdges = signal.kind === 'clock' ? buildClockEdges(signal, doc.duration, viewStart, viewEnd) : [];
            const dataSegments = signal.kind === 'data' ? buildDataSegments(signal, doc.duration, rowTop, toX, viewStart, viewEnd) : [];
            const bitGeom = signal.kind === 'bit' ? buildBitGeometry(signal, doc.duration, rowTop, toX, viewStart, viewEnd) : null;

            const firstRiseX = toX(signal.delay);
            const firstFallX = toX(signal.delay + signal.high);
            const secondRiseX = toX(signal.delay + signal.period);

            return (
              <g
                key={signal.id}
                className={`wb-row ${isSelected ? 'is-selected' : ''} ${signal.locked ? 'is-locked' : ''}`}
                onPointerDown={(event) => beginSignalDrag(event, signal, 'shift')}
              >
                <rect x={4} y={rowTop + 2} width={VIEWBOX_WIDTH - 12} height={ROW_HEIGHT - 4} rx={4} className="wb-row-hit" />
                <line x1={8} y1={rowTop + ROW_HEIGHT} x2={VIEWBOX_WIDTH - RIGHT_PAD} y2={rowTop + ROW_HEIGHT} className="wb-row-sep" />
                {(() => {
                  const nameFill = signal.nameColor ?? doc.signalNameColor;
                  const nameBold = signal.nameBold ?? doc.signalNameBold ?? false;
                  const nameItalic = signal.nameItalic ?? doc.signalNameItalic ?? false;
                  const hasStyle = Boolean(nameFill || nameBold || nameItalic);
                  return (
                    <text
                      x={LABEL_WIDTH - 14}
                      y={rowMidY}
                      textAnchor="end"
                      dominantBaseline="central"
                      className="wb-row-name"
                      style={
                        hasStyle
                          ? {
                              ...(nameFill ? { fill: nameFill } : {}),
                              ...(nameBold ? { fontWeight: 700 } : {}),
                              ...(nameItalic ? { fontStyle: 'italic' } : {}),
                            }
                          : undefined
                      }
                    >
                      {signal.name}
                    </text>
                  );
                })()}

                <g clipPath="url(#wb-live-plot-clip)">
                  {/* CLOCK WAVE */}
                  {signal.kind === 'clock' && (
                    <>
                      <path d={buildClockWavePath(clockEdges, doc.duration, rowTop, toX, viewStart, viewEnd)} className="wb-clock-path" />
                      {clockEdges.map((edge, eIdx) => {
                        if (edge.key === 'seed') return null;
                        const ex = toX(edge.time);
                        if (ex < LABEL_WIDTH - 14 || ex > LABEL_WIDTH + PLOT_WIDTH + 14) return null;
                        const dir = signal.clockArrows?.[edge.key];
                        const left = Math.max(ex - 8, eIdx > 0 ? (toX(clockEdges[eIdx - 1].time) + ex) / 2 : ex - 8);
                        const right = Math.min(ex + 8, eIdx + 1 < clockEdges.length ? (toX(clockEdges[eIdx + 1].time) + ex) / 2 : ex + 8);
                        return (
                          <g key={edge.key}>
                            {dir && (
                              <path
                                className="wb-clock-arrow"
                                d={buildClockArrowPath(dir)}
                                transform={`translate(${ex} ${rowTop + 16}) scale(1.2)`}
                              />
                            )}
                            {isArrowTool && (
                              <g
                                className="wb-edge-target"
                                role="button"
                                tabIndex={0}
                                aria-label={`${signal.name} ${edge.level ? '上升沿' : '下降沿'} ${formatTime(edge.time)} ${uLabel}`}
                                onPointerDown={(ev) => ev.stopPropagation()}
                                onClick={(ev) => {
                                  ev.preventDefault();
                                  ev.stopPropagation();
                                  onClockArrowEdit(signal.id, edge.key, arrowAction);
                                }}
                              >
                                <rect x={left} y={rowTop + 12} width={Math.max(4, right - left)} height={32} rx={2} />
                              </g>
                            )}
                          </g>
                        );
                      })}
                    </>
                  )}

                  {/* BIT CONTROL WAVE (WaveDrom crisp slanted transitions) */}
                  {signal.kind === 'bit' && bitGeom && (
                    <g>
                      {bitGeom.xRects.map((r) => (
                        <rect
                          key={`x-${r.index}`}
                          x={r.x}
                          y={r.y}
                          width={r.width}
                          height={r.height}
                          fill="url(#wb-live-hatch-x)"
                          stroke="var(--wave-x-stroke)"
                          strokeWidth="1.15"
                          pointerEvents="none"
                        />
                      ))}
                      {bitGeom.zPath && <path d={bitGeom.zPath} className="wb-z-stroke" />}
                      {bitGeom.strokePath && (
                        <path
                          d={bitGeom.strokePath}
                          fill="none"
                          stroke="var(--wave-clock)"
                          strokeWidth="1.15"
                          strokeLinecap="round"
                          strokeLinejoin="miter"
                          pointerEvents="none"
                        />
                      )}
                      {bitGeom.segments.map((seg) => (
                        <rect
                          key={`seg-${seg.index}`}
                          x={seg.startX}
                          y={rowTop + 12}
                          width={Math.max(0, seg.endX - seg.startX)}
                          height={32}
                          className="wb-bit-hit"
                          onPointerDown={(ev) => {
                            if (tool === 'bit' && !signal.locked && ev.button === 0 && !spacePressed) {
                              ev.stopPropagation();
                              onSelect({ type: 'bit-segment', signalId: signal.id, transitionIndex: seg.index });
                              onBitTransitionInsert(signal.id, snapTime(clientXToTime(ev.clientX)));
                            } else if (tool === 'select' && ev.button === 0 && !spacePressed) {
                              ev.stopPropagation();
                              onSelect({ type: 'bit-segment', signalId: signal.id, transitionIndex: seg.index });
                            }
                          }}
                          onDoubleClick={(ev) => {
                            if (signal.locked || (tool !== 'select' && tool !== 'bit') || spacePressed) return;
                            ev.preventDefault();
                            ev.stopPropagation();
                            onBitSegmentToggle(signal.id, seg.index);
                          }}
                        >
                          <title>{`${signal.name} = ${seg.level} (${formatTime(seg.startTime)}–${formatTime(seg.endTime)} ${uLabel}) · 双击翻转 0/1`}</title>
                        </rect>
                      ))}
                      {bitGeom.transitions.map((tr) => (
                        <g
                          key={`tr-${tr.index}`}
                          className="wb-bit-edge-handle"
                          onPointerDown={(ev) => beginBitEdgeDrag(ev, signal, tr.index)}
                        >
                          <line x1={tr.x} y1={rowTop + 10} x2={tr.x} y2={rowTop + 46} />
                          <circle cx={tr.x} cy={rowMidY} r={3.5} />
                          <title>{`拖动调整跳变沿时间 (${formatTime(tr.time)} ${uLabel})`}</title>
                        </g>
                      ))}
                    </g>
                  )}

                  {/* DATA BUS WAVE (WaveDrom soft pastel fills + crisp black outlines) */}
                  {signal.kind === 'data' && (
                    <g>
                      {dataSegments.map((seg) => {
                        const cellSelected =
                          selection?.type === 'cell'
                          && selection.signalId === signal.id
                          && selection.segmentIndex === seg.segmentIndex;
                        const clipId = `wb-live-cell-${index}-${seg.segmentIndex}`;
                        const cellFill = getDataCellFill(seg.color, theme);
                        return (
                          <g key={`c-${seg.segmentIndex}`}>
                            {seg.cellKind === 'Z' ? (
                              <path d={seg.zLinePath} className="wb-z-stroke" />
                            ) : (
                              <>
                                <path
                                  d={seg.fillPolygon}
                                  fill={seg.cellKind === 'X' ? 'url(#wb-live-hatch-x)' : cellFill}
                                  pointerEvents="none"
                                />
                                <path
                                  d={seg.envelopePath}
                                  className={seg.cellKind === 'X' ? 'wb-bus-x-stroke' : 'wb-bus-stroke'}
                                />
                              </>
                            )}

                            <rect
                              x={seg.startX}
                              y={rowTop + 15}
                              width={Math.max(0, seg.endX - seg.startX)}
                              height={26}
                              className={`wb-cell-hit ${cellSelected ? 'is-selected' : ''}`}
                              onPointerDown={(ev) => beginCellPointerDown(ev, signal, seg.segmentIndex)}
                              onDoubleClick={(ev) => {
                                if (signal.locked || tool !== 'select' || spacePressed) return;
                                ev.preventDefault();
                                ev.stopPropagation();
                                pendingCellDragRef.current = null;
                                onSelect({ type: 'cell', signalId: signal.id, segmentIndex: seg.segmentIndex });
                                onOpenCellPopover(signal.id, seg.segmentIndex, ev.clientX, ev.clientY);
                              }}
                            >
                              <title>{`${seg.label || (seg.cellKind === 'data' ? '未命名数据格' : seg.cellKind)} · 双击编辑/合并/设 X·Z`}</title>
                            </rect>

                            {seg.showLabel && seg.label && (
                              <>
                                <clipPath id={clipId}>
                                  <rect
                                    x={seg.startX + 4}
                                    y={rowTop + 14}
                                    width={Math.max(0, seg.endX - seg.startX - 8)}
                                    height={28}
                                  />
                                </clipPath>
                                <text
                                  x={seg.labelX}
                                  y={seg.cellKind === 'Z' ? rowTop + 20 : seg.labelY}
                                  textAnchor="middle"
                                  dominantBaseline="central"
                                  className={seg.cellKind === 'Z' ? 'wb-row-meta' : 'wb-cell-label'}
                                  clipPath={`url(#${clipId})`}
                                >
                                  <RichSvgText text={seg.label} />
                                </text>
                              </>
                            )}
                          </g>
                        );
                      })}
                    </g>
                  )}

                  {/* TIMING DRAG HANDLES (for selected clock / data row) */}
                  {isSelected && !signal.locked && signal.kind !== 'bit' && tool === 'select' && (
                    <g onPointerDown={(ev) => ev.stopPropagation()}>
                      <g className="wb-handle wb-handle-delay" onPointerDown={(ev) => beginSignalDrag(ev, signal, 'delay')}>
                        <rect className="wb-handle-hit" x={firstRiseX - 8} y={rowTop + 1} width={16} height={15} />
                        <line x1={firstRiseX} y1={rowTop + 7} x2={firstRiseX} y2={rowTop + 15} strokeWidth={1.1} />
                        <circle cx={firstRiseX} cy={rowTop + 7} r={3.8} />
                        <title>拖动调整延时 Δ</title>
                      </g>
                      {signal.kind === 'clock' && signal.delay + signal.high <= doc.duration && (
                        <g className="wb-handle wb-handle-high" onPointerDown={(ev) => beginSignalDrag(ev, signal, 'high')}>
                          <rect className="wb-handle-hit" x={firstFallX - 8} y={rowTop + 1} width={16} height={15} />
                          <line x1={firstFallX} y1={rowTop + 7} x2={firstFallX} y2={rowTop + 15} strokeWidth={1.1} />
                          <rect x={firstFallX - 3.5} y={rowTop + 3.5} width={7} height={7} rx={1.5} />
                          <title>拖动调整高电平宽度</title>
                        </g>
                      )}
                      {signal.delay + signal.period <= doc.duration && (
                        <g className="wb-handle wb-handle-period" onPointerDown={(ev) => beginSignalDrag(ev, signal, 'period')}>
                          <rect className="wb-handle-hit" x={secondRiseX - 8} y={rowTop + 1} width={16} height={15} />
                          <line x1={secondRiseX} y1={rowTop + 7} x2={secondRiseX} y2={rowTop + 15} strokeWidth={1.1} />
                          <path d={`M ${secondRiseX} ${rowTop + 2.5} l 4.5 4.5 l -4.5 4.5 l -4.5 -4.5 z`} />
                          <title>拖动调整周期 / 数据宽</title>
                        </g>
                      )}
                    </g>
                  )}
                </g>
              </g>
            );
          })}

          {/* WAVEDROM DOUBLE-WAVE TIME BREAKS / GAPS */}
          {doc.gaps && doc.gaps.length > 0 && (
            <g clipPath="url(#wb-live-plot-clip)">
              {doc.gaps.map((gap) => {
                if (gap.time < viewStart - 1e-9 || gap.time > viewEnd + 1e-9) return null;
                const gx = toX(gap.time);
                const isSelected = selection?.type === 'gap' && selection.gapId === gap.id;
                const label = gap.label?.trim() ?? '';
                const pillW = Math.max(36, label.length * 7 + 12);
                return (
                  <g
                    key={gap.id}
                    className={`wb-gap-group ${isSelected ? 'is-selected' : ''}`}
                    onPointerDown={(ev) => beginGapDrag(ev, gap.id)}
                  >
                    <rect
                      x={gx - 9}
                      y={headerHeight - 6}
                      width={18}
                      height={Math.max(0, visibleSignals.length * ROW_HEIGHT + 10)}
                      fill="transparent"
                    />
                    {visibleSignals.map((sig, rowIdx) => {
                      const y1 = headerHeight + rowIdx * ROW_HEIGHT + 11;
                      const y2 = headerHeight + rowIdx * ROW_HEIGHT + 45;
                      const ym1 = y1 + 11;
                      const ym2 = y2 - 11;
                      const maskPath = `M ${gx - 2.6} ${y1} C ${gx - 6.6} ${ym1} ${gx + 1.4} ${ym2} ${gx - 2.6} ${y2} L ${gx + 2.6} ${y2} C ${gx + 6.6} ${ym2} ${gx - 1.4} ${ym1} ${gx + 2.6} ${y1} Z`;
                      const leftWave = `M ${gx - 2.6} ${y1} C ${gx - 6.6} ${ym1} ${gx + 1.4} ${ym2} ${gx - 2.6} ${y2}`;
                      const rightWave = `M ${gx + 2.6} ${y1} C ${gx - 1.4} ${ym1} ${gx + 6.6} ${ym2} ${gx + 2.6} ${y2}`;
                      return (
                        <g key={`${gap.id}-${sig.id}`} pointerEvents="none">
                          <path d={maskPath} fill="var(--bg-canvas)" stroke="none" />
                          <path
                            d={leftWave}
                            fill="none"
                            stroke={isSelected ? 'var(--accent)' : 'var(--wave-clock)'}
                            strokeWidth={isSelected ? 1.5 : 1.15}
                            strokeLinecap="round"
                          />
                          <path
                            d={rightWave}
                            fill="none"
                            stroke={isSelected ? 'var(--accent)' : 'var(--wave-clock)'}
                            strokeWidth={isSelected ? 1.5 : 1.15}
                            strokeLinecap="round"
                          />
                        </g>
                      );
                    })}
                    {label && (
                      <>
                        <rect
                          x={gx - pillW / 2}
                          y={headerHeight - 16}
                          width={pillW}
                          height={16}
                          rx={3}
                          className="wb-ann-pill"
                          stroke={isSelected ? 'var(--accent)' : 'var(--wave-axis)'}
                        />
                        <text
                          x={gx}
                          y={headerHeight - 8}
                          textAnchor="middle"
                          dominantBaseline="central"
                          className="wb-row-meta"
                        >
                          {label}
                        </text>
                      </>
                    )}
                    <title>{`时间省略断层 @ ${formatTime(gap.time)} ${uLabel} · 左右拖动调整位置，Delete 删除`}</title>
                  </g>
                );
              })}
            </g>
          )}

          {/* TIMING CURSORS (below annotation pills so labels never get struck through) */}
          {effectiveCursors.map((cursor, index) => {
            const marker = cursorLayout.markers[index];
            if (!marker?.visible) return null;
            const mx = Math.max(
              LABEL_WIDTH,
              Math.min(LABEL_WIDTH + PLOT_WIDTH - marker.markerWidth, marker.side === 'left' ? marker.x - marker.markerWidth : marker.x),
            );
            const my = 22 + marker.lane * 22;
            const isSelected = selection?.type === 'cursor' && selection.cursorId === cursor.id;
            return (
              <g
                key={cursor.id}
                className="wb-cursor-group"
                role="slider"
                tabIndex={0}
                aria-label={`Cursor ${cursor.name}`}
                aria-valuemin={0}
                aria-valuemax={doc.duration}
                aria-valuenow={cursor.time}
                onPointerDown={(ev) => beginCursorDrag(ev, cursor.id, cursor.time)}
                onKeyDown={(ev) => {
                  if (ev.key === 'Delete' || ev.key === 'Backspace') {
                    ev.preventDefault();
                    ev.stopPropagation();
                    onCursorDelete(cursor.id);
                    return;
                  }
                  if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
                  ev.preventDefault();
                  ev.stopPropagation();
                  const dir = ev.key === 'ArrowRight' ? 1 : -1;
                  onCursorCommit(cursor.id, snapTime(cursor.time + dir * doc.snap));
                }}
              >
                {!isArrowTool && (
                  <rect
                    x={marker.x - 7}
                    y={headerHeight - 4}
                    width={14}
                    height={Math.max(0, svgHeight - headerHeight - BOTTOM_PAD + 12)}
                    className="wb-cursor-hit"
                  />
                )}
                <line
                  x1={marker.x}
                  y1={my + 19}
                  x2={marker.x}
                  y2={svgHeight - BOTTOM_PAD + 8}
                  className="wb-cursor-line"
                  stroke={cursor.color}
                />
                <rect
                  x={mx}
                  y={my}
                  width={marker.markerWidth}
                  height={19}
                  rx={3}
                  className="wb-cursor-pill"
                  fill={cursor.color}
                  stroke={isSelected ? 'var(--accent)' : undefined}
                />
                <text
                  x={mx + marker.markerWidth / 2}
                  y={my + 9.5}
                  textAnchor="middle"
                  dominantBaseline="central"
                  className="wb-cursor-label"
                  fill={cursorTextColor(cursor.color)}
                >
                  {cursor.name} {formatTime(cursor.time, span)} {uLabel}
                </text>
              </g>
            );
          })}

          {/* INTER-EDGE TIMING ANNOTATIONS (P2!) */}
          <g clipPath="url(#wb-live-plot-clip)">
            {visibleAnnotations(doc.annotations, visibleSignals, doc.duration).map((ann) => {
              const r1 = rowIndexMap.get(ann.fromSignalId);
              const r2 = rowIndexMap.get(ann.toSignalId);
              if (r1 === undefined || r2 === undefined) return null;
              const x1 = toX(ann.fromTime);
              const x2 = toX(ann.toTime);
              const y1 = headerHeight + r1 * ROW_HEIGHT + 28;
              const y2 = headerHeight + r2 * ROW_HEIGHT + 28;
              const label = formatAnnotationText(ann, doc.unit);
              const isSelected = selection?.type === 'annotation' && selection.annotationId === ann.id;

              if (ann.kind === 'dimension') {
                const barY = Math.min(y1, y2) - 22 + (ann.offset ?? 0);
                const leftX = Math.min(x1, x2);
                const rightX = Math.max(x1, x2);
                const midX = (x1 + x2) / 2;
                const pillW = Math.max(38, Math.ceil(estimateRichTextWidth(label, 6.8, true)) + 14);
                return (
                  <g
                    key={ann.id}
                    className={`wb-ann-group ${isSelected ? 'is-selected' : ''}`}
                    onPointerDown={(ev) => beginAnnotationDrag(ev, ann)}
                  >
                    <line x1={x1} y1={y1} x2={x1} y2={barY} stroke={ann.color} strokeWidth={1} strokeDasharray="3 2" strokeOpacity={0.75} />
                    <line x1={x2} y1={y2} x2={x2} y2={barY} stroke={ann.color} strokeWidth={1} strokeDasharray="3 2" strokeOpacity={0.75} />
                    <line x1={x1} y1={barY} x2={x2} y2={barY} stroke={ann.color} strokeWidth={isSelected ? 2 : 1.35} />
                    {rightX - leftX >= 10 && (
                      <>
                        <path d={`M ${leftX} ${barY} L ${leftX + 6} ${barY - 3} L ${leftX + 6} ${barY + 3} Z`} fill={ann.color} />
                        <path d={`M ${rightX} ${barY} L ${rightX - 6} ${barY - 3} L ${rightX - 6} ${barY + 3} Z`} fill={ann.color} />
                      </>
                    )}
                    <rect
                      x={midX - pillW / 2}
                      y={barY - 10}
                      width={pillW}
                      height={20}
                      rx={3}
                      className="wb-ann-pill"
                      stroke={ann.color}
                    />
                    <text x={midX} y={barY} textAnchor="middle" dominantBaseline="central" className="wb-ann-label" fill={ann.color}>
                      <RichSvgText text={label} parseTimingNotation subDy={2.4} />
                    </text>
                    <title>{`${label} · 拖动可上下调整位置，右侧面板可编辑`}</title>
                  </g>
                );
              }

              const arc = buildCausalArcPath(x1, y1, x2, y2, ann.offset ?? 0);
              const pillW = Math.max(34, Math.ceil(estimateRichTextWidth(label, 6.8, true)) + 12);
              return (
                <g
                  key={ann.id}
                  className={`wb-ann-group ${isSelected ? 'is-selected' : ''}`}
                  onPointerDown={(ev) => beginAnnotationDrag(ev, ann)}
                >
                  <path d={arc.path} fill="none" stroke="transparent" strokeWidth={12} />
                  <path d={arc.path} fill="none" stroke={ann.color} strokeWidth={isSelected ? 2.1 : 1.45} />
                  <circle cx={x1} cy={y1} r={3} fill={ann.color} />
                  <path
                    d="M 0 0 L -7 -3.2 L -5.5 0 L -7 3.2 Z"
                    fill={ann.color}
                    transform={`translate(${x2} ${y2}) rotate(${arc.angleDeg})`}
                  />
                  {label && (
                    <>
                      <rect
                        x={arc.labelX - pillW / 2}
                        y={arc.labelY - 10}
                        width={pillW}
                        height={19}
                        rx={3}
                        className="wb-ann-pill"
                        stroke={ann.color}
                      />
                      <text x={arc.labelX} y={arc.labelY - 0.5} textAnchor="middle" dominantBaseline="central" className="wb-ann-label" fill={ann.color}>
                        <RichSvgText text={label} parseTimingNotation subDy={2.4} />
                      </text>
                    </>
                  )}
                  <title>{`${label || '因果箭头'} · 拖动可调整弧度`}</title>
                </g>
              );
            })}

            {/* Live snap preview while placing an annotation */}
            {hoverAnchor && (
              <circle
                cx={toX(hoverAnchor.time)}
                cy={hoverAnchor.y}
                r={4.5}
                fill="none"
                stroke="var(--accent)"
                strokeWidth={1.8}
                pointerEvents="none"
              />
            )}
            {pendingAnchor && (() => {
              const r1 = rowIndexMap.get(pendingAnchor.signalId);
              if (r1 === undefined) return null;
              const px = toX(pendingAnchor.time);
              const py = headerHeight + r1 * ROW_HEIGHT + 28;
              return (
                <g pointerEvents="none">
                  <circle cx={px} cy={py} r={4.5} fill="var(--accent)" />
                  {hoverAnchor && (
                    <line
                      x1={px}
                      y1={py}
                      x2={toX(hoverAnchor.time)}
                      y2={hoverAnchor.y}
                      stroke="var(--accent)"
                      strokeWidth={1.2}
                      strokeDasharray="4 3"
                    />
                  )}
                </g>
              );
            })()}
          </g>
          {selectedRange && selectedRange.end > selectedRange.start && (() => {
            const left = Math.max(LABEL_WIDTH, toX(selectedRange.start));
            const right = Math.min(LABEL_WIDTH + PLOT_WIDTH, toX(selectedRange.end));
            const width = selectedRange.end - selectedRange.start;
            const label = `${viewLabel(selectedRange.start, width)} – ${viewLabel(selectedRange.end, width)} ${uLabel}  ·  Δt ${viewLabel(width, width)} ${uLabel}`;
            const box = Math.min(PLOT_WIDTH, Math.max(146, label.length * 6.8 + 20));
            const cx = Math.max(LABEL_WIDTH + box / 2, Math.min(LABEL_WIDTH + PLOT_WIDTH - box / 2, (left + right) / 2));
            if (right <= left) return null;
            return (
              <g className="wb-time-selection" pointerEvents="none">
                <rect x={left} y={highlightY} width={right - left} height={highlightHeight}
                  fill="currentColor" fillOpacity=".13" stroke="currentColor" strokeWidth="1" />
                {brush && <>
                  <rect x={cx - box / 2} y={highlightY - 22} width={box} height={20} rx={4} fill="currentColor" />
                  <text x={cx} y={highlightY - 8} textAnchor="middle" fill="var(--bg-panel)" fontSize={11} fontWeight={600}>{label}</text>
                </>}
              </g>
            );
          })()}
          </svg>
        </div>

        {/* Floating Quick-Add Bar directly below Artboard */}
        <div className="wb-quick-add-pill" role="group" aria-label="快捷添加信号">
          <button type="button" className="wb-btn" onClick={() => onAddSignal('clock')}>
            <ClockIcon size={12} /> + CLK 时钟
          </button>
          <span className="wb-divider" style={{ height: 14, margin: '0 2px' }} />
          <button type="button" className="wb-btn" onClick={() => onAddSignal('bit')}>
            <BitWaveIcon size={12} /> + BIT 控制
          </button>
          <span className="wb-divider" style={{ height: 14, margin: '0 2px' }} />
          <button type="button" className="wb-btn" onClick={() => onAddSignal('data')}>
            <BusIcon size={12} /> + BUS 总线
          </button>
        </div>
      </div>

      {/* Pan / Time-Axis Zoom Navigation Rail */}
      {clockTarget && clockSignal && clockSelection && (
        <ClockPopover target={clockTarget} signal={clockSignal} range={clockSelection}
          runs={runs} index={runIndex} unit={uLabel} onClose={() => setClockTarget(null)}
          onEdit={(action) => {
            onClockEdit(clockSignal.id, action, clockTarget.at, clockTarget.batch?.end);
            if (action !== 'left' && action !== 'right') setClockTarget(null);
          }}
        />
      )}
      <div className="wb-pan-rail" aria-label="时间轴缩放与平移条">
        <div className="wb-pan-zoom-group" title="波形区 Ctrl+滚轮缩放 · Shift+滚轮左右平移 · 右键横拖框选放大">
          <button type="button" className="wb-pan-zoom-btn" aria-pressed={tool === 'zoom'}
            title="右键横拖或按 Z 后左键横拖，松开即放大" onClick={onZoomTool}>框选放大 Z</button>
          <button type="button" className="wb-pan-zoom-btn" disabled={!canBackView}
            title="上个范围 (Shift + Z)" onClick={onBackView}>↶ 上个范围</button>
          <button type="button" className="wb-pan-zoom-btn" onClick={() => handleTimeZoom(1.333)}>时间 −</button>
          <button type="button" className="wb-pan-zoom-btn" onClick={() => handleTimeZoom(0.75)}>时间 ＋</button>
          <button type="button" className="wb-pan-zoom-btn" title="显示全程 (F)"
            onClick={() => { onViewportChange(0, doc.duration); onExitTool(); }}>全程 F</button>
        </div>
        <span className="wb-pan-label">0 {uLabel}</span>
        <div ref={panTrackRef} className="wb-pan-track" onPointerDown={handlePanTrackPointerDown}>
          <div
            className="wb-pan-thumb"
            style={{ left: `${thumbLeftPct}%`, width: `${Math.min(100 - thumbLeftPct, thumbWidthPct)}%` }}
          />
        </div>
        <span className="wb-pan-label">
          [{viewLabel(viewStart, span)} – {viewLabel(viewEnd, span)}] / {formatTime(doc.duration)} {uLabel}
        </span>
      </div>
    </>
  );
}
