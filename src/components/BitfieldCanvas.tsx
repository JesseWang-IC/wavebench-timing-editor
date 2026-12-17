import { useRef, type WheelEvent as ReactWheelEvent } from 'react';
import {
  computeBitfieldLayout,
  getBitfieldFill,
  type BitfieldDocument,
} from '../model/bitfield.ts';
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
  onArtboardZoomChange: (zoom: number) => void;
};

const VIEWBOX_WIDTH = 960;
const PAD_X = 28;
const PLOT_W = VIEWBOX_WIDTH - PAD_X * 2;
const BOX_H = 40;

export default function BitfieldCanvas({
  doc,
  theme,
  artboardZoom,
  selectedFieldId,
  showGrid,
  onSelectField,
  onAddField,
  onUpdateTitle,
  onArtboardZoomChange,
}: Props) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const layout = computeBitfieldLayout(doc);
  const lanes = Math.max(1, doc.lanes);
  const bitW = PLOT_W / Math.max(1, layout.bitsPerLane);

  const laneHeights = Array.from({ length: lanes }, (_, laneIdx) => {
    const laneCells = layout.cells.filter((c) => c.laneIndex === laneIdx);
    const maxNoteLines = laneCells.reduce((max, c) => {
      const lines = (c.field.note ?? '').split('\n').filter((l) => l.trim().length > 0).length;
      return Math.max(max, lines);
    }, 0);
    const attrH = doc.showAttrRow ? 18 : 0;
    const notesH = maxNoteLines > 0 ? maxNoteLines * 15 + 8 : 6;
    return 24 + BOX_H + attrH + notesH + 16;
  });

  const svgHeight = 16 + laneHeights.reduce((a, b) => a + b, 0) + 12;

  const handleWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const step = event.deltaY < 0 ? 0.15 : -0.15;
    onArtboardZoomChange(Number(Math.min(2.5, Math.max(0.6, artboardZoom + step)).toFixed(2)));
  };

  let runningY = 16;
  const laneTops = laneHeights.map((h) => {
    const top = runningY;
    runningY += h;
    return top;
  });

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
            <span>
              {layout.usedBits}/{doc.totalBits} bits
              {layout.overflow ? '（超出位宽）' : ''}
              {' · '}
              {doc.fields.length} 字段 · 缩放 {Math.round(artboardZoom * 100)}%
            </span>
          </span>
        </div>

        <svg
          className="wb-canvas-svg tool-select"
          viewBox={`0 0 ${VIEWBOX_WIDTH} ${svgHeight}`}
          role="img"
          aria-label="WaveBench 寄存器位域图画布"
        >
          <defs>
            <pattern id="bf-live-rsvd" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
              <rect width="6" height="6" fill="var(--wave-x-fill)" />
              <line x1="0" y1="0" x2="0" y2="6" stroke="var(--wave-x-hatch)" strokeWidth="0.7" />
            </pattern>
          </defs>

          <rect width={VIEWBOX_WIDTH} height={svgHeight} className="wb-svg-bg" />

          {Array.from({ length: lanes }, (_, laneIdx) => {
            const boxY = laneTops[laneIdx] + 20;
            const laneCells = layout.cells.filter((c) => c.laneIndex === laneIdx);

            return (
              <g key={`lane-${laneIdx}`}>
                {laneCells.map((cell) => {
                  const x = PAD_X + cell.laneOffsetBits * bitW;
                  const w = cell.field.bits * bitW;
                  const isSelected = cell.field.id === selectedFieldId;
                  const fill = cell.field.reserved
                    ? 'url(#bf-live-rsvd)'
                    : getBitfieldFill(cell.field.color, theme);
                  const rawName = cell.field.name.trim();
                  const isBinarySpread =
                    /^[01xXzZ]+$/.test(rawName) && rawName.length === cell.field.bits && cell.field.bits > 1;
                  const metaText = [
                    cell.field.attr?.trim(),
                    cell.field.reset?.trim() ? `rst=${cell.field.reset.trim()}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ');
                  const noteLines = (cell.field.note ?? '')
                    .split('\n')
                    .map((l) => l.trim())
                    .filter(Boolean);
                  const noteStartY = doc.showAttrRow ? boxY + BOX_H + 30 : boxY + BOX_H + 15;
                  const clipId = `bf-live-clip-${cell.index}`;

                  return (
                    <g
                      key={cell.field.id}
                      className={`wb-bf-cell ${isSelected ? 'is-selected' : ''}`}
                      onClick={() => onSelectField(cell.field.id)}
                    >
                      {cell.field.bits === 1 ? (
                        <text x={x + w / 2} y={boxY - 6} textAnchor="middle" className="wb-tick-text">
                          {cell.msb}
                        </text>
                      ) : (
                        <>
                          <text x={x + Math.min(bitW / 2, 12)} y={boxY - 6} textAnchor="middle" className="wb-tick-text">
                            {cell.msb}
                          </text>
                          <text x={x + w - Math.min(bitW / 2, 12)} y={boxY - 6} textAnchor="middle" className="wb-tick-text">
                            {cell.lsb}
                          </text>
                        </>
                      )}

                      <rect
                        x={x}
                        y={boxY}
                        width={w}
                        height={BOX_H}
                        fill={fill}
                        stroke={isSelected ? 'var(--accent)' : 'var(--wave-bus)'}
                        strokeWidth={isSelected ? 2 : 1.15}
                      />

                      {Array.from({ length: Math.max(0, cell.field.bits - 1) }, (_, bIdx) => {
                        const tx = x + (bIdx + 1) * bitW;
                        return (
                          <g key={`tk-${bIdx}`} pointerEvents="none">
                            <line x1={tx} y1={boxY} x2={tx} y2={boxY + 4} stroke="var(--wave-bus)" strokeWidth="0.7" strokeOpacity="0.45" />
                            <line x1={tx} y1={boxY + BOX_H - 4} x2={tx} y2={boxY + BOX_H} stroke="var(--wave-bus)" strokeWidth="0.7" strokeOpacity="0.45" />
                          </g>
                        );
                      })}

                      {isBinarySpread ? (
                        [...rawName].map((ch, bIdx) => (
                          <text
                            key={`b-${bIdx}`}
                            x={x + (bIdx + 0.5) * bitW}
                            y={boxY + BOX_H / 2}
                            textAnchor="middle"
                            dominantBaseline="central"
                            className="wb-cell-label"
                          >
                            {ch}
                          </text>
                        ))
                      ) : (
                        rawName && (
                          <>
                            <clipPath id={clipId}>
                              <rect x={x + 3} y={boxY + 2} width={Math.max(0, w - 6)} height={BOX_H - 4} />
                            </clipPath>
                            <text
                              x={x + w / 2}
                              y={boxY + BOX_H / 2}
                              textAnchor="middle"
                              dominantBaseline="central"
                              className="wb-cell-label"
                              clipPath={`url(#${clipId})`}
                            >
                              {rawName}
                            </text>
                          </>
                        )
                      )}

                      {doc.showAttrRow && metaText && (
                        <text x={x + w / 2} y={boxY + BOX_H + 14} textAnchor="middle" className="wb-bf-attr">
                          {metaText}
                        </text>
                      )}

                      {noteLines.map((line, lIdx) => (
                        <text key={`n-${lIdx}`} x={x + w / 2} y={noteStartY + lIdx * 15} textAnchor="middle" className="wb-bf-note">
                          {line}
                        </text>
                      ))}
                    </g>
                  );
                })}
              </g>
            );
          })}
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
