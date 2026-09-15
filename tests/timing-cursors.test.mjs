import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  normalizeCursorState, serializeCursorState, addTimingCursor, updateTimingCursor,
  deleteTimingCursor, selectCursorPair, cursorDelta, cursorName, cursorTextColor, layoutCursorMarkers,
} from '../app/timing-cursors.ts';

const initial = () => normalizeCursorState({ cursorTime: 3.125, cursorTime2: 17.25 }, 32);

test('old A/B and one-cursor JSON preserve exact times and original colors', () => {
  assert.deepEqual(initial().cursors.map(({ name, time, color }) => ({ name, time, color })), [
    { name: 'A', time: 3.125, color: '#202020' }, { name: 'B', time: 17.25, color: '#1f92c9' },
  ]);
  assert.deepEqual(normalizeCursorState({ cursorTime: 30 }, 32).cursors.map((cursor) => cursor.time), [30, 22]);
  assert.equal(cursorDelta(initial()), 14.125);
});

test('any number can be added, with stable unique IDs and names beyond Z', () => {
  let state = initial();
  for (let index = 0; index < 40; index++) state = addTimingCursor(state, 32, `new-${index}`, 0.25);
  assert.equal(state.cursors.length, 42);
  assert.equal(new Set(state.cursors.map((cursor) => cursor.id)).size, 42);
  assert.equal(new Set(state.cursors.map((cursor) => cursor.name)).size, 42);
  assert.equal(cursorName(26), 'AA');
  assert.equal(cursorName(51), 'AZ');
  assert.equal(cursorName(52), 'BA');
  assert.deepEqual(state.cursors.slice(0, 2), initial().cursors);
  assert.ok(state.cursors.every((cursor) => cursor.time >= 0 && cursor.time <= 32));
});

test('deleting A, B and every cursor is allowed; empty survives save/reload/import', () => {
  let state = initial();
  for (const cursor of state.cursors) state = deleteTimingCursor(state, cursor.id);
  assert.deepEqual(state, { cursors: [], cursorPair: [null, null] });
  const restored = normalizeCursorState(JSON.parse(JSON.stringify(serializeCursorState(state))), 32);
  assert.deepEqual(restored, state);
  assert.equal(cursorDelta(restored), null);
  const added = addTimingCursor(restored, 32, 'new-a', 0.5);
  assert.equal(added.cursors.length, 1);
  assert.equal(added.cursors[0].name, 'A');
  assert.equal(cursorDelta(added), null);
});

test('custom colors and precise times affect only the target cursor and survive JSON', () => {
  const original = initial();
  let state = updateTimingCursor(original, 'cursor-a', { color: '#F9Ab02', time: 5.123456789 }, 32);
  assert.equal(state.cursors[0].color, '#f9ab02');
  assert.equal(state.cursors[0].time, 5.123456789);
  assert.equal(state.cursors[1], original.cursors[1]);
  assert.deepEqual(original, initial());
  state = updateTimingCursor(state, 'cursor-b', { color: '#ffffff' }, 32);
  assert.deepEqual(normalizeCursorState(JSON.parse(JSON.stringify(serializeCursorState(state))), 32), state);
});

test('arbitrary pairs can be selected and deleting a compared cursor repairs the pair', () => {
  let state = addTimingCursor(initial(), 32, 'c', 0.5);
  state = selectCursorPair(state, 0, 'c');
  assert.deepEqual(state.cursorPair, ['c', 'cursor-b']);
  state = selectCursorPair(state, 1, 'cursor-a');
  assert.deepEqual(state.cursorPair, ['c', 'cursor-a']);
  const expected = Math.abs(state.cursors[2].time - state.cursors[0].time);
  assert.equal(cursorDelta(state), expected);
  state = selectCursorPair(state, 0, 'cursor-a');
  assert.deepEqual(state.cursorPair, ['cursor-a', 'c']);
  state = deleteTimingCursor(state, 'cursor-a');
  assert.deepEqual(state.cursorPair, ['cursor-b', 'c']);
  assert.notEqual(cursorDelta(state), null);
  assert.deepEqual(normalizeCursorState(serializeCursorState(state), 32), state);
});

test('changing duration clamps positions without dropping identities, colors or empty state', () => {
  const state = updateTimingCursor(initial(), 'cursor-b', { color: '#123456' }, 32);
  const resized = normalizeCursorState(state, 8);
  assert.deepEqual(resized.cursors.map((cursor) => cursor.time), [3.125, 8]);
  assert.deepEqual(resized.cursorPair, state.cursorPair);
  assert.equal(resized.cursors[1].color, '#123456');
  assert.deepEqual(normalizeCursorState({ cursors: [] }, 8).cursors, []);
});

test('invalid times/colors, duplicate IDs/names and missing comparison IDs are normalized safely', () => {
  const state = normalizeCursorState({ cursors: [
    { id: 'a', name: 'A', time: -1, color: 'url(javascript:bad)' },
    { id: 'a', name: 'A', time: 1e20, color: '#aBcDeF' },
    { id: 'bad', time: Infinity }, { time: NaN }, null,
  ], cursorPair: ['missing', 'missing'] }, 32);
  assert.equal(state.cursors.length, 2);
  assert.deepEqual(state.cursors.map((cursor) => cursor.time), [0, 32]);
  assert.equal(state.cursors[1].color, '#abcdef');
  assert.notEqual(...state.cursorPair);
  assert.notEqual(state.cursors[0].name, state.cursors[1].name);
  assert.deepEqual(updateTimingCursor(initial(), 'cursor-a', { time: NaN, color: 'bad' }, 32), initial());
});

test('snapshot copies are independent and waveform/signal settings are not touched', () => {
  const waveform = { signals: [{ id: 'dout', cellLabels: { 3: 'D3₁' }, cellColors: ['#d64545'], clockArrows: { r0: 'up' } }], duration: 32, snap: 0.25 };
  const snapshot = { ...waveform, ...serializeCursorState(initial()) };
  const json = JSON.stringify(snapshot);
  const state = normalizeCursorState(snapshot, 32);
  state.cursors[0].color = '#ffffff';
  state.cursorPair.reverse();
  assert.equal(JSON.stringify(snapshot), json);
  assert.deepEqual(JSON.parse(json).signals, waveform.signals);
});

test('coincident cursor labels occupy distinct lanes and light/dark labels retain contrast', () => {
  const cursors = Array.from({ length: 6 }, (_, index) => ({ id: `${index}`, name: cursorName(index), time: 16, color: '#000000' }));
  const layout = layoutCursorMarkers(cursors, 32, 150, 1070);
  assert.ok(layout.laneCount >= 3);
  for (let index = 0; index < cursors.length; index++) assert.equal(layout.markers[index].id, cursors[index].id);
  assert.equal(cursorTextColor('#ffffff'), '#111111');
  assert.equal(cursorTextColor('#ffff00'), '#111111');
  assert.equal(cursorTextColor('#000000'), '#ffffff');
  assert.equal(layoutCursorMarkers([], 32, 150, 1070).laneCount, 1);
});

async function loadComponent(filename, hookUrl) {
  const source = await readFile(new URL(`../app/${filename}`, import.meta.url), 'utf8');
  let js = ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext } }).outputText
    .replace(/from ["']react\/jsx-runtime["']/g, `from ${JSON.stringify(import.meta.resolve('react/jsx-runtime'))}`)
    .replace(/from ["']\.\/timing-cursors["']/g, `from ${JSON.stringify(new URL('../app/timing-cursors.ts', import.meta.url).href)}`);
  if (hookUrl) js = js.replace(/from ["']react["']/g, `from ${JSON.stringify(hookUrl)}`);
  return (await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)).default;
}
const Controls = await loadComponent('CursorControls.tsx');
function elements(node) { return node && typeof node === 'object' ? [node, ...[node.props?.children].flat(Infinity).flatMap(elements)] : []; }

test('actual controls add/delete any row, accept arbitrary picker colors and choose comparison pairs', () => {
  const calls = [];
  const tree = Controls({ state: initial(), duration: 32, snap: 0.5,
    onAdd: () => calls.push('add'), onDelete: (id) => calls.push(['delete', id]),
    onColor: (...args) => calls.push(['color', ...args]), onTime: (...args) => calls.push(['time', ...args]),
    onPair: (...args) => calls.push(['pair', ...args]),
  });
  const nodes = elements(tree);
  nodes.find((el) => el.type === 'button' && el.props.children === '＋ 添加 Cursor').props.onClick();
  nodes.find((el) => el.props?.['aria-label'] === '删除 Cursor A').props.onClick();
  nodes.find((el) => el.props?.type === 'color').props.onChange({ target: { value: '#a12b34' } });
  const time = nodes.find((el) => el.props?.['aria-label'] === 'Cursor A 时间（ns）');
  time.props.onChange({ target: { valueAsNumber: 1.125 } });
  time.props.onChange({ target: { valueAsNumber: NaN } });
  nodes.find((el) => el.type === 'select').props.onChange({ target: { value: 'cursor-b' } });
  assert.deepEqual(calls, ['add', ['delete', 'cursor-a'], ['color', 'cursor-a', '#a12b34'], ['time', 'cursor-a', 1.125], ['pair', 0, 'cursor-b']]);
  assert.match(renderToStaticMarkup(tree), /14.125 ns/);
});

test('actual zero-cursor UI retains add and explains why time difference is unavailable', () => {
  const tree = Controls({ state: { cursors: [], cursorPair: [null, null] }, duration: 32, snap: 0.5 });
  const html = renderToStaticMarkup(tree);
  assert.match(html, /当前没有 Cursor/);
  assert.match(html, /至少需要两条/);
  assert.equal(elements(tree).filter((el) => el.props?.type === 'color').length, 0);
  assert.equal(elements(tree).filter((el) => el.type === 'select' && el.props.disabled).length, 2);
});

const hookUrl = `data:text/javascript;base64,${Buffer.from(`
  let index=0; export let slots=[];
  export function reset(){slots=[];index=0} export function begin(){index=0}
  export function useState(value){const key=index++;if(!(key in slots))slots[key]=value;return [slots[key], next=>slots[key]=next]}
  export function useRef(value){const key=index++;if(!(key in slots))slots[key]={current:value};return slots[key]}
`).toString('base64')}`;
const hooks = await import(hookUrl);
const Cursor = await loadComponent('TimingCursor.tsx', hookUrl);
function cursorView() {
  hooks.reset();
  const saved = [];
  let deleted = 0;
  const props = { name: 'C', color: '#ffeedd', value: 8, duration: 32, snap: 0.5, svgHeight: 520, headerHeight: 88, lane: 1, side: 'left', markerWidth: 86,
    toTime: (x) => x, onCommit: (value) => { saved.push(value); props.value = value; }, onDelete: () => deleted++ };
  const render = () => { hooks.begin(); return Cursor(props); };
  const event = (clientX, extra = {}) => ({ clientX, pointerId: 1, preventDefault() {}, stopPropagation() {},
    currentTarget: { focus() {}, setPointerCapture() {}, hasPointerCapture: () => true, releasePointerCapture() {} }, ...extra });
  return { props, saved, deleted: () => deleted, render, event };
}

test('1000 pointer moves update only the local cursor draft, commit once, then track new props', () => {
  const view = cursorView();
  view.render().props.onPointerDown(view.event(8));
  for (let index = 0; index < 1000; index++) view.render().props.onPointerMove(view.event(8 + index / 100));
  assert.equal(view.saved.length, 0);
  view.render().props.onPointerUp(view.event(18));
  assert.deepEqual(view.saved, [18]);
  assert.equal(view.render().props['aria-valuenow'], 18);
  view.props.value = 2.125;
  assert.equal(view.render().props['aria-valuenow'], 2.125);
  const nodes = elements(view.render());
  const line = nodes.find((el) => el.props?.className === 'cursor-line');
  assert.equal(line.props.y2, 500);
  assert.equal(view.render().props.style['--cursor-color'], '#ffeedd');
  assert.equal(view.render().props.style['--cursor-text-color'], '#111111');
});

test('cancel never commits; keyboard moves/deletes only that cursor', () => {
  const view = cursorView();
  view.render().props.onPointerDown(view.event(8));
  view.render().props.onPointerMove(view.event(16));
  view.render().props.onPointerCancel(view.event(16));
  assert.equal(view.render().props['aria-valuenow'], 8);
  assert.equal(view.saved.length, 0);
  view.render().props.onKeyDown(view.event(0, { key: 'ArrowRight' }));
  assert.deepEqual(view.saved, [8.5]);
  view.render().props.onKeyDown(view.event(0, { key: 'Delete' }));
  assert.equal(view.deleted(), 1);
});
