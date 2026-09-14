import { useRef, useState, type CSSProperties } from 'react';
import { cursorTextColor, formatTime } from './timing-cursors';

type Props = {
  name: string;
  color: string;
  value: number;
  duration: number;
  snap: number;
  svgHeight: number;
  headerHeight: number;
  lane: number;
  side: 'left' | 'right';
  markerWidth: number;
  toTime: (clientX: number) => number;
  onCommit: (value: number) => void;
  onDelete: () => void;
};

const LEFT = 150;
const WIDTH = 1070;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export default function TimingCursor({ name, color, value, duration, snap, svgHeight, headerHeight, lane, side, markerWidth, toTime, onCommit, onDelete }: Props) {
  // Only this cursor's draft redraws during a drag. The full waveform and
  // browser storage are updated once, on release, avoiding typing/drag loops.
  const [draft, setDraft] = useState<number | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const dragOffsetRef = useRef(0);
  const time = draft ?? value;
  const updateFromClientX = (clientX: number) => {
    const rawTime = toTime(clientX) + dragOffsetRef.current;
    const next = clamp(Number((Math.round(rawTime / snap) * snap).toFixed(9)), 0, duration);
    setDraft(next);
    return next;
  };
  const x = LEFT + (time / duration) * WIDTH;
  const markerX = clamp(side === 'left' ? x - markerWidth : x, LEFT, LEFT + WIDTH - markerWidth);
  const markerY = 38 + lane * 26;
  return (
    <g className="time-cursor" style={{ '--cursor-color': color, '--cursor-text-color': cursorTextColor(color) } as CSSProperties}
      role="slider" tabIndex={0} aria-label={`Cursor ${name} 时间标尺`} aria-valuemin={0} aria-valuemax={duration}
      aria-valuenow={time} aria-valuetext={`${formatTime(time)} ns`}
      onPointerDown={(event) => {
        event.preventDefault(); event.stopPropagation();
        event.currentTarget.focus();
        pointerIdRef.current = event.pointerId;
        dragOffsetRef.current = time - toTime(event.clientX);
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (pointerIdRef.current === event.pointerId) updateFromClientX(event.clientX);
      }}
      onPointerUp={(event) => {
        if (pointerIdRef.current !== event.pointerId) return;
        const next = updateFromClientX(event.clientX);
        pointerIdRef.current = null;
        dragOffsetRef.current = 0;
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
        setDraft(null);
        onCommit(next);
      }}
      onPointerCancel={() => { pointerIdRef.current = null; dragOffsetRef.current = 0; setDraft(null); }}
      onKeyDown={(event) => {
        if (event.key === 'Delete' || event.key === 'Backspace') {
          event.preventDefault(); event.stopPropagation(); onDelete(); return;
        }
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault(); event.stopPropagation();
        const direction = event.key === 'ArrowRight' ? 1 : -1;
        onCommit(clamp(Number((value + direction * snap).toFixed(9)), 0, duration));
      }}>
      <rect x={x - 8} y={headerHeight - 2} width={16} height={Math.max(0, svgHeight - headerHeight - 18)} className="cursor-hit-area" />
      <line x1={x} y1={markerY + 24} x2={x} y2={svgHeight - 20} className="cursor-line" />
      <rect x={markerX} y={markerY} width={markerWidth} height={24} rx={6} className="cursor-marker" />
      <text x={markerX + markerWidth / 2} y={markerY + 16} textAnchor="middle" className="cursor-label">{name} {formatTime(time)} ns</text>
      <title>{`拖动 Cursor ${name} 标尺，当前 ${formatTime(time)} ns；方向键微调，Delete 删除`}</title>
    </g>
  );
}
