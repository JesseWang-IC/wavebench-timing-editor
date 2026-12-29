import { useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react';
import {
  getBitfieldFill,
  type BitfieldDocument,
} from '../model/bitfield.ts';
import { buildBitfieldRenderPlan, type BitfieldDividerPlan, type BitfieldLaneRenderPlan } from '../model/bitfield-layout.ts';
import type { ThemeMode } from '../model/types.ts';
import { PlusIcon } from './Icons.tsx';

type Props = {
  doc: BitfieldDocument;
  theme: ThemeMode;
  artboardZoom: number;
  selectedFieldId: string | null;
  showGrid: boolean;
  onSelectField: (id: string | null) => void;
  onAddField: (reserved?: boolean) => void;
  onUpdateTitle: (title: string) => void;
  onUpdateDoc: (patch: Partial<BitfieldDocument>, live?: boolean) => void;
  onResizeLaneWidths: (weightsById: Record<string, number>, live: boolean) => void;
  onResetWidths: () => void;
  onArtboardZoomChange: (zoom: number) => void;
};

const VIEWBOX_WIDTH = 960;
const MIN_CELL_W = 22;

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
}

export default function BitfieldCanvas({
  doc,
  theme,
  artboardZoom,
  selectedFieldId,
  showGrid,
  onSelectField,
  onAddField,
  onUpdateTitle,
  onUpdateDoc,
  onResizeLaneWidths,
  onResetWidths,
  onArtboardZoomChange,
}: Props) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [draggingDividerKey, setDraggingDividerKey] = useState<string | null>(null);

  const plan = buildBitfieldRenderPlan(doc, { width: VIEWBOX_WIDTH, topOffset: 16 });
  const { annotationMode, scaleMode, topLabelMode, hasCustomWidths } = plan;

  const handleWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const step = event.deltaY < 0 ? 0.15 : -0.15;
    onArtboardZoomChange(Number(Math.min(2.5, Math.max(0.6, artboardZoom + step)).toFixed(2)));
  };

  const handleDividerPointerDown = (
    event: ReactPointerEvent<SVGGElement>,
    lane: BitfieldLaneRenderPlan,
    divider: BitfieldDividerPlan,
  ) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();

    const svgEl = svgRef.current;
    if (!svgEl) return;
    const rect = svgEl.getBoundingClientRect();
    if (rect.width <= 0) return;
    const scaleX = VIEWBOX_WIDTH / rect.width;
    const startClientX = event.clientX;
    const startLeftW = divider.leftW;
    const startRightW = divider.rightW;
    const pairSum = startLeftW + startRightW;

    const baseWeights: Record<string, number> = {};
    for (const c of lane.cells) {
      baseWeights[c.cell.field.id] = Number(c.w.toFixed(4));
    }

    const divKey = `${divider.leftFieldId}:${divider.rightFieldId}`;
    setDraggingDividerKey(divKey);
    let pushedUndo = false;

    const handleMove = (moveEvent: PointerEvent) => {
      const dx = (moveEvent.clientX - startClientX) * scaleX;
      const minW = Math.min(MIN_CELL_W, pairSum / 2);
      const nextLeftW = Math.max(minW, Math.min(pairSum - minW, startLeftW + dx));
      const nextRightW = pairSum - nextLeftW;
      const weights = {
        ...baseWeights,
        [divider.leftFieldId]: Number(nextLeftW.toFixed(4)),
        [divider.rightFieldId]: Number(nextRightW.toFixed(4)),
      };
      // First move pushes one Undo entry; subsequent moves replace present smoothly
      onResizeLaneWidths(weights, pushedUndo);
      pushedUndo = true;
    };

    const handleUp = () => {
      setDraggingDividerKey(null);
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  };

  return (
    <div
      ref={viewportRef}
      className={`wb-canvas-viewport ${showGrid ? '' : 'no-desk-grid'}`}
      onWheel={handleWheel}
      onClick={(e) => {
        if (e.target === e.currentTarget) onSelectField(null);
      }}
    >
      <div
        className="wb-artboard"
        style={{
          width: artboardZoom === 1 ? '100%' : `${Math.round(1040 * artboardZoom)}px`,
          maxWidth: artboardZoom === 1 ? '1080px' : 'none',
        }}
      >
        <div className="wb-artboard-header wb-bf-header">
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
          <div className="wb-artboard-meta wb-bf-header-controls">
            {hasCustomWidths && (
              <button
                type="button"
                className="wb-bf-reset-btn"
                title="清除手动拖拽的宽度比例，一键恢复默认"
                onClick={onResetWidths}
              >
                ↺ 恢复比例
              </button>
            )}

            <span className="wb-bf-mode-pill" role="group" aria-label="比例模式">
              <button
                type="button"
                className={`wb-bf-mode-btn ${scaleMode === 'proportional' ? 'is-active' : ''}`}
                title="按真实 bit 数等比对齐"
                onClick={() => onUpdateDoc({ scaleMode: 'proportional' })}
              >
                等比对齐
              </button>
              <button
                type="button"
                className={`wb-bf-mode-btn ${scaleMode === 'free' ? 'is-active' : ''}`}
                title="自由帧段（非等比可读宽度，适合变长协议帧）"
                onClick={() => onUpdateDoc({ scaleMode: 'free', topLabelMode: doc.topLabelMode ?? 'length' })}
              >
                自由帧段
              </button>
            </span>

            <span className="wb-bf-mode-pill" role="group" aria-label="顶部标尺">
              <button
                type="button"
                className={`wb-bf-mode-btn ${topLabelMode === 'bits' ? 'is-active' : ''}`}
                title="顶部显示纯数字 bit 位号"
                onClick={() => onUpdateDoc({ topLabelMode: 'bits' })}
              >
                数字
              </button>
              <button
                type="button"
                className={`wb-bf-mode-btn ${topLabelMode === 'length' ? 'is-active' : ''}`}
                title="顶部显示极简长度短标（如 1b / 1B / N B）"
                onClick={() => onUpdateDoc({ topLabelMode: 'length' })}
              >
                短标
              </button>
              <button
                type="button"
                className={`wb-bf-mode-btn ${topLabelMode === 'none' ? 'is-active' : ''}`}
                title="隐藏顶部标尺"
                onClick={() => onUpdateDoc({ topLabelMode: 'none' })}
              >
                隐藏
              </button>
            </span>

            <span className="wb-bf-mode-pill" role="group" aria-label="位域标注模式">
              <button
                type="button"
                className={`wb-bf-mode-btn ${annotationMode === 'callout' ? 'is-active' : ''}`}
                title="纯图自动防重叠（智能竖排 + 阶梯折线）"
                onClick={() => onUpdateDoc({ annotationMode: 'callout' })}
              >
                阶梯折线
              </button>
              <button
                type="button"
                className={`wb-bf-mode-btn ${annotationMode === 'table' ? 'is-active' : ''}`}
                title="芯片手册模式（精简位域框 + 下方规范说明表）"
                onClick={() => onUpdateDoc({ annotationMode: 'table' })}
              >
                说明表
              </button>
            </span>
          </div>
        </div>

        <svg
          ref={svgRef}
          className={`wb-canvas-svg tool-select ${draggingDividerKey ? 'is-resizing-col' : ''}`}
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

          <rect
            width={VIEWBOX_WIDTH}
            height={plan.totalHeight}
            className="wb-svg-bg"
            onClick={() => onSelectField(null)}
          />

          {plan.lanes.map((lane) => (
            <g key={`lane-${lane.laneIndex}`}>
              {lane.cells.map((c) => {
                const { cell, x, w, cx, boxY, boxH, rawName, labelMode, labelFontSize, topLabel, topLabelFontSize, topBitLabels, variable, showBitTicks, textColor, textBold, textItalic } = c;
                const isSelected = cell.field.id === selectedFieldId;
                const fill = cell.field.reserved
                  ? 'url(#bf-live-rsvd)'
                  : getBitfieldFill(cell.field.color, theme);
                const clipId = `bf-live-clip-${cell.index}`;
                const cy = boxY + boxH / 2;
                const labelStyle = {
                  ...(labelFontSize !== (labelMode === 'vertical' ? 11.5 : 13) ? { fontSize: `${labelFontSize}px` } : {}),
                  ...(textColor ? { fill: textColor } : {}),
                  ...(textBold ? { fontWeight: 700 } : {}),
                  ...(textItalic ? { fontStyle: 'italic' as const } : {}),
                };
                const hasLabelStyle = Object.keys(labelStyle).length > 0;
                const gapHalf = Math.min(6, w * 0.12);
                const gx1 = cx - gapHalf;
                const gx2 = cx + gapHalf;
                const by2 = boxY + boxH;

                return (
                  <g
                    key={cell.field.id}
                    className={`wb-bf-cell ${isSelected ? 'is-selected' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectField(cell.field.id);
                    }}
                  >
                    {topLabelMode === 'bits' &&
                      topBitLabels.map((lbl, lIdx) => (
                        <text
                          key={`tb-${lIdx}`}
                          x={lbl.x}
                          y={boxY - 6}
                          textAnchor={lbl.textAnchor}
                          className="wb-tick-text"
                          style={lbl.fontSize !== 11 ? { fontSize: `${lbl.fontSize}px` } : undefined}
                        >
                          {lbl.text}
                        </text>
                      ))}

                    {topLabelMode === 'length' && topLabel && (
                      <text
                        x={cx}
                        y={variable ? boxY - 12 : boxY - 7}
                        textAnchor="middle"
                        className={variable ? 'wb-bf-short-var' : 'wb-tick-text'}
                        style={topLabelFontSize !== 11 ? { fontSize: `${topLabelFontSize}px` } : undefined}
                      >
                        {topLabel}
                      </text>
                    )}

                    {variable ? (
                      <>
                        <rect x={x} y={boxY} width={w} height={boxH} fill={fill} stroke="none" />
                        <path
                          d={`M ${fmt(x)} ${fmt(boxY)} H ${fmt(gx1)} M ${fmt(gx2)} ${fmt(boxY)} H ${fmt(x + w)} V ${fmt(by2)} H ${fmt(gx2)} M ${fmt(gx1)} ${fmt(by2)} H ${fmt(x)} Z`}
                          fill="none"
                          stroke={isSelected ? 'var(--accent)' : 'var(--wave-bus)'}
                          strokeWidth={isSelected ? 2 : 1.15}
                        />
                        {[boxY, by2].map((edgeY, eIdx) =>
                          [gx1 + 1, gx2 + 1].map((bx, bIdx) => (
                            <path
                              key={`brk-${eIdx}-${bIdx}`}
                              d={`M ${fmt(bx + 1)} ${fmt(edgeY - 5)} C ${fmt(bx - 3)} ${fmt(edgeY - 2)}, ${fmt(bx + 1)} ${fmt(edgeY + 2)}, ${fmt(bx - 3)} ${fmt(edgeY + 5)}`}
                              fill="none"
                              stroke={isSelected ? 'var(--accent)' : 'var(--wave-bus)'}
                              strokeWidth={1.15}
                              strokeLinecap="round"
                              pointerEvents="none"
                            />
                          )),
                        )}
                      </>
                    ) : (
                      <rect
                        x={x}
                        y={boxY}
                        width={w}
                        height={boxH}
                        fill={fill}
                        stroke={isSelected ? 'var(--accent)' : 'var(--wave-bus)'}
                        strokeWidth={isSelected ? 2 : 1.15}
                      />
                    )}

                    {showBitTicks &&
                      Array.from({ length: Math.max(0, cell.field.bits - 1) }, (_, bIdx) => {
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
                          style={hasLabelStyle ? labelStyle : undefined}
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
                          style={hasLabelStyle ? labelStyle : undefined}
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
                            style={hasLabelStyle ? labelStyle : undefined}
                          >
                            {rawName}
                          </text>
                        </g>
                      </>
                    )}
                  </g>
                );
              })}

              {/* Interactive drag-to-resize dividers (HTML/live canvas only — never exported in SVG) */}
              {lane.dividers.map((div) => {
                const key = `${div.leftFieldId}:${div.rightFieldId}`;
                const isDragging = draggingDividerKey === key;
                return (
                  <g
                    key={`div-${key}`}
                    className={`wb-bf-divider ${isDragging ? 'is-dragging' : ''}`}
                    onPointerDown={(e) => handleDividerPointerDown(e, lane, div)}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      onResetWidths();
                    }}
                  >
                    <title>拖动调整相邻字段宽度（不改变 bit 数值）· 双击恢复默认比例</title>
                    <rect
                      x={div.x - 6}
                      y={div.boxY - 2}
                      width={12}
                      height={div.boxH + 4}
                      fill="transparent"
                    />
                    <line
                      x1={div.x}
                      y1={div.boxY - 2}
                      x2={div.x}
                      y2={div.boxY + div.boxH + 2}
                      className="wb-bf-divider-line"
                    />
                    <rect
                      x={div.x - 3}
                      y={div.boxY + div.boxH / 2 - 9}
                      width={6}
                      height={18}
                      rx={3}
                      className="wb-bf-divider-grip"
                    />
                  </g>
                );
              })}

              {lane.callouts.map((co) => {
                let lineY = co.topY + 11;
                const attrStyle =
                  co.attrColor || co.attrBold || co.attrItalic
                    ? {
                        ...(co.attrColor ? { fill: co.attrColor } : {}),
                        ...(co.attrBold ? { fontWeight: 700 } : {}),
                        ...(co.attrItalic ? { fontStyle: 'italic' as const } : {}),
                      }
                    : undefined;
                const lines: Array<{ key: string; text: string; y: number; cls: string; style?: typeof attrStyle }> = [];
                if (co.attrText) {
                  lines.push({ key: 'attr', text: co.attrText, y: lineY, cls: 'wb-bf-attr', style: attrStyle });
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
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectField(co.fieldId);
                    }}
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
                      <text key={l.key} x={co.textX} y={l.y} textAnchor={co.textAnchor} className={l.cls} style={l.style}>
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

                <text x={cols.bitsX} y={hdrCy} dominantBaseline="central" className="wb-bf-table-hdr">{t.firstColHeader}</text>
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
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectField(row.fieldId);
                      }}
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
                            className={`wb-bf-table-attr ${row.reserved && !row.attrColor ? 'is-reserved' : ''}`}
                            style={
                              row.attrColor || row.attrBold || row.attrItalic
                                ? {
                                    ...(row.attrColor ? { fill: row.attrColor } : {}),
                                    ...(row.attrBold ? { fontWeight: 700 } : {}),
                                    ...(row.attrItalic ? { fontStyle: 'italic' as const } : {}),
                                  }
                                : undefined
                            }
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
