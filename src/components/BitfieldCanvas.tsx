import { useRef, type WheelEvent as ReactWheelEvent } from 'react';
import {
  getBitfieldFill,
  type BitfieldAnnotationMode,
  type BitfieldDocument,
} from '../model/bitfield.ts';
import { buildBitfieldRenderPlan } from '../model/bitfield-layout.ts';
import type { ThemeMode } from '../model/types.ts';
import { PlusIcon } from './Icons.tsx';

type Props = {
  doc: BitfieldDocument;
  theme: ThemeMode;
  artboardZoom: number;
  selectedFieldId: string | null;
  showGrid: boolean;
  onSelectField: (id: string) => void;
  onAddField: (reserved?: boolean) => void;
  onUpdateTitle: (title: string) => void;
  onUpdateAnnotationMode: (mode: BitfieldAnnotationMode) => void;
  onArtboardZoomChange: (zoom: number) => void;
};

const VIEWBOX_WIDTH = 960;

export default function BitfieldCanvas({
  doc,
  theme,
  artboardZoom,
  selectedFieldId,
  showGrid,
  onSelectField,
  onAddField,
  onUpdateTitle,
  onUpdateAnnotationMode,
  onArtboardZoomChange,
}: Props) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const plan = buildBitfieldRenderPlan(doc, { width: VIEWBOX_WIDTH, topOffset: 16 });
  const mode = plan.annotationMode;

  const handleWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const step = event.deltaY < 0 ? 0.15 : -0.15;
    onArtboardZoomChange(Number(Math.min(2.5, Math.max(0.6, artboardZoom + step)).toFixed(2)));
  };

  return (
    <div
      ref={viewportRef}
      className={`wb-canvas-viewport ${showGrid ? '' : 'no-desk-grid'}`}
      onWheel={handleWheel}
    >
      <div
        className="wb-artboard"
        style={{
          width: artboardZoom === 1 ? '100%' : `${Math.round(1040 * artboardZoom)}px`,
          maxWidth: artboardZoom === 1 ? '1080px' : 'none',
        }}
      >
        <div className="wb-artboard-header">
          <input
            className="wb-artboard-title-input"
            aria-label="位域图名称"
            title="点击修改图纸名称"
            value={doc.title}
            placeholder="Untitled Bitfield"
            onChange={(e) => onUpdateTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
            }}
          />
          <span className="wb-artboard-meta">
            <span className="wb-bf-mode-pill" role="group" aria-label="位域标注模式">
              <button
                type="button"
                className={`wb-bf-mode-btn ${mode === 'callout' ? 'is-active' : ''}`}
                title="纯图自动防重叠（智能竖排 + 阶梯折线）"
                onClick={() => onUpdateAnnotationMode('callout')}
              >
                阶梯折线
              </button>
              <button
                type="button"
                className={`wb-bf-mode-btn ${mode === 'table' ? 'is-active' : ''}`}
                title="芯片手册模式（精简位域框 + 下方规范说明表）"
                onClick={() => onUpdateAnnotationMode('table')}
              >
                说明表
              </button>
            </span>
            <span>
              {plan.usedBits}/{doc.totalBits} bits
              {plan.overflow ? '（超出位宽）' : ''}
              {' · '}
              {doc.fields.length} 字段 · 缩放 {Math.round(artboardZoom * 100)}%
            </span>
          </span>
        </div>

        <svg
          className="wb-canvas-svg tool-select"
          viewBox={`0 0 ${VIEWBOX_WIDTH} ${plan.totalHeight}`}
          role="img"
          aria-label="WaveBench 寄存器位域图画布"
        >
          <defs>
            <pattern id="bf-live-rsvd" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
              <rect width="6" height="6" fill="var(--wave-x-fill)" />
              <line x1="0" y1="0" x2="0" y2="6" stroke="var(--wave-x-hatch)" strokeWidth="0.7" />
            </pattern>
          </defs>

          <rect width={VIEWBOX_WIDTH} height={plan.totalHeight} className="wb-svg-bg" />

          {plan.lanes.map((lane) => (
            <g key={`lane-${lane.laneIndex}`}>
              {lane.cells.map((c) => {
                const { cell, x, w, cx, boxY, boxH, rawName, labelMode, labelFontSize } = c;
                const isSelected = cell.field.id === selectedFieldId;
                const fill = cell.field.reserved
                  ? 'url(#bf-live-rsvd)'
                  : getBitfieldFill(cell.field.color, theme);
                const clipId = `bf-live-clip-${cell.index}`;
                const inset = Math.min(plan.bitW / 2, 12);
                const cy = boxY + boxH / 2;

                return (
                  <g
                    key={cell.field.id}
                    className={`wb-bf-cell ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => onSelectField(cell.field.id)}
                  >
                    {cell.field.bits === 1 ? (
                      <text x={cx} y={boxY - 6} textAnchor="middle" className="wb-tick-text">
                        {cell.msb}
                      </text>
                    ) : (
                      <>
                        <text x={x + inset} y={boxY - 6} textAnchor="middle" className="wb-tick-text">
                          {cell.msb}
                        </text>
                        <text x={x + w - inset} y={boxY - 6} textAnchor="middle" className="wb-tick-text">
                          {cell.lsb}
                        </text>
                      </>
                    )}

                    <rect
                      x={x}
                      y={boxY}
                      width={w}
                      height={boxH}
                      fill={fill}
                      stroke={isSelected ? 'var(--accent)' : 'var(--wave-bus)'}
                      strokeWidth={isSelected ? 2 : 1.15}
                    />

                    {Array.from({ length: Math.max(0, cell.field.bits - 1) }, (_, bIdx) => {
                      const tx = x + (bIdx + 1) * plan.bitW;
                      return (
                        <g key={`tk-${bIdx}`} pointerEvents="none">
                          <line x1={tx} y1={boxY} x2={tx} y2={boxY + 4} stroke="var(--wave-bus)" strokeWidth="0.7" strokeOpacity="0.45" />
                          <line x1={tx} y1={boxY + boxH - 4} x2={tx} y2={boxY + boxH} stroke="var(--wave-bus)" strokeWidth="0.7" strokeOpacity="0.45" />
                        </g>
                      );
                    })}

                    {labelMode === 'binary' &&
                      [...rawName].map((ch, bIdx) => (
                        <text
                          key={`b-${bIdx}`}
                          x={x + (bIdx + 0.5) * plan.bitW}
                          y={cy}
                          textAnchor="middle"
                          dominantBaseline="central"
                          className="wb-cell-label"
                          style={labelFontSize !== 13 ? { fontSize: `${labelFontSize}px` } : undefined}
                        >
                          {ch}
                        </text>
                      ))}

                    {labelMode === 'horizontal' && rawName && (
                      <>
                        <clipPath id={clipId}>
                          <rect x={x + 2} y={boxY + 2} width={Math.max(0, w - 4)} height={boxH - 4} />
                        </clipPath>
                        <text
                          x={cx}
                          y={cy}
                          textAnchor="middle"
                          dominantBaseline="central"
                          className="wb-cell-label"
                          style={labelFontSize !== 13 ? { fontSize: `${labelFontSize}px` } : undefined}
                          clipPath={`url(#${clipId})`}
                        >
                          {rawName}
                        </text>
                      </>
                    )}

                    {labelMode === 'vertical' && rawName && (
                      <>
                        <clipPath id={clipId}>
                          <rect x={x + 1.5} y={boxY + 2} width={Math.max(0, w - 3)} height={boxH - 4} />
                        </clipPath>
                        <g clipPath={`url(#${clipId})`}>
                          <text
                            x={cx}
                            y={cy}
                            textAnchor="middle"
                            dominantBaseline="central"
                            transform={`rotate(-90 ${cx} ${cy})`}
                            className="wb-bf-name-vert"
                            style={{ fontSize: `${labelFontSize}px` }}
                          >
                            {rawName}
                          </text>
                        </g>
                      </>
                    )}
                  </g>
                );
              })}

              {lane.callouts.map((co) => {
                let lineY = co.topY + 11;
                const lines: Array<{ key: string; text: string; y: number; cls: string }> = [];
                if (co.attrText) {
                  lines.push({ key: 'attr', text: co.attrText, y: lineY, cls: 'wb-bf-attr' });
                  lineY += 15;
                }
                co.noteLines.forEach((line, lIdx) => {
                  lines.push({ key: `n-${lIdx}`, text: line, y: lineY, cls: 'wb-bf-note' });
                  lineY += 15;
                });

                return (
                  <g
                    key={`co-${co.fieldId}`}
                    className="wb-bf-cell"
                    onClick={() => onSelectField(co.fieldId)}
                  >
                    {co.hasLeader && (
                      <g pointerEvents="none">
                        {co.hasDot && (
                          <circle cx={co.anchorX} cy={co.boxBottom} r="2.2" className="wb-bf-leader-dot" />
                        )}
                        {co.kind === 'centered' ? (
                          <line
                            x1={co.anchorX}
                            y1={co.boxBottom}
                            x2={co.anchorX}
                            y2={co.topY - 4}
                            className="wb-bf-leader"
                          />
                        ) : (
                          <polyline
                            points={`${co.anchorX},${co.boxBottom} ${co.anchorX},${co.elbowY} ${co.elbowEndX},${co.elbowY}`}
                            className="wb-bf-leader"
                          />
                        )}
                      </g>
                    )}
                    {lines.map((l) => (
                      <text key={l.key} x={co.textX} y={l.y} textAnchor={co.textAnchor} className={l.cls}>
                        {l.text}
                      </text>
                    ))}
                  </g>
                );
              })}
            </g>
          ))}

          {plan.table && (() => {
            const t = plan.table;
            const cols = t.columns;
            const xEnd = t.x + t.width;
            const hdrCy = t.y + t.headerHeight / 2;

            return (
              <g>
                <rect x={t.x} y={t.y} width={t.width} height={t.headerHeight} className="wb-bf-table-hdr-bg" />
                <line x1={t.x} y1={t.y} x2={xEnd} y2={t.y} className="wb-bf-table-border" />
                <line x1={t.x} y1={t.y + t.headerHeight} x2={xEnd} y2={t.y + t.headerHeight} className="wb-bf-table-border" />

                <text x={cols.bitsX} y={hdrCy} dominantBaseline="central" className="wb-bf-table-hdr">Bits</text>
                <text x={cols.fieldSwatchX} y={hdrCy} dominantBaseline="central" className="wb-bf-table-hdr">Field</text>
                {cols.showAttrCols && (
                  <>
                    <text x={cols.accessX} y={hdrCy} dominantBaseline="central" className="wb-bf-table-hdr">Access</text>
                    <text x={cols.resetX} y={hdrCy} dominantBaseline="central" className="wb-bf-table-hdr">Reset</text>
                  </>
                )}
                <text x={cols.descX} y={hdrCy} dominantBaseline="central" className="wb-bf-table-hdr">Description</text>

                {t.rows.map((row, rIdx) => {
                  const isSelected = row.fieldId === selectedFieldId;
                  const swatchFill = row.reserved
                    ? 'url(#bf-live-rsvd)'
                    : getBitfieldFill(row.color, theme);
                  const firstLineCy = row.height <= 30 ? row.y + row.height / 2 : row.y + 14;
                  const isLast = rIdx === t.rows.length - 1;

                  return (
                    <g
                      key={`tr-${row.fieldId}`}
                      className={`wb-bf-table-row ${isSelected ? 'is-selected' : ''}`}
                      onClick={() => onSelectField(row.fieldId)}
                    >
                      <rect x={t.x} y={row.y} width={t.width} height={row.height} className="wb-bf-table-row-bg" />
                      <text x={cols.bitsX} y={firstLineCy} dominantBaseline="central" className="wb-bf-table-bits">
                        {row.rangeText}
                      </text>
                      <rect
                        x={cols.fieldSwatchX}
                        y={firstLineCy - 5}
                        width={10}
                        height={10}
                        rx={2}
                        fill={swatchFill}
                        className="wb-bf-table-swatch"
                      />
                      <text
                        x={cols.fieldNameX}
                        y={firstLineCy}
                        dominantBaseline="central"
                        className={`wb-bf-table-name ${row.reserved ? 'is-reserved' : ''}`}
                      >
                        {row.name}
                      </text>
                      {cols.showAttrCols && (
                        <>
                          <text
                            x={cols.accessX}
                            y={firstLineCy}
                            dominantBaseline="central"
                            className={`wb-bf-table-attr ${row.reserved ? 'is-reserved' : ''}`}
                          >
                            {row.attr}
                          </text>
                          <text x={cols.resetX} y={firstLineCy} dominantBaseline="central" className="wb-bf-table-reset">
                            {row.reset}
                          </text>
                        </>
                      )}
                      {row.descLines.map((line, lIdx) => {
                        const ly = row.descLines.length === 1 && row.height <= 30
                          ? row.y + row.height / 2
                          : row.y + 14 + lIdx * 16;
                        return (
                          <text key={`dl-${lIdx}`} x={cols.descX} y={ly} dominantBaseline="central" className="wb-bf-table-desc">
                            {line}
                          </text>
                        );
                      })}
                      <line
                        x1={t.x}
                        y1={row.y + row.height}
                        x2={xEnd}
                        y2={row.y + row.height}
                        className={isLast ? 'wb-bf-table-border' : 'wb-bf-table-divider'}
                      />
                    </g>
                  );
                })}
              </g>
            );
          })()}
        </svg>
      </div>

      {/* Floating Quick-Add Bar directly below Artboard */}
      <div className="wb-quick-add-pill" role="group" aria-label="快捷添加位域字段">
        <button type="button" className="wb-btn" onClick={() => onAddField(false)}>
          <PlusIcon size={12} /> 添加字段 Field
        </button>
        <span className="wb-divider" style={{ height: 14, margin: '0 2px' }} />
        <button type="button" className="wb-btn" onClick={() => onAddField(true)}>
          <PlusIcon size={12} /> 添加保留位 Reserved
        </button>
      </div>
    </div>
  );
}
