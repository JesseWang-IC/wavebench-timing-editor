export type TimeUnit = 'ps' | 'ns' | 'us' | 'ms' | 'UI' | 'cyc';

export const TIME_UNITS: readonly { value: TimeUnit; label: string; secondsPerUnit: number | null }[] = [
  { value: 'ps', label: 'ps', secondsPerUnit: 1e-12 },
  { value: 'ns', label: 'ns', secondsPerUnit: 1e-9 },
  { value: 'us', label: 'μs', secondsPerUnit: 1e-6 },
  { value: 'ms', label: 'ms', secondsPerUnit: 1e-3 },
  { value: 'UI', label: 'UI', secondsPerUnit: null },
  { value: 'cyc', label: 'cyc', secondsPerUnit: null },
] as const;

export function unitLabel(unit: TimeUnit): string {
  return TIME_UNITS.find((u) => u.value === unit)?.label ?? unit;
}

export type SignalKind = 'clock' | 'bit' | 'data';

export type BitLevel = '0' | '1' | 'X' | 'Z';
export type BitEdgeStyle = 'vertical' | 'slanted';

export type BitTransition = {
  time: number;
  level: BitLevel;
};

export type DataCellKind = 'data' | 'X' | 'Z';

export type CellLabels = Record<string, string>;
export type CellColors = Record<string, string>;
export type CellKinds = Record<string, DataCellKind>;

export type CellMergeGroup = {
  start: number;
  end: number;
  label: string;
  color: string;
  cellKind?: DataCellKind;
};

export type CellMergeGroups = CellMergeGroup[];

export type ClockArrowDirection = 'up' | 'down';
export type ClockArrows = Record<string, ClockArrowDirection>;
// Sparse overrides, keyed by the original clock slot (pre, r0, f0, r1, f1...).
export type ClockLevels = Record<string, 0 | 1>;

export type ClockEdge = {
  key: string;
  cycle: number;
  time: number;
  level: 0 | 1;
};

export type Signal = {
  id: string;
  name: string;
  kind: SignalKind;
  period: number;
  high: number;
  delay: number;
  color: string;
  nameColor?: string;
  nameBold?: boolean;
  nameItalic?: boolean;
  hidden?: boolean;
  locked?: boolean;
  // Data bus fields
  labels?: string[];
  cellLabels?: CellLabels;
  cellColors?: CellColors;
  cellKinds?: CellKinds;
  cellGroups?: CellMergeGroups;
  // Clock fields
  clockArrows?: ClockArrows;
  clockLevels?: ClockLevels;
  // Single-bit non-periodic control signal fields
  bitEdgeStyle?: BitEdgeStyle;
  transitions?: BitTransition[];
};

export type TimingCursorData = {
  id: string;
  name: string;
  time: number;
  color: string;
};

export type CursorPair = [string | null, string | null];

export type CursorState = {
  cursors: TimingCursorData[];
  cursorPair: CursorPair;
};

export type AnnotationKind = 'dimension' | 'causal';

export type TimingAnnotation = {
  id: string;
  kind: AnnotationKind;
  fromSignalId: string;
  fromTime: number;
  toSignalId: string;
  toTime: number;
  label: string;
  showDelta?: boolean;
  color: string;
  offset?: number;
  // Endpoints placed manually while a clock edge was already suppressed stay visible.
  freeFrom?: boolean;
  freeTo?: boolean;
};

export type TimeBreak = {
  id: string;
  time: number;
  label?: string;
};

export type DiagramDocument = {
  title: string;
  signals: Signal[];
  duration: number;
  snap: number;
  unit: TimeUnit;
  cursors: TimingCursorData[];
  cursorPair: CursorPair;
  annotations: TimingAnnotation[];
  gaps?: TimeBreak[];
  signalNameColor?: string;
  signalNameBold?: boolean;
  signalNameItalic?: boolean;
};

export type WaveSnapshot = DiagramDocument & {
  id: string;
  name: string;
  createdAt: string;
  // Legacy v0.4 compatibility fields on export
  cursorTime?: number;
  cursorTime2?: number;
};

export type EditorTool =
  | 'zoom'
  | 'select'
  | 'bit'
  | 'arrow-up'
  | 'arrow-down'
  | 'arrow-erase'
  | 'annotate-dim'
  | 'annotate-causal'
  | 'cursor'
  | 'gap';

export type SelectionState =
  | { type: 'signal'; signalId: string }
  | { type: 'cell'; signalId: string; segmentIndex: number }
  | { type: 'bit-segment'; signalId: string; transitionIndex: number }
  | { type: 'annotation'; annotationId: string }
  | { type: 'cursor'; cursorId: string }
  | { type: 'gap'; gapId: string }
  | null;

export type ThemeMode = 'light' | 'dark';
