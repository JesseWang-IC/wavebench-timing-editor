export const BITFIELD_COLORS = [
  { name: '白', value: 'white', fillLight: '#ffffff', fillDark: '#1b202b' },
  { name: '青', value: 'cyan', fillLight: '#dbfcf9', fillDark: '#17383a' },
  { name: '粉', value: 'rose', fillLight: '#fde1e1', fillDark: '#472226' },
  { name: '蓝', value: 'blue', fillLight: '#d8eeff', fillDark: '#1b3552' },
  { name: '绿', value: 'green', fillLight: '#daf7d6', fillDark: '#1b3a26' },
  { name: '黄', value: 'yellow', fillLight: '#fff6c4', fillDark: '#453618' },
  { name: '紫', value: 'purple', fillLight: '#f0dcff', fillDark: '#36234d' },
] as const;

export type BitfieldColorKey = (typeof BITFIELD_COLORS)[number]['value'];

export type BitfieldAnnotationMode = 'callout' | 'table';
export type BitfieldScaleMode = 'proportional' | 'free';
export type BitfieldTopLabelMode = 'bits' | 'length' | 'none';
export type BitfieldTextOrientation = 'auto' | 'horizontal' | 'vertical';

export type BitfieldField = {
  id: string;
  bits: number;
  name: string;
  attr?: string;
  reset?: string;
  note?: string;
  color: BitfieldColorKey;
  reserved?: boolean;
  /** Positive visual width weight set by divider drag or MCP (does not alter bit counts). */
  widthWeight?: number;
  /** Optional concise custom length label for top/table display (e.g. "1b", "N B", "46~1500 B"). */
  lengthLabel?: string;
  /** Draws double S-wave variable-length break ticks (//) on top & bottom box borders. */
  variable?: boolean;
  /** Exact #rrggbb per-field override for box label text color. */
  textColor?: string;
  textBold?: boolean;
  textItalic?: boolean;
  /** Exact #rrggbb per-field override for RO/RW access attribute color. */
  attrColor?: string;
  attrBold?: boolean;
  attrItalic?: boolean;
};

export type BitfieldDocument = {
  title: string;
  totalBits: number;
  lanes: number;
  msbLeft: boolean;
  showAttrRow: boolean;
  annotationMode?: BitfieldAnnotationMode;
  scaleMode?: BitfieldScaleMode;
  topLabelMode?: BitfieldTopLabelMode;
  textOrientation?: BitfieldTextOrientation;
  /** Exact #rrggbb global default font color for box labels. */
  fieldTextColor?: string;
  fieldTextBold?: boolean;
  fieldTextItalic?: boolean;
  /** Exact #rrggbb global default font color for RO/RW access attributes. */
  attrTextColor?: string;
  attrTextBold?: boolean;
  attrTextItalic?: boolean;
  fields: BitfieldField[];
};

export type ComputedBitfieldCell = {
  field: BitfieldField;
  index: number;
  msb: number;
  lsb: number;
  laneIndex: number;
  laneOffsetBits: number;
  laneBits: number;
};

const VALID_HEX = /^#[0-9a-f]{6}$/i;

export function normalizeExactHex(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return VALID_HEX.test(trimmed) ? trimmed.toLowerCase() : undefined;
}

export function getBitfieldFill(color: BitfieldColorKey, theme: 'light' | 'dark'): string {
  const found = BITFIELD_COLORS.find((c) => c.value === color) ?? BITFIELD_COLORS[0];
  return theme === 'dark' ? found.fillDark : found.fillLight;
}

export function normalizeBitfieldColor(value: unknown): BitfieldColorKey {
  if (typeof value === 'string' && BITFIELD_COLORS.some((c) => c.value === value)) {
    return value as BitfieldColorKey;
  }
  return 'white';
}

export function formatBitfieldLengthShort(field: BitfieldField): string {
  const custom = field.lengthLabel?.trim();
  if (custom) return custom;
  if (field.bits >= 8 && field.bits % 8 === 0) return `${field.bits / 8}B`;
  return `${field.bits}b`;
}

export function formatBitfieldLengthLong(field: BitfieldField): string {
  const custom = field.lengthLabel?.trim();
  if (custom) return custom;
  if (field.bits === 1) return '1 bit';
  if (field.bits >= 8 && field.bits % 8 === 0) {
    const bytes = field.bits / 8;
    return bytes === 1 ? '1 Byte' : `${bytes} Bytes`;
  }
  return `${field.bits} bits`;
}

export function hasCustomBitfieldWidths(doc: BitfieldDocument): boolean {
  return doc.fields.some(
    (f) => typeof f.widthWeight === 'number' && Number.isFinite(f.widthWeight) && f.widthWeight > 0,
  );
}

export function resetBitfieldWidths(doc: BitfieldDocument): BitfieldDocument {
  return {
    ...doc,
    fields: doc.fields.map((f) => {
      if (f.widthWeight === undefined) return f;
      const { widthWeight: _removed, ...rest } = f;
      return rest;
    }),
  };
}

export function normalizeBitfieldDocument(value: unknown): BitfieldDocument | null {
  if (!value || typeof value !== 'object') return null;
  const rec = value as Partial<BitfieldDocument>;
  if (!Array.isArray(rec.fields) || rec.fields.length === 0) return null;

  const totalBits =
    typeof rec.totalBits === 'number' && Number.isInteger(rec.totalBits) && rec.totalBits >= 4 && rec.totalBits <= 128
      ? rec.totalBits
      : 32;
  const lanes =
    typeof rec.lanes === 'number' && Number.isInteger(rec.lanes) && rec.lanes >= 1 && rec.lanes <= 4
      ? rec.lanes
      : 1;

  const seen = new Set<string>();
  const fields: BitfieldField[] = rec.fields.flatMap((item, idx) => {
    if (!item || typeof item !== 'object') return [];
    const f = item as Partial<BitfieldField>;
    const bits = typeof f.bits === 'number' && Number.isInteger(f.bits) && f.bits >= 1 && f.bits <= 128 ? f.bits : 1;
    let id = typeof f.id === 'string' && f.id.trim() ? f.id : `bf-${idx}`;
    while (seen.has(id)) id = `${id}-${idx}`;
    seen.add(id);
    const widthWeight =
      typeof f.widthWeight === 'number' && Number.isFinite(f.widthWeight) && f.widthWeight > 0
        ? Number(f.widthWeight.toFixed(4))
        : undefined;
    const lengthLabel = typeof f.lengthLabel === 'string' && f.lengthLabel.trim() ? f.lengthLabel.trim() : undefined;
    const textColor = normalizeExactHex(f.textColor);
    const textBold = typeof f.textBold === 'boolean' ? f.textBold : undefined;
    const textItalic = typeof f.textItalic === 'boolean' ? f.textItalic : undefined;
    const attrColor = normalizeExactHex(f.attrColor);
    const attrBold = typeof f.attrBold === 'boolean' ? f.attrBold : undefined;
    const attrItalic = typeof f.attrItalic === 'boolean' ? f.attrItalic : undefined;
    return [
      {
        id,
        bits,
        name: typeof f.name === 'string' ? f.name : '',
        attr: typeof f.attr === 'string' ? f.attr : '',
        reset: typeof f.reset === 'string' ? f.reset : '',
        note: typeof f.note === 'string' ? f.note : '',
        color: normalizeBitfieldColor(f.color),
        reserved: f.reserved === true ? true : undefined,
        ...(widthWeight !== undefined ? { widthWeight } : {}),
        ...(lengthLabel !== undefined ? { lengthLabel } : {}),
        ...(f.variable === true ? { variable: true } : {}),
        ...(textColor ? { textColor } : {}),
        ...(textBold !== undefined ? { textBold } : {}),
        ...(textItalic !== undefined ? { textItalic } : {}),
        ...(attrColor ? { attrColor } : {}),
        ...(attrBold !== undefined ? { attrBold } : {}),
        ...(attrItalic !== undefined ? { attrItalic } : {}),
      },
    ];
  });

  if (!fields.length) return null;
  const scaleMode: BitfieldScaleMode = rec.scaleMode === 'free' ? 'free' : 'proportional';
  const topLabelMode: BitfieldTopLabelMode =
    rec.topLabelMode === 'bits' || rec.topLabelMode === 'length' || rec.topLabelMode === 'none'
      ? rec.topLabelMode
      : scaleMode === 'free'
        ? 'length'
        : 'bits';
  const textOrientation: BitfieldTextOrientation =
    rec.textOrientation === 'horizontal' || rec.textOrientation === 'vertical'
      ? rec.textOrientation
      : 'auto';
  const fieldTextColor = normalizeExactHex(rec.fieldTextColor);
  const fieldTextBold = rec.fieldTextBold === true ? true : undefined;
  const fieldTextItalic = rec.fieldTextItalic === true ? true : undefined;
  const attrTextColor = normalizeExactHex(rec.attrTextColor);
  const attrTextBold = rec.attrTextBold === true ? true : undefined;
  const attrTextItalic = rec.attrTextItalic === true ? true : undefined;

  return {
    title: typeof rec.title === 'string' && rec.title.trim() ? rec.title.trim() : 'Register Bitfield',
    totalBits,
    lanes,
    msbLeft: rec.msbLeft !== false,
    showAttrRow: rec.showAttrRow !== false,
    annotationMode: rec.annotationMode === 'table' ? 'table' : 'callout',
    scaleMode,
    topLabelMode,
    textOrientation,
    ...(fieldTextColor ? { fieldTextColor } : {}),
    ...(fieldTextBold ? { fieldTextBold } : {}),
    ...(fieldTextItalic ? { fieldTextItalic } : {}),
    ...(attrTextColor ? { attrTextColor } : {}),
    ...(attrTextBold ? { attrTextBold } : {}),
    ...(attrTextItalic ? { attrTextItalic } : {}),
    fields,
  };
}

/**
 * Computes exact [msb:lsb] bit indices for every field in visual order.
 * Fields are stored in visual order (MSB -> LSB when msbLeft is true).
 * In 'free' mode with lanes > 1, fields are distributed evenly across lanes by count.
 */
export function computeBitfieldLayout(doc: BitfieldDocument): {
  cells: ComputedBitfieldCell[];
  usedBits: number;
  overflow: boolean;
  bitsPerLane: number;
} {
  const usedBits = doc.fields.reduce((sum, f) => sum + f.bits, 0);
  const effectiveTotal = Math.max(doc.totalBits, usedBits);
  const lanes = Math.max(1, doc.lanes);
  const bitsPerLane = Math.ceil(effectiveTotal / lanes);
  const isFreeMultiLane = doc.scaleMode === 'free' && lanes > 1;
  const fieldsPerLane = Math.ceil(doc.fields.length / lanes);

  const cells: ComputedBitfieldCell[] = [];
  let cursorFromStart = 0;

  doc.fields.forEach((field, index) => {
    const startOffset = cursorFromStart;
    const endOffset = cursorFromStart + field.bits - 1;
    cursorFromStart += field.bits;

    const msb = doc.msbLeft ? effectiveTotal - 1 - startOffset : endOffset;
    const lsb = doc.msbLeft ? effectiveTotal - 1 - endOffset : startOffset;

    const laneIndex = isFreeMultiLane
      ? Math.min(lanes - 1, Math.floor(index / Math.max(1, fieldsPerLane)))
      : Math.min(lanes - 1, Math.floor(startOffset / bitsPerLane));
    const laneOffsetBits = startOffset - laneIndex * bitsPerLane;
    cells.push({
      field,
      index,
      msb,
      lsb,
      laneIndex,
      laneOffsetBits,
      laneBits: bitsPerLane,
    });
  });

  return {
    cells,
    usedBits,
    overflow: usedBits > doc.totalBits,
    bitsPerLane,
  };
}

export function splitBitfieldField(doc: BitfieldDocument, fieldId: string): BitfieldDocument {
  const idx = doc.fields.findIndex((f) => f.id === fieldId);
  if (idx < 0) return doc;
  const target = doc.fields[idx];
  if (target.bits < 2) return doc;
  const leftBits = Math.floor(target.bits / 2);
  const rightBits = target.bits - leftBits;
  const leftWeight =
    target.widthWeight !== undefined ? Number((target.widthWeight * (leftBits / target.bits)).toFixed(4)) : undefined;
  const rightWeight =
    target.widthWeight !== undefined ? Number((target.widthWeight * (rightBits / target.bits)).toFixed(4)) : undefined;
  const next = [...doc.fields];
  next.splice(
    idx,
    1,
    {
      ...target,
      bits: leftBits,
      ...(leftWeight !== undefined ? { widthWeight: leftWeight } : {}),
    },
    {
      id: `bf-${crypto.randomUUID().slice(0, 8)}`,
      bits: rightBits,
      name: target.reserved ? '' : `${target.name || 'FIELD'}_L`,
      attr: target.attr,
      reset: '',
      note: '',
      color: target.color,
      reserved: target.reserved,
      ...(target.textColor ? { textColor: target.textColor } : {}),
      ...(target.textBold !== undefined ? { textBold: target.textBold } : {}),
      ...(target.textItalic !== undefined ? { textItalic: target.textItalic } : {}),
      ...(target.attrColor ? { attrColor: target.attrColor } : {}),
      ...(target.attrBold !== undefined ? { attrBold: target.attrBold } : {}),
      ...(target.attrItalic !== undefined ? { attrItalic: target.attrItalic } : {}),
      ...(rightWeight !== undefined ? { widthWeight: rightWeight } : {}),
    },
  );
  return { ...doc, fields: next };
}

export function mergeBitfieldWithNeighbor(
  doc: BitfieldDocument,
  fieldId: string,
  direction: 'left' | 'right',
): BitfieldDocument {
  const idx = doc.fields.findIndex((f) => f.id === fieldId);
  const neighborIdx = direction === 'left' ? idx - 1 : idx + 1;
  if (idx < 0 || neighborIdx < 0 || neighborIdx >= doc.fields.length) return doc;
  const current = doc.fields[idx];
  const neighbor = doc.fields[neighborIdx];
  const hasBothWeights =
    typeof current.widthWeight === 'number' && typeof neighbor.widthWeight === 'number';
  const mergedWeight = hasBothWeights
    ? Number((current.widthWeight! + neighbor.widthWeight!).toFixed(4))
    : undefined;
  const { widthWeight: _cw, lengthLabel: _cl, ...currentRest } = current;
  const merged: BitfieldField = {
    ...currentRest,
    bits: current.bits + neighbor.bits,
    ...(mergedWeight !== undefined ? { widthWeight: mergedWeight } : {}),
  };
  const next = [...doc.fields];
  const start = Math.min(idx, neighborIdx);
  next.splice(start, 2, merged);
  return { ...doc, fields: next };
}

export function createRvvLoadBitfieldTemplate(): BitfieldDocument {
  return {
    title: 'RVV Vector Load Instruction (32-bit)',
    totalBits: 32,
    lanes: 1,
    msbLeft: true,
    showAttrRow: false,
    fields: [
      { id: 'bf-nf', bits: 3, name: 'nf', color: 'white', note: 'fields' },
      { id: 'bf-mop', bits: 3, name: 'mop', color: 'white', note: '000 unit\n010 strided' },
      { id: 'bf-vm', bits: 1, name: 'vm', color: 'white', note: 'mask' },
      { id: 'bf-lumop', bits: 5, name: 'lumop', color: 'white', note: '00000 norm\n10000 ff' },
      { id: 'bf-rs1', bits: 5, name: 'rs1', color: 'cyan', note: 'base address' },
      { id: 'bf-width', bits: 3, name: 'width', color: 'white', note: 'EEW' },
      { id: 'bf-vd', bits: 5, name: 'vd', color: 'rose', note: 'destination of load' },
      { id: 'bf-op', bits: 7, name: '0000111', color: 'white', note: 'LOAD-FP opcode' },
    ],
  };
}

export function createPllCsrBitfieldTemplate(): BitfieldDocument {
  return {
    title: 'PLL_CTRL_REG (Offset 0x04 · 32-bit CSR)',
    totalBits: 32,
    lanes: 1,
    msbLeft: true,
    showAttrRow: true,
    fields: [
      { id: 'bf-rsvd', bits: 8, name: 'Reserved', attr: 'RO', reset: '0x00', color: 'white', reserved: true, note: 'Write ignored' },
      { id: 'bf-lock', bits: 1, name: 'LOCK', attr: 'RO', reset: '0', color: 'green', note: 'PLL locked' },
      { id: 'bf-byp', bits: 1, name: 'BYPASS', attr: 'RW', reset: '0', color: 'yellow', note: 'Bypass PLL' },
      { id: 'bf-pdiv', bits: 6, name: 'POSTDIV', attr: 'RW', reset: '0x02', color: 'blue', note: 'Output divider' },
      { id: 'bf-fbdiv', bits: 10, name: 'FBDIV', attr: 'RW', reset: '0x040', color: 'cyan', note: 'Feedback N[9:0]' },
      { id: 'bf-rdiv', bits: 5, name: 'REFDIV', attr: 'RW', reset: '0x01', color: 'purple', note: 'Ref divider M' },
      { id: 'bf-en', bits: 1, name: 'EN', attr: 'RW', reset: '1', color: 'rose', note: 'Enable' },
    ],
  };
}

export function createSpiFrameBitfieldTemplate(): BitfieldDocument {
  return {
    title: 'SPI Control Frame (16-bit)',
    totalBits: 16,
    lanes: 1,
    msbLeft: true,
    showAttrRow: true,
    fields: [
      { id: 'bf-rw', bits: 1, name: 'R/W', attr: 'CMD', reset: '0', color: 'rose', note: '1=Read' },
      { id: 'bf-burst', bits: 1, name: 'INC', attr: 'CMD', reset: '1', color: 'yellow', note: 'Auto inc' },
      { id: 'bf-addr', bits: 6, name: 'ADDR[5:0]', attr: 'ADDR', reset: '0x00', color: 'blue', note: 'Register address' },
      { id: 'bf-data', bits: 8, name: 'DATA[7:0]', attr: 'DATA', reset: '0x00', color: 'green', note: 'Payload byte' },
    ],
  };
}

export function createSpiBurstFrameTemplate(): BitfieldDocument {
  return {
    title: 'SPI Burst Write Frame (Variable Length)',
    totalBits: 48,
    lanes: 1,
    msbLeft: true,
    showAttrRow: true,
    annotationMode: 'table',
    scaleMode: 'free',
    topLabelMode: 'length',
    fields: [
      { id: 'bf-start', bits: 1, name: 'START', attr: 'SYNC', reset: '0', color: 'rose', lengthLabel: '1b', note: 'Frame start bit' },
      { id: 'bf-rw', bits: 1, name: 'R/W', attr: 'CMD', reset: '0', color: 'yellow', lengthLabel: '1b', note: '0=Write / 1=Read' },
      { id: 'bf-addr', bits: 7, name: 'ADDR[6:0]', attr: 'ADDR', reset: '0x00', color: 'blue', lengthLabel: '7b', note: 'Target register start address' },
      { id: 'bf-len', bits: 8, name: 'LEN', attr: 'HDR', reset: 'N', color: 'purple', lengthLabel: '1B', note: 'Payload byte count (0..255)' },
      { id: 'bf-data', bits: 16, name: 'DATA[0] ··· DATA[N-1]', attr: 'PAYLOAD', reset: 'Var', color: 'cyan', lengthLabel: 'N B', variable: true, note: 'Variable burst data bytes' },
      { id: 'bf-crc', bits: 16, name: 'CRC-16', attr: 'CHK', reset: 'CCITT', color: 'green', lengthLabel: '2B', note: 'Checksum over ADDR..DATA' },
      { id: 'bf-stop', bits: 1, name: 'STOP', attr: 'END', reset: '1', color: 'white', lengthLabel: '1b', note: 'Frame stop bit' },
    ],
  };
}

export const BITFIELD_TEMPLATES = [
  { id: 'rvv', name: 'RISC-V RVV 指令位域', subtitle: '32-bit 向量加载指令编码', document: createRvvLoadBitfieldTemplate },
  { id: 'pll-csr', name: 'PLL_CTRL 寄存器 (CSR)', subtitle: '32-bit 控制寄存器，含 Reserved 阴影、RW/RO 与复位值', document: createPllCsrBitfieldTemplate },
  { id: 'spi-frame', name: 'SPI 16-bit 协议帧', subtitle: 'R/W + INC + 6-bit 地址 + 8-bit 定长报文', document: createSpiFrameBitfieldTemplate },
  { id: 'spi-burst', name: 'SPI 变长突发帧（自由帧段）', subtitle: '混合 1b/7b/1B/N B/2B 变长通信协议帧 + 说明表', document: createSpiBurstFrameTemplate },
] as const;
