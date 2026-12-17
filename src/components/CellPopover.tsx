import { useEffect, useRef, useState } from 'react';
import { DATA_CELL_COLORS, subscriptSelection } from '../model/data-cells.ts';
import type { DataCellKind } from '../model/types.ts';
import { CloseIcon } from './Icons.tsx';

type Props = {
  anchorX: number;
  anchorY: number;
  signalName: string;
  segmentIndex: number;
  initialValue: string;
  initialColor: string;
  initialKind: DataCellKind;
  canMergeLeft: boolean;
  canMergeRight: boolean;
  canSplit: boolean;
  onSave: (value: string, color: string, kind: DataCellKind) => void;
  onMerge: (direction: 'left' | 'right', value: string, color: string, kind: DataCellKind) => void;
  onSplit: (value: string, color: string, kind: DataCellKind) => void;
  onCancel: () => void;
};

/**
 * Viewport-clamped floating HTML popover for quick inline editing of a data bus cell.
 * Replaces the SVG <foreignObject> from v0.4 so bottom rows never get clipped!
 */
export default function CellPopover({
  anchorX,
  anchorY,
  signalName,
  segmentIndex,
  initialValue,
  initialColor,
  initialKind,
  canMergeLeft,
  canMergeRight,
  canSplit,
  onSave,
  onMerge,
  onSplit,
  onCancel,
}: Props) {
  const [value, setValue] = useState(initialValue);
  const [color, setColor] = useState(initialColor);
  const [kind, setKind] = useState<DataCellKind>(initialKind);
  const inputRef = useRef<HTMLInputElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const composingRef = useRef(false);

  const width = 316;
  const approxHeight = 178;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
  const left = Math.max(10, Math.min(vw - width - 10, anchorX - width / 2));
  const top = anchorY + approxHeight + 16 > vh ? Math.max(10, anchorY - approxHeight - 14) : Math.max(10, anchorY + 10);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        onCancel();
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => window.removeEventListener('pointerdown', onPointerDown, true);
  }, [onCancel]);

  const save = () => {
    if (!composingRef.current) onSave(value, color, kind);
  };

  return (
    <div
      ref={popoverRef}
      className="wb-cell-popover"
      style={{ left, top }}
      role="dialog"
      aria-label={`编辑 ${signalName} 第 ${segmentIndex + 1} 格`}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <div className="wb-popover-head">
        <span>{signalName} · Cell #{segmentIndex + 1}</span>
        <button type="button" className="wb-mini-icon-btn" aria-label="关闭" onClick={onCancel}>
          <CloseIcon size={12} />
        </button>
      </div>

      <div className="wb-popover-row">
        <input
          ref={inputRef}
          className="wb-input text-sans"
          autoFocus
          placeholder="输入数据名称（留空则隐藏）"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onCompositionStart={() => { composingRef.current = true; }}
          onCompositionEnd={() => { composingRef.current = false; }}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.nativeEvent.isComposing || composingRef.current || event.nativeEvent.keyCode === 229) return;
            if (event.key === 'Enter') { event.preventDefault(); save(); }
            if (event.key === 'Escape') { event.preventDefault(); onCancel(); }
          }}
        />
        <button
          type="button"
          className="wb-btn wb-btn-bordered"
          title="选中数字/字母后点此转为下标"
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => {
            if (composingRef.current || !inputRef.current) return;
            const el = inputRef.current;
            setValue(subscriptSelection(value, el.selectionStart ?? 0, el.selectionEnd ?? 0));
            el.focus();
          }}
        >
          x₁
        </button>
      </div>

      <div className="wb-btn-grid-3" role="group" aria-label="数据格状态">
        {([
          ['data', '有效 Data'],
          ['X', '不定态 X'],
          ['Z', '高阻态 Z'],
        ] as const).map(([k, label]) => (
          <button
            key={k}
            type="button"
            className={`wb-btn wb-btn-bordered ${kind === k ? 'is-active' : ''}`}
            onClick={() => setKind(k)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="wb-btn-grid-3">
        <button type="button" className="wb-btn wb-btn-bordered" disabled={!canMergeLeft} onClick={() => onMerge('left', value, color, kind)}>
          ← 向左合并
        </button>
        <button type="button" className="wb-btn wb-btn-bordered" disabled={!canMergeRight} onClick={() => onMerge('right', value, color, kind)}>
          向右合并 →
        </button>
        <button type="button" className="wb-btn wb-btn-bordered" disabled={!canSplit} onClick={() => onSplit(value, color, kind)}>
          拆分
        </button>
      </div>

      <div className="wb-popover-row" style={{ justifyContent: 'space-between' }}>
        <div className="wb-color-row">
          {DATA_CELL_COLORS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`wb-color-dot ${color === opt.value ? 'is-active' : ''}`}
              style={{ backgroundColor: opt.value }}
              title={`${opt.name}色`}
              aria-label={`${opt.name}色`}
              onClick={() => setColor(opt.value)}
            />
          ))}
        </div>
        <div className="wb-popover-row">
          <button type="button" className="wb-btn" onClick={onCancel}>取消</button>
          <button type="button" className="wb-btn wb-btn-primary" onClick={save}>保存</button>
        </div>
      </div>
    </div>
  );
}
