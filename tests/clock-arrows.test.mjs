import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildClockEdges,
  normalizeClockArrows,
  setClockArrow,
} from '../app/clock-edges.ts';

// Exercise the actual JSX component and its handlers without opening or
// changing the user's browser/canvas. No additional test dependencies needed.
const componentSource = await readFile(new URL('../app/ClockEdgeLayer.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(componentSource, {
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext },
}).outputText
  .replace(/from ["']react\/jsx-runtime["']/g, `from ${JSON.stringify(import.meta.resolve('react/jsx-runtime'))}`)
  .replace(/from ["']\.\/clock-edges["']/g, `from ${JSON.stringify(new URL('../app/clock-edges.ts', import.meta.url).href)}`);
const { default: ClockEdgeLayer } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

const timing = { delay: 1, period: 4, high: 2 };
const makeLayer = (overrides = {}) => ClockEdgeLayer({
  signalName: 'CLK',
  edges: buildClockEdges(timing, 10),
  tool: 'move',
  rowTop: 62,
  toX: (time) => 150 + time * 10,
  formatTime: String,
  onChange: () => {},
  ...overrides,
});

function allElements(element) {
  if (!element || typeof element !== 'object') return [];
  return [element, ...[element.props?.children].flat(Infinity).flatMap(allElements)];
}

function event(key) {
  return {
    key, prevented: false, stopped: false,
    preventDefault() { this.prevented = true; },
    stopPropagation() { this.stopped = true; },
  };
}

test('both clock edge polarities have stable cycle keys and exact times', () => {
  assert.deepEqual(buildClockEdges(timing, 10).map(({ key, time, level }) => ({ key, time, level })), [
    { key: 'r0', time: 1, level: 1 }, { key: 'f0', time: 3, level: 0 },
    { key: 'r1', time: 5, level: 1 }, { key: 'f1', time: 7, level: 0 },
    { key: 'r2', time: 9, level: 1 },
  ]);
});

test('arrows follow delay, period and duty-cycle changes by edge identity', () => {
  const arrows = { r1: 'down', f1: 'up' };
  const updated = buildClockEdges({ delay: 2, period: 6, high: 1 }, 20);
  assert.equal(updated.find((edge) => edge.key === 'r1').time, 8);
  assert.equal(updated.find((edge) => edge.key === 'f1').time, 9);
  assert.equal(arrows[updated.find((edge) => edge.time === 8).key], 'down');
  assert.equal(arrows[updated.find((edge) => edge.time === 9).key], 'up');
});

test('each edge can have either direction, be replaced, and be erased independently', () => {
  const original = { r0: 'up', f0: 'down' };
  const updated = setClockArrow(original, 'r0', 'down');
  assert.deepEqual(updated, { r0: 'down', f0: 'down' });
  assert.deepEqual(original, { r0: 'up', f0: 'down' });
  assert.deepEqual(setClockArrow(updated, 'r0', 'erase'), { f0: 'down' });
  assert.equal(setClockArrow({ r0: 'up' }, 'r0', 'erase'), undefined);
});

test('legacy saved clocks with no annotations remain unannotated', () => {
  for (const value of [undefined, null, [], '', {}, { nonsense: 'up' }]) {
    assert.equal(normalizeClockArrows(value), undefined);
  }
});

test('saved JSON round-trips annotations and ignores invalid keys/directions', () => {
  const restored = JSON.parse(JSON.stringify({ ...timing, clockArrows: { r0: 'up', f2: 'down' } }));
  assert.deepEqual(normalizeClockArrows(restored.clockArrows), { r0: 'up', f2: 'down' });
  assert.deepEqual(normalizeClockArrows({ r0: 'down', f3: 'up', r2: 'left', r2000: 'up', r01: 'up', f4: null }), { r0: 'down', f3: 'up' });
  assert.equal(normalizeClockArrows(JSON.parse('{"__proto__":"up"}')), undefined);
});

test('shorter visible range does not delete off-screen annotations', () => {
  const arrows = { r0: 'up', r2: 'down' };
  const cropped = makeLayer({ edges: buildClockEdges(timing, 4), arrows });
  const expanded = makeLayer({ edges: buildClockEdges(timing, 10), arrows });
  assert.equal(allElements(cropped).filter((el) => el.props?.className === 'clock-edge-arrow').length, 1);
  assert.equal(allElements(expanded).filter((el) => el.props?.className === 'clock-edge-arrow').length, 2);
  assert.deepEqual(arrows, { r0: 'up', r2: 'down' });
});

test('clock edge enumeration is bounded and rejects invalid timing', () => {
  assert.equal(buildClockEdges({ delay: 0, period: 0.000001, high: 0.0000005 }, 1e9).length, 4000);
  for (const period of [0, -1, Infinity, NaN]) {
    assert.deepEqual(buildClockEdges({ ...timing, period }, 10), []);
  }
  assert.deepEqual(buildClockEdges(timing, 0), []);
  assert.deepEqual(buildClockEdges({ ...timing, delay: 20 }, 10), []);
});

test('edges at the beginning and end of the time range can be annotated', () => {
  assert.deepEqual(buildClockEdges({ delay: 0, period: 4, high: 2 }, 4).map((edge) => edge.key), ['r0', 'f0', 'r1']);
});

test('normal drag mode has no extra pointer targets', () => {
  assert.equal(makeLayer(), null);
  const layer = makeLayer({ arrows: { r0: 'up' } });
  assert.equal(allElements(layer).filter((el) => el.props?.role === 'button').length, 0);
  const html = renderToStaticMarkup(layer);
  assert.match(html, /class="clock-edge-arrow"/);
  assert.match(html, /data-direction="up"/);
  assert.match(html, /translate\(160 91\) scale\(1.5\)/);
});

test('reordered clock rows retain the same annotations at the new vertical position', () => {
  const arrows = { f1: 'down' };
  const original = renderToStaticMarkup(makeLayer({ arrows, rowTop: 62 }));
  const reordered = renderToStaticMarkup(makeLayer({ arrows, rowTop: 238 }));
  assert.match(original, /translate\(220 91\)/);
  assert.match(reordered, /translate\(220 267\)/);
  assert.match(reordered, /data-edge="f1" data-direction="down"/);
});

test('clicking any edge applies the chosen direction without starting a row drag', () => {
  const calls = [];
  const layer = makeLayer({ tool: 'down', onChange: (...args) => calls.push(args) });
  const targets = allElements(layer).filter((el) => el.props?.role === 'button');
  assert.equal(targets.length, 5);
  const downEvent = event();
  targets[0].props.onPointerDown(downEvent);
  assert.equal(downEvent.stopped, true);
  const clickEvent = event();
  targets[0].props.onClick(clickEvent);
  targets[1].props.onClick(event());
  assert.deepEqual(calls, [['r0', 'down'], ['f0', 'down']]);
  assert.equal(clickEvent.stopped, true);
});

test('keyboard can add and remove arrows, while Escape returns to the parent', () => {
  const calls = [];
  const layer = makeLayer({ tool: 'up', onChange: (...args) => calls.push(args) });
  const target = allElements(layer).find((el) => el.props?.role === 'button');
  for (const key of ['Enter', ' ', 'Delete', 'Backspace']) target.props.onKeyDown(event(key));
  assert.deepEqual(calls, [['r0', 'up'], ['r0', 'up'], ['r0', 'erase'], ['r0', 'erase']]);
  const arrowKey = event('ArrowRight');
  target.props.onKeyDown(arrowKey);
  assert.equal(arrowKey.stopped, true);
  const escape = event('Escape');
  target.props.onKeyDown(escape);
  assert.equal(escape.stopped, false);
});

test('hit areas do not overlap adjacent edges at an asymmetric duty cycle', () => {
  const layer = makeLayer({ tool: 'up', edges: buildClockEdges({ delay: 0, high: 0.1, period: 4 }, 10) });
  const rectangles = allElements(layer).filter((el) => el.type === 'rect').map((el) => el.props);
  rectangles.forEach((rect, index) => {
    assert.ok(rect.width > 0);
    if (index > 0) assert.ok(rectangles[index - 1].x + rectangles[index - 1].width <= rect.x);
  });
});
