import { useRef, useState } from 'react';
import { DATA_CELL_COLORS, subscriptSelection } from './data-cells';

type Props = {
  x: number;
  y: number;
  signalName: string;
  segmentIndex: number;
  initialValue: string;
  initialColor: string;
  canMergeLeft: boolean;
  canMergeRight: boolean;
  canSplit: boolean;
  onSave: (value: string, color: string) => void;
  onMerge: (direction: 'left' | 'right', value: string, color: string) => void;
  onSplit: (value: string, color: string) => void;
  onCancel: () => void;
};

export default function DataCellEditor({
  x, y, signalName, segmentIndex, initialValue, initialColor,
  canMergeLeft, canMergeRight, canSplit, onSave, onMerge, onSplit, onCancel,
}: Props) {
  // Drafts are deliberately local: typing never renders/persists the canvas.
  const [value, setValue] = useState(initialValue);
  const [color, setColor] = useState(initialColor);
  const inputRef = useRef<HTMLInputElement>(null);
  const composingRef = useRef(false);
  const save = () => {
    if (!composingRef.current) onSave(value, color);
  };

  return (
    <foreignObject
      x={x} y={y} width={440} height={118}
      className="data-cell-editor"
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <div className="data-cell-editor-controls" role="group" aria-label="数据格名称和字体颜色">
        <input
          ref={inputRef}
          className="data-cell-name-input"
          autoFocus
          aria-label={`编辑 ${signalName} 第 ${segmentIndex + 1} 个数据名称`}
          placeholder="输入任意名称；留空则不显示"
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
        <div className="data-cell-merge-actions" aria-label="合并或拆分数据格">
          <button type="button" disabled={!canMergeLeft} onClick={() => onMerge('left', value, color)}>← 向左合并</button>
          <button type="button" disabled={!canMergeRight} onClick={() => onMerge('right', value, color)}>向右合并 →</button>
          <button type="button" disabled={!canSplit} onClick={() => onSplit(value, color)}>拆分数据格</button>
        </div>
        <div className="data-cell-editor-actions">
          <button
            className="data-cell-subscript-button"
            type="button"
            title="选中名称中的数字，再点击转为下标；不会自动改写名称"
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => {
              if (composingRef.current) return;
              const input = inputRef.current;
              if (!input) return;
              setValue(subscriptSelection(value, input.selectionStart ?? 0, input.selectionEnd ?? 0));
              input.focus();
            }}
          >₁ 下标</button>
          <div className="data-cell-color-options" aria-label="选择字体颜色">
            {DATA_CELL_COLORS.map((option) => (
              <button
                key={option.value} type="button"
                className={color === option.value ? 'is-active' : ''}
                aria-label={`${option.name}色`} aria-pressed={color === option.value}
                title={`${option.name}色`} style={{ backgroundColor: option.value }}
                onClick={() => setColor(option.value)}
              />
            ))}
          </div>
          <button className="data-cell-save-button" type="button" onClick={save}>保存</button>
          <button className="data-cell-cancel-button" type="button" onClick={onCancel}>取消</button>
        </div>
      </div>
    </foreignObject>
  );
}
