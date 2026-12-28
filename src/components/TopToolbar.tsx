import { useEffect, useRef, useState } from 'react';
import { cursorDelta, formatFrequency, formatTime } from '../model/timing-cursors.ts';
import {
  TIME_UNITS,
  unitLabel,
  type CursorState,
  type EditorTool,
  type ThemeMode,
  type TimeUnit,
} from '../model/types.ts';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  BitWaveIcon,
  CausalArrowIcon,
  ChevronDownIcon,
  CloseIcon,
  CursorIcon,
  DimensionIcon,
  DownloadIcon,
  EraserIcon,
  GapBreakIcon,
  GridIcon,
  MoonIcon,
  PanelLeftIcon,
  PanelRightIcon,
  PlusIcon,
  PointerIcon,
  RedoIcon,
  RegisterIcon,
  SaveIcon,
  SplitIcon,
  SunIcon,
  UndoIcon,
  WaveLogoIcon,
} from './Icons.tsx';

export type WorkspaceTabSummary = {
  id: string;
  kind: 'timing' | 'bitfield';
  title: string;
};

type Props = {
  tabs: WorkspaceTabSummary[];
  activeTabId: string;
  activeKind: 'timing' | 'bitfield';
  tool: EditorTool;
  unit: TimeUnit;
  theme: ThemeMode;
  canUndo: boolean;
  canRedo: boolean;
  leftOpen: boolean;
  rightOpen: boolean;
  showGrid: boolean;
  // Timing-specific ribbon controls
  cursorState?: CursorState;
  selectedCursorId?: string | null;
  viewSpan?: number;
  // Bitfield-specific ribbon controls
  bitfieldTotalBits?: number;
  bitfieldMsbLeft?: boolean;
  bitfieldShowAttr?: boolean;
  canSplitBitfield?: boolean;
  // Actions
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onNewTab: (kind: 'timing' | 'bitfield') => void;
  onRenameTab: (id: string, title: string) => void;
  onToolChange: (tool: EditorTool) => void;
  onUnitChange: (unit: TimeUnit) => void;
  onToggleTheme: () => void;
  onToggleGrid: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onZoomFit: () => void;
  onToggleLeft: () => void;
  onToggleRight: () => void;
  onOpenLibrary: () => void;
  onQuickSave: () => void;
  onOpenExport: () => void;
  onImportJson: () => void;
  onExportJson: () => void;
  // Timing cursor callbacks
  onSelectCursor: (id: string) => void;
  onAddCursor: () => void;
  onDeleteCursor: (id: string) => void;
  onPairChange: (side: 0 | 1, id: string) => void;
  // Bitfield ribbon callbacks
  onAddBitfieldField: (reserved?: boolean) => void;
  onSplitBitfieldField: () => void;
  onBitfieldPresetBits: (bits: number) => void;
  onBitfieldToggleMsb: () => void;
  onBitfieldToggleAttr: () => void;
};

export default function TopToolbar({
  tabs,
  activeTabId,
  activeKind,
  tool,
  unit,
  theme,
  canUndo,
  canRedo,
  leftOpen,
  rightOpen,
  showGrid,
  cursorState,
  selectedCursorId,
  viewSpan,
  bitfieldTotalBits = 32,
  bitfieldMsbLeft = true,
  bitfieldShowAttr = true,
  canSplitBitfield = false,
  onSelectTab,
  onCloseTab,
  onNewTab,
  onRenameTab,
  onToolChange,
  onUnitChange,
  onToggleTheme,
  onToggleGrid,
  onUndo,
  onRedo,
  onZoomFit,
  onToggleLeft,
  onToggleRight,
  onOpenLibrary,
  onQuickSave,
  onOpenExport,
  onImportJson,
  onExportJson,
  onSelectCursor,
  onAddCursor,
  onDeleteCursor,
  onPairChange,
  onAddBitfieldField,
  onSplitBitfieldField,
  onBitfieldPresetBits,
  onBitfieldToggleMsb,
  onBitfieldToggleAttr,
}: Props) {
  const [openMenu, setOpenMenu] = useState<'file' | 'edit' | 'view' | null>(null);
  const [editingTabId, setEditingTabId] = useState<string | null>(null);
  const [tabTitleDraft, setTabTitleDraft] = useState('');
  const menuBarRef = useRef<HTMLDivElement>(null);

  const commitTabRename = (tabId: string) => {
    const trimmed = tabTitleDraft.trim();
    if (trimmed) onRenameTab(tabId, trimmed);
    setEditingTabId(null);
  };

  useEffect(() => {
    if (!openMenu) return;
    const onDown = (e: PointerEvent) => {
      if (menuBarRef.current && !menuBarRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [openMenu]);

  const delta = cursorState ? cursorDelta(cursorState) : null;
  const freq = formatFrequency(delta, unit);
  const uLabel = unitLabel(unit);

  return (
    <header className="wb-chrome-header">
      {/* Row 1: Analog Canvas Pure-White Menu & Global Action Bar */}
      <div ref={menuBarRef} className="wb-menubar" role="menubar" aria-label="主菜单栏">
        <div className="wb-toolbar-group">
          <span className="wb-brand-minimal">
            <WaveLogoIcon size={16} />
            WaveBench
          </span>

          <button type="button" className="wb-btn wb-btn-soft-blue" onClick={onOpenLibrary}>
            <GridIcon size={13} /> 模板库
          </button>

          {/* 文件 ▾ */}
          <div className="wb-menu-wrap">
            <button
              type="button"
              className={`wb-btn ${openMenu === 'file' ? 'is-active' : ''}`}
              onClick={() => setOpenMenu((m) => (m === 'file' ? null : 'file'))}
            >
              文件 <ChevronDownIcon size={11} />
            </button>
            {openMenu === 'file' && (
              <div className="wb-dropdown" role="menu">
                <button type="button" className="wb-dropdown-item" onClick={() => { onNewTab('timing'); setOpenMenu(null); }}>
                  <span>新建时序波形图</span>
                </button>
                <button type="button" className="wb-dropdown-item" onClick={() => { onNewTab('bitfield'); setOpenMenu(null); }}>
                  <span>新建寄存器位域图</span>
                </button>
                <div className="wb-dropdown-sep" />
                <button type="button" className="wb-dropdown-item" onClick={() => { onQuickSave(); setOpenMenu(null); }}>
                  <span>保存到本地存档</span>
                </button>
                <button type="button" className="wb-dropdown-item" onClick={() => { onImportJson(); setOpenMenu(null); }}>
                  <span>导入 JSON 文件...</span>
                </button>
                <button type="button" className="wb-dropdown-item" onClick={() => { onExportJson(); setOpenMenu(null); }}>
                  <span>导出当前 JSON</span>
                </button>
                <div className="wb-dropdown-sep" />
                <button type="button" className="wb-dropdown-item" onClick={() => { onOpenExport(); setOpenMenu(null); }}>
                  <span>导出 SVG / PNG...</span>
                </button>
              </div>
            )}
          </div>

          {/* 编辑 ▾ */}
          <div className="wb-menu-wrap">
            <button
              type="button"
              className={`wb-btn ${openMenu === 'edit' ? 'is-active' : ''}`}
              onClick={() => setOpenMenu((m) => (m === 'edit' ? null : 'edit'))}
            >
              编辑 <ChevronDownIcon size={11} />
            </button>
            {openMenu === 'edit' && (
              <div className="wb-dropdown" role="menu">
                <button type="button" className="wb-dropdown-item" disabled={!canUndo} onClick={() => { onUndo(); setOpenMenu(null); }}>
                  <span>撤销</span><span className="wb-count">Ctrl+Z</span>
                </button>
                <button type="button" className="wb-dropdown-item" disabled={!canRedo} onClick={() => { onRedo(); setOpenMenu(null); }}>
                  <span>重做</span><span className="wb-count">Ctrl+Y</span>
                </button>
              </div>
            )}
          </div>

          {/* 视图 ▾ */}
          <div className="wb-menu-wrap">
            <button
              type="button"
              className={`wb-btn ${openMenu === 'view' ? 'is-active' : ''}`}
              onClick={() => setOpenMenu((m) => (m === 'view' ? null : 'view'))}
            >
              视图 <ChevronDownIcon size={11} />
            </button>
            {openMenu === 'view' && (
              <div className="wb-dropdown" role="menu">
                <button type="button" className="wb-dropdown-item" onClick={() => { onToggleLeft(); setOpenMenu(null); }}>
                  <span>{leftOpen ? '隐藏左侧面板' : '显示左侧面板'}</span>
                </button>
                <button type="button" className="wb-dropdown-item" onClick={() => { onToggleRight(); setOpenMenu(null); }}>
                  <span>{rightOpen ? '隐藏右侧检查器' : '显示右侧检查器'}</span>
                </button>
                <button type="button" className="wb-dropdown-item" onClick={() => { onToggleGrid(); setOpenMenu(null); }}>
                  <span>{showGrid ? '关闭背景网格' : '开启背景网格'}</span>
                </button>
                <div className="wb-dropdown-sep" />
                <button type="button" className="wb-dropdown-item" onClick={() => { onZoomFit(); setOpenMenu(null); }}>
                  <span>重置画板为 100%</span><span className="wb-count">0</span>
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="wb-toolbar-group">
          <button type="button" className="wb-btn wb-btn-bordered" onClick={onQuickSave}>
            <SaveIcon size={13} /> 保存存档
          </button>
          <button type="button" className="wb-btn wb-btn-soft-blue" onClick={onOpenExport}>
            <DownloadIcon size={13} /> 导出 SVG / PNG
          </button>
          <button
            type="button"
            className="wb-btn wb-btn-round"
            title={theme === 'light' ? '切换到暗色工作台' : '切换到浅色纸面模式'}
            aria-label="切换明暗主题"
            onClick={onToggleTheme}
          >
            {theme === 'light' ? <MoonIcon size={13} /> : <SunIcon size={13} />}
          </button>
          <span className="wb-count" style={{ paddingLeft: 4 }}>v0.8.1</span>
        </div>
      </div>

      {/* Row 2: Flat Borderless Icon+Label Ribbon (Context-aware for Timing vs Bitfield) */}
      <div className="wb-ribbon" role="toolbar" aria-label="快捷工具带">
        {activeKind === 'timing' ? (
          <>
            <div className="wb-toolbar-group">
              <button type="button" className={`wb-btn ${tool === 'select' ? 'is-active' : ''}`} title="选择与拖动 (V)" onClick={() => onToolChange('select')}>
                <PointerIcon size={13} /> 选择
              </button>
              <button type="button" className={`wb-btn ${tool === 'bit' ? 'is-active' : ''}`} title="点击单比特控制信号插入跳变沿 (B)" onClick={() => onToolChange('bit')}>
                <BitWaveIcon size={13} /> 画位
              </button>
              <button type="button" className={`wb-btn ${tool === 'annotate-dim' ? 'is-active' : ''}`} title="两点时序约束标注 t_su / t_h (D)" onClick={() => onToolChange('annotate-dim')}>
                <DimensionIcon size={13} /> 时序标注
              </button>
              <button type="button" className={`wb-btn ${tool === 'annotate-causal' ? 'is-active' : ''}`} title="因果弧线箭头 t_co (A)" onClick={() => onToolChange('annotate-causal')}>
                <CausalArrowIcon size={13} /> 因果箭头
              </button>
              <button type="button" className={`wb-btn ${tool === 'cursor' ? 'is-active' : ''}`} title="点击放置 Cursor 标尺 (C)" onClick={() => onToolChange('cursor')}>
                <CursorIcon size={13} /> 标尺
              </button>
              <button type="button" className={`wb-btn ${tool === 'gap' ? 'is-active' : ''}`} title="点击放置时间轴双波浪省略断层 // (G)" onClick={() => onToolChange('gap')}>
                <GapBreakIcon size={13} /> 断层
              </button>

              <span className="wb-divider" />

              <button type="button" className="wb-btn wb-btn-icon" disabled={!canUndo} title="撤销 (Ctrl+Z)" aria-label="撤销" onClick={onUndo}>
                <UndoIcon size={13} />
              </button>
              <button type="button" className="wb-btn wb-btn-icon" disabled={!canRedo} title="重做 (Ctrl+Y)" aria-label="重做" onClick={onRedo}>
                <RedoIcon size={13} />
              </button>

              <span className="wb-divider" />

              <button type="button" className={`wb-btn ${tool === 'arrow-up' ? 'is-active' : ''}`} title="时钟上升沿上箭头" onClick={() => onToolChange(tool === 'arrow-up' ? 'select' : 'arrow-up')}>
                <ArrowUpIcon size={13} /> 上沿
              </button>
              <button type="button" className={`wb-btn ${tool === 'arrow-down' ? 'is-active' : ''}`} title="时钟下降沿下箭头" onClick={() => onToolChange(tool === 'arrow-down' ? 'select' : 'arrow-down')}>
                <ArrowDownIcon size={13} /> 下沿
              </button>
              <button type="button" className={`wb-btn wb-btn-icon ${tool === 'arrow-erase' ? 'is-active' : ''}`} title="移除时钟沿箭头" aria-label="移除时钟沿箭头" onClick={() => onToolChange(tool === 'arrow-erase' ? 'select' : 'arrow-erase')}>
                <EraserIcon size={13} />
              </button>

              <span className="wb-divider" />

              <select
                className="wb-select-compact"
                aria-label="时间单位"
                value={unit}
                onChange={(e) => onUnitChange(e.target.value as TimeUnit)}
              >
                {TIME_UNITS.map((u) => (
                  <option key={u.value} value={u.value}>{u.label}</option>
                ))}
              </select>

              <button type="button" className={`wb-btn wb-btn-icon ${leftOpen ? 'is-active' : ''}`} title="左侧通道面板" onClick={onToggleLeft}>
                <PanelLeftIcon size={13} />
              </button>
              <button type="button" className={`wb-btn wb-btn-icon ${rightOpen ? 'is-active' : ''}`} title="右侧属性面板" onClick={onToggleRight}>
                <PanelRightIcon size={13} />
              </button>
            </div>

            {/* Integrated Compact Cursor & Δt Measurement Readout on Right */}
            {cursorState && (
              <div className="wb-ribbon-cursors" aria-label="标尺测量">
                <button type="button" className="wb-btn" style={{ height: 24, padding: '0 6px' }} title="添加标尺" onClick={onAddCursor}>
                  <PlusIcon size={11} /> 标尺
                </button>
                {cursorState.cursors.slice(0, 4).map((c) => (
                  <div
                    key={c.id}
                    role="button"
                    tabIndex={0}
                    className={`wb-cursor-chip ${selectedCursorId === c.id ? 'is-selected' : ''}`}
                    onClick={() => onSelectCursor(c.id)}
                  >
                    <span className="wb-cursor-dot" style={{ backgroundColor: c.color }} />
                    <span>{c.name} {formatTime(c.time, viewSpan)}{uLabel}</span>
                    <button
                      type="button"
                      className="wb-cursor-chip-del"
                      aria-label={`删除标尺 ${c.name}`}
                      onClick={(e) => { e.stopPropagation(); onDeleteCursor(c.id); }}
                    >
                      <CloseIcon size={10} />
                    </button>
                  </div>
                ))}
                {cursorState.cursors.length >= 2 && (
                  <select
                    className="wb-select-compact"
                    style={{ height: 24, padding: '0 4px', fontSize: 11 }}
                    aria-label="起始标尺"
                    value={cursorState.cursorPair[0] ?? ''}
                    onChange={(e) => onPairChange(0, e.target.value)}
                  >
                    {cursorState.cursors.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                )}
                {cursorState.cursors.length >= 2 && (
                  <select
                    className="wb-select-compact"
                    style={{ height: 24, padding: '0 4px', fontSize: 11 }}
                    aria-label="结束标尺"
                    value={cursorState.cursorPair[1] ?? ''}
                    onChange={(e) => onPairChange(1, e.target.value)}
                  >
                    {cursorState.cursors.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                )}
                <span className="wb-delta-pill">
                  Δt = {delta === null ? '—' : `${formatTime(delta, viewSpan)} ${uLabel}`}
                  {freq ? ` · ${freq}` : ''}
                </span>
              </div>
            )}
          </>
        ) : (
          /* Bitfield Ribbon */
          <div className="wb-toolbar-group">
            <button type="button" className="wb-btn wb-btn-soft-blue" onClick={() => onAddBitfieldField(false)}>
              <PlusIcon size={13} /> 添加字段
            </button>
            <button type="button" className="wb-btn" onClick={() => onAddBitfieldField(true)}>
              <PlusIcon size={13} /> 保留位
            </button>
            <button type="button" className="wb-btn" disabled={!canSplitBitfield} onClick={onSplitBitfieldField}>
              <SplitIcon size={13} /> 拆分选中字段
            </button>

            <span className="wb-divider" />

            <button type="button" className="wb-btn wb-btn-icon" disabled={!canUndo} title="撤销 (Ctrl+Z)" onClick={onUndo}>
              <UndoIcon size={13} />
            </button>
            <button type="button" className="wb-btn wb-btn-icon" disabled={!canRedo} title="重做 (Ctrl+Y)" onClick={onRedo}>
              <RedoIcon size={13} />
            </button>

            <span className="wb-divider" />

            {[8, 16, 32, 64].map((bw) => (
              <button
                key={bw}
                type="button"
                className={`wb-btn ${bitfieldTotalBits === bw ? 'is-active' : ''}`}
                onClick={() => onBitfieldPresetBits(bw)}
              >
                {bw}-bit
              </button>
            ))}

            <span className="wb-divider" />

            <button type="button" className={`wb-btn ${bitfieldMsbLeft ? 'is-active' : ''}`} onClick={onBitfieldToggleMsb}>
              MSB 在左
            </button>
            <button type="button" className={`wb-btn ${bitfieldShowAttr ? 'is-active' : ''}`} onClick={onBitfieldToggleAttr}>
              属性 / 复位行
            </button>

            <span className="wb-divider" />

            <button type="button" className={`wb-btn wb-btn-icon ${leftOpen ? 'is-active' : ''}`} title="左侧字段面板" onClick={onToggleLeft}>
              <PanelLeftIcon size={13} />
            </button>
            <button type="button" className={`wb-btn wb-btn-icon ${rightOpen ? 'is-active' : ''}`} title="右侧属性面板" onClick={onToggleRight}>
              <PanelRightIcon size={13} />
            </button>
          </div>
        )}
      </div>

      {/* Row 3: Document Tab Strip (Timing Diagrams & Register Bitfields side by side!) */}
      <div className="wb-tabstrip" role="tablist" aria-label="已打开画布标签">
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId;
          const isEditing = editingTabId === tab.id;
          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              tabIndex={0}
              className={`wb-doc-tab ${isActive ? 'is-active' : ''}`}
              title="单击切换，双击重命名"
              onClick={() => {
                if (!isEditing) onSelectTab(tab.id);
              }}
              onDoubleClick={() => {
                setEditingTabId(tab.id);
                setTabTitleDraft(tab.title || '');
              }}
              onKeyDown={(e) => {
                if (isEditing) return;
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectTab(tab.id); }
                if (e.key === 'F2') {
                  e.preventDefault();
                  setEditingTabId(tab.id);
                  setTabTitleDraft(tab.title || '');
                }
              }}
            >
              <span
                className="wb-tab-dot"
                style={{ backgroundColor: tab.kind === 'timing' ? 'var(--accent)' : '#2a8f4c' }}
              />
              {tab.kind === 'timing' ? <WaveLogoIcon size={12} /> : <RegisterIcon size={12} />}
              {isEditing ? (
                <input
                  className="wb-tab-rename-input"
                  aria-label="重命名标签页"
                  value={tabTitleDraft}
                  autoFocus
                  onFocus={(e) => e.currentTarget.select()}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setTabTitleDraft(e.target.value)}
                  onBlur={() => commitTabRename(tab.id)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') commitTabRename(tab.id);
                    if (e.key === 'Escape') setEditingTabId(null);
                  }}
                />
              ) : (
                <span>{tab.title || (tab.kind === 'timing' ? '未命名时序图' : '未命名位域图')}</span>
              )}
              {tabs.length > 1 && !isEditing && (
                <button
                  type="button"
                  className="wb-tab-close"
                  aria-label={`关闭 ${tab.title}`}
                  onClick={(e) => { e.stopPropagation(); onCloseTab(tab.id); }}
                >
                  <CloseIcon size={10} />
                </button>
              )}
            </div>
          );
        })}

        <div className="wb-tab-new-group">
          <button type="button" className="wb-btn" style={{ height: 24, fontSize: 11 }} onClick={() => onNewTab('timing')}>
            <PlusIcon size={11} /> 时序图
          </button>
          <button type="button" className="wb-btn" style={{ height: 24, fontSize: 11 }} onClick={() => onNewTab('bitfield')}>
            <PlusIcon size={11} /> 位域图
          </button>
        </div>
      </div>
    </header>
  );
}
