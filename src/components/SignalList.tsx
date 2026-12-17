import { useState, type DragEvent as ReactDragEvent } from 'react';
import type { Signal, SignalKind } from '../model/types.ts';
import {
  BitWaveIcon,
  BusIcon,
  ClockIcon,
  CopyIcon,
  EyeIcon,
  EyeOffIcon,
  GripIcon,
  LockIcon,
  TrashIcon,
} from './Icons.tsx';

type Props = {
  signals: Signal[];
  selectedSignalId: string | null;
  onSelect: (id: string) => void;
  onAdd: (kind: SignalKind) => void;
  onReorder: (signalId: string, targetId: string, edge: 'before' | 'after') => void;
  onMoveByKeyboard: (signalId: string, direction: -1 | 1) => void;
  onToggleHidden: (id: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
};

type DragState = { signalId: string; overId: string | null; edge: 'before' | 'after' | null };

export default function SignalList({
  signals,
  selectedSignalId,
  onSelect,
  onAdd,
  onReorder,
  onMoveByKeyboard,
  onToggleHidden,
  onDuplicate,
  onDelete,
}: Props) {
  const [drag, setDrag] = useState<DragState | null>(null);
  const [query, setQuery] = useState('');

  const q = query.trim().toLowerCase();
  const visibleRows = q
    ? signals.filter((s) => s.name.toLowerCase().includes(q) || s.kind.includes(q))
    : signals;

  const onDragStart = (event: ReactDragEvent<HTMLButtonElement>, signalId: string) => {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', signalId);
    onSelect(signalId);
    setDrag({ signalId, overId: null, edge: null });
  };

  const onDragOver = (event: ReactDragEvent<HTMLDivElement>, targetId: string) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (!drag || drag.signalId === targetId) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const edge: 'before' | 'after' = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
    if (drag.overId === targetId && drag.edge === edge) return;
    onReorder(drag.signalId, targetId, edge);
    setDrag({ signalId: drag.signalId, overId: targetId, edge });
  };

  return (
    <aside className="wb-sidebar" aria-label="信号列表">
      <div className="wb-sidebar-search">
        <input
          className="wb-search-input"
          placeholder="筛选信号通道..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="wb-sidebar-section-bar">
        <span>信号通道</span>
        <span className="wb-count">{signals.length}</span>
      </div>

      <div className="wb-add-bar">
        <button type="button" className="wb-btn wb-btn-bordered" title="添加时钟信号" onClick={() => onAdd('clock')}>
          <ClockIcon size={12} /> +CLK
        </button>
        <button type="button" className="wb-btn wb-btn-bordered" title="添加单比特控制信号 (0/1/X/Z)" onClick={() => onAdd('bit')}>
          <BitWaveIcon size={12} /> +BIT
        </button>
        <button type="button" className="wb-btn wb-btn-bordered" title="添加数据总线信号" onClick={() => onAdd('data')}>
          <BusIcon size={12} /> +BUS
        </button>
      </div>

      <div className="wb-signal-scroll">
        {visibleRows.map((signal) => {
          const isSelected = signal.id === selectedSignalId;
          const kindLabel = signal.kind === 'clock' ? 'CLK' : signal.kind === 'bit' ? 'BIT' : 'BUS';
          return (
            <div
              key={signal.id}
              className={`wb-signal-row ${isSelected ? 'is-selected' : ''} ${signal.hidden ? 'is-hidden' : ''} ${drag?.signalId === signal.id ? 'is-dragging' : ''} ${drag?.overId === signal.id && drag.edge ? `drop-${drag.edge}` : ''}`}
              onDragOver={(event) => onDragOver(event, signal.id)}
              onDrop={(event) => {
                event.preventDefault();
                setDrag(null);
              }}
            >
              <button
                type="button"
                className="wb-drag-grip"
                draggable
                aria-label={`拖动排序 ${signal.name}`}
                title="拖动排序；聚焦后可用上下键移动"
                onDragStart={(event) => onDragStart(event, signal.id)}
                onDragEnd={() => setDrag(null)}
                onKeyDown={(event) => {
                  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                  event.preventDefault();
                  onMoveByKeyboard(signal.id, event.key === 'ArrowUp' ? -1 : 1);
                }}
              >
                <GripIcon size={12} />
              </button>

              <button
                type="button"
                className="wb-signal-main"
                onClick={() => onSelect(signal.id)}
              >
                <span
                  className="wb-swatch"
                  style={{ backgroundColor: signal.kind === 'clock' ? 'var(--wave-clock)' : signal.color }}
                />
                <span className="wb-signal-name">{signal.name}</span>
                {signal.locked && <LockIcon size={11} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />}
                <span className="wb-kind-tag">{kindLabel}</span>
              </button>

              <div className="wb-row-actions">
                <button
                  type="button"
                  className="wb-mini-icon-btn"
                  title={signal.hidden ? '显示该行' : '隐藏该行'}
                  aria-label={signal.hidden ? `显示 ${signal.name}` : `隐藏 ${signal.name}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    onToggleHidden(signal.id);
                  }}
                >
                  {signal.hidden ? <EyeOffIcon size={12} /> : <EyeIcon size={12} />}
                </button>
                <button
                  type="button"
                  className="wb-mini-icon-btn"
                  title="复制该行"
                  aria-label={`复制 ${signal.name}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    onDuplicate(signal.id);
                  }}
                >
                  <CopyIcon size={12} />
                </button>
                <button
                  type="button"
                  className="wb-mini-icon-btn danger"
                  disabled={signals.length <= 1 || signal.locked}
                  title={signal.locked ? '已锁定，可在右侧解锁后删除' : '删除该行'}
                  aria-label={`删除 ${signal.name}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    onDelete(signal.id);
                  }}
                >
                  <TrashIcon size={12} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
