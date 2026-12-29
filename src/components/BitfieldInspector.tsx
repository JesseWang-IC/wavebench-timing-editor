import {
  BITFIELD_COLORS,
  computeBitfieldLayout,
  hasCustomBitfieldWidths,
  resetBitfieldWidths,
  type BitfieldDocument,
  type BitfieldField,
} from '../model/bitfield.ts';
import { SIGNAL_NAME_COLORS } from '../model/defaults.ts';
import { TrashIcon } from './Icons.tsx';
import NumberField from './NumberField.tsx';

type Props = {
  doc: BitfieldDocument;
  selectedFieldId: string | null;
  onUpdateDoc: (patch: Partial<BitfieldDocument>) => void;
  onUpdateField: (id: string, patch: Partial<BitfieldField>) => void;
  onSplitField: (id: string) => void;
  onMergeField: (id: string, direction: 'left' | 'right') => void;
  onMoveField: (id: string, direction: -1 | 1) => void;
  onDeleteField: (id: string) => void;
};

export default function BitfieldInspector({
  doc,
  selectedFieldId,
  onUpdateDoc,
  onUpdateField,
  onSplitField,
  onMergeField,
  onMoveField,
  onDeleteField,
}: Props) {
  const layout = computeBitfieldLayout(doc);
  const selectedCell = layout.cells.find((c) => c.field.id === selectedFieldId) ?? null;
  const field = selectedCell?.field ?? null;

  return (
    <aside className="wb-inspector" aria-label="位域属性检查器">
      <div className="wb-pane-header">
        <span className="wb-pane-title">属性 Properties</span>
        <span className="wb-count">
          {selectedCell
            ? selectedCell.msb === selectedCell.lsb
              ? `[${selectedCell.msb}]`
              : `[${selectedCell.msb}:${selectedCell.lsb}]`
            : `${doc.totalBits}-BIT`}
        </span>
      </div>

      <div className="wb-inspector-body">
        <section className="wb-prop-card">
          <div className="wb-section-head">
            <span className="wb-section-title">寄存器全局</span>
            <span className="wb-count">{layout.usedBits}/{doc.totalBits} b</span>
          </div>

          <label className="wb-field">
            <span>图纸名称</span>
            <input
              className="wb-input text-sans"
              aria-label="位域图名称"
              value={doc.title}
              placeholder="Untitled Bitfield"
              onChange={(e) => onUpdateDoc({ title: e.target.value })}
            />
          </label>

          <div className="wb-btn-grid-4">
            {[8, 16, 32, 64].map((bw) => (
              <button
                key={bw}
                type="button"
                className={`wb-btn wb-btn-bordered ${doc.totalBits === bw ? 'is-active' : ''}`}
                onClick={() => onUpdateDoc({ totalBits: bw, lanes: bw >= 64 ? 2 : 1 })}
              >
                {bw}b
              </button>
            ))}
          </div>

          <div className="wb-field-row">
            <label className="wb-field">
              <span>总位宽 (bits)</span>
              <NumberField
                value={doc.totalBits}
                min={4}
                max={128}
                step={1}
                onCommit={(totalBits) => onUpdateDoc({ totalBits: Math.round(totalBits) })}
              />
            </label>
            <label className="wb-field">
              <span>分行展示 (Lanes)</span>
              <NumberField
                value={doc.lanes}
                min={1}
                max={4}
                step={1}
                onCommit={(lanes) => onUpdateDoc({ lanes: Math.round(lanes) })}
              />
            </label>
          </div>

          <label className="wb-checkbox">
            <input
              type="checkbox"
              checked={doc.msbLeft}
              onChange={(e) => onUpdateDoc({ msbLeft: e.target.checked })}
            />
            <span>高位在左（MSB → LSB）</span>
          </label>
          <label className="wb-checkbox">
            <input
              type="checkbox"
              checked={doc.showAttrRow}
              onChange={(e) => onUpdateDoc({ showAttrRow: e.target.checked })}
            />
            <span>显示读写属性 / 复位值</span>
          </label>

          <div className="wb-field">
            <span>比例模式</span>
            <div className="wb-field-row" role="group" aria-label="位域比例模式">
              <button
                type="button"
                className={`wb-btn wb-btn-bordered ${(doc.scaleMode ?? 'proportional') === 'proportional' ? 'is-active' : ''}`}
                onClick={() => onUpdateDoc({ scaleMode: 'proportional' })}
              >
                等比对齐
              </button>
              <button
                type="button"
                className={`wb-btn wb-btn-bordered ${doc.scaleMode === 'free' ? 'is-active' : ''}`}
                onClick={() => onUpdateDoc({ scaleMode: 'free', topLabelMode: doc.topLabelMode ?? 'length' })}
              >
                自由帧段
              </button>
            </div>
            <button
              type="button"
              className="wb-btn wb-btn-bordered"
              disabled={!hasCustomBitfieldWidths(doc)}
              title="清除手动拖拽的边界宽度，一键回到当前模式默认比例"
              onClick={() => onUpdateDoc({ fields: resetBitfieldWidths(doc).fields })}
            >
              ↺ 恢复默认比例
            </button>
          </div>

          <div className="wb-field">
            <span>顶部标尺</span>
            <div className="wb-btn-grid-3" role="group" aria-label="顶部标尺显示">
              {([
                ['bits', '数字'],
                ['length', '短标'],
                ['none', '隐藏'],
              ] as const).map(([val, label]) => {
                const active = (doc.topLabelMode ?? (doc.scaleMode === 'free' ? 'length' : 'bits')) === val;
                return (
                  <button
                    key={val}
                    type="button"
                    className={`wb-btn wb-btn-bordered ${active ? 'is-active' : ''}`}
                    onClick={() => onUpdateDoc({ topLabelMode: val })}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="wb-field">
            <span>标注展示样式</span>
            <div className="wb-field-row" role="group" aria-label="标注展示样式">
              <button
                type="button"
                className={`wb-btn wb-btn-bordered ${(doc.annotationMode ?? 'callout') === 'callout' ? 'is-active' : ''}`}
                onClick={() => onUpdateDoc({ annotationMode: 'callout' })}
              >
                阶梯折线
              </button>
              <button
                type="button"
                className={`wb-btn wb-btn-bordered ${doc.annotationMode === 'table' ? 'is-active' : ''}`}
                onClick={() => onUpdateDoc({ annotationMode: 'table' })}
              >
                下方说明表
              </button>
            </div>
          </div>

          <div className="wb-field">
            <span>框内文字方向</span>
            <div className="wb-btn-grid-3" role="group" aria-label="框内文字方向">
              {([
                ['auto', '自动'],
                ['horizontal', '统一横排'],
                ['vertical', '统一竖排'],
              ] as const).map(([val, label]) => {
                const active = (doc.textOrientation ?? 'auto') === val;
                return (
                  <button
                    key={val}
                    type="button"
                    className={`wb-btn wb-btn-bordered ${active ? 'is-active' : ''}`}
                    onClick={() => onUpdateDoc({ textOrientation: val })}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="wb-field">
            <span>框内文字默认样式</span>
            <div className="wb-color-row">
              <button
                type="button"
                className={`wb-btn wb-btn-bordered wb-color-reset-btn ${!doc.fieldTextColor && !doc.fieldTextBold && !doc.fieldTextItalic ? 'is-active' : ''}`}
                title="恢复主题默认框内文字样式"
                onClick={() =>
                  onUpdateDoc({
                    fieldTextColor: undefined,
                    fieldTextBold: undefined,
                    fieldTextItalic: undefined,
                  })
                }
              >
                默认
              </button>
              {SIGNAL_NAME_COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  className={`wb-color-dot ${doc.fieldTextColor === c.value ? 'is-active' : ''}`}
                  style={{ backgroundColor: c.value }}
                  title={c.name}
                  onClick={() => onUpdateDoc({ fieldTextColor: c.value })}
                />
              ))}
              <input
                type="color"
                className="wb-color-picker"
                aria-label="自定义框内文字默认颜色"
                title="自定义颜色"
                value={doc.fieldTextColor ?? '#111111'}
                onChange={(e) => onUpdateDoc({ fieldTextColor: e.target.value })}
              />
              <button
                type="button"
                className={`wb-btn wb-btn-bordered wb-font-style-btn is-bold ${doc.fieldTextBold ? 'is-active' : ''}`}
                title="全局框内文字加粗"
                aria-label="全局框内文字加粗"
                onClick={() => onUpdateDoc({ fieldTextBold: doc.fieldTextBold ? undefined : true })}
              >
                B
              </button>
              <button
                type="button"
                className={`wb-btn wb-btn-bordered wb-font-style-btn is-italic ${doc.fieldTextItalic ? 'is-active' : ''}`}
                title="全局框内文字倾斜"
                aria-label="全局框内文字倾斜"
                onClick={() => onUpdateDoc({ fieldTextItalic: doc.fieldTextItalic ? undefined : true })}
              >
                I
              </button>
            </div>
          </div>

          <div className="wb-field">
            <span>读写属性默认样式（RO / RW）</span>
            <div className="wb-color-row">
              <button
                type="button"
                className={`wb-btn wb-btn-bordered wb-color-reset-btn ${!doc.attrTextColor && !doc.attrTextBold && !doc.attrTextItalic ? 'is-active' : ''}`}
                title="恢复主题默认读写属性样式"
                onClick={() =>
                  onUpdateDoc({
                    attrTextColor: undefined,
                    attrTextBold: undefined,
                    attrTextItalic: undefined,
                  })
                }
              >
                默认
              </button>
              {SIGNAL_NAME_COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  className={`wb-color-dot ${doc.attrTextColor === c.value ? 'is-active' : ''}`}
                  style={{ backgroundColor: c.value }}
                  title={c.name}
                  onClick={() => onUpdateDoc({ attrTextColor: c.value })}
                />
              ))}
              <input
                type="color"
                className="wb-color-picker"
                aria-label="自定义读写属性默认颜色"
                title="自定义颜色"
                value={doc.attrTextColor ?? '#0041c4'}
                onChange={(e) => onUpdateDoc({ attrTextColor: e.target.value })}
              />
              <button
                type="button"
                className={`wb-btn wb-btn-bordered wb-font-style-btn is-bold ${doc.attrTextBold ? 'is-active' : ''}`}
                title="全局读写属性加粗"
                aria-label="全局读写属性加粗"
                onClick={() => onUpdateDoc({ attrTextBold: doc.attrTextBold ? undefined : true })}
              >
                B
              </button>
              <button
                type="button"
                className={`wb-btn wb-btn-bordered wb-font-style-btn is-italic ${doc.attrTextItalic ? 'is-active' : ''}`}
                title="全局读写属性倾斜"
                aria-label="全局读写属性倾斜"
                onClick={() => onUpdateDoc({ attrTextItalic: doc.attrTextItalic ? undefined : true })}
              >
                I
              </button>
            </div>
          </div>
        </section>

        {field && selectedCell && (
          <section className="wb-prop-card">
            <div className="wb-section-head">
              <span className="wb-section-title">
                字段 {selectedCell.msb === selectedCell.lsb ? `[${selectedCell.msb}]` : `[${selectedCell.msb}:${selectedCell.lsb}]`}
              </span>
              <button
                type="button"
                className="wb-mini-icon-btn danger"
                disabled={doc.fields.length <= 1}
                title="删除该字段"
                onClick={() => onDeleteField(field.id)}
              >
                <TrashIcon size={13} />
              </button>
            </div>

            <label className="wb-field">
              <span>字段名称 / 固定位值</span>
              <input
                className="wb-input text-sans"
                value={field.name}
                placeholder="如 rs1、EN 或 0000111"
                onChange={(e) => onUpdateField(field.id, { name: e.target.value })}
              />
            </label>

            <div className="wb-field-row">
              <label className="wb-field">
                <span>位宽 (bits)</span>
                <NumberField
                  value={field.bits}
                  min={1}
                  max={128}
                  step={1}
                  onCommit={(bits) => onUpdateField(field.id, { bits: Math.max(1, Math.round(bits)) })}
                />
              </label>
              <label className="wb-field">
                <span>读写属性</span>
                <input
                  className="wb-input"
                  value={field.attr ?? ''}
                  placeholder="RW / RO / W1C"
                  onChange={(e) => onUpdateField(field.id, { attr: e.target.value })}
                />
              </label>
            </div>

            <label className="wb-field">
              <span>复位值 (Reset)</span>
              <input
                className="wb-input"
                value={field.reset ?? ''}
                placeholder="如 0x00 / 1'b0"
                onChange={(e) => onUpdateField(field.id, { reset: e.target.value })}
              />
            </label>

            <label className="wb-field">
              <span>下方注释说明（支持换行）</span>
              <textarea
                className="wb-textarea"
                rows={3}
                value={field.note ?? ''}
                placeholder="例如：base address 或多行编码说明"
                onChange={(e) => onUpdateField(field.id, { note: e.target.value })}
              />
            </label>

            <label className="wb-field">
              <span>自定义长度短标（可选）</span>
              <input
                className="wb-input text-sans"
                value={field.lengthLabel ?? ''}
                placeholder="自动计算，如 1b / 1B / N B"
                onChange={(e) => onUpdateField(field.id, { lengthLabel: e.target.value })}
              />
            </label>

            <label className="wb-checkbox">
              <input
                type="checkbox"
                checked={Boolean(field.variable)}
                onChange={(e) => onUpdateField(field.id, { variable: e.target.checked })}
              />
              <span>变长断口（上下边绘制双波纹 //）</span>
            </label>

            <label className="wb-checkbox">
              <input
                type="checkbox"
                checked={Boolean(field.reserved)}
                onChange={(e) => onUpdateField(field.id, { reserved: e.target.checked })}
              />
              <span>设为保留位（斜线阴影 Reserved）</span>
            </label>

            <div className="wb-field">
              <span>框内文字样式（单格覆盖）</span>
              <div className="wb-color-row">
                <button
                  type="button"
                  className={`wb-btn wb-btn-bordered wb-color-reset-btn ${!field.textColor && field.textBold === undefined && field.textItalic === undefined ? 'is-active' : ''}`}
                  title="跟随全局文字样式"
                  onClick={() =>
                    onUpdateField(field.id, {
                      textColor: undefined,
                      textBold: undefined,
                      textItalic: undefined,
                    })
                  }
                >
                  跟随全局
                </button>
                {SIGNAL_NAME_COLORS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    className={`wb-color-dot ${field.textColor === c.value ? 'is-active' : ''}`}
                    style={{ backgroundColor: c.value }}
                    title={c.name}
                    onClick={() => onUpdateField(field.id, { textColor: c.value })}
                  />
                ))}
                <input
                  type="color"
                  className="wb-color-picker"
                  aria-label="自定义字段文字颜色"
                  title="自定义颜色"
                  value={field.textColor ?? doc.fieldTextColor ?? '#111111'}
                  onChange={(e) => onUpdateField(field.id, { textColor: e.target.value })}
                />
                <button
                  type="button"
                  className={`wb-btn wb-btn-bordered wb-font-style-btn is-bold ${(field.textBold ?? doc.fieldTextBold) ? 'is-active' : ''}`}
                  title="单格文字加粗"
                  aria-label="单格文字加粗"
                  onClick={() =>
                    onUpdateField(field.id, { textBold: !(field.textBold ?? doc.fieldTextBold) })
                  }
                >
                  B
                </button>
                <button
                  type="button"
                  className={`wb-btn wb-btn-bordered wb-font-style-btn is-italic ${(field.textItalic ?? doc.fieldTextItalic) ? 'is-active' : ''}`}
                  title="单格文字倾斜"
                  aria-label="单格文字倾斜"
                  onClick={() =>
                    onUpdateField(field.id, { textItalic: !(field.textItalic ?? doc.fieldTextItalic) })
                  }
                >
                  I
                </button>
              </div>
            </div>

            <div className="wb-field">
              <span>读写属性样式（RO / RW 单格覆盖）</span>
              <div className="wb-color-row">
                <button
                  type="button"
                  className={`wb-btn wb-btn-bordered wb-color-reset-btn ${!field.attrColor && field.attrBold === undefined && field.attrItalic === undefined ? 'is-active' : ''}`}
                  title="跟随全局读写属性样式"
                  onClick={() =>
                    onUpdateField(field.id, {
                      attrColor: undefined,
                      attrBold: undefined,
                      attrItalic: undefined,
                    })
                  }
                >
                  跟随全局
                </button>
                {SIGNAL_NAME_COLORS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    className={`wb-color-dot ${field.attrColor === c.value ? 'is-active' : ''}`}
                    style={{ backgroundColor: c.value }}
                    title={c.name}
                    onClick={() => onUpdateField(field.id, { attrColor: c.value })}
                  />
                ))}
                <input
                  type="color"
                  className="wb-color-picker"
                  aria-label="自定义字段读写属性颜色"
                  title="自定义颜色"
                  value={field.attrColor ?? doc.attrTextColor ?? '#0041c4'}
                  onChange={(e) => onUpdateField(field.id, { attrColor: e.target.value })}
                />
                <button
                  type="button"
                  className={`wb-btn wb-btn-bordered wb-font-style-btn is-bold ${(field.attrBold ?? doc.attrTextBold) ? 'is-active' : ''}`}
                  title="单格读写属性加粗"
                  aria-label="单格读写属性加粗"
                  onClick={() =>
                    onUpdateField(field.id, { attrBold: !(field.attrBold ?? doc.attrTextBold) })
                  }
                >
                  B
                </button>
                <button
                  type="button"
                  className={`wb-btn wb-btn-bordered wb-font-style-btn is-italic ${(field.attrItalic ?? doc.attrTextItalic) ? 'is-active' : ''}`}
                  title="单格读写属性倾斜"
                  aria-label="单格读写属性倾斜"
                  onClick={() =>
                    onUpdateField(field.id, { attrItalic: !(field.attrItalic ?? doc.attrTextItalic) })
                  }
                >
                  I
                </button>
              </div>
            </div>

            <div className="wb-field">
              <span>柔色填充</span>
              <div className="wb-color-row">
                {BITFIELD_COLORS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    className={`wb-color-dot ${field.color === c.value ? 'is-active' : ''}`}
                    style={{ backgroundColor: c.fillLight }}
                    title={`${c.name}色`}
                    onClick={() => onUpdateField(field.id, { color: c.value, reserved: false })}
                  />
                ))}
              </div>
            </div>

            <div className="wb-btn-grid-3">
              <button
                type="button"
                className="wb-btn wb-btn-bordered"
                disabled={selectedCell.index <= 0}
                onClick={() => onMergeField(field.id, 'left')}
              >
                ← 合并
              </button>
              <button
                type="button"
                className="wb-btn wb-btn-bordered"
                disabled={selectedCell.index >= doc.fields.length - 1}
                onClick={() => onMergeField(field.id, 'right')}
              >
                合并 →
              </button>
              <button
                type="button"
                className="wb-btn wb-btn-bordered"
                disabled={field.bits < 2}
                onClick={() => onSplitField(field.id)}
              >
                拆分
              </button>
            </div>

            <div className="wb-field-row">
              <button
                type="button"
                className="wb-btn wb-btn-bordered"
                disabled={selectedCell.index <= 0}
                onClick={() => onMoveField(field.id, -1)}
              >
                ← 左移字段
              </button>
              <button
                type="button"
                className="wb-btn wb-btn-bordered"
                disabled={selectedCell.index >= doc.fields.length - 1}
                onClick={() => onMoveField(field.id, 1)}
              >
                右移字段 →
              </button>
            </div>
          </section>
        )}
      </div>
    </aside>
  );
}
