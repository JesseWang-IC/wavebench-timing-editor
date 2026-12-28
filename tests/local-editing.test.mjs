import assert from 'node:assert/strict';
import test from 'node:test';
import { buildClockEdges, clockRuns, clockRangeBetween, editClock, normalizeClockLevels, setClockArrow } from '../src/model/clock-edges.ts';
import { getSignalEdgeTimes, visibleAnnotations } from '../src/model/annotations.ts';
import { normalizeDocument } from '../src/model/normalize.ts';
import { buildBitGeometry, buildClockWavePath, buildDataSegments, buildTicks, makeTimeMapper } from '../src/model/geometry.ts';
import { createSerdesTemplate } from '../src/model/defaults.ts';
import { buildExportSvg } from '../src/model/export.ts';
import { moveView, previousView, timeWindow, viewLabel, zoomAt } from '../src/model/time-view.ts';

const clk = { id: 'a', name: 'DCLK', kind: 'clock', period: 4, high: 1, delay: 2, clockArrows: {r1:'up'} };
const edit = (s, ...args) => ({ ...s, clockLevels: editClock(s, 16, ...args) });
const edgeTimes = s => getSignalEdgeTimes(s,16);
const svg = (doc, opts = {}) => buildExportSvg(doc, { theme: 'light', includeGrid: true, includeTitle: false, includeCursors: false, ...opts });

test('CLK: cumulative low and high merges preserve phase and restore arrows', () => {
  assert.deepEqual(edgeTimes(clk), [2,3,6,7,10,11,14,15]);
  const low = edit(clk, 'right', 4);
  assert.deepEqual(low.clockLevels, {r1:0});
  assert.deepEqual(edgeTimes(low), [2,3,10,11,14,15]);
  assert.deepEqual(clockRuns(low,16)[2], {start:3,end:10,modified:true,level:0});
  const wide = edit(low, 'right', 4);
  assert.deepEqual(wide.clockLevels, {r1:0,r2:0});
  assert.deepEqual(edgeTimes(wide), [2,3,14,15]);
  assert.deepEqual(edgeTimes(edit(wide,'split',8)), edgeTimes(clk));
  const high = edit(clk, 'left', 6.5);
  assert.deepEqual(high.clockLevels, {f0:1});
  assert.deepEqual(edgeTimes(high), [2,7,10,11,14,15]);
  assert.deepEqual(edit(clk,'left',0).clockLevels, undefined);
  assert.equal(edit(clk,'right',14.5).clockLevels, undefined);
  assert.deepEqual(edgeTimes(edit(clk,'right',0)), [6,7,10,11,14,15]);
  assert.deepEqual(edgeTimes({...low, period:5}), [2,3,12,13]);
  assert.deepEqual(edit(wide,'reset',0).clockArrows,{r1:'up'});
});

test('CLK batch: snap brush both directions, restore just a sub-range, reject invalid slots', () => {
  assert.deepEqual(clockRangeBetween(clk,16,10.3,3.4), {start:3,end:11});
  assert.deepEqual(clockRangeBetween(clk,16,3,10), {start:3,end:10});
  const low = edit(clk,'low',0,16);
  assert.deepEqual(edgeTimes(low), []);
  const partial = edit(low,'restore',6,10);
  assert.deepEqual(edgeTimes(partial), [6,7]);
  assert.deepEqual(edit(partial,'reset',0).clockLevels,undefined);
  assert.deepEqual(edgeTimes(edit(clk,'high',0,16)), [0]);
  assert.deepEqual(normalizeClockLevels({pre:1,r3:0,r5:1,f4:1,xxx:0,f3:'0',f2000:1}),{pre:1,r3:0,f4:1});
  const swapped = edit(edit(clk,'low',6,7),'high',7,10);
  const inverted = buildClockEdges(swapped,16).find(e => e.time === 7);
  assert.equal(inverted.key,'!f1');
  assert.equal(setClockArrow(undefined,inverted.key,'up')['!f1'],'up');
});

test('Hidden edges disappear from snapping, annotations and SVG, survive JSON round-trip', () => {
  const doc = createSerdesTemplate();
  doc.signals = [edit(clk,'right',4)];
  doc.duration = 16;
  doc.annotations = [6,5.5].map((fromTime,i)=>({id:'note'+i,fromSignalId:'a',toSignalId:'a',
    fromTime,toTime:14,kind:'dimension',label:i ? 'Free' : 'Hidden',showDelta:false,color:'#123456'}));
  const saved = normalizeDocument(JSON.parse(JSON.stringify(doc)));
  assert.deepEqual(saved.signals[0].clockLevels, {r1:0});
  assert.deepEqual(visibleAnnotations(saved.annotations,saved.signals,16).map(a=>a.label), ['Free']);
  assert.doesNotMatch(svg(saved), /Hidden|scale\(1.2\)/);
  saved.signals[0] = edit(saved.signals[0], 'split', 6.2);
  assert.match(svg(saved), /Hidden/);
  assert.match(svg(saved), /scale\(1.2\)/);
});

test('BIT: legacy files retain slopes, new templates use straight edges; X, Z and times are preserved', () => {
  const doc = createSerdesTemplate();
  const bit = doc.signals[1];
  assert.equal(bit.bitEdgeStyle,'vertical');
  bit.transitions = ['0','1','Z','0','X','1'].map((level,i)=>({time:2*i,level}));
  const geom = s => buildBitGeometry(s, 12, 0, t => t*10);
  const straight = geom(bit);
  assert.match(straight.strokePath, /M 20 40 L 20 16/);
  delete bit.bitEdgeStyle;
  const old = normalizeDocument(doc).signals[1];
  assert.equal(old.bitEdgeStyle,'slanted');
  const slope = geom(old);
  assert.match(slope.strokePath, /M 17 40 L 23 16/);
  assert.deepEqual(straight.transitions,slope.transitions);
  assert.deepEqual(straight.xRects,slope.xRects);
  assert.equal(straight.xRects.length,1);
  assert.ok(straight.zPath && slope.zPath);
  const before = svg(doc);
  bit.bitEdgeStyle = 'vertical';
  assert.notEqual(svg(doc),before);
  assert.equal(normalizeDocument(JSON.parse(JSON.stringify(doc))).signals[1].bitEdgeStyle,'vertical');
});

test('Time viewport: reverse drags, tiny ranges, mouse pivot, bounded pan and independent zoom history', () => {
  assert.deepEqual(timeWindow(1000, 9, 5), [5,9]);
  assert.deepEqual(zoomAt(1000,[5,9],6,0.5),[5.5,7.5]);
  assert.deepEqual(zoomAt(1000,[5,9],6,1000),[0,1000]);
  const [a,b] = timeWindow(32,8,8.000001);
  const ticks = buildTicks(a,b);
  assert.equal(new Set(ticks.map(t=>viewLabel(t,b-a))).size, ticks.length);
  const first = {range:[0,1000],previous:[]};
  let view=moveView(first,[5,9],'zoom',0);
  view=moveView(view,[6,10],'pan',10);
  view=moveView(view,[7,9],'wheel',50);
  view=moveView(view,[7.5,8.5],'wheel',60);
  assert.deepEqual(previousView(view).range,[6,10]);
  assert.deepEqual(previousView(previousView(view)),first);
});

test('Deep zoom: recenter clipped BUS labels and keep correct clock/bit polarity', () => {
  const {signals, duration} = createSerdesTemplate();
  const a = 4.345, b = 4.345001;
  const toX = makeTimeMapper(a,b,128,796);
  const [cell] = buildDataSegments(signals[2],duration,0,toX,a,b);
  assert.equal(cell.labelX,526);
  assert.ok(cell.showLabel && cell.label);
  assert.equal(buildClockWavePath(buildClockEdges(signals[0],duration),duration,0,toX,a,b),'M 128 16 H 924');
  const bit = buildBitGeometry(signals[1],duration,0,toX,a,b);
  assert.equal(bit.segments.length,1);
  assert.equal(bit.segments[0].index,1);
  assert.equal(bit.segments[0].level,'1');
  assert.deepEqual(bit.transitions,[]);
});
