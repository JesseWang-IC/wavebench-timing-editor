import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildClockEdges,
  clampClockHigh,
  normalizeClockArrows,
  setClockArrow,
} from '../src/model/clock-edges.ts';
import {
  buildDataCellRuns,
  getDataCellColor,
  getDataCellKind,
  getDataCellLabel,
  mergeDataCell,
  normalizeCellColors,
  splitDataCell,
  subscriptSelection,
  updateDataCell,
} from '../src/model/data-cells.ts';
import {
  buildBitSegments,
  deleteBitTransition,
  insertBitTransition,
  moveBitTransition,
  normalizeBitTransitions,
  setBitSegmentLevel,
  toggleBitSegmentLevel,
} from '../src/model/logic-signal.ts';
import {
  buildCausalArcPath,
  formatAnnotationText,
  normalizeAnnotations,
  snapToNearestEdgeOrGrid,
} from '../src/model/annotations.ts';
import {
  addTimingCursor,
  cursorDelta,
  deleteTimingCursor,
  formatFrequency,
  layoutCursorMarkers,
  normalizeCursorState,
} from '../src/model/timing-cursors.ts';
import {
  createHistory,
  pushHistory,
  redoHistory,
  replacePresent,
  undoHistory,
} from '../src/model/history.ts';
import { normalizeDocument } from '../src/model/normalize.ts';
import { createSerdesTemplate, createSpiTemplate } from '../src/model/defaults.ts';
import { buildExportSvg } from '../src/model/export.ts';
import { parseRichText, renderRichSvgSpans } from '../src/model/rich-text.ts';
import {
  computeBitfieldLayout,
  createPllCsrBitfieldTemplate,
  createRvvLoadBitfieldTemplate,
  createSpiBurstFrameTemplate,
  hasCustomBitfieldWidths,
  mergeBitfieldWithNeighbor,
  normalizeBitfieldDocument,
  resetBitfieldWidths,
  splitBitfieldField,
} from '../src/model/bitfield.ts';
import { buildBitfieldRenderPlan } from '../src/model/bitfield-layout.ts';
import { buildBitfieldExportSvg } from '../src/model/bitfield-export.ts';

test('P0 fix: sparse cellColors never corrupts earlier cells into rainbow colors on JSON round-trip', () => {
  const signal = { id: 'd1', name: 'DATA', kind: 'data', color: '#1f77b4', period: 4, high: 2, delay: 0 };
  const edited = updateDataCell(signal, 5, 'PAYLOAD', '#2a8f4c', 'data');
  const roundTripped = normalizeDocument(
    JSON.parse(JSON.stringify({ signals: [edited], duration: 32, snap: 0.5 })),
  );
  assert.ok(roundTripped);
  const restored = roundTripped.signals[0];
  // Cells 0..4 must still inherit row color (#1f77b4), NOT rainbow!
  for (let i = 0; i < 5; i += 1) {
    assert.equal(getDataCellColor(restored, i), '#1f77b4');
  }
  assert.equal(getDataCellColor(restored, 5), '#2a8f4c');
  assert.equal(getDataCellLabel(restored, 5), 'PAYLOAD');

  // Legacy v0.4 sparse array with JSON nulls also migrates cleanly!
  const legacyColors = normalizeCellColors([null, null, '#2f9e44']);
  assert.deepEqual(legacyColors, { 2: '#2a8f4c' });
});

test('P0 fix: Dout is not forcibly injected or locked on arbitrary documents', () => {
  const doc = normalizeDocument({
    signals: [{ id: 'clk', name: 'CLK', kind: 'clock', period: 4, high: 2, delay: 0 }],
    duration: 16,
    snap: 0.5,
  });
  assert.ok(doc);
  assert.equal(doc.signals.length, 1);
  assert.equal(doc.signals[0].id, 'clk');
});

test('P0 fix: clock high >= period never generates zero-width spike transitions', () => {
  assert.ok(clampClockHigh(4, 4) < 4);
  const edges = buildClockEdges({ delay: 0, period: 4, high: 4 }, 12);
  for (let i = 1; i < edges.length; i += 1) {
    assert.ok(edges[i].time > edges[i - 1].time, 'edges must have strictly increasing times');
  }
  assert.deepEqual(setClockArrow({ r0: 'up' }, 'r0', 'erase'), undefined);
  assert.deepEqual(normalizeClockArrows({ r0: 'up', bad: 'up' }), { r0: 'up' });
});

test('P2 data bus: supports X and Z states alongside merge and split', () => {
  const base = { id: 'bus', name: 'MOSI', kind: 'data', color: '#1f77b4', period: 4, high: 2, delay: 0 };
  const s1 = updateDataCell(base, 0, 'IDLE', '#1a202c', 'Z');
  const s2 = updateDataCell(s1, 1, 'HDR', '#2a8f4c', 'data');
  const s3 = updateDataCell(s2, 2, '', '#cc3b3b', 'X');
  assert.equal(getDataCellKind(s3, 0), 'Z');
  assert.equal(getDataCellKind(s3, 1), 'data');
  assert.equal(getDataCellKind(s3, 2), 'X');

  const merged = mergeDataCell(s3, 0, 'right', 4);
  assert.deepEqual(buildDataCellRuns(merged, 4).slice(0, 2), [
    { start: 0, end: 2, merged: true },
    { start: 2, end: 3, merged: false },
  ]);
  assert.equal(getDataCellKind(merged, 0), 'Z');

  const split = splitDataCell(merged, 0);
  assert.equal(getDataCellKind(split, 0), 'Z');
  assert.equal(getDataCellLabel(split, 1), 'HDR');
  assert.equal(getDataCellKind(split, 1), 'data');
  assert.equal(subscriptSelection('t_su0', 2, 5), 't_ₛᵤ₀');
});

test('P2 single-bit control signal: insert, toggle, move, coalesce, and delete transitions', () => {
  const init = normalizeBitTransitions([{ time: 0, level: '0' }], 32);
  const withEdge = insertBitTransition(init, 4, 32);
  assert.deepEqual(withEdge, [
    { time: 0, level: '0' },
    { time: 4, level: '1' },
  ]);

  const pulse = insertBitTransition(withEdge, 12, 32);
  assert.equal(buildBitSegments(pulse, 32).length, 3);

  const withX = setBitSegmentLevel(pulse, 1, 'X', 32);
  assert.equal(withX[1].level, 'X');

  const moved = moveBitTransition(withX, 1, 6, 32);
  assert.equal(moved[1].time, 6);

  // Dragging transition 1 onto transition 2 removes segment 1 and coalesces adjacent 0s!
  const collapsed = moveBitTransition(moved, 1, 12, 32);
  assert.deepEqual(collapsed, [{ time: 0, level: '0' }]);

  const toggled = toggleBitSegmentLevel(collapsed, 0, 32);
  assert.deepEqual(toggled, [{ time: 0, level: '1' }]);

  const deleted = deleteBitTransition(pulse, 1, 32);
  assert.deepEqual(deleted, [{ time: 0, level: '0' }]);
});

test('P2 timing annotations: magnetic edge snapping, formatting, and causal arc geometry', () => {
  const doc = createSerdesTemplate();
  const clk = doc.signals[0]; // period 4, high 2, delay 0 -> edges at 0, 2, 4, 6...
  const snapped = snapToNearestEdgeOrGrid(clk, 4.12, doc.duration, doc.snap, 0.5);
  assert.equal(snapped, 4);

  const normalized = normalizeAnnotations(
    [
      { id: 'a1', kind: 'dimension', fromSignalId: 'en', fromTime: 3, toSignalId: 'clk2', toTime: 4, label: 'tₛᵤ', showDelta: true, color: '#0f62fe' },
      { id: 'bad', kind: 'dimension', fromSignalId: 'missing', fromTime: 0, toSignalId: 'clk2', toTime: 4, label: '', color: '#0f62fe' },
    ],
    doc.signals,
    doc.duration,
  );
  assert.equal(normalized.length, 1);
  assert.equal(formatAnnotationText(normalized[0], 'ns'), 'tₛᵤ = 1 ns');

  const arc = buildCausalArcPath(100, 80, 140, 200, 0);
  assert.match(arc.path, /^M 100 80 Q /);
  assert.ok(Number.isFinite(arc.angleDeg));
});

test('P1 history stack and frequency readout work deterministically', () => {
  let h = createHistory(1);
  h = pushHistory(h, 2);
  h = replacePresent(h, 2.5);
  h = pushHistory(h, 3);
  assert.equal(h.present, 3);
  h = undoHistory(h);
  assert.equal(h.present, 2.5);
  h = undoHistory(h);
  assert.equal(h.present, 1);
  h = redoHistory(h);
  assert.equal(h.present, 2.5);

  const cur = addTimingCursor(normalizeCursorState({ cursorTime: 4, cursorTime2: 12 }, 32), 32, 'c3', 0.5);
  assert.equal(cursorDelta(cur), 8);
  assert.equal(formatFrequency(8, 'ns'), '125 MHz');
  assert.equal(formatFrequency(2, 'UI'), null);
  assert.equal(deleteTimingCursor(cur, 'c3').cursors.length, 2);
  assert.ok(layoutCursorMarkers(cur.cursors, 0, 32, 152, 1000, 'ns').laneCount >= 1);
});

test('P1 standalone SVG export renders valid XML, escapes text, and supports light/dark themes', () => {
  const doc = createSpiTemplate();
  doc.title = 'SPI <Test> & "Timing"';
  const svgLight = buildExportSvg(doc, {
    theme: 'light',
    includeTitle: true,
    includeCursors: true,
    includeGrid: true,
  });
  assert.match(svgLight, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svgLight, /SPI &lt;Test&gt; &amp; &quot;Timing&quot;/);
  assert.match(svgLight, /wb-hatch-x/);
  assert.match(svgLight, /fill="#ffffff"/);

  const svgDark = buildExportSvg(doc, {
    theme: 'dark',
    includeTitle: false,
    includeCursors: false,
    includeGrid: true,
  });
  assert.match(svgDark, /fill="#141820"/);
  assert.doesNotMatch(svgDark, /class="wb-title"/);
});

test('vector SVG subscript parser converts Unicode and timing notation into <tspan> without breaking hex underscores', () => {
  assert.deepEqual(parseRichText('D0₀', false), [
    { text: 'D0' },
    { text: '0', sub: true },
  ]);
  assert.deepEqual(parseRichText('0x4000_0100', false), [{ text: '0x4000_0100' }]);
  assert.deepEqual(parseRichText('t_co', true), [
    { text: 't', italic: true },
    { text: 'co', sub: true },
  ]);
  assert.deepEqual(parseRichText('tₛᵤ = 1 ns', true), [
    { text: 't', italic: true },
    { text: 'su', sub: true },
    { text: ' = 1 ns' },
  ]);
  const svgSpans = renderRichSvgSpans('tₛᵤ = 1 ns', true, 2.4);
  assert.match(svgSpans, /font-style="italic">t<\/tspan>/);
  assert.match(svgSpans, /dy="2.4" font-size="74%">su<\/tspan>/);
  assert.match(svgSpans, /dy="-2.4"> = 1 ns<\/tspan>/);
});

test('TimeBreak gaps normalize, round-trip, and render double-wave masks in SVG export', () => {
  const doc = createSerdesTemplate();
  doc.gaps = [{ id: 'g1', time: 18, label: '100 cyc' }];
  const normalized = normalizeDocument(JSON.parse(JSON.stringify(doc)));
  assert.ok(normalized);
  assert.equal(normalized.gaps?.length, 1);
  assert.equal(normalized.gaps?.[0].time, 18);
  assert.equal(normalized.gaps?.[0].label, '100 cyc');

  const svg = buildExportSvg(normalized, {
    theme: 'light',
    includeTitle: true,
    includeCursors: true,
    includeGrid: true,
  });
  assert.match(svg, /100 cyc/);
  assert.match(svg, /C [0-9.]+ [0-9.]+ [0-9.]+ [0-9.]+/);
});

test('Register Bitfield model computes exact [msb:lsb] indices, splits/merges, and exports crisp SVG', () => {
  const rvv = createRvvLoadBitfieldTemplate();
  const layout = computeBitfieldLayout(rvv);
  assert.equal(layout.usedBits, 32);
  assert.equal(layout.overflow, false);
  // nf[31:29], mop[28:26], vm[25], ..., opcode[6:0]
  assert.equal(layout.cells[0].msb, 31);
  assert.equal(layout.cells[0].lsb, 29);
  assert.equal(layout.cells[2].msb, 25);
  assert.equal(layout.cells[2].lsb, 25);
  assert.equal(layout.cells[layout.cells.length - 1].msb, 6);
  assert.equal(layout.cells[layout.cells.length - 1].lsb, 0);

  const split = splitBitfieldField(rvv, 'bf-rs1');
  assert.equal(split.fields.length, rvv.fields.length + 1);
  assert.equal(computeBitfieldLayout(split).usedBits, 32);

  const merged = mergeBitfieldWithNeighbor(split, 'bf-rs1', 'right');
  assert.equal(merged.fields.length, rvv.fields.length);
  assert.equal(computeBitfieldLayout(merged).usedBits, 32);

  const restored = normalizeBitfieldDocument(JSON.parse(JSON.stringify(rvv)));
  assert.ok(restored);
  assert.equal(restored.annotationMode, 'callout');
  const svg = buildBitfieldExportSvg(restored, { theme: 'light', includeTitle: true });
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg, /base address/);
  assert.match(svg, /destination of load/);
});

function assertNoCalloutCollisions(plan, label) {
  for (const lane of plan.lanes) {
    // Pairwise horizontal non-overlap for callouts on the same tier
    for (let i = 0; i < lane.callouts.length; i += 1) {
      for (let j = i + 1; j < lane.callouts.length; j += 1) {
        const a = lane.callouts[i];
        const b = lane.callouts[j];
        if (a.tier !== b.tier) continue;
        const overlaps = a.interval[1] > b.interval[0] && b.interval[1] > a.interval[0];
        assert.equal(
          overlaps,
          false,
          `${label}: callouts ${a.fieldId} (${JSON.stringify(a.interval)}) and ${b.fieldId} (${JSON.stringify(b.interval)}) overlap on tier ${a.tier}`,
        );
      }
    }
    // No vertical stem passes through any callout text box
    for (const co of lane.callouts) {
      for (const stem of lane.stems) {
        if (stem.fieldId === co.fieldId) continue;
        if (stem.toTier <= co.tier) continue;
        const hitsText = stem.x > co.interval[0] && stem.x < co.interval[1];
        assert.equal(
          hitsText,
          false,
          `${label}: stem of ${stem.fieldId} (x=${stem.x}) slices through ${co.fieldId} (${JSON.stringify(co.interval)}) on tier ${co.tier}`,
        );
      }
    }
  }
}

test('Bitfield layout engine: PLL_CTRL_REG smart vertical labels, staggered callouts, table mode, and 6-bit stress test', () => {
  // Backward compatibility: omitted annotationMode defaults to callout; explicit table preserved
  const pll = createPllCsrBitfieldTemplate();
  const legacyNorm = normalizeBitfieldDocument({ ...pll, annotationMode: undefined });
  assert.ok(legacyNorm);
  assert.equal(legacyNorm.annotationMode, 'callout');

  const tableDoc = normalizeBitfieldDocument({ ...pll, annotationMode: 'table' });
  assert.ok(tableDoc);
  assert.equal(tableDoc.annotationMode, 'table');

  // Callout mode checks on PLL_CTRL_REG
  const calloutPlan = buildBitfieldRenderPlan(legacyNorm, { width: 960, topOffset: 38 });
  const cells = calloutPlan.lanes[0].cells;
  const lockCell = cells.find((c) => c.cell.field.id === 'bf-lock');
  const bypCell = cells.find((c) => c.cell.field.id === 'bf-byp');
  const enCell = cells.find((c) => c.cell.field.id === 'bf-en');
  assert.equal(lockCell?.labelMode, 'vertical');
  assert.equal(bypCell?.labelMode, 'vertical');
  assert.equal(enCell?.labelMode, 'horizontal');
  assert.ok(calloutPlan.lanes[0].boxH >= 58, `expected adaptive vertical boxH >= 58, got ${calloutPlan.lanes[0].boxH}`);
  assertNoCalloutCollisions(calloutPlan, 'PLL_CTRL_REG');

  const calloutSvg = buildBitfieldExportSvg(legacyNorm, { theme: 'light', includeTitle: true });
  assert.match(calloutSvg, /rotate\(-90 /);
  assert.match(calloutSvg, /<polyline points=/);

  // Table mode checks on PLL_CTRL_REG (light & dark)
  const tablePlan = buildBitfieldRenderPlan(tableDoc, { width: 960, topOffset: 38 });
  assert.equal(tablePlan.lanes[0].callouts.length, 0);
  assert.ok(tablePlan.table);
  assert.equal(tablePlan.table.rows.length, 7);
  assert.equal(tablePlan.table.rows[0].rangeText, '[31:24]');
  assert.equal(tablePlan.table.rows[1].rangeText, '[23]');
  assert.equal(tablePlan.table.rows[6].rangeText, '[0]');

  const tableSvgLight = buildBitfieldExportSvg(tableDoc, { theme: 'light', includeTitle: true });
  assert.match(tableSvgLight, /rotate\(-90 /);
  assert.match(tableSvgLight, />Description</);
  assert.match(tableSvgLight, />Access</);
  assert.match(tableSvgLight, /\[31:24\]/);
  const tableSvgDark = buildBitfieldExportSvg(tableDoc, { theme: 'dark', includeTitle: true });
  assert.match(tableSvgDark, /fill="#141820"/);
  assert.match(tableSvgDark, />PLL locked</);

  // Stress test: 6 consecutive 1-bit CSR flags with attr + note
  const stressDoc = {
    title: 'IRQ_STATUS_REG (6-flag stress test)',
    totalBits: 32,
    lanes: 1,
    msbLeft: true,
    showAttrRow: true,
    annotationMode: 'callout',
    fields: [
      { id: 'r1', bits: 12, name: 'Reserved', attr: 'RO', reset: '0x000', color: 'white', reserved: true, note: 'Write ignored' },
      { id: 'f0', bits: 1, name: 'OVF_ERR', attr: 'W1C', reset: '0', color: 'rose', note: 'Overflow' },
      { id: 'f1', bits: 1, name: 'UDF_ERR', attr: 'W1C', reset: '0', color: 'yellow', note: 'Underflow' },
      { id: 'f2', bits: 1, name: 'CRC_BAD', attr: 'W1C', reset: '0', color: 'purple', note: 'CRC error' },
      { id: 'f3', bits: 1, name: 'TIMEOUT', attr: 'W1C', reset: '0', color: 'cyan', note: 'Timeout' },
      { id: 'f4', bits: 1, name: 'DMA_DN', attr: 'W1C', reset: '0', color: 'green', note: 'DMA done' },
      { id: 'f5', bits: 1, name: 'TX_RDY', attr: 'RO', reset: '1', color: 'blue', note: 'TX ready' },
      { id: 'r2', bits: 14, name: 'DATA_CNT', attr: 'RO', reset: '0x00', color: 'white', note: 'Byte count' },
    ],
  };
  const stressPlan = buildBitfieldRenderPlan(stressDoc, { width: 960, topOffset: 38 });
  assertNoCalloutCollisions(stressPlan, '6-flag stress');
});

test('Signal-name column font color supports global default and per-signal override with SVG export', () => {
  const base = createSerdesTemplate();
  const doc = normalizeDocument(
    JSON.parse(
      JSON.stringify({
        ...base,
        signalNameColor: '#111111',
        signals: base.signals.map((s, idx) =>
          idx === 1 ? { ...s, nameColor: '#c92a2a' } : s,
        ),
      }),
    ),
  );
  assert.ok(doc);
  assert.equal(doc.signalNameColor, '#111111');
  assert.equal(doc.signals[0].nameColor, undefined);
  assert.equal(doc.signals[1].nameColor, '#c92a2a');

  const svg = buildExportSvg(doc, {
    theme: 'light',
    includeTitle: true,
    includeCursors: true,
    includeGrid: true,
  });
  assert.match(svg, new RegExp(`class="wb-name" fill="#111111" style="fill:#111111">${doc.signals[0].name}<`));
  assert.match(svg, new RegExp(`class="wb-name" fill="#c92a2a" style="fill:#c92a2a">${doc.signals[1].name}<`));

  // Clearing global and per-signal falls back cleanly to theme default (.wb-name)
  const defaultDoc = normalizeDocument({
    ...doc,
    signalNameColor: undefined,
    signals: doc.signals.map((s) => ({ ...s, nameColor: undefined })),
  });
  assert.ok(defaultDoc);
  assert.equal(defaultDoc.signalNameColor, undefined);
  const defaultSvg = buildExportSvg(defaultDoc, {
    theme: 'light',
    includeTitle: true,
    includeCursors: true,
    includeGrid: true,
  });
  assert.match(defaultSvg, new RegExp(`class="wb-name">${defaultDoc.signals[0].name}<`));
});

test('Bitfield free-frame mode, minimal top labels, divider widthWeight resize, variable breaks, and field text colors', () => {
  // 1. Free-frame SPI burst template with minimal short length tags + // break + table
  const burst = normalizeBitfieldDocument(JSON.parse(JSON.stringify(createSpiBurstFrameTemplate())));
  assert.ok(burst);
  assert.equal(burst.scaleMode, 'free');
  assert.equal(burst.topLabelMode, 'length');
  assert.equal(burst.annotationMode, 'table');

  const burstPlan = buildBitfieldRenderPlan(burst, { width: 960, topOffset: 38 });
  assert.ok(burstPlan.table);
  assert.equal(burstPlan.table.firstColHeader, 'Length');
  assert.equal(burstPlan.table.rows[4].rangeText, 'N B');
  assert.ok(burstPlan.lanes[0].cells[0].w > 50, '1-bit START should stay readable in free mode');
  assert.equal(burstPlan.lanes[0].dividers.length, burst.fields.length - 1);

  const burstSvg = buildBitfieldExportSvg(burst, { theme: 'light', includeTitle: true });
  assert.match(burstSvg, />1b</);
  assert.match(burstSvg, />N B</);
  assert.match(burstSvg, />Length</);
  assert.match(burstSvg, /C [0-9.]+ [0-9.]+/); // variable // S-wave curves
  assert.doesNotMatch(burstSvg, /恢复比例|自由帧段|阶梯折线/); // zero UI chrome leaked into SVG

  // 2. Hidden top labels emit zero top labels
  const hiddenTopSvg = buildBitfieldExportSvg({ ...burst, topLabelMode: 'none' }, { theme: 'light', includeTitle: false });
  assert.doesNotMatch(hiddenTopSvg, /class="bf-short"/);
  assert.doesNotMatch(hiddenTopSvg, /class="bf-short-var"/);

  // 3. Dragged widthWeight widens LOCK & BYPASS to horizontal while keeping pure numeric [23]/[22]
  const pll = createPllCsrBitfieldTemplate();
  const resized = normalizeBitfieldDocument({
    ...pll,
    fieldTextColor: '#111111',
    fields: pll.fields.map((f) =>
      f.id === 'bf-rsvd'
        ? { ...f, widthWeight: 186 }
        : f.id === 'bf-lock'
          ? { ...f, widthWeight: 58, textColor: '#15803d' }
          : f.id === 'bf-byp'
            ? { ...f, widthWeight: 72, textColor: '#c92a2a' }
            : f.id === 'bf-pdiv'
              ? { ...f, widthWeight: 146 }
              : f.id === 'bf-fbdiv'
                ? { ...f, widthWeight: 256 }
                : f.id === 'bf-rdiv'
                  ? { ...f, widthWeight: 144 }
                  : { ...f, widthWeight: 42 },
    ),
  });
  assert.ok(resized);
  assert.equal(hasCustomBitfieldWidths(resized), true);
  assert.equal(resized.fieldTextColor, '#111111');
  const resizedPlan = buildBitfieldRenderPlan(resized, { width: 960, topOffset: 38 });
  assert.equal(resizedPlan.lanes[0].cells[1].labelMode, 'horizontal');
  assert.equal(resizedPlan.lanes[0].cells[2].labelMode, 'horizontal');
  assert.equal(resizedPlan.lanes[0].cells[1].cell.msb, 23);
  assert.equal(resizedPlan.lanes[0].cells[2].cell.msb, 22);

  const resizedSvg = buildBitfieldExportSvg(resized, { theme: 'light', includeTitle: true });
  assert.match(resizedSvg, /fill="#111111".*>Reserved</);
  assert.match(resizedSvg, /fill="#15803d".*>LOCK</);
  assert.match(resizedSvg, /fill="#c92a2a".*>BYPASS</);

  // Reset restores proportional defaults
  const restored = resetBitfieldWidths(resized);
  assert.equal(hasCustomBitfieldWidths(restored), false);
});

test('Top bit-number labels never overlap across dividers even with large bit counts (e.g. LOCK=100 bits)', () => {
  const assertNoTopOverlap = (plan, label) => {
    for (const lane of plan.lanes) {
      const labels = lane.cells.flatMap((c) => c.topBitLabels);
      for (let i = 0; i < labels.length; i += 1) {
        for (let j = i + 1; j < labels.length; j += 1) {
          const a = labels[i];
          const b = labels[j];
          const overlaps = a.interval[1] + 2 > b.interval[0] && b.interval[1] + 2 > a.interval[0];
          assert.equal(
            overlaps,
            false,
            `${label}: top bit labels "${a.text}" (${JSON.stringify(a.interval)}) and "${b.text}" (${JSON.stringify(b.interval)}) overlap`,
          );
        }
      }
    }
  };

  // Jesse's exact screenshot scenario: 6 fields (EN deleted) with LOCK=100 bits, free mode, bits top labels
  const pllLarge = createPllCsrBitfieldTemplate();
  const largeDoc = normalizeBitfieldDocument({
    ...pllLarge,
    scaleMode: 'free',
    topLabelMode: 'bits',
    fields: pllLarge.fields.slice(0, 6).map((f) => (f.id === 'bf-lock' ? { ...f, bits: 100 } : f)),
  });
  assert.ok(largeDoc);
  const largePlan = buildBitfieldRenderPlan(largeDoc, { width: 960, topOffset: 38 });
  assertNoTopOverlap(largePlan, 'PLL LOCK=100 free');

  // Verify exact SVG anchors use start/end edge padding so 122 | 121 never collide
  const largeSvg = buildBitfieldExportSvg(largeDoc, { theme: 'light', includeTitle: true });
  assert.match(largeSvg, /text-anchor="end" class="bf-bit">122</);
  assert.match(largeSvg, /text-anchor="start" class="bf-bit">121</);

  // Also verify standard 32-bit proportional mode and dense 128-bit single-lane register
  assertNoTopOverlap(buildBitfieldRenderPlan(pllLarge, { width: 960, topOffset: 38 }), 'PLL 32-bit proportional');
  const reg128 = normalizeBitfieldDocument({
    title: '128-bit Dense',
    totalBits: 128,
    lanes: 1,
    scaleMode: 'proportional',
    topLabelMode: 'bits',
    fields: [
      { id: 'a', bits: 32, name: 'WORD3', color: 'blue' },
      { id: 'b', bits: 32, name: 'WORD2', color: 'cyan' },
      { id: 'c', bits: 32, name: 'WORD1', color: 'green' },
      { id: 'd', bits: 32, name: 'WORD0', color: 'yellow' },
    ],
  });
  assert.ok(reg128);
  assertNoTopOverlap(buildBitfieldRenderPlan(reg128, { width: 960, topOffset: 38 }), '128-bit proportional');
});

test('Bitfield textOrientation, RO/RW attr colors, and bold/italic font styles across timing & bitfield SVG export', () => {
  const pll = createPllCsrBitfieldTemplate();
  const baseLarge = {
    ...pll,
    fields: pll.fields.slice(0, 6).map((f) =>
      f.id === 'bf-lock'
        ? { ...f, bits: 100, textColor: '#6d28d9', textBold: true, attrColor: '#15803d', attrBold: true, attrItalic: true }
        : f,
    ),
    fieldTextColor: '#111111',
    attrTextColor: '#475569',
    attrTextBold: false,
    annotationMode: 'table',
  };

  // textOrientation: 'horizontal' forces ALL 6 labels horizontal
  const horizDoc = normalizeBitfieldDocument({ ...baseLarge, textOrientation: 'horizontal' });
  assert.ok(horizDoc);
  const horizPlan = buildBitfieldRenderPlan(horizDoc, { width: 960, topOffset: 38 });
  for (const c of horizPlan.lanes[0].cells) {
    assert.equal(c.labelMode, 'horizontal', `expected ${c.cell.field.name} to be horizontal`);
  }
  const horizSvg = buildBitfieldExportSvg(horizDoc, { theme: 'light', includeTitle: true });
  assert.match(horizSvg, /style="fill:#6d28d9;font-weight:700".*>LOCK</);
  assert.match(horizSvg, /style="fill:#15803d;font-weight:700;font-style:italic">RO</);
  assert.match(horizSvg, /style="fill:#475569">RW</);

  // textOrientation: 'vertical' forces ALL 6 labels vertical
  const vertDoc = normalizeBitfieldDocument({ ...baseLarge, textOrientation: 'vertical' });
  assert.ok(vertDoc);
  const vertPlan = buildBitfieldRenderPlan(vertDoc, { width: 960, topOffset: 38 });
  for (const c of vertPlan.lanes[0].cells) {
    assert.equal(c.labelMode, 'vertical', `expected ${c.cell.field.name} to be vertical`);
  }

  // Timing diagram bold/italic signal names
  const serdes = createSerdesTemplate();
  const styledTiming = normalizeDocument(
    JSON.parse(
      JSON.stringify({
        ...serdes,
        signalNameColor: '#111111',
        signalNameBold: true,
        signals: serdes.signals.map((s, idx) =>
          idx === 1 ? { ...s, nameColor: '#c92a2a', nameItalic: true, nameBold: false } : s,
        ),
      }),
    ),
  );
  assert.ok(styledTiming);
  assert.equal(styledTiming.signalNameBold, true);
  assert.equal(styledTiming.signals[1].nameBold, false);
  assert.equal(styledTiming.signals[1].nameItalic, true);
  const timingSvg = buildExportSvg(styledTiming, {
    theme: 'light',
    includeTitle: true,
    includeCursors: true,
    includeGrid: true,
  });
  assert.match(timingSvg, /style="fill:#111111;font-weight:700">CLK_DIV2</);
  assert.match(timingSvg, /style="fill:#c92a2a;font-style:italic">TX_EN</);
});
