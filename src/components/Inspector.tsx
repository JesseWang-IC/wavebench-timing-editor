import { useRef } from 'react';
import { ANNOTATION_COLORS } from '../model/annotations.ts';
import {
  DATA_CELL_COLORS,
  getCellGroup,
  getDataCellColor,
  getDataCellKind,
  getDataCellLabel,
  subscriptSelection,
} from '../model/data-cells.ts';
import { BIT_LEVELS, buildBitSegments } from '../model/logic-signal.ts';
import { SIGNAL_NAME_COLORS } from '../model/defaults.ts';
import { formatTime } from '../model/timing-cursors.ts';
import {
  unitLabel,
  type BitLevel,
  type DataCellKind,
  type DiagramDocument,
  type SelectionState,
  type Signal,
  type TimingAnnotation,
} from '../model/types.ts';
import { TrashIcon } from './Icons.tsx';
import NumberField from './NumberField.tsx';

type Props = {
  doc: DiagramDocument;
  selection: SelectionState;
  onUpdateTitle: (title: string) => void;
  onUpdateDuration: (duration: number) => void;
  onUpdateSnap: (snap: number) => void;
  onUpdateSignalNameStyle: (patch: { signalNameColor?: string; signalNameBold?: boolean; signalNameItalic?: boolean }) => void;
  onUpdateSignalMeta: (id: string, patch: Partial<Pick<Signal, 'name' | 'color' | 'nameColor' | 'nameBold' | 'nameItalic' | 'locked' | 'hidden' | 'bitEdgeStyle'>>) => void;
  onUpdateSignalTiming: (id: string, patch: Partial<Pick<Signal, 'period' | 'high' | 'delay'>>) => void;
  onDeleteSignal: (id: string) => void;
  onUpdateCell: (signalId: string, segmentIndex: number, label: string, color: string, kind: DataCellKind) => void;
  onMergeCell: (signalId: string, segmentIndex: number, direction: 'left' | 'right') => void;
  onSplitCell: (signalId: string, segmentIndex: number) => void;
  onSetBitLevel: (signalId: string, segIndex: number, level: BitLevel) => void;
  onMoveBitTransition: (signalId: string, transIndex: number, time: number) => void;
  onDeleteBitTransition: (signalId: string, transIndex: number) => void;
  onInsertBitTransition: (signalId: string, time: number) => void;
  onUpdateAnnotation: (id: string, patch: Partial<TimingAnnotation>) => void;
  onDeleteAnnotation: (id: string) => void;
  onUpdateCursor: (id: string, patch: { time?: number; color?: string }) => void;
  onDeleteCursor: (id: string) => void;
  onUpdateGap: (id: string, patch: { time?: number; label?: string }) => void;
  onDeleteGap: (id: string) => void;
};

export default function Inspector({
  doc,
  selection,
  onUpdateTitle,
  onUpdateDuration,
  onUpdateSnap,
  onUpdateSignalNameStyle,
  onUpdateSignalMeta,
  onUpdateSignalTiming,
  onDeleteSignal,
  onUpdateCell,
  onMergeCell,
  onSplitCell,
  onSetBitLevel,
  onMoveBitTransition,
  onDeleteBitTransition,
  onInsertBitTransition,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onUpdateCursor,
  onDeleteCursor,
  onUpdateGap,
  onDeleteGap,
}: Props) {
  const uLabel = unitLabel(doc.unit);
  const annInputRef = useRef<HTMLInputElement>(null);
  const cellInputRef = useRef<HTMLInputElement>(null);

  const selectedSignal =
    selection?.type === 'signal' || selection?.type === 'cell' || selection?.type === 'bit-segment'
      ? doc.signals.find((s) => s.id === selection.signalId) ?? null
      : null;

  const selectedAnnotation =
    selection?.type === 'annotation'
      ? doc.annotations.find((a) => a.id === selection.annotationId) ?? null
      : null;

  const selectedCursor =
    selection?.type === 'cursor'
      ? doc.cursors.find((c) => c.id === selection.cursorId) ?? null
      : null;

  const selectedGap =
    selection?.type === 'gap'
      ? (doc.gaps ?? []).find((g) => g.id === selection.gapId) ?? null
      : null;

  return (
    <aside className="wb-inspector" aria-label="属性检查器">
      <div className="wb-pane-header">
        <span className="wb-pane-title">属性 Properties</span>
        <span className="wb-count">
          {selectedGap
            ? 'GAP //'
            : selectedAnnotation
              ? 'ANNOTATION'
              : selectedCursor
                ? `CURSOR ${selectedCursor.name}`
                : selection?.type === 'cell'
                  ? 'CELL'
                  : selectedSignal
                    ? selectedSignal.kind.toUpperCase()
                    : 'GLOBAL'}
        </span>
      </div>

      <div className="wb-inspector-body">
        {/* Global Timeline Settings — always quick to reach */}
        <section className="wb-section">
          <div className="wb-section-head">
            <span className="wb-section-title">时间轴全局</span>
          </div>
          <label className="wb-field">
            <span>图纸名称</span>
            <input
              className="wb-input text-sans"
              aria-label="图纸名称"
              value={doc.title}
              placeholder="Untitled Timing Diagram"
              onChange={(e) => onUpdateTitle(e.target.value)}
            />
          </label>
          <div className="wb-field-row">
            <label className="wb-field">
              <span>总时长 ({uLabel})</span>
              <NumberField
                ariaLabel="总时长"
                value={doc.duration}
                min={0.001}
                max={1_000_000_000}
                step={Math.max(doc.snap, 1)}
                onCommit={onUpdateDuration}
              />
            </label>
            <label className="wb-field">
              <span>吸附步长 ({uLabel})</span>
              <NumberField
                ariaLabel="吸附步长"
                value={doc.snap}
                min={0.0001}
                max={doc.duration}
                step={0.1}
                onCommit={onUpdateSnap}
              />
            </label>
          </div>
          <div className="wb-field">
            <span>信号名默认样式</span>
            <div className="wb-color-row">
              <button
                type="button"
                className={`wb-btn wb-btn-bordered wb-color-reset-btn ${!doc.signalNameColor && !doc.signalNameBold && !doc.signalNameItalic ? 'is-active' : ''}`}
                title="恢复主题默认信号名样式"
                onClick={() =>
                  onUpdateSignalNameStyle({
                    signalNameColor: undefined,
                    signalNameBold: undefined,
                    signalNameItalic: undefined,
                  })
                }
              >
                默认
              </button>
              {SIGNAL_NAME_COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  className={`wb-color-dot ${doc.signalNameColor === c.value ? 'is-active' : ''}`}
                  style={{ backgroundColor: c.value }}
                  title={c.name}
                  onClick={() => onUpdateSignalNameStyle({ signalNameColor: c.value })}
                />
              ))}
              <input
                type="color"
                className="wb-color-picker"
                aria-label="自定义信号名默认颜色"
                title="自定义颜色"
                value={doc.signalNameColor ?? '#0041c4'}
                onChange={(event) => onUpdateSignalNameStyle({ signalNameColor: event.target.value })}
              />
              <button
                type="button"
                className={`wb-btn wb-btn-bordered wb-font-style-btn is-bold ${doc.signalNameBold ? 'is-active' : ''}`}
                title="全局信号名加粗"
                aria-label="全局信号名加粗"
                onClick={() => onUpdateSignalNameStyle({ signalNameBold: doc.signalNameBold ? undefined : true })}
              >
                B
              </button>
              <button
                type="button"
                className={`wb-btn wb-btn-bordered wb-font-style-btn is-italic ${doc.signalNameItalic ? 'is-active' : ''}`}
                title="全局信号名倾斜"
                aria-label="全局信号名倾斜"
                onClick={() => onUpdateSignalNameStyle({ signalNameItalic: doc.signalNameItalic ? undefined : true })}
              >
                I
              </button>
            </div>
          </div>
        </section>

        {/* Timing Annotation Inspector */}
        {selectedAnnotation && (
          <section className="wb-section">
            <div className="wb-section-head">
              <span className="wb-section-title">
                {selectedAnnotation.kind === 'dimension' ? '时序约束标注' : '因果关系箭头'}
              </span>
              <button
                type="button"
                className="wb-mini-icon-btn danger"
                title="删除标注"
                onClick={() => onDeleteAnnotation(selectedAnnotation.id)}
              >
                <TrashIcon size={13} />
              </button>
            </div>

            <div className="wb-btn-grid-3" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <button
                type="button"
                className={`wb-btn wb-btn-bordered ${selectedAnnotation.kind === 'dimension' ? 'is-active' : ''}`}
                onClick={() => onUpdateAnnotation(selectedAnnotation.id, { kind: 'dimension' })}
              >
                双向尺寸 t_su
              </button>
              <button
                type="button"
                className={`wb-btn wb-btn-bordered ${selectedAnnotation.kind === 'causal' ? 'is-active' : ''}`}
                onClick={() => onUpdateAnnotation(selectedAnnotation.id, { kind: 'causal' })}
              >
                因果弧线箭头
              </button>
            </div>

            <div className="wb-field">
              <span>标注名称（支持下标）</span>
              <div className="wb-popover-row">
                <input
                  ref={annInputRef}
                  className="wb-input text-sans"
                  value={selectedAnnotation.label}
                  placeholder="例如 tₛᵤ / tₕ / t_co"
                  onChange={(event) => onUpdateAnnotation(selectedAnnotation.id, { label: event.target.value })}
                />
                <button
                  type="button"
                  className="wb-btn wb-btn-bordered"
                  title="选中文本后转为下标"
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={() => {
                    const el = annInputRef.current;
                    if (!el) return;
                    const next = subscriptSelection(
                      selectedAnnotation.label,
                      el.selectionStart ?? 0,
                      el.selectionEnd ?? 0,
                    );
                    onUpdateAnnotation(selectedAnnotation.id, { label: next });
                    el.focus();
                  }}
                >
                  x₁
                </button>
              </div>
            </div>

            <label className="wb-checkbox">
              <input
                type="checkbox"
                checked={selectedAnnotation.showDelta !== false}
                onChange={(event) => onUpdateAnnotation(selectedAnnotation.id, { showDelta: event.target.checked })}
              />
              <span>自动显示差值 ({formatTime(Math.abs(selectedAnnotation.toTime - selectedAnnotation.fromTime))} {uLabel})</span>
            </label>

            <div className="wb-field-row">
              <label className="wb-field">
                <span>起点时间 ({uLabel})</span>
                <NumberField
                  value={selectedAnnotation.fromTime}
                  min={0}
                  max={doc.duration}
                  step={doc.snap}
                  onCommit={(t) => onUpdateAnnotation(selectedAnnotation.id, { fromTime: t })}
                />
              </label>
              <label className="wb-field">
                <span>终点时间 ({uLabel})</span>
                <NumberField
                  value={selectedAnnotation.toTime}
                  min={0}
                  max={doc.duration}
                  step={doc.snap}
                  onCommit={(t) => onUpdateAnnotation(selectedAnnotation.id, { toTime: t })}
                />
              </label>
            </div>

            <label className="wb-field">
              <span>纵向偏移 / 弧度 (px)</span>
              <NumberField
                value={selectedAnnotation.offset ?? 0}
                min={-120}
                max={120}
                step={4}
                onCommit={(offset) => onUpdateAnnotation(selectedAnnotation.id, { offset })}
              />
            </label>

            <div className="wb-field">
              <span>颜色</span>
              <div className="wb-color-row">
                {ANNOTATION_COLORS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    className={`wb-color-dot ${selectedAnnotation.color === c.value ? 'is-active' : ''}`}
                    style={{ backgroundColor: c.value }}
                    title={c.name}
                    onClick={() => onUpdateAnnotation(selectedAnnotation.id, { color: c.value })}
                  />
                ))}
                <input
                  type="color"
                  className="wb-color-picker"
                  value={selectedAnnotation.color}
                  aria-label="自定义标注颜色"
                  onChange={(event) => onUpdateAnnotation(selectedAnnotation.id, { color: event.target.value })}
                />
              </div>
            </div>
          </section>
        )}

        {/* Time Break / Gap Inspector */}
        {selectedGap && (
          <section className="wb-prop-card">
            <div className="wb-section-head">
              <span className="wb-section-title">时间轴省略断层 (//)</span>
              <button
                type="button"
                className="wb-mini-icon-btn danger"
                title="删除断层"
                onClick={() => onDeleteGap(selectedGap.id)}
              >
                <TrashIcon size={13} />
              </button>
            </div>
            <label className="wb-field">
              <span>断层位置 ({uLabel})</span>
              <NumberField
                value={selectedGap.time}
                min={0}
                max={doc.duration}
                step={doc.snap}
                onCommit={(time) => onUpdateGap(selectedGap.id, { time })}
              />
            </label>
            <label className="wb-field">
              <span>可选省略标注（如 100 cyc）</span>
              <input
                className="wb-input text-sans"
                value={selectedGap.label ?? ''}
                placeholder="留空仅显示双波浪"
                onChange={(e) => onUpdateGap(selectedGap.id, { label: e.target.value })}
              />
            </label>
          </section>
        )}

        {/* Cursor Inspector */}
        {selectedCursor && (
          <section className="wb-section">
            <div className="wb-section-head">
              <span className="wb-section-title">标尺 Cursor {selectedCursor.name}</span>
              <button
                type="button"
                className="wb-mini-icon-btn danger"
                title="删除标尺"
                onClick={() => onDeleteCursor(selectedCursor.id)}
              >
                <TrashIcon size={13} />
              </button>
            </div>
            <div className="wb-field-row">
              <label className="wb-field">
                <span>时间位置 ({uLabel})</span>
                <NumberField
                  value={selectedCursor.time}
                  min={0}
                  max={doc.duration}
                  step={doc.snap}
                  onCommit={(time) => onUpdateCursor(selectedCursor.id, { time })}
                />
              </label>
              <label className="wb-field">
                <span>标尺颜色</span>
                <input
                  type="color"
                  className="wb-color-picker"
                  style={{ width: '100%', height: 27 }}
                  value={selectedCursor.color}
                  onChange={(event) => onUpdateCursor(selectedCursor.id, { color: event.target.value })}
                />
              </label>
            </div>
          </section>
        )}

        {/* Selected Data Cell Sub-Section */}
        {selection?.type === 'cell' && selectedSignal?.kind === 'data' && (() => {
          const idx = selection.segmentIndex;
          const label = getDataCellLabel(selectedSignal, idx);
          const color = getDataCellColor(selectedSignal, idx);
          const cellKind = getDataCellKind(selectedSignal, idx);
          const isMerged = Boolean(getCellGroup(selectedSignal, idx));
          return (
            <section className="wb-section">
              <div className="wb-section-head">
                <span className="wb-section-title">数据格 #{idx + 1}</span>
              </div>
              <div className="wb-popover-row">
                <input
                  ref={cellInputRef}
                  className="wb-input text-sans"
                  value={label}
                  placeholder="留空则不显示名称"
                  onChange={(event) => onUpdateCell(selectedSignal.id, idx, event.target.value, color, cellKind)}
                />
                <button
                  type="button"
                  className="wb-btn wb-btn-bordered"
                  title="选中文本后转为下标"
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={() => {
                    const el = cellInputRef.current;
                    if (!el) return;
                    const next = subscriptSelection(label, el.selectionStart ?? 0, el.selectionEnd ?? 0);
                    onUpdateCell(selectedSignal.id, idx, next, color, cellKind);
                    el.focus();
                  }}
                >
                  x₁
                </button>
              </div>
              <div className="wb-btn-grid-3">
                {(['data', 'X', 'Z'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={`wb-btn wb-btn-bordered ${cellKind === k ? 'is-active' : ''}`}
                    onClick={() => onUpdateCell(selectedSignal.id, idx, label, color, k)}
                  >
                    {k === 'data' ? 'Data' : k === 'X' ? '不定 X' : '高阻 Z'}
                  </button>
                ))}
              </div>
              <div className="wb-btn-grid-3">
                <button type="button" className="wb-btn wb-btn-bordered" disabled={idx <= 0} onClick={() => onMergeCell(selectedSignal.id, idx, 'left')}>
                  ← 合并
                </button>
                <button type="button" className="wb-btn wb-btn-bordered" onClick={() => onMergeCell(selectedSignal.id, idx, 'right')}>
                  合并 →
                </button>
                <button type="button" className="wb-btn wb-btn-bordered" disabled={!isMerged} onClick={() => onSplitCell(selectedSignal.id, idx)}>
                  拆分
                </button>
              </div>
              <div className="wb-color-row">
                {DATA_CELL_COLORS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    className={`wb-color-dot ${color === c.value ? 'is-active' : ''}`}
                    style={{ backgroundColor: c.value }}
                    title={c.name}
                    onClick={() => onUpdateCell(selectedSignal.id, idx, label, c.value, cellKind)}
                  />
                ))}
              </div>
            </section>
          );
        })()}

        {/* Selected Signal Properties */}
        {selectedSignal && (
          <section className="wb-section">
            <div className="wb-section-head">
              <span className="wb-section-title">信号属性</span>
              <button
                type="button"
                className="wb-mini-icon-btn danger"
                disabled={doc.signals.length <= 1 || selectedSignal.locked}
                title={selectedSignal.locked ? '先取消锁定后再删除' : '删除信号'}
                onClick={() => onDeleteSignal(selectedSignal.id)}
              >
                <TrashIcon size={13} />
              </button>
            </div>

            <label className="wb-field">
              <span>信号名称</span>
              <input
                className="wb-input text-sans"
                value={selectedSignal.name}
                disabled={selectedSignal.locked}
                onChange={(event) => onUpdateSignalMeta(selectedSignal.id, { name: event.target.value })}
              />
            </label>

            <div className="wb-field">
              <span>名称样式（单行覆盖）</span>
              <div className="wb-color-row">
                <button
                  type="button"
                  className={`wb-btn wb-btn-bordered wb-color-reset-btn ${!selectedSignal.nameColor && selectedSignal.nameBold === undefined && selectedSignal.nameItalic === undefined ? 'is-active' : ''}`}
                  disabled={selectedSignal.locked}
                  title="跟随全局默认样式"
                  onClick={() =>
                    onUpdateSignalMeta(selectedSignal.id, {
                      nameColor: undefined,
                      nameBold: undefined,
                      nameItalic: undefined,
                    })
                  }
                >
                  跟随全局
                </button>
                {SIGNAL_NAME_COLORS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    className={`wb-color-dot ${selectedSignal.nameColor === c.value ? 'is-active' : ''}`}
                    style={{ backgroundColor: c.value }}
                    disabled={selectedSignal.locked}
                    title={c.name}
                    onClick={() => onUpdateSignalMeta(selectedSignal.id, { nameColor: c.value })}
                  />
                ))}
                <input
                  type="color"
                  className="wb-color-picker"
                  aria-label="自定义信号名称颜色"
                  title="自定义颜色"
                  disabled={selectedSignal.locked}
                  value={selectedSignal.nameColor ?? doc.signalNameColor ?? '#0041c4'}
                  onChange={(event) => onUpdateSignalMeta(selectedSignal.id, { nameColor: event.target.value })}
                />
                <button
                  type="button"
                  className={`wb-btn wb-btn-bordered wb-font-style-btn is-bold ${(selectedSignal.nameBold ?? doc.signalNameBold) ? 'is-active' : ''}`}
                  disabled={selectedSignal.locked}
                  title="单行信号名加粗"
                  aria-label="单行信号名加粗"
                  onClick={() =>
                    onUpdateSignalMeta(selectedSignal.id, {
                      nameBold: !(selectedSignal.nameBold ?? doc.signalNameBold),
                    })
                  }
                >
                  B
                </button>
                <button
                  type="button"
                  className={`wb-btn wb-btn-bordered wb-font-style-btn is-italic ${(selectedSignal.nameItalic ?? doc.signalNameItalic) ? 'is-active' : ''}`}
                  disabled={selectedSignal.locked}
                  title="单行信号名倾斜"
                  aria-label="单行信号名倾斜"
                  onClick={() =>
                    onUpdateSignalMeta(selectedSignal.id, {
                      nameItalic: !(selectedSignal.nameItalic ?? doc.signalNameItalic),
                    })
                  }
                >
                  I
                </button>
              </div>
            </div>

            <label className="wb-checkbox">
              <input
                type="checkbox"
                checked={Boolean(selectedSignal.locked)}
                onChange={(event) => onUpdateSignalMeta(selectedSignal.id, { locked: event.target.checked })}
              />
              <span>锁定该行（防止误拖动/误删）</span>
            </label>

            {selectedSignal.kind !== 'bit' && (
              <div className="wb-field-row">
                <label className="wb-field">
                  <span>{selectedSignal.kind === 'clock' ? `周期 T (${uLabel})` : `数据宽 W (${uLabel})`}</span>
                  <NumberField
                    value={selectedSignal.period}
                    min={Math.min(doc.snap, 0.001)}
                    max={doc.duration}
                    step={doc.snap}
                    disabled={selectedSignal.locked}
                    onCommit={(period) => onUpdateSignalTiming(selectedSignal.id, { period })}
                  />
                </label>
                <label className="wb-field">
                  <span>延时 Δ ({uLabel})</span>
                  <NumberField
                    value={selectedSignal.delay}
                    min={0}
                    max={doc.duration}
                    step={doc.snap}
                    disabled={selectedSignal.locked}
                    onCommit={(delay) => onUpdateSignalTiming(selectedSignal.id, { delay })}
                  />
                </label>
              </div>
            )}

            {selectedSignal.kind === 'clock' && (
              <div className="wb-field-row">
                <label className="wb-field">
                  <span>高电平 ({uLabel})</span>
                  <NumberField
                    value={selectedSignal.high}
                    min={Math.min(doc.snap, 0.001)}
                    max={Math.max(0.001, selectedSignal.period - Math.min(doc.snap, selectedSignal.period * 0.05))}
                    step={doc.snap}
                    disabled={selectedSignal.locked}
                    onCommit={(high) => onUpdateSignalTiming(selectedSignal.id, { high })}
                  />
                </label>
                <div className="wb-field">
                  <span>占空比</span>
                  <div className="wb-static-val">
                    {Math.round((selectedSignal.high / selectedSignal.period) * 100)}%
                  </div>
                </div>
              </div>
            )}

            {selectedSignal.kind === 'clock' && (
              <div className="wb-gesture-hint">
                双击水平段可合并或拆分，按住 Shift 横拖可批量保持高、低电平或恢复周期。
              </div>
            )}
            {selectedSignal.kind === 'bit' && (
              <div className="wb-field">
                <span>跳变沿样式</span>
                <div className="wb-field-row" role="group" aria-label="跳变沿样式">
                  {(['vertical', 'slanted'] as const).map((style) => {
                    const active = (selectedSignal.bitEdgeStyle ?? 'slanted') === style;
                    return (
                      <button key={style} type="button"
                        aria-pressed={active}
                        disabled={selectedSignal.locked}
                        className={`wb-btn wb-btn-bordered wb-edge-style ${active ? 'is-active' : ''}`}
                        onClick={() => !active && onUpdateSignalMeta(selectedSignal.id, { bitEdgeStyle: style })}>
                        <svg width="23" height="14" viewBox="0 0 23 14" aria-hidden="true">
                          <path d={style === 'vertical' ? 'M1 12H11V2H22' : 'M1 12H8L14 2H22'}
                            stroke="currentColor" strokeWidth="1.6" fill="none" />
                        </svg>
                        {style === 'vertical' ? '直沿' : '斜沿'}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {selectedSignal.kind !== 'clock' && (
              <div className="wb-field">
                <span>默认颜色</span>
                <div className="wb-color-row">
                  {DATA_CELL_COLORS.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      className={`wb-color-dot ${selectedSignal.color === c.value ? 'is-active' : ''}`}
                      style={{ backgroundColor: c.value }}
                      title={c.name}
                      onClick={() => onUpdateSignalMeta(selectedSignal.id, { color: c.value })}
                    />
                  ))}
                  <input
                    type="color"
                    className="wb-color-picker"
                    value={selectedSignal.color}
                    aria-label="自定义信号颜色"
                    onChange={(event) => onUpdateSignalMeta(selectedSignal.id, { color: event.target.value })}
                  />
                </div>
              </div>
            )}

            {/* Single-bit control signal transition editor */}
            {selectedSignal.kind === 'bit' && (() => {
              const segments = buildBitSegments(selectedSignal.transitions, doc.duration);
              const activeIdx = selection?.type === 'bit-segment' ? selection.transitionIndex : 0;
              const activeSeg = segments[activeIdx] ?? segments[0];
              return (
                <>
                  {activeSeg && (
                    <div className="wb-field">
                      <span>当前段电平（{formatTime(activeSeg.start)}–{formatTime(activeSeg.end)} {uLabel}）</span>
                      <div className="wb-btn-grid-4">
                        {BIT_LEVELS.map((lvl) => (
                          <button
                            key={lvl}
                            type="button"
                            className={`wb-btn wb-btn-bordered ${activeSeg.level === lvl ? 'is-active' : ''}`}
                            disabled={selectedSignal.locked}
                            onClick={() => onSetBitLevel(selectedSignal.id, activeSeg.index, lvl)}
                          >
                            {lvl}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="wb-section-head" style={{ marginTop: 4 }}>
                    <span className="wb-section-title">跳变沿列表 ({segments.length} 段)</span>
                    <button
                      type="button"
                      className="wb-btn wb-btn-bordered"
                      style={{ height: 22, padding: '0 6px', fontSize: 11 }}
                      disabled={selectedSignal.locked}
                      onClick={() => {
                        const mid = activeSeg
                          ? (activeSeg.start + activeSeg.end) / 2
                          : doc.duration / 2;
                        const snapped = Math.round(mid / doc.snap) * doc.snap;
                        onInsertBitTransition(selectedSignal.id, snapped);
                      }}
                    >
                      + 插入沿
                    </button>
                  </div>

                  <div className="wb-transition-list">
                    {segments.map((seg) => (
                      <div key={seg.index} className="wb-transition-item">
                        <select
                          className="wb-select-compact"
                          style={{ height: 22, padding: '0 3px' }}
                          value={seg.level}
                          disabled={selectedSignal.locked}
                          onChange={(event) => onSetBitLevel(selectedSignal.id, seg.index, event.target.value as BitLevel)}
                        >
                          {BIT_LEVELS.map((lvl) => (
                            <option key={lvl} value={lvl}>{lvl}</option>
                          ))}
                        </select>
                        {seg.index === 0 ? (
                          <span style={{ color: 'var(--text-muted)', paddingLeft: 4 }}>t = 0 {uLabel}</span>
                        ) : (
                          <NumberField
                            value={seg.start}
                            min={0}
                            max={doc.duration}
                            step={doc.snap}
                            disabled={selectedSignal.locked}
                            onCommit={(t) => onMoveBitTransition(selectedSignal.id, seg.index, t)}
                          />
                        )}
                        <button
                          type="button"
                          className="wb-mini-icon-btn danger"
                          disabled={seg.index === 0 || selectedSignal.locked}
                          title="删除该跳变沿"
                          onClick={() => onDeleteBitTransition(selectedSignal.id, seg.index)}
                        >
                          <TrashIcon size={11} />
                        </button>
                      </div>
                    ))}
                  </div>
                  <p className="wb-help-note">
                    提示：切换到“画位 [B]”模式可直接点击画布插入跳变沿；在“选择 [V]”模式下双击段可翻转 0/1，左右拖动垂直沿调整时间。
                  </p>
                </>
              );
            })()}
          </section>
        )}

        {/* Quick tips if nothing specific is selected */}
        {!selectedSignal && !selectedAnnotation && !selectedCursor && (
          <p className="wb-help-note">
            点击任意波形行、数据格、标尺或时序标注即可在此调整精确参数。支持 Ctrl+滚轮缩放画布、空格+拖动平移视图。
          </p>
        )}
      </div>
    </aside>
  );
}
