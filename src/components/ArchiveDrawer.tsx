import { useRef, useState, type ChangeEvent } from 'react';
import { BITFIELD_TEMPLATES, type BitfieldDocument } from '../model/bitfield.ts';
import { TEMPLATE_PRESETS } from '../model/defaults.ts';
import { formatTime } from '../model/timing-cursors.ts';
import { unitLabel, type DiagramDocument, type WaveSnapshot } from '../model/types.ts';
import { CloseIcon, DownloadIcon, TrashIcon } from './Icons.tsx';

type Props = {
  snapshots: WaveSnapshot[];
  onClose: () => void;
  onLoadTimingTemplate: (doc: DiagramDocument, name: string) => void;
  onLoadBitfieldTemplate: (doc: BitfieldDocument, name: string) => void;
  onSaveSnapshot: (name: string) => void;
  onLoadSnapshot: (snapshot: WaveSnapshot) => void;
  onExportSnapshot: (snapshot: WaveSnapshot) => void;
  onDeleteSnapshot: (id: string) => void;
  onImportFile: (file: File) => void;
};

export default function ArchiveDrawer({
  snapshots,
  onClose,
  onLoadTimingTemplate,
  onLoadBitfieldTemplate,
  onSaveSnapshot,
  onLoadSnapshot,
  onExportSnapshot,
  onDeleteSnapshot,
  onImportFile,
}: Props) {
  const [name, setName] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const handleSave = () => {
    onSaveSnapshot(name);
    setName('');
  };

  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) onImportFile(file);
  };

  return (
    <div className="wb-backdrop" role="dialog" aria-label="模板库与本地存档" onClick={onClose}>
      <div className="wb-drawer" onClick={(event) => event.stopPropagation()}>
        <div className="wb-modal-header">
          <span>模板库与本地存档</span>
          <button type="button" className="wb-mini-icon-btn" aria-label="关闭" onClick={onClose}>
            <CloseIcon size={14} />
          </button>
        </div>

        <div className="wb-modal-body" style={{ flex: 1 }}>
          <div className="wb-prop-card">
            <span className="wb-section-title">时序波形图模板</span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {TEMPLATE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="wb-template-card"
                  onClick={() => {
                    onLoadTimingTemplate(preset.document(), preset.name);
                    onClose();
                  }}
                >
                  <div>
                    <strong>{preset.name}</strong>
                    <span>{preset.subtitle}</span>
                  </div>
                  <span className="wb-kind-tag">时序图</span>
                </button>
              ))}
            </div>
          </div>

          <div className="wb-prop-card">
            <span className="wb-section-title">寄存器 / 指令位域图模板 (Bitfield)</span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {BITFIELD_TEMPLATES.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="wb-template-card"
                  onClick={() => {
                    onLoadBitfieldTemplate(preset.document(), preset.name);
                    onClose();
                  }}
                >
                  <div>
                    <strong>{preset.name}</strong>
                    <span>{preset.subtitle}</span>
                  </div>
                  <span className="wb-kind-tag" style={{ color: '#2a8f4c' }}>位域图</span>
                </button>
              ))}
            </div>
          </div>

          <div className="wb-prop-card">
            <span className="wb-section-title">保存与导入 JSON</span>
            <div className="wb-popover-row">
              <input
                className="wb-input text-sans"
                value={name}
                placeholder={`存档名称（默认：存档 ${snapshots.length + 1}）`}
                onChange={(event) => setName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') handleSave();
                }}
              />
              <button type="button" className="wb-btn wb-btn-soft-blue" onClick={handleSave}>
                保存
              </button>
            </div>
            <button type="button" className="wb-btn wb-btn-bordered" onClick={() => fileRef.current?.click()}>
              导入 WaveBench JSON（兼容 v0.4 / v0.5 / 位域图）
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              style={{ display: 'none' }}
              onChange={handleFile}
            />
          </div>

          <div className="wb-prop-card">
            <div className="wb-section-head">
              <span className="wb-section-title">本地存档 ({snapshots.length})</span>
            </div>
            {snapshots.length === 0 ? (
              <p className="wb-help-note">暂无本地存档。数据保存在当前浏览器本地，重要方案建议导出 JSON 备份。</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {snapshots.map((snap) => (
                  <div key={snap.id} className="wb-archive-card">
                    <div className="wb-archive-card-head">
                      <strong>{snap.name}</strong>
                      <span className="wb-kind-tag">{snap.signals.length} 行</span>
                    </div>
                    <div className="wb-archive-meta">
                      {formatTime(snap.duration)} {unitLabel(snap.unit)} · 步长 {formatTime(snap.snap)} ·{' '}
                      {new Date(snap.createdAt).toLocaleString('zh-CN', {
                        month: '2-digit',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                    <div className="wb-popover-row">
                      <button
                        type="button"
                        className="wb-btn wb-btn-bordered"
                        onClick={() => {
                          onLoadSnapshot(snap);
                          onClose();
                        }}
                      >
                        载入画布
                      </button>
                      <button type="button" className="wb-btn wb-btn-bordered" onClick={() => onExportSnapshot(snap)}>
                        <DownloadIcon size={12} /> JSON
                      </button>
                      <button
                        type="button"
                        className="wb-mini-icon-btn danger"
                        style={{ marginLeft: 'auto' }}
                        title="删除存档"
                        onClick={() => onDeleteSnapshot(snap.id)}
                      >
                        <TrashIcon size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
