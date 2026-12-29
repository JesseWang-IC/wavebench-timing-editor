import { DATA_CELL_COLORS } from './data-cells.ts';
import type { DiagramDocument, Signal } from './types.ts';

export const CLOCK_COLOR = '#181c22';
export const BIT_DEFAULT_COLOR = '#0f62fe';

export const SIGNAL_NAME_COLORS = [
  { name: '经典黑', value: '#111111' },
  { name: '深灰', value: '#475569' },
  { name: '钴蓝', value: '#0041c4' },
  { name: '翠绿', value: '#15803d' },
  { name: '砖红', value: '#c92a2a' },
  { name: '深紫', value: '#6d28d9' },
  { name: '琥珀', value: '#b45309' },
] as const;

export type TemplatePreset = {
  id: string;
  name: string;
  subtitle: string;
  document: () => DiagramDocument;
};

export function createSerdesTemplate(): DiagramDocument {
  const signals: Signal[] = [
    {
      id: 'clk2',
      name: 'CLK_DIV2',
      kind: 'clock',
      period: 4,
      high: 2,
      delay: 0,
      color: CLOCK_COLOR,
      clockArrows: { r1: 'up', r3: 'up' },
    },
    {
      id: 'en',
      name: 'TX_EN',
      kind: 'bit',
      bitEdgeStyle: 'vertical',
      period: 8,
      high: 4,
      delay: 0,
      color: '#0f62fe',
      transitions: [
        { time: 0, level: '0' },
        { time: 3, level: '1' },
        { time: 27, level: '0' },
      ],
    },
    {
      id: 'd02',
      name: 'D02',
      kind: 'data',
      period: 8,
      high: 4,
      delay: 1,
      color: DATA_CELL_COLORS[0].value,
      cellLabels: { 0: '', 1: 'D0₀', 2: 'D2₀', 3: 'D0₁' },
      cellKinds: { 0: 'X' },
    },
    {
      id: 'd13',
      name: 'D13',
      kind: 'data',
      period: 8,
      high: 4,
      delay: 3,
      color: DATA_CELL_COLORS[1].value,
      cellLabels: { 0: '', 1: 'D1₀', 2: 'D3₀', 3: 'D1₁' },
      cellKinds: { 0: 'X' },
    },
    {
      id: 'fclk',
      name: 'FCLK',
      kind: 'clock',
      period: 16,
      high: 8,
      delay: 0,
      color: CLOCK_COLOR,
    },
    {
      id: 'dout',
      name: 'Dout',
      kind: 'data',
      period: 2,
      high: 1,
      delay: 0,
      color: DATA_CELL_COLORS[0].value,
      cellLabels: {
        2: 'D0₀', 3: 'D1₀', 4: 'D2₀', 5: 'D3₀',
        6: 'D0₁', 7: 'D1₁', 8: 'D2₁', 9: 'D3₁',
        10: 'D0₂', 11: 'D1₂', 12: 'D2₂', 13: 'D3₂',
      },
      cellColors: {
        2: DATA_CELL_COLORS[0].value, 3: DATA_CELL_COLORS[1].value,
        4: DATA_CELL_COLORS[2].value, 5: DATA_CELL_COLORS[3].value,
        6: DATA_CELL_COLORS[0].value, 7: DATA_CELL_COLORS[1].value,
        8: DATA_CELL_COLORS[2].value, 9: DATA_CELL_COLORS[3].value,
        10: DATA_CELL_COLORS[0].value, 11: DATA_CELL_COLORS[1].value,
        12: DATA_CELL_COLORS[2].value, 13: DATA_CELL_COLORS[3].value,
      },
      cellGroups: [
        { start: 0, end: 2, label: 'IDLE', color: '#5c6672', cellKind: 'Z' },
        { start: 14, end: 16, label: 'IDLE', color: '#5c6672', cellKind: 'Z' },
      ],
    },
  ];

  return {
    title: 'SerDes 4:1 Mux Timing',
    signals,
    duration: 32,
    snap: 0.5,
    unit: 'ns',
    cursors: [
      { id: 'cursor-a', name: 'A', time: 4, color: '#0f62fe' },
      { id: 'cursor-b', name: 'B', time: 12, color: '#d9480f' },
    ],
    cursorPair: ['cursor-a', 'cursor-b'],
    annotations: [
      {
        id: 'ann-tsu',
        kind: 'dimension',
        fromSignalId: 'en',
        fromTime: 3,
        toSignalId: 'clk2',
        toTime: 4,
        label: 'tₛᵤ',
        showDelta: true,
        color: '#0041c4',
        offset: 48,
      },
      {
        id: 'ann-tco',
        kind: 'causal',
        fromSignalId: 'clk2',
        fromTime: 12,
        toSignalId: 'dout',
        toTime: 12,
        label: 't_co',
        showDelta: false,
        color: '#cc3b3b',
        offset: 18,
      },
    ],
  };
}

export function createSpiTemplate(): DiagramDocument {
  const signals: Signal[] = [
    {
      id: 'cs_n',
      name: 'CS_N',
      kind: 'bit',
      bitEdgeStyle: 'vertical',
      period: 10,
      high: 5,
      delay: 0,
      color: '#cc3b3b',
      transitions: [
        { time: 0, level: '1' },
        { time: 4, level: '0' },
        { time: 44, level: '1' },
      ],
    },
    {
      id: 'sclk',
      name: 'SCLK',
      kind: 'clock',
      period: 4,
      high: 2,
      delay: 6,
      color: CLOCK_COLOR,
      clockArrows: { r0: 'up', r1: 'up', r2: 'up', r3: 'up' },
    },
    {
      id: 'mosi',
      name: 'MOSI',
      kind: 'data',
      period: 4,
      high: 2,
      delay: 4,
      color: '#1f77b4',
      cellLabels: { 1: 'CMD[7]', 2: 'CMD[6]', 3: 'CMD[5]', 4: 'CMD[4]', 5: 'D[3]', 6: 'D[2]', 7: 'D[1]', 8: 'D[0]' },
      cellKinds: { 0: 'Z', 9: 'X', 10: 'Z', 11: 'Z' },
      cellGroups: [{ start: 10, end: 12, label: '', color: '#5c6672', cellKind: 'Z' }],
    },
    {
      id: 'miso',
      name: 'MISO',
      kind: 'data',
      period: 4,
      high: 2,
      delay: 4,
      color: '#2a8f4c',
      cellLabels: { 5: 'R[3]', 6: 'R[2]', 7: 'R[1]', 8: 'R[0]' },
      cellGroups: [
        { start: 0, end: 5, label: 'Hi-Z', color: '#5c6672', cellKind: 'Z' },
        { start: 9, end: 12, label: 'Hi-Z', color: '#5c6672', cellKind: 'Z' },
      ],
    },
  ];

  return {
    title: 'SPI Mode-0 Transaction',
    signals,
    duration: 48,
    snap: 0.5,
    unit: 'ns',
    cursors: [
      { id: 'cursor-a', name: 'A', time: 4, color: '#0f62fe' },
      { id: 'cursor-b', name: 'B', time: 6, color: '#d9480f' },
    ],
    cursorPair: ['cursor-a', 'cursor-b'],
    annotations: [
      {
        id: 'ann-css',
        kind: 'dimension',
        fromSignalId: 'cs_n',
        fromTime: 4,
        toSignalId: 'sclk',
        toTime: 6,
        label: 't_css',
        showDelta: true,
        color: '#0f62fe',
        offset: 0,
      },
      {
        id: 'ann-tvalid',
        kind: 'dimension',
        fromSignalId: 'mosi',
        fromTime: 4,
        toSignalId: 'sclk',
        toTime: 6,
        label: 'tₛᵤ',
        showDelta: true,
        color: '#2a8f4c',
        offset: 0,
      },
    ],
  };
}

export function createAxiTemplate(): DiagramDocument {
  const signals: Signal[] = [
    {
      id: 'aclk',
      name: 'ACLK',
      kind: 'clock',
      period: 4,
      high: 2,
      delay: 0,
      color: CLOCK_COLOR,
      clockArrows: { r2: 'up', r4: 'up', r5: 'up' },
    },
    {
      id: 'aresetn',
      name: 'ARESETn',
      kind: 'bit',
      bitEdgeStyle: 'vertical',
      period: 4,
      high: 2,
      delay: 0,
      color: '#cc3b3b',
      transitions: [
        { time: 0, level: '0' },
        { time: 4, level: '1' },
      ],
    },
    {
      id: 'awvalid',
      name: 'AWVALID',
      kind: 'bit',
      bitEdgeStyle: 'vertical',
      period: 4,
      high: 2,
      delay: 0,
      color: '#0f62fe',
      transitions: [
        { time: 0, level: '0' },
        { time: 8.5, level: '1' },
        { time: 16.5, level: '0' },
      ],
    },
    {
      id: 'awready',
      name: 'AWREADY',
      kind: 'bit',
      bitEdgeStyle: 'vertical',
      period: 4,
      high: 2,
      delay: 0,
      color: '#2a8f4c',
      transitions: [
        { time: 0, level: '0' },
        { time: 12.5, level: '1' },
        { time: 16.5, level: '0' },
      ],
    },
    {
      id: 'awaddr',
      name: 'AWADDR',
      kind: 'data',
      period: 4,
      high: 2,
      delay: 0.5,
      color: '#1f77b4',
      cellGroups: [
        { start: 0, end: 2, label: '', color: '#5c6672', cellKind: 'X' },
        { start: 2, end: 4, label: '0x4000_0100', color: '#1f77b4', cellKind: 'data' },
        { start: 4, end: 8, label: '', color: '#5c6672', cellKind: 'X' },
      ],
    },
    {
      id: 'wdata',
      name: 'WDATA',
      kind: 'data',
      period: 4,
      high: 2,
      delay: 0.5,
      color: '#7442b8',
      cellGroups: [
        { start: 0, end: 3, label: '', color: '#5c6672', cellKind: 'X' },
        { start: 3, end: 5, label: '0xDEAD_BEEF', color: '#7442b8', cellKind: 'data' },
        { start: 5, end: 8, label: '', color: '#5c6672', cellKind: 'X' },
      ],
    },
  ];

  return {
    title: 'AXI4-Lite Write Handshake',
    signals,
    duration: 32,
    snap: 0.5,
    unit: 'ns',
    cursors: [
      { id: 'cursor-a', name: 'A', time: 16, color: '#0f62fe' },
      { id: 'cursor-b', name: 'B', time: 20, color: '#d9480f' },
    ],
    cursorPair: ['cursor-a', 'cursor-b'],
    annotations: [
      {
        id: 'ann-hs',
        kind: 'causal',
        fromSignalId: 'aclk',
        fromTime: 16,
        toSignalId: 'awaddr',
        toTime: 16.5,
        label: 'Handshake',
        showDelta: false,
        color: '#0f62fe',
        offset: 0,
      },
      {
        id: 'ann-wait',
        kind: 'dimension',
        fromSignalId: 'awvalid',
        fromTime: 8.5,
        toSignalId: 'awready',
        toTime: 16.5,
        label: 't_wait',
        showDelta: true,
        color: '#c96a12',
        offset: 0,
      },
    ],
  };
}

export function createBlankTemplate(): DiagramDocument {
  return {
    title: 'Untitled Timing Diagram',
    signals: [
      { id: 'clk', name: 'CLK', kind: 'clock', period: 4, high: 2, delay: 0, color: CLOCK_COLOR },
      {
        id: 'en',
        name: 'EN',
        kind: 'bit',
        bitEdgeStyle: 'vertical',
        period: 4,
        high: 2,
        delay: 0,
        color: BIT_DEFAULT_COLOR,
        transitions: [
          { time: 0, level: '0' },
          { time: 4, level: '1' },
          { time: 20, level: '0' },
        ],
      },
      {
        id: 'data',
        name: 'DATA',
        kind: 'data',
        period: 4,
        high: 2,
        delay: 0,
        color: DATA_CELL_COLORS[0].value,
        cellLabels: { 1: 'D0', 2: 'D1', 3: 'D2', 4: 'D3' },
        cellKinds: { 0: 'X' },
      },
    ],
    duration: 32,
    snap: 0.5,
    unit: 'ns',
    cursors: [
      { id: 'cursor-a', name: 'A', time: 4, color: '#0f62fe' },
      { id: 'cursor-b', name: 'B', time: 12, color: '#d9480f' },
    ],
    cursorPair: ['cursor-a', 'cursor-b'],
    annotations: [],
  };
}

export const TEMPLATE_PRESETS: readonly TemplatePreset[] = [
  { id: 'serdes', name: 'SerDes 4:1 Mux', subtitle: '多相时钟 + 使能 + 数据总线 + 时序标注', document: createSerdesTemplate },
  { id: 'spi', name: 'SPI Mode-0', subtitle: '片选控制 + 串行时钟 + 高阻态 Hi-Z 总线', document: createSpiTemplate },
  { id: 'axi', name: 'AXI4-Lite Write', subtitle: '复位 + VALID/READY 握手 + 因果箭头', document: createAxiTemplate },
  { id: 'blank', name: '空白模板', subtitle: '基础 CLK / EN / DATA 起步画布', document: createBlankTemplate },
];
