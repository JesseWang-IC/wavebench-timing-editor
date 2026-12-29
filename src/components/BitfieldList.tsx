import { useState } from 'react';
import {
  computeBitfieldLayout,
  formatBitfieldLengthShort,
  getBitfieldFill,
  type BitfieldDocument,
} from '../model/bitfield.ts';
import type { ThemeMode } from '../model/types.ts';
import { PlusIcon, TrashIcon } from './Icons.tsx';

type Props = {
  doc: BitfieldDocument;
  theme: ThemeMode;
  selectedFieldId: string | null;
  onSelectField: (id: string) => void;
  onAddField: (reserved?: boolean) => void;
  onDeleteField: (id: string) => void;
};

export default function BitfieldList({
  doc,
  theme,
  selectedFieldId,
  onSelectField,
  onAddField,
  onDeleteField,
}: Props) {
  const [query, setQuery] = useState('');
  const layout = computeBitfieldLayout(doc);
  const q = query.trim().toLowerCase();
  const filtered = q
    ? layout.cells.filter(
        (c) =>
          c.field.name.toLowerCase().includes(q)
          || (c.field.note ?? '').toLowerCase().includes(q),
      )
    : layout.cells;

  return (
    <aside className="wb-sidebar" aria-label="位域字段列表">
      <div className="wb-sidebar-search">
        <input
          className="wb-search-input"
          placeholder="筛选位域字段..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="wb-sidebar-section-bar">
        <span>位域字段 ({doc.fields.length})</span>
        <span className="wb-count">
          {layout.usedBits}/{doc.totalBits}b
        </span>
      </div>

      <div className="wb-add-bar" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <button type="button" className="wb-btn wb-btn-bordered" onClick={() => onAddField(false)}>
          <PlusIcon size={12} /> 字段
        </button>
        <button type="button" className="wb-btn wb-btn-bordered" onClick={() => onAddField(true)}>
          <PlusIcon size={12} /> 保留位
        </button>
      </div>

      <div className="wb-signal-scroll">
        {filtered.map((cell) => {
          const isSelected = cell.field.id === selectedFieldId;
          const isLengthTag = doc.scaleMode === 'free' || doc.topLabelMode === 'length';
          const rangeText = isLengthTag
            ? formatBitfieldLengthShort(cell.field)
            : cell.msb === cell.lsb
              ? `[${cell.msb}]`
              : `[${cell.msb}:${cell.lsb}]`;
          return (
            <div
              key={cell.field.id}
              className={`wb-signal-row ${isSelected ? 'is-selected' : ''}`}
              style={{ gridTemplateColumns: 'minmax(0, 1fr) auto' }}
              onClick={() => onSelectField(cell.field.id)}
            >
              <button type="button" className="wb-signal-main">
                <span
                  className="wb-swatch"
                  style={{
                    backgroundColor: cell.field.reserved
                      ? 'var(--text-muted)'
                      : getBitfieldFill(cell.field.color, theme),
                    border: '1px solid var(--border-strong)',
                    width: 8,
                    height: 14,
                  }}
                />
                <span className="wb-signal-name">
                  {cell.field.name || (cell.field.reserved ? 'Reserved' : '未命名')}
                </span>
                <span className="wb-kind-tag">{rangeText}</span>
              </button>

              <div className="wb-row-actions">
                <button
                  type="button"
                  className="wb-mini-icon-btn danger"
                  disabled={doc.fields.length <= 1}
                  title="删除该字段"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteField(cell.field.id);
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
