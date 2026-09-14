import { cursorDelta, formatTime, type CursorState } from './timing-cursors';

type Props = {
  state: CursorState;
  duration: number;
  snap: number;
  onAdd: () => void;
  onDelete: (id: string) => void;
  onTime: (id: string, time: number) => void;
  onColor: (id: string, color: string) => void;
  onPair: (side: 0 | 1, id: string) => void;
};

export default function CursorControls({ state, duration, snap, onAdd, onDelete, onTime, onColor, onPair }: Props) {
  const delta = cursorDelta(state);
  return (
    <section className="cursor-controls" aria-label="Cursor 光标管理">
      <div className="cursor-controls-heading">
        <div className="cursor-controls-title">
          <strong>Cursor 标尺</strong><span>{state.cursors.length} 条</span>
          <button type="button" className="button button-small" onClick={onAdd}>＋ 添加 Cursor</button>
        </div>
        <div className="cursor-comparison">
          <span>比较</span>
          {([0, 1] as const).map((side) => (
            <label key={side}>
              <span className="sr-only">{side === 0 ? '起始' : '结束'}比较光标</span>
              <select value={state.cursorPair[side] ?? ''} disabled={!state.cursors.length} onChange={(event) => onPair(side, event.target.value)}>
                {state.cursorPair[side] === null && <option value="">请选择</option>}
                {state.cursors.map((cursor) => <option key={cursor.id} value={cursor.id}>Cursor {cursor.name}</option>)}
              </select>
            </label>
          ))}
          <div className="cursor-delta-card" aria-live="polite" title="所选两条 Cursor 的绝对时间差">
            <span>时间差 Δt（绝对值）</span>
            <strong>{delta === null ? '—' : `${formatTime(delta)} ns`}</strong>
          </div>
        </div>
      </div>
      {state.cursors.length ? (
        <div className="cursor-controls-list">
          {state.cursors.map((cursor) => (
            <div className="cursor-control-item" key={cursor.id}>
              <label className="cursor-color-setting" title={`选择 Cursor ${cursor.name} 的颜色`}>
                <span className="sr-only">Cursor {cursor.name} 颜色</span>
                <input type="color" value={cursor.color} onChange={(event) => onColor(cursor.id, event.target.value)} />
              </label>
              <label className="cursor-time-setting">
                <span>Cursor {cursor.name}</span>
                <input type="number" min="0" max={duration} step={snap} value={cursor.time} aria-label={`Cursor ${cursor.name} 时间（ns）`} onChange={(event) => {
                  const time = event.target.valueAsNumber;
                  if (Number.isFinite(time)) onTime(cursor.id, time);
                }} />
                <span className="cursor-time-unit">ns</span>
              </label>
              <button type="button" className="cursor-delete" aria-label={`删除 Cursor ${cursor.name}`} title={`删除 Cursor ${cursor.name}`} onClick={() => onDelete(cursor.id)}>×</button>
            </div>
          ))}
        </div>
      ) : <p className="cursor-empty">当前没有 Cursor，点击“＋ 添加 Cursor”可重新添加。</p>}
      {state.cursors.length < 2 && <p className="cursor-comparison-hint">至少需要两条 Cursor 才能计算时间差。</p>}
    </section>
  );
}
