import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DATA_CELL_COLORS, buildDataCellRuns, getDataCellLabel, getDataCellColor,
  mergeDataCell, normalizeCellGroups, normalizeCellLabels, splitDataCell,
  subscriptSelection, updateDataCell,
} from '../app/data-cells.ts';

const base = { id: 'data1', name: 'D0', kind: 'data', color: '#2f9e44', period: 8, delay: 1, high: 4 };

test('unnamed cells stay blank regardless of the row name', () => {
  for (const name of ['D0', '重命名后', 'arbitrary <row>']) {
    for (const index of [0, 1, 100, 2001]) assert.equal(getDataCellLabel({ ...base, name }, index), '');
  }
});

test('editing any cell changes neither adjacent labels nor timing or row name', () => {
  const original = { ...base, cellLabels: { 0: 'first', 2: 'third' }, cellColors: ['#d64545'] };
  const updated = updateDataCell(original, 1, '自由名称 D31 / data_1', '#7b42b6');
  assert.equal(getDataCellLabel(updated, 0), 'first');
  assert.equal(getDataCellLabel(updated, 1), '自由名称 D31 / data_1');
  assert.equal(getDataCellLabel(updated, 2), 'third');
  assert.equal(getDataCellLabel({ ...updated, name: 'renamed' }, 1), '自由名称 D31 / data_1');
  for (const key of ['name', 'period', 'delay', 'high']) assert.equal(updated[key], original[key]);
  assert.deepEqual(original.cellLabels, { 0: 'first', 2: 'third' });
  assert.deepEqual(original.cellColors, ['#d64545']);
});

test('explicit empty names survive save/import and never fall back to old names', () => {
  const edited = updateDataCell({ ...base, labels: ['old name'] }, 0, '', '#111111');
  const restored = JSON.parse(JSON.stringify(edited));
  restored.cellLabels = normalizeCellLabels(restored.cellLabels);
  assert.equal(getDataCellLabel(restored, 0), '');
  assert.equal(getDataCellColor(restored, 0), '#111111');
});

test('only legacy built-in Dout names are hidden, without deleting stored text', () => {
  const legacy = { ...base, id: 'dout', locked: true, labels: ['D0₋₁', 'Custom!'] };
  assert.equal(getDataCellLabel(legacy, 0), '');
  assert.equal(getDataCellLabel(legacy, 1), 'Custom!');
  assert.equal(legacy.labels[0], 'D0₋₁');
  assert.equal(getDataCellLabel(updateDataCell(legacy, 0, 'D0₋₁', '#2f9e44'), 0), 'D0₋₁');
  assert.equal(getDataCellLabel({ ...base, labels: ['D0₋₁'] }, 0), 'D0₋₁');
});

test('each of the five font colors can be assigned independently, including to an empty cell', () => {
  let signal = { ...base };
  DATA_CELL_COLORS.forEach((option, index) => { signal = updateDataCell(signal, index, '', option.value); });
  DATA_CELL_COLORS.forEach((option, index) => assert.equal(getDataCellColor(signal, index), option.value));
  assert.equal(getDataCellColor(signal, 8), base.color);
});

test('sparse labels retain their indexes through JSON and invalid keys are rejected', () => {
  const labels = normalizeCellLabels(JSON.parse('{"0":"","17":"中文","01":"bad","2002":"bad","__proto__":"bad"}'));
  assert.deepEqual(labels, { 0: '', 17: '中文' });
  for (const value of [null, undefined, [], 'text']) assert.equal(normalizeCellLabels(value), undefined);
  assert.equal(updateDataCell(base, -1, 'bad', '#111111'), base);
  assert.equal(updateDataCell(base, 2e9, 'bad', '#111111'), base);
});

test('subscripts change only explicitly selected digits, never ordinary typing', () => {
  assert.equal(subscriptSelection('D31', 2, 3), 'D3₁');
  assert.equal(subscriptSelection('name_12', 0, 0), 'name_12');
  assert.equal(subscriptSelection('中文 -12 / OK', 3, 6), '中文 ₋₁₂ / OK');
});

test('old v0.2 data remains unmerged and JSON-compatible', () => {
  const restored = JSON.parse(JSON.stringify({ ...base, cellLabels: { 0: 'head', 1: 'body' } }));
  restored.cellGroups = normalizeCellGroups(restored.cellGroups);
  assert.deepEqual(buildDataCellRuns(restored, 3), [
    { start: 0, end: 1, merged: false },
    { start: 1, end: 2, merged: false },
    { start: 2, end: 3, merged: false },
  ]);
  assert.equal(getDataCellLabel(restored, 1), 'body');
});

test('a cell can merge repeatedly with adjacent cells while retaining the selected presentation', () => {
  const original = {
    ...base,
    cellLabels: { 0: 'invalid-left', 1: 'head', 2: 'body', 3: 'tail' },
    cellColors: ['#111111', '#2f9e44', '#d64545', '#1f92c9'],
  };
  const first = mergeDataCell(original, 1, 'right', 4);
  assert.deepEqual(buildDataCellRuns(first, 4), [
    { start: 0, end: 1, merged: false },
    { start: 1, end: 3, merged: true },
    { start: 3, end: 4, merged: false },
  ]);
  assert.equal(getDataCellLabel(first, 1), 'head');
  assert.equal(getDataCellColor(first, 1), '#2f9e44');
  assert.deepEqual(first.cellLabels, original.cellLabels, 'covered values are kept for a later split');

  const second = mergeDataCell(first, 1, 'left', 4);
  assert.deepEqual(buildDataCellRuns(second, 4), [
    { start: 0, end: 3, merged: true },
    { start: 3, end: 4, merged: false },
  ]);
  assert.equal(getDataCellLabel(second, 0), 'head');
  assert.equal(getDataCellColor(second, 0), '#2f9e44');
});

test('merging left uses the edited right cell name and color', () => {
  const signal = { ...base, cellLabels: { 0: 'left', 1: 'selected' }, cellColors: ['#2f9e44', '#7b42b6'] };
  const merged = mergeDataCell(signal, 1, 'left', 2);
  assert.deepEqual(merged.cellGroups, [{ start: 0, end: 2, label: 'selected', color: '#7b42b6' }]);
});

test('a merged region has one editable label and splitting restores covered cells', () => {
  const original = { ...base, cellLabels: { 0: 'A', 1: 'B', 2: 'C' }, cellColors: ['#2f9e44', '#d64545', '#1f92c9'] };
  const merged = mergeDataCell(original, 0, 'right', 3);
  const renamed = updateDataCell(merged, 0, '无效区', '#111111');
  assert.equal(getDataCellLabel(renamed, 0), '无效区');
  assert.equal(getDataCellLabel(renamed, 1), 'B');
  const split = splitDataCell(renamed, 0);
  assert.equal(split.cellGroups, undefined);
  assert.equal(getDataCellLabel(split, 0), '无效区');
  assert.equal(getDataCellColor(split, 0), '#111111');
  assert.equal(getDataCellLabel(split, 1), 'B');
  assert.equal(getDataCellColor(split, 1), '#d64545');
});

test('merge boundaries are safe and a temporarily clipped group reappears when the range grows', () => {
  assert.equal(mergeDataCell(base, 0, 'left', 4), base);
  assert.equal(mergeDataCell(base, 3, 'right', 4), base);
  const merged = mergeDataCell(mergeDataCell(base, 0, 'right', 4), 0, 'right', 4);
  assert.deepEqual(buildDataCellRuns(merged, 2), [{ start: 0, end: 2, merged: true }]);
  assert.deepEqual(buildDataCellRuns(merged, 4), [
    { start: 0, end: 3, merged: true },
    { start: 3, end: 4, merged: false },
  ]);
});

test('imported merge metadata is sorted, validated and made non-overlapping', () => {
  const groups = normalizeCellGroups([
    { start: 5, end: 7, label: 'tail', color: '#7b42b6' },
    { start: 0, end: 4, label: 'wide', color: '#111111' },
    { start: 1, end: 2, label: 'overlap', color: '#2f9e44' },
    { start: -1, end: 2, label: 'bad', color: '#2f9e44' },
    { start: 9, end: 11, label: 'bad color', color: '#ffffff' },
  ]);
  assert.deepEqual(groups, [
    { start: 0, end: 4, label: 'wide', color: '#111111' },
    { start: 5, end: 7, label: 'tail', color: '#7b42b6' },
  ]);
  assert.deepEqual(normalizeCellGroups(JSON.parse(JSON.stringify(groups))), groups);
});

// A local hook harness exercises the real editor callbacks without touching
// browser state, storage or the user's canvas. State setters do not call Home.
const hookCode = `
  export let slots = []; let index = 0;
  export function reset() { slots = []; index = 0; }
  export function begin() { index = 0; }
  export function useState(initial) {
    const key = index++; if (!(key in slots)) slots[key] = initial;
    return [slots[key], value => { slots[key] = value; }];
  }
  export function useRef(initial) {
    const key = index++; if (!(key in slots)) slots[key] = {current: initial};
    return slots[key];
  }
`;
const hookUrl = `data:text/javascript;base64,${Buffer.from(hookCode).toString('base64')}`;
const hooks = await import(hookUrl);
const editorSource = await readFile(new URL('../app/DataCellEditor.tsx', import.meta.url), 'utf8');
const editorJS = ts.transpileModule(editorSource, {
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext },
}).outputText
  .replace(/from ["']react["']/g, `from ${JSON.stringify(hookUrl)}`)
  .replace(/from ["']react\/jsx-runtime["']/g, `from ${JSON.stringify(import.meta.resolve('react/jsx-runtime'))}`)
  .replace(/from ["']\.\/data-cells["']/g, `from ${JSON.stringify(new URL('../app/data-cells.ts', import.meta.url).href)}`);
const { default: DataCellEditor } = await import(`data:text/javascript;base64,${Buffer.from(editorJS).toString('base64')}`);

function elements(element) {
  if (!element || typeof element !== 'object') return [];
  return [element, ...[element.props?.children].flat(Infinity).flatMap(elements)];
}

function editor(overrides = {}) {
  const saved = [];
  const merged = [];
  const split = [];
  let cancelled = 0;
  hooks.reset();
  const props = {
    x: 150, y: 90, signalName: '数据', segmentIndex: 3, initialValue: '', initialColor: '#2f9e44',
    canMergeLeft: true, canMergeRight: true, canSplit: false,
    onSave: (...args) => saved.push(args),
    onMerge: (...args) => merged.push(args), onSplit: (...args) => split.push(args),
    onCancel: () => { cancelled += 1; }, ...overrides,
  };
  const render = () => { hooks.begin(); return DataCellEditor(props); };
  const input = () => elements(render()).find((el) => el.type === 'input');
  const button = (name) => elements(render()).find((el) => el.type === 'button' && el.props.children === name);
  return { saved, merged, split, render, input, button, cancelled: () => cancelled };
}

function keyEvent(key, composing = false) {
  return { key, nativeEvent: { isComposing: composing, keyCode: composing ? 229 : 0 }, stopPropagation() {}, preventDefault() {} };
}

test('rapid typing stays in the draft and commits exactly once without changing text', () => {
  const view = editor();
  const start = performance.now();
  for (let index = 0; index < 1000; index += 1) view.input().props.onChange({ target: { value: `中文 D31 _-! #${index}` } });
  assert.equal(view.saved.length, 0);
  assert.equal(view.input().props.value, '中文 D31 _-! #999');
  view.button('保存').props.onClick();
  assert.deepEqual(view.saved, [['中文 D31 _-! #999', '#2f9e44']]);
  assert.ok(performance.now() - start < 3000, 'typing is bounded and never rebuilds the canvas');
});

test('IME confirmation is not mistaken for saving or cancelling', () => {
  const view = editor();
  view.input().props.onCompositionStart();
  view.input().props.onChange({ target: { value: '测试名称' } });
  view.input().props.onKeyDown(keyEvent('Enter', true));
  view.button('保存').props.onClick();
  assert.equal(view.saved.length, 0);
  view.input().props.onCompositionEnd();
  view.input().props.onKeyDown(keyEvent('Enter'));
  assert.deepEqual(view.saved, [['测试名称', '#2f9e44']]);
});

test('cancel and Escape never commit draft changes', () => {
  const view = editor({ initialValue: 'original' });
  view.input().props.onChange({ target: { value: 'draft' } });
  view.input().props.onKeyDown(keyEvent('Escape'));
  view.button('取消').props.onClick();
  assert.equal(view.saved.length, 0);
  assert.equal(view.cancelled(), 2);
});

test('clearing an editor saves empty text, while all five colors are still selectable', () => {
  const view = editor({ initialValue: 'original' });
  view.input().props.onChange({ target: { value: '' } });
  const black = elements(view.render()).find((el) => el.props?.['aria-label'] === '黑色');
  black.props.onClick();
  view.button('保存').props.onClick();
  assert.deepEqual(view.saved, [['', '#111111']]);
  DATA_CELL_COLORS.forEach(({ name }) => {
    assert.ok(elements(view.render()).find((el) => el.props?.['aria-label'] === `${name}色`));
  });
});

test('arbitrary text is escaped as text and there is no native prompt or blur-save loop', () => {
  const view = editor({ initialValue: '<script>alert("x")</script> 数据_12' });
  const markup = renderToStaticMarkup(createElement('svg', null, view.render()));
  assert.match(markup, /&lt;script&gt;/);
  assert.doesNotMatch(markup, /<script>/);
  assert.equal(view.input().props.onBlur, undefined);
  assert.doesNotMatch(editorSource, /\bprompt\s*\(|\balert\s*\(|localStorage|setInterval/);
});

test('merge and split buttons preserve the current draft and color without triggering save', () => {
  const mergeView = editor({ initialValue: 'old' });
  mergeView.input().props.onChange({ target: { value: '合并区域' } });
  elements(mergeView.render()).find((el) => el.props?.['aria-label'] === '黑色').props.onClick();
  mergeView.button('向右合并 →').props.onClick();
  assert.deepEqual(mergeView.merged, [['right', '合并区域', '#111111']]);
  assert.equal(mergeView.saved.length, 0);

  const splitView = editor({ initialValue: '无效区', canSplit: true });
  splitView.button('拆分数据格').props.onClick();
  assert.deepEqual(splitView.split, [['无效区', '#2f9e44']]);
  assert.equal(splitView.saved.length, 0);
});

test('merge controls disable unavailable neighbors and split only for a merged region', () => {
  const view = editor({ canMergeLeft: false, canMergeRight: true, canSplit: false });
  assert.equal(view.button('← 向左合并').props.disabled, true);
  assert.equal(view.button('向右合并 →').props.disabled, false);
  assert.equal(view.button('拆分数据格').props.disabled, true);
});
