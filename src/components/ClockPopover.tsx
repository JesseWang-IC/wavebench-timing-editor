import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { type ClockEdit, type ClockRange, type ClockRun } from '../model/clock-edges.ts';
import { viewLabel } from '../model/time-view.ts';
import type { Signal } from '../model/types.ts';

export type ClockTarget = {
  id: string;
  x: number;
  y: number;
  at: number;
  batch?: ClockRange;
};

type Props = {
  target: ClockTarget;
  signal: Signal;
  range: ClockRange;
  runs: ClockRun[];
  index: number;
  unit: string;
  onEdit: (action: ClockEdit) => void;
  onClose: () => void;
};

export default function ClockPopover({ target, signal, range, runs, index, unit, onEdit, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = ref.current!;
    const place = () => {
      const left = Math.max(8, Math.min(target.x - box.offsetWidth / 2, innerWidth - box.offsetWidth - 8));
      const top = target.y + 24 + box.offsetHeight < innerHeight
        ? target.y + 24 : Math.max(8, target.y - box.offsetHeight - 24);
      box.style.left = left + 'px';
      box.style.top = top + 'px';
    };
    const outside = (e: PointerEvent) => {
      if (!box.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.ctrlKey || e.metaKey) onClose();
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [target, onClose]);
  const run = runs[index];
  const span = range.end - range.start;
  const button = (action: ClockEdit, label: string, enabled = true) => (
    <button type="button" className="wb-btn wb-btn-bordered" disabled={!enabled} onClick={() => onEdit(action)}>
      {label}
    </button>
  );
  const hasOverrides = runs.some(r => r.modified && r.start < range.end && r.end > range.start);
  return createPortal(
    <div ref={ref} role="dialog" aria-label="编辑时钟区间" className="wb-clock-menu">
      <div className="wb-clock-head">
        <strong title={signal.name}>{signal.name}</strong>
        <span>{target.batch ? '批量编辑' : run?.level ? '高电平 · 1' : '低电平 · 0'}</span>
        <button type="button" className="wb-btn" aria-label="关闭时钟菜单" onClick={onClose}>✕</button>
      </div>
      <div className="wb-clock-times">
        {viewLabel(range.start, span)} – {viewLabel(range.end, span)} {unit} · Δt {viewLabel(span, span)} {unit}
      </div>
      {target.batch ? <>
        <div className="wb-clock-pair">
          {button('high', '保持高电平')}
          {button('low', '保持低电平')}
        </div>
        {button('restore', '恢复周期时钟', hasOverrides)}
        <small>只改变选区内的完整电平段，后续相位不变。</small>
      </> : <>
        <div className="wb-clock-pair">
          {button('left', '← 向左合并', index >= 2)}
          {button('right', '向右合并 →', index + 2 < runs.length)}
        </div>
        <div className="wb-clock-pair">
          {button('split', '拆分', Boolean(run?.modified))}
          {button('reset', '恢复原始时钟', !!signal.clockLevels)}
        </div>
        <small>合并相邻的同电平段。Shift + 横拖可批量编辑。</small>
      </>}
    </div>,
    document.body,
  );
}
