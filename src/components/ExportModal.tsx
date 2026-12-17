import { useMemo, useState } from 'react';
import { buildBitfieldExportSvg } from '../model/bitfield-export.ts';
import type { BitfieldDocument } from '../model/bitfield.ts';
import {
  buildExportSvg,
  copyPngToClipboard,
  downloadPngFile,
  downloadSvgFile,
} from '../model/export.ts';
import type { DiagramDocument, ThemeMode } from '../model/types.ts';
import { CloseIcon, CopyIcon, DownloadIcon } from './Icons.tsx';

type Props = {
  target:
    | { kind: 'timing'; doc: DiagramDocument; viewStart: number; viewEnd: number }
    | { kind: 'bitfield'; doc: BitfieldDocument };
  onClose: () => void;
  onNotify: (message: string) => void;
};

export default function ExportModal({ target, onClose, onNotify }: Props) {
  const [exportTheme, setExportTheme] = useState<ThemeMode>('light');
  const [scope, setScope] = useState<'full' | 'viewport'>('full');
  const [includeTitle, setIncludeTitle] = useState(true);
  const [includeCursors, setIncludeCursors] = useState(true);
  const [includeGrid, setIncludeGrid] = useState(true);
  const [scale, setScale] = useState<2 | 3 | 4>(3);
  const [busy, setBusy] = useState(false);

  const svgMarkup = useMemo(() => {
    if (target.kind === 'bitfield') {
      return buildBitfieldExportSvg(target.doc, {
        theme: exportTheme,
        includeTitle,
      });
    }
    return buildExportSvg(target.doc, {
      theme: exportTheme,
      includeTitle,
      includeCursors,
      includeGrid,
      viewStart: scope === 'viewport' ? target.viewStart : 0,
      viewEnd: scope === 'viewport' ? target.viewEnd : target.doc.duration,
    });
  }, [target, exportTheme, includeTitle, includeCursors, includeGrid, scope]);

  const previewUrl = useMemo(
    () => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`,
    [svgMarkup],
  );

  const filename = target.doc.title.trim() || (target.kind === 'bitfield' ? 'wavebench-bitfield' : 'wavebench-timing');

  const handleDownloadSvg = () => {
    downloadSvgFile(svgMarkup, filename);
    onNotify('已导出 SVG 矢量图');
  };

  const handleDownloadPng = async () => {
    setBusy(true);
    try {
      await downloadPngFile(svgMarkup, filename, scale);
      onNotify(`已导出 ${scale}x 高清 PNG`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'PNG 导出失败');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyPng = async () => {
    setBusy(true);
    try {
      await copyPngToClipboard(svgMarkup, scale);
      onNotify('已复制高清 PNG 到剪贴板，可直接粘贴到 PPT / Word');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '复制失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="wb-backdrop centered" role="dialog" aria-label="导出矢量与位图" onClick={onClose}>
      <div className="wb-modal" onClick={(event) => event.stopPropagation()}>
        <div className="wb-modal-header">
          <span>
            导出{target.kind === 'bitfield' ? '寄存器位域图' : '时序图'}（Datasheet / PPT）
          </span>
          <button type="button" className="wb-mini-icon-btn" aria-label="关闭" onClick={onClose}>
            <CloseIcon size={14} />
          </button>
        </div>

        <div className="wb-modal-body">
          <div className="wb-export-preview">
            <img src={previewUrl} alt="导出预览" />
          </div>

          <div className="wb-field-row">
            <div className="wb-field">
              <span>导出底色</span>
              <div className="wb-btn-grid-3" style={{ gridTemplateColumns: '1fr 1fr' }}>
                <button
                  type="button"
                  className={`wb-btn wb-btn-bordered ${exportTheme === 'light' ? 'is-active' : ''}`}
                  onClick={() => setExportTheme('light')}
                >
                  白底纸面（推荐）
                </button>
                <button
                  type="button"
                  className={`wb-btn wb-btn-bordered ${exportTheme === 'dark' ? 'is-active' : ''}`}
                  onClick={() => setExportTheme('dark')}
                >
                  暗色主题
                </button>
              </div>
            </div>

            {target.kind === 'timing' ? (
              <div className="wb-field">
                <span>导出范围</span>
                <div className="wb-btn-grid-3" style={{ gridTemplateColumns: '1fr 1fr' }}>
                  <button
                    type="button"
                    className={`wb-btn wb-btn-bordered ${scope === 'full' ? 'is-active' : ''}`}
                    onClick={() => setScope('full')}
                  >
                    全部时间范围
                  </button>
                  <button
                    type="button"
                    className={`wb-btn wb-btn-bordered ${scope === 'viewport' ? 'is-active' : ''}`}
                    onClick={() => setScope('viewport')}
                  >
                    当前缩放视口
                  </button>
                </div>
              </div>
            ) : (
              <div className="wb-field">
                <span>PNG 分辨率倍率</span>
                <div className="wb-btn-grid-3">
                  {([2, 3, 4] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      className={`wb-btn wb-btn-bordered ${scale === s ? 'is-active' : ''}`}
                      onClick={() => setScale(s)}
                    >
                      {s}x
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="wb-field-row">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label className="wb-checkbox">
                <input type="checkbox" checked={includeTitle} onChange={(e) => setIncludeTitle(e.target.checked)} />
                <span>包含图表标题</span>
              </label>
              {target.kind === 'timing' && (
                <>
                  <label className="wb-checkbox">
                    <input type="checkbox" checked={includeCursors} onChange={(e) => setIncludeCursors(e.target.checked)} />
                    <span>包含 Cursor 标尺线</span>
                  </label>
                  <label className="wb-checkbox">
                    <input type="checkbox" checked={includeGrid} onChange={(e) => setIncludeGrid(e.target.checked)} />
                    <span>包含纵向时间网格</span>
                  </label>
                </>
              )}
            </div>

            {target.kind === 'timing' && (
              <div className="wb-field">
                <span>PNG 分辨率倍率</span>
                <div className="wb-btn-grid-3">
                  {([2, 3, 4] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      className={`wb-btn wb-btn-bordered ${scale === s ? 'is-active' : ''}`}
                      onClick={() => setScale(s)}
                    >
                      {s}x
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="wb-modal-footer">
          <button type="button" className="wb-btn wb-btn-bordered" disabled={busy} onClick={handleCopyPng}>
            <CopyIcon size={13} /> 复制 PNG
          </button>
          <button type="button" className="wb-btn wb-btn-bordered" disabled={busy} onClick={handleDownloadPng}>
            <DownloadIcon size={13} /> 下载 PNG ({scale}x)
          </button>
          <button type="button" className="wb-btn wb-btn-soft-blue" onClick={handleDownloadSvg}>
            <DownloadIcon size={13} /> 下载 SVG 矢量
          </button>
        </div>
      </div>
    </div>
  );
}
