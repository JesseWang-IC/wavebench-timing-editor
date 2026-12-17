import { cursorDelta, formatFrequency, formatTime } from '../model/timing-cursors.ts';
import { unitLabel, type CursorState, type TimeUnit } from '../model/types.ts';
import { CloseIcon, PlusIcon } from './Icons.tsx';

type Props = {
  cursorState: CursorState;
  unit: TimeUnit;
  selectedCursorId: string | null;
  onSelectCursor: (id: string) => void;
  onAddCursor: () => void;
  onDeleteCursor: (id: string) => void;
  onPairChange: (side: 0 | 1, id: string) => void;
};

export default function CursorBar({
  cursorState,
  unit,
  selectedCursorId,
  onSelectCursor,
  onAddCursor,
  onDeleteCursor,
  onPairChange,
}: Props) {
  const delta = cursorDelta(cursorState);
  const freq = formatFrequency(delta, unit);
  const uLabel = unitLabel(unit);

  return (
    <div className="wb-cursor-strip" role="region" aria-label="标尺与差值测量">
      <div className="wb-cursor-chips">
        <button type="button" className="wb-btn wb-btn-bordered" style={{ height: 24, padding: '0 7px' }} onClick={onAddCursor}>
          <PlusIcon size={12} /> 标尺
        </button>

        {cursorState.cursors.map((cursor) => (
          <div
            key={cursor.id}
            role="button"
            tabIndex={0}
            className={`wb-cursor-chip ${selectedCursorId === cursor.id ? 'is-selected' : ''}`}
            onClick={() => onSelectCursor(cursor.id)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onSelectCursor(cursor.id);
              }
            }}
          >
            <span className="wb-cursor-dot" style={{ backgroundColor: cursor.color }} />
            <strong>{cursor.name}</strong>
            <span>{formatTime(cursor.time)} {uLabel}</span>
            <button
              type="button"
              className="wb-cursor-chip-del"
              aria-label={`删除标尺 ${cursor.name}`}
              onClick={(event) => {
                event.stopPropagation();
                onDeleteCursor(cursor.id);
              }}
            >
              <CloseIcon size={10} />
            </button>
          </div>
        ))}
      </div>

      <div className="wb-delta-bar">
        {cursorState.cursors.length >= 2 && (
          <>
            <select
              className="wb-select-compact"
              style={{ height: 24 }}
              aria-label="起始比较标尺"
              value={cursorState.cursorPair[0] ?? ''}
              onChange={(event) => onPairChange(0, event.target.value)}
            >
              {cursorState.cursors.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <span style={{ color: 'var(--text-muted)' }}>↔</span>
            <select
              className="wb-select-compact"
              style={{ height: 24 }}
              aria-label="结束比较标尺"
              value={cursorState.cursorPair[1] ?? ''}
              onChange={(event) => onPairChange(1, event.target.value)}
            >
              {cursorState.cursors.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </>
        )}
        <div className="wb-delta-readout" aria-live="polite">
          <span>Δt = {delta === null ? '—' : `${formatTime(delta)} ${uLabel}`}</span>
          {freq && <span className="wb-delta-freq">· {freq}</span>}
        </div>
      </div>
    </div>
  );
}
