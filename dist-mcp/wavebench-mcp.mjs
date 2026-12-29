#!/usr/bin/env node

// mcp/server.mjs
import { readFile as readFile2 } from "node:fs/promises";
import { dirname as dirname2, resolve as resolve2 } from "node:path";
import { fileURLToPath } from "node:url";

// mcp/adapter.ts
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

// src/model/clock-edges.ts
function isSlotKey(key) {
  return /^[rf](0|[1-9]\d{0,5})$/.test(key) ? Number(key.slice(1)) < 1e6 : !1;
}
function isClockEdgeKey(key) {
  return key === "pre" || isSlotKey(key.startsWith("!") ? key.slice(1) : key);
}
function normalizeClockLevels(value) {
  if (!value || typeof value != "object" || Array.isArray(value)) return;
  let levels = {};
  for (let [key, level] of Object.entries(value))
    (key === "pre" || isSlotKey(key)) && (level === 0 || level === 1) && level !== (key.startsWith("r") ? 1 : 0) && (levels[key] = level);
  return Object.keys(levels).length ? levels : void 0;
}
function normalizeClockArrows(value) {
  if (!value || typeof value != "object" || Array.isArray(value)) return;
  let entries = Object.entries(value).filter(
    (entry) => isClockEdgeKey(entry[0]) && (entry[1] === "up" || entry[1] === "down")
  );
  return entries.length ? Object.fromEntries(entries) : void 0;
}
function clampClockHigh(high, period) {
  if (!Number.isFinite(period) || period <= 0) return 1;
  let minHigh = Math.min(period * 0.05, 1e-4), maxHigh = period * 0.9999, safeHigh = Number.isFinite(high) && high > 0 ? high : period / 2;
  return Math.min(maxHigh, Math.max(minHigh, safeHigh));
}
function isValidClock(signal, duration) {
  return [signal.delay, signal.period, signal.high, duration].every(Number.isFinite) && signal.period > 0 && signal.high > 0 && signal.delay >= 0 && duration > 0;
}
function cycleBoundsForWindow(signal, duration, windowStart, windowEnd, maxCycles = 1e6) {
  let effectiveHigh = Math.min(signal.high, signal.period * 0.999999), maxByDuration = Math.floor((duration + 1e-9 - signal.delay) / signal.period);
  if (maxByDuration < 0) return { startCycle: 0, endCycle: -1, effectiveHigh };
  let startCycle = Math.max(0, Math.floor((windowStart - signal.delay) / signal.period) - 1), endCycle = Math.min(999999, maxByDuration, Math.ceil((windowEnd - signal.delay) / signal.period) + 1);
  return endCycle - startCycle + 1 > maxCycles && (endCycle = startCycle + maxCycles - 1), { startCycle, endCycle, effectiveHigh };
}
function periodicEdgesWindow(signal, duration, windowStart, windowEnd, maxCycles = 1e6) {
  if (!isValidClock(signal, duration))
    return { transitions: [], startCycle: 0, effectiveHigh: 0 };
  let { startCycle, endCycle, effectiveHigh } = cycleBoundsForWindow(
    signal,
    duration,
    windowStart,
    windowEnd,
    maxCycles
  ), transitions = [], hasFall = effectiveHigh < signal.period - 1e-9;
  for (let cycle = startCycle; cycle <= endCycle; cycle += 1) {
    let rise = signal.delay + cycle * signal.period;
    if (rise > duration + 1e-9) break;
    let rTime = Math.min(duration, Number(rise.toFixed(9)));
    if (transitions.push({ key: `r${cycle}`, cycle, time: rTime, level: 1 }), hasFall) {
      let fall = rise + effectiveHigh;
      if (fall <= duration + 1e-9) {
        let fTime = Math.min(duration, Number(fall.toFixed(9)));
        fTime > rTime + 1e-9 && transitions.push({ key: `f${cycle}`, cycle, time: fTime, level: 0 });
      }
    }
  }
  return { transitions, startCycle, effectiveHigh };
}
function buildClockEdges(signal, duration, windowStart = 0, windowEnd = duration) {
  let { transitions, startCycle, effectiveHigh } = periodicEdgesWindow(
    signal,
    duration,
    windowStart,
    windowEnd,
    8e3
  ), overrides = signal.clockLevels, hasFall = effectiveHigh < signal.period - 1e-9, entryLevel = 0;
  if (startCycle > 0) {
    let prevKey = hasFall ? `f${startCycle - 1}` : `r${startCycle - 1}`, prevDefault = hasFall ? 0 : 1;
    entryLevel = overrides?.[prevKey] ?? prevDefault;
  }
  if (overrides) {
    startCycle === 0 && signal.delay > 0 && overrides.pre === 1 && duration > 0 && transitions.unshift({ key: "pre", time: 0, cycle: -1, level: 1 });
    for (let edge of transitions) {
      let override = overrides[edge.key];
      override !== void 0 && override !== edge.level && (edge.level = override, edge.key = "!" + edge.key);
    }
  }
  let result = [], level = entryLevel;
  if (startCycle > 0 && entryLevel === 1) {
    let prevTime = Math.max(
      0,
      Number((signal.delay + (startCycle - 1) * signal.period + (hasFall ? effectiveHigh : 0)).toFixed(9))
    );
    result.push({ key: "seed", cycle: startCycle - 1, time: prevTime, level: 1 });
  }
  for (let edge of transitions)
    edge.level !== level && (level = edge.level, result.push(edge));
  return result;
}
function isSuppressedClockEdge(signal, duration, time) {
  if (!signal.clockLevels || !isValidClock(signal, duration)) return !1;
  let lo = Math.max(0, time - signal.period * 1.5), hi = Math.min(duration, time + signal.period * 1.5);
  return buildClockEdges({ ...signal, clockLevels: void 0 }, duration, lo, hi).some((e) => e.key !== "seed" && Math.abs(e.time - time) <= 1e-9) ? !buildClockEdges(signal, duration, lo, hi).some((e) => e.key !== "seed" && Math.abs(e.time - time) <= 1e-9) : !1;
}
function clockSlotsInRange(signal, duration, rangeStart, rangeEnd) {
  if (!isValidClock(signal, duration)) return [];
  let { transitions, startCycle } = periodicEdgesWindow(signal, duration, rangeStart, rangeEnd, 1e6), edges = transitions.slice();
  startCycle === 0 && signal.delay > 0 && edges.unshift({ key: "pre", time: 0, cycle: -1, level: 0 });
  let lastEdge = edges[edges.length - 1], nextCycleRise = lastEdge ? Math.min(duration, Number((signal.delay + (lastEdge.cycle + 1) * signal.period).toFixed(9))) : duration, slots = [];
  for (let i = 0; i < edges.length; i += 1) {
    let edge = edges[i], end = edges[i + 1]?.time ?? Math.min(duration, Math.max(edge.time, nextCycleRise));
    end <= edge.time || slots.push({
      key: edge.key,
      start: edge.time,
      end,
      original: edge.level,
      level: signal.clockLevels?.[edge.key] ?? edge.level
    });
  }
  return slots;
}
function runsFromSlots(slots) {
  let runs = [];
  for (let slot of slots) {
    let prev = runs[runs.length - 1];
    prev && prev.level === slot.level ? (prev.end = slot.end, prev.modified ||= slot.original !== slot.level) : runs.push({ start: slot.start, end: slot.end, level: slot.level, modified: slot.original !== slot.level });
  }
  return runs;
}
function clockRuns(signal, duration, focusTime) {
  if (!isValidClock(signal, duration)) return [];
  if (focusTime === void 0)
    return runsFromSlots(clockSlotsInRange(signal, duration, 0, duration));
  let pad = signal.period * 4;
  for (; ; ) {
    let lo = Math.max(0, focusTime - pad), hi = Math.min(duration, focusTime + pad), runs = runsFromSlots(clockSlotsInRange(signal, duration, lo, hi)), idx = runs.findIndex((r) => r.start <= focusTime && focusTime < r.end), needLeft = lo > 0 && idx < 3, needRight = hi < duration && (idx < 0 || idx + 3 >= runs.length);
    if (!needLeft && !needRight || lo === 0 && hi === duration)
      return runs;
    pad *= 2;
  }
}
function editClock(signal, duration, edit, at, until = at) {
  if (edit === "reset") return;
  let start = Math.min(at, until), end = Math.max(at, until), value = edit === "high" ? 1 : edit === "low" ? 0 : void 0;
  if (edit === "left" || edit === "right" || edit === "split") {
    let runs = clockRuns(signal, duration, at), index = runs.findIndex((run2) => run2.start <= at && at < run2.end), run = runs[index];
    if (!run) return signal.clockLevels;
    let other = runs[index + (edit === "left" ? -2 : edit === "right" ? 2 : 0)];
    if (!other) return signal.clockLevels;
    start = Math.min(run.start, other.start), end = Math.max(run.end, other.end), edit !== "split" && (value = run.level);
  }
  let next = { ...signal.clockLevels };
  for (let slot of clockSlotsInRange(signal, duration, start, end))
    slot.end <= start + 1e-9 || slot.start >= end - 1e-9 || (value === void 0 || value === slot.original ? delete next[slot.key] : next[slot.key] = value);
  return normalizeClockLevels(next);
}
function buildClockArrowPath(direction) {
  return direction === "up" ? "M -3.2 11.5 L 0 2.5 L 3.2 11.5 C 1 10.4 -1 10.4 -3.2 11.5 Z" : "M -3.2 8.5 L 0 17.5 L 3.2 8.5 C 1 9.6 -1 9.6 -3.2 8.5 Z";
}

// src/model/data-cells.ts
var DATA_CELL_COLORS = [
  { name: "\u84DD", value: "#1f77b4", fillLight: "#d4ecff", fillDark: "#1b3552" },
  { name: "\u7EFF", value: "#2a8f4c", fillLight: "#d5f7d0", fillDark: "#1a3a26" },
  { name: "\u7EA2", value: "#cc3b3b", fillLight: "#fad8d7", fillDark: "#472124" },
  { name: "\u7D2B", value: "#7442b8", fillLight: "#efd8fc", fillDark: "#36234d" },
  { name: "\u9EC4", value: "#c96a12", fillLight: "#fff3ba", fillDark: "#453618" },
  { name: "\u767D", value: "#1a202c", fillLight: "#ffffff", fillDark: "#1c222d" }
];
function getDataCellFill(color, theme) {
  let lower = color.toLowerCase(), preset = DATA_CELL_COLORS.find((opt) => opt.value === lower);
  return preset ? theme === "dark" ? preset.fillDark : preset.fillLight : theme === "dark" ? "#1c222d" : "#ffffff";
}
var LEGACY_PALETTE = {
  "#2f9e44": "#2a8f4c",
  "#d64545": "#cc3b3b",
  "#1f92c9": "#1f77b4",
  "#7b42b6": "#7442b8",
  "#111111": "#1a202c"
}, VALID_HEX = /^#[0-9a-f]{6}$/i, LEGACY_DOUT_LABELS = [
  "D0\u208B\u2081",
  "D1\u208B\u2081",
  "D2\u208B\u2081",
  "D3\u208B\u2081",
  "D0\u2080",
  "D1\u2080",
  "D2\u2080",
  "D3\u2080",
  "D0\u2081",
  "D1\u2081",
  "D2\u2081",
  "D3\u2081",
  "D0\u2082",
  "D1\u2082",
  "D2\u2082",
  "D3\u2082"
];
function isCellIndex(key) {
  return /^(0|[1-9]\d{0,3})$/.test(key) && Number(key) < 2002;
}
function normalizeHexColor(color) {
  if (typeof color != "string") return null;
  let lower = color.toLowerCase();
  return LEGACY_PALETTE[lower] ? LEGACY_PALETTE[lower] : VALID_HEX.test(lower) ? lower : null;
}
function isDataCellKind(value) {
  return value === "data" || value === "X" || value === "Z";
}
function normalizeCellColors(value) {
  if (!value) return;
  let entries = [];
  if (Array.isArray(value))
    value.forEach((item, index) => {
      if (index >= 2002) return;
      let hex = normalizeHexColor(item);
      hex && entries.push([String(index), hex]);
    });
  else if (typeof value == "object")
    for (let [key, item] of Object.entries(value)) {
      if (!isCellIndex(key)) continue;
      let hex = normalizeHexColor(item);
      hex && entries.push([key, hex]);
    }
  return entries.length ? Object.fromEntries(entries) : void 0;
}
function normalizeCellLabels(value) {
  if (!value || typeof value != "object" || Array.isArray(value)) return;
  let entries = Object.entries(value).filter(
    (entry) => isCellIndex(entry[0]) && typeof entry[1] == "string"
  );
  return entries.length ? Object.fromEntries(entries) : void 0;
}
function normalizeCellKinds(value) {
  if (!value || typeof value != "object" || Array.isArray(value)) return;
  let entries = Object.entries(value).filter(
    (entry) => isCellIndex(entry[0]) && isDataCellKind(entry[1])
  );
  return entries.length ? Object.fromEntries(entries) : void 0;
}
function normalizeCellGroups(value) {
  if (!Array.isArray(value)) return;
  let candidates = [];
  for (let item of value) {
    if (!item || typeof item != "object") continue;
    let group = item, color = normalizeHexColor(group.color);
    !Number.isInteger(group.start) || !Number.isInteger(group.end) || group.start < 0 || group.end > 2002 || group.end - group.start < 2 || typeof group.label != "string" || !color || candidates.push({
      start: group.start,
      end: group.end,
      label: group.label,
      color,
      cellKind: isDataCellKind(group.cellKind) ? group.cellKind : "data"
    });
  }
  candidates.sort((a, b) => a.start - b.start || a.end - b.end);
  let groups = candidates.reduce((accepted, group) => ((!accepted.length || group.start >= accepted[accepted.length - 1].end) && accepted.push(group), accepted), []);
  return groups.length ? groups : void 0;
}
function getCellGroup(signal, index) {
  return signal.cellGroups?.find((group) => group.start === index);
}
function buildDataCellRuns(signal, count) {
  let groups = normalizeCellGroups(signal.cellGroups) ?? [], result = [];
  for (let index = 0; index < count; ) {
    let group = groups.find((candidate) => candidate.start === index);
    if (group) {
      let end = Math.min(count, group.end);
      result.push({ start: index, end, merged: group.end - group.start > 1 }), index = end;
    } else
      result.push({ start: index, end: index + 1, merged: !1 }), index += 1;
  }
  return result;
}
function getDataCellLabel(signal, index) {
  let group = getCellGroup(signal, index);
  if (group) return group.label;
  if (signal.cellLabels && Object.hasOwn(signal.cellLabels, index)) return signal.cellLabels[index];
  let legacy = signal.labels?.[index] ?? "";
  return signal.id === "dout" && legacy === LEGACY_DOUT_LABELS[index] ? "" : legacy;
}
function getDataCellColor(signal, index) {
  let group = getCellGroup(signal, index);
  if (group) return group.color;
  if (Array.isArray(signal.cellColors)) {
    let legacy = normalizeHexColor(signal.cellColors[index]);
    if (legacy) return legacy;
  } else if (signal.cellColors && Object.hasOwn(signal.cellColors, index)) {
    let hex = normalizeHexColor(signal.cellColors[index]);
    if (hex) return hex;
  }
  return signal.color;
}
function getDataCellKind(signal, index) {
  let group = getCellGroup(signal, index);
  return group ? group.cellKind ?? "data" : signal.cellKinds?.[index] ?? "data";
}
function buildDataBoundaries(signal, duration) {
  let boundaries = [0];
  signal.delay > 0 && signal.delay < duration && boundaries.push(signal.delay);
  let count = 0;
  for (let boundary = signal.delay > 0 ? signal.delay + signal.period : signal.period; boundary < duration - 1e-9 && count < 2e3; boundary += signal.period, count += 1)
    boundaries.push(Number(boundary.toFixed(9)));
  return boundaries.push(duration), boundaries;
}

// src/model/logic-signal.ts
function isBitLevel(value) {
  return value === "0" || value === "1" || value === "X" || value === "Z";
}
function normalizeBitTransitions(value, duration) {
  let maxTime = Number.isFinite(duration) && duration > 0 ? duration : 32;
  if (!Array.isArray(value) || value.length === 0)
    return [{ time: 0, level: "0" }];
  let valid = [];
  for (let item of value) {
    if (!item || typeof item != "object") continue;
    let candidate = item;
    if (typeof candidate.time != "number" || !Number.isFinite(candidate.time) || !isBitLevel(candidate.level)) continue;
    let clamped = Number(Math.min(maxTime, Math.max(0, candidate.time)).toFixed(9));
    valid.push({ time: clamped, level: candidate.level });
  }
  if (!valid.length) return [{ time: 0, level: "0" }];
  valid.sort((a, b) => a.time - b.time);
  let dedupByTime = [];
  for (let entry of valid)
    dedupByTime.length && Math.abs(dedupByTime[dedupByTime.length - 1].time - entry.time) < 1e-9 ? dedupByTime[dedupByTime.length - 1] = entry : dedupByTime.push(entry);
  dedupByTime[0].time > 0 ? dedupByTime.unshift({ time: 0, level: "0" }) : dedupByTime[0].time = 0;
  let coalesced = [dedupByTime[0]];
  for (let i = 1; i < dedupByTime.length; i += 1) {
    let prev = coalesced[coalesced.length - 1], curr = dedupByTime[i];
    curr.time >= maxTime - 1e-9 || curr.level !== prev.level && coalesced.push(curr);
  }
  return coalesced;
}
function buildBitSegments(transitions, duration) {
  let safe = normalizeBitTransitions(transitions, duration), result = [];
  for (let i = 0; i < safe.length; i += 1) {
    let start = safe[i].time, end = i + 1 < safe.length ? safe[i + 1].time : duration;
    end <= start + 1e-9 || result.push({ index: i, start, end, level: safe[i].level });
  }
  return result;
}

// src/model/types.ts
var TIME_UNITS = [
  { value: "ps", label: "ps", secondsPerUnit: 1e-12 },
  { value: "ns", label: "ns", secondsPerUnit: 1e-9 },
  { value: "us", label: "\u03BCs", secondsPerUnit: 1e-6 },
  { value: "ms", label: "ms", secondsPerUnit: 1e-3 },
  { value: "UI", label: "UI", secondsPerUnit: null },
  { value: "cyc", label: "cyc", secondsPerUnit: null }
];
function unitLabel(unit) {
  return TIME_UNITS.find((u) => u.value === unit)?.label ?? unit;
}

// src/model/timing-cursors.ts
var COLORS = ["#0f62fe", "#d9480f", "#2a8f4c", "#7442b8", "#b45309", "#1f2937"], clamp = (value, duration) => Math.min(duration, Math.max(0, value)), finite = (value) => typeof value == "number" && Number.isFinite(value), validColor = (value) => typeof value == "string" && /^#[0-9a-f]{6}$/i.test(value);
function cursorName(index) {
  let name = "";
  for (let value = index + 1; value > 0; value = Math.floor((value - 1) / 26))
    name = String.fromCharCode(65 + (value - 1) % 26) + name;
  return name;
}
function resolveCursorPair(cursors, value) {
  let pair = Array.isArray(value) ? value : [], ids = new Set(cursors.map((cursor) => cursor.id)), first = typeof pair[0] == "string" && ids.has(pair[0]) ? pair[0] : null, second = typeof pair[1] == "string" && ids.has(pair[1]) && pair[1] !== first ? pair[1] : null, a = first ?? cursors.find((cursor) => cursor.id !== second)?.id ?? null, b = second ?? cursors.find((cursor) => cursor.id !== a)?.id ?? null;
  return [a, b];
}
function normalizeCursorState(value, duration) {
  let source = value && typeof value == "object" ? value : {}, range = finite(duration) && duration > 0 ? duration : 32, cursors;
  if (Array.isArray(source.cursors)) {
    let ids = /* @__PURE__ */ new Set(), names = /* @__PURE__ */ new Set();
    cursors = source.cursors.flatMap((item, index) => {
      if (!item || typeof item != "object") return [];
      let rec = item;
      if (!finite(rec.time)) return [];
      let id = typeof rec.id == "string" && rec.id.length > 0 && rec.id.length <= 120 ? rec.id : `cursor-${index}`;
      for (; ids.has(id); ) id = `${id}-${index}`;
      ids.add(id);
      let name = typeof rec.name == "string" && /^[A-Z]{1,6}$/.test(rec.name) ? rec.name : cursorName(index);
      for (let next = 0; names.has(name); next += 1) name = cursorName(next);
      return names.add(name), [
        {
          id,
          name,
          time: clamp(rec.time, range),
          color: validColor(rec.color) ? rec.color.toLowerCase() : COLORS[index % COLORS.length]
        }
      ];
    });
  } else {
    let a = finite(source.cursorTime) ? clamp(source.cursorTime, range) : range / 2, defaultB = a + range / 4 <= range ? a + range / 4 : Math.max(0, a - range / 4);
    cursors = [
      { id: "cursor-a", name: "A", time: a, color: COLORS[0] },
      {
        id: "cursor-b",
        name: "B",
        time: finite(source.cursorTime2) ? clamp(source.cursorTime2, range) : defaultB,
        color: COLORS[1]
      }
    ];
  }
  return { cursors, cursorPair: resolveCursorPair(cursors, source.cursorPair) };
}
function serializeCursorState(state) {
  return {
    cursors: state.cursors.map((cursor) => ({ ...cursor })),
    cursorPair: [...state.cursorPair],
    cursorTime: state.cursors[0]?.time ?? 0,
    cursorTime2: state.cursors[1]?.time ?? state.cursors[0]?.time ?? 0
  };
}
function cursorTextColor(color) {
  let rgb = [1, 3, 5].map((start) => parseInt(color.slice(start, start + 2), 16) / 255).map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722 > 0.179 ? "#111111" : "#ffffff";
}
function formatTime(value, viewSpan) {
  if (Math.abs(value) < 1e-12) return "0";
  if (Number.isInteger(value)) return `${value}`;
  let absolute = Math.abs(value), basePrecision = absolute > 0 && absolute < 0.01 ? 6 : absolute < 1 ? 5 : 4, spanPrecision = typeof viewSpan == "number" && Number.isFinite(viewSpan) && viewSpan > 0 ? Math.min(9, Math.max(3, 3 - Math.floor(Math.log10(Math.max(1e-9, viewSpan))))) : 0, precision = Math.max(basePrecision, spanPrecision);
  return value.toFixed(precision).replace(/0+$/, "").replace(/\.$/, "");
}
function layoutCursorMarkers(cursors, viewStart, viewEnd, left, width, unitText = "ns") {
  let span = Math.max(1e-9, viewEnd - viewStart), lanes = [];
  return { markers: cursors.map((cursor, index) => {
    let text = `${cursor.name} ${formatTime(cursor.time, span)} ${unitText}`, markerWidth = Math.max(76, text.length * 6.8 + 14), x = left + (cursor.time - viewStart) / span * width, visible = cursor.time >= viewStart - 1e-9 && cursor.time <= viewEnd + 1e-9, side = index % 2 === 0 ? "left" : "right", start = Math.max(left, Math.min(left + width - markerWidth, side === "left" ? x - markerWidth : x)), end = start + markerWidth, lane = 0;
    return visible && (lane = lanes.findIndex((occupied) => occupied.every((entry) => end + 4 <= entry.start || start >= entry.end + 4)), lane < 0 && (lane = lanes.length, lanes.push([])), lanes[lane].push({ start, end })), { id: cursor.id, lane, markerWidth, side, x, visible };
  }), laneCount: Math.max(1, lanes.length) };
}

// src/model/annotations.ts
var VALID_HEX2 = /^#[0-9a-f]{6}$/i;
function markFreeAnnotationEndpoints(ann, signals, duration) {
  let fromSignal = signals.find((s) => s.id === ann.fromSignalId), toSignal = signals.find((s) => s.id === ann.toSignalId), freeFrom = ann.freeFrom || !!(fromSignal?.kind === "clock" && isSuppressedClockEdge(fromSignal, duration, ann.fromTime)), freeTo = ann.freeTo || !!(toSignal?.kind === "clock" && isSuppressedClockEdge(toSignal, duration, ann.toTime));
  return {
    ...ann,
    ...freeFrom ? { freeFrom: !0 } : { freeFrom: void 0 },
    ...freeTo ? { freeTo: !0 } : { freeTo: void 0 }
  };
}
function visibleAnnotations(annotations, signals, duration) {
  if (!annotations.length) return annotations;
  let clockById = /* @__PURE__ */ new Map();
  for (let signal of signals)
    signal.kind === "clock" && signal.clockLevels && clockById.set(signal.id, signal);
  return clockById.size ? annotations.filter((a) => {
    let fromClk = a.freeFrom ? void 0 : clockById.get(a.fromSignalId);
    if (fromClk && isSuppressedClockEdge(fromClk, duration, a.fromTime)) return !1;
    let toClk = a.freeTo ? void 0 : clockById.get(a.toSignalId);
    return !(toClk && isSuppressedClockEdge(toClk, duration, a.toTime));
  }) : annotations;
}
var ANNOTATION_COLORS = [
  { name: "\u84DD", value: "#0f62fe" },
  { name: "\u7EA2", value: "#cc3b3b" },
  { name: "\u7EFF", value: "#2a8f4c" },
  { name: "\u6A59", value: "#c96a12" },
  { name: "\u7D2B", value: "#7442b8" },
  { name: "\u7070", value: "#374151" }
];
function normalizeAnnotations(value, signals, duration) {
  if (!Array.isArray(value)) return [];
  let validSignalIds = new Set(signals.map((s) => s.id)), seenIds = /* @__PURE__ */ new Set(), range = Number.isFinite(duration) && duration > 0 ? duration : 32;
  return value.flatMap((item, index) => {
    if (!item || typeof item != "object") return [];
    let rec = item;
    if (rec.kind !== "dimension" && rec.kind !== "causal") return [];
    if (typeof rec.fromSignalId != "string" || !validSignalIds.has(rec.fromSignalId)) return [];
    if (typeof rec.toSignalId != "string" || !validSignalIds.has(rec.toSignalId)) return [];
    if (typeof rec.fromTime != "number" || !Number.isFinite(rec.fromTime)) return [];
    if (typeof rec.toTime != "number" || !Number.isFinite(rec.toTime)) return [];
    let id = typeof rec.id == "string" && rec.id.trim() ? rec.id : `ann-${index}`;
    for (; seenIds.has(id); ) id = `${id}-${index}`;
    seenIds.add(id);
    let color = typeof rec.color == "string" && VALID_HEX2.test(rec.color) ? rec.color.toLowerCase() : ANNOTATION_COLORS[0].value, offset = typeof rec.offset == "number" && Number.isFinite(rec.offset) ? Math.max(-120, Math.min(120, rec.offset)) : 0;
    return [
      {
        id,
        kind: rec.kind,
        fromSignalId: rec.fromSignalId,
        fromTime: Math.min(range, Math.max(0, Number(rec.fromTime.toFixed(9)))),
        toSignalId: rec.toSignalId,
        toTime: Math.min(range, Math.max(0, Number(rec.toTime.toFixed(9)))),
        label: typeof rec.label == "string" ? rec.label : "",
        showDelta: rec.showDelta !== !1,
        color,
        offset,
        ...rec.freeFrom === !0 ? { freeFrom: !0 } : {},
        ...rec.freeTo === !0 ? { freeTo: !0 } : {}
      }
    ];
  });
}
function formatAnnotationText(ann, unit) {
  let delta = Math.abs(ann.toTime - ann.fromTime), deltaText = `${formatTime(delta)} ${unitLabel(unit)}`, trimmed = ann.label.trim();
  return ann.kind === "causal" ? !trimmed && ann.showDelta ? deltaText : trimmed && ann.showDelta && delta > 1e-9 ? `${trimmed} (${deltaText})` : trimmed : trimmed ? ann.showDelta ? `${trimmed} = ${deltaText}` : trimmed : deltaText;
}
function buildCausalArcPath(x1, y1, x2, y2, bowOffset = 0) {
  let dx = x2 - x1, dy = y2 - y1, dist = Math.hypot(dx, dy) || 1, sign = dy >= 0 ? 1 : -1, curveDepth = Math.min(44, Math.max(16, dist * 0.22)) + bowOffset, cx = (x1 + x2) / 2 + (Math.abs(dx) < 18 ? 24 * sign : dx * 0.12), cy = (y1 + y2) / 2 - curveDepth * 0.65, path = `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`, labelX = 0.25 * x1 + 0.5 * cx + 0.25 * x2, labelY = 0.25 * y1 + 0.5 * cy + 0.25 * y2, angleDeg = Math.atan2(y2 - cy, x2 - cx) * 180 / Math.PI;
  return { path, labelX, labelY, angleDeg };
}

// src/model/bitfield.ts
var BITFIELD_COLORS = [
  { name: "\u767D", value: "white", fillLight: "#ffffff", fillDark: "#1b202b" },
  { name: "\u9752", value: "cyan", fillLight: "#dbfcf9", fillDark: "#17383a" },
  { name: "\u7C89", value: "rose", fillLight: "#fde1e1", fillDark: "#472226" },
  { name: "\u84DD", value: "blue", fillLight: "#d8eeff", fillDark: "#1b3552" },
  { name: "\u7EFF", value: "green", fillLight: "#daf7d6", fillDark: "#1b3a26" },
  { name: "\u9EC4", value: "yellow", fillLight: "#fff6c4", fillDark: "#453618" },
  { name: "\u7D2B", value: "purple", fillLight: "#f0dcff", fillDark: "#36234d" }
], VALID_HEX3 = /^#[0-9a-f]{6}$/i;
function normalizeExactHex(value) {
  if (typeof value != "string") return;
  let trimmed = value.trim();
  return VALID_HEX3.test(trimmed) ? trimmed.toLowerCase() : void 0;
}
function getBitfieldFill(color, theme) {
  let found = BITFIELD_COLORS.find((c) => c.value === color) ?? BITFIELD_COLORS[0];
  return theme === "dark" ? found.fillDark : found.fillLight;
}
function normalizeBitfieldColor(value) {
  return typeof value == "string" && BITFIELD_COLORS.some((c) => c.value === value) ? value : "white";
}
function formatBitfieldLengthShort(field) {
  let custom = field.lengthLabel?.trim();
  return custom || (field.bits >= 8 && field.bits % 8 === 0 ? `${field.bits / 8}B` : `${field.bits}b`);
}
function formatBitfieldLengthLong(field) {
  let custom = field.lengthLabel?.trim();
  if (custom) return custom;
  if (field.bits === 1) return "1 bit";
  if (field.bits >= 8 && field.bits % 8 === 0) {
    let bytes = field.bits / 8;
    return bytes === 1 ? "1 Byte" : `${bytes} Bytes`;
  }
  return `${field.bits} bits`;
}
function hasCustomBitfieldWidths(doc) {
  return doc.fields.some(
    (f) => typeof f.widthWeight == "number" && Number.isFinite(f.widthWeight) && f.widthWeight > 0
  );
}
function normalizeBitfieldDocument(value) {
  if (!value || typeof value != "object") return null;
  let rec = value;
  if (!Array.isArray(rec.fields) || rec.fields.length === 0) return null;
  let totalBits = typeof rec.totalBits == "number" && Number.isInteger(rec.totalBits) && rec.totalBits >= 4 && rec.totalBits <= 128 ? rec.totalBits : 32, lanes = typeof rec.lanes == "number" && Number.isInteger(rec.lanes) && rec.lanes >= 1 && rec.lanes <= 4 ? rec.lanes : 1, seen = /* @__PURE__ */ new Set(), fields = rec.fields.flatMap((item, idx) => {
    if (!item || typeof item != "object") return [];
    let f = item, bits = typeof f.bits == "number" && Number.isInteger(f.bits) && f.bits >= 1 && f.bits <= 128 ? f.bits : 1, id = typeof f.id == "string" && f.id.trim() ? f.id : `bf-${idx}`;
    for (; seen.has(id); ) id = `${id}-${idx}`;
    seen.add(id);
    let widthWeight = typeof f.widthWeight == "number" && Number.isFinite(f.widthWeight) && f.widthWeight > 0 ? Number(f.widthWeight.toFixed(4)) : void 0, lengthLabel = typeof f.lengthLabel == "string" && f.lengthLabel.trim() ? f.lengthLabel.trim() : void 0, textColor = normalizeExactHex(f.textColor), textBold = typeof f.textBold == "boolean" ? f.textBold : void 0, textItalic = typeof f.textItalic == "boolean" ? f.textItalic : void 0, attrColor = normalizeExactHex(f.attrColor), attrBold = typeof f.attrBold == "boolean" ? f.attrBold : void 0, attrItalic = typeof f.attrItalic == "boolean" ? f.attrItalic : void 0;
    return [
      {
        id,
        bits,
        name: typeof f.name == "string" ? f.name : "",
        attr: typeof f.attr == "string" ? f.attr : "",
        reset: typeof f.reset == "string" ? f.reset : "",
        note: typeof f.note == "string" ? f.note : "",
        color: normalizeBitfieldColor(f.color),
        reserved: f.reserved === !0 ? !0 : void 0,
        ...widthWeight !== void 0 ? { widthWeight } : {},
        ...lengthLabel !== void 0 ? { lengthLabel } : {},
        ...f.variable === !0 ? { variable: !0 } : {},
        ...textColor ? { textColor } : {},
        ...textBold !== void 0 ? { textBold } : {},
        ...textItalic !== void 0 ? { textItalic } : {},
        ...attrColor ? { attrColor } : {},
        ...attrBold !== void 0 ? { attrBold } : {},
        ...attrItalic !== void 0 ? { attrItalic } : {}
      }
    ];
  });
  if (!fields.length) return null;
  let scaleMode = rec.scaleMode === "free" ? "free" : "proportional", topLabelMode = rec.topLabelMode === "bits" || rec.topLabelMode === "length" || rec.topLabelMode === "none" ? rec.topLabelMode : scaleMode === "free" ? "length" : "bits", textOrientation = rec.textOrientation === "horizontal" || rec.textOrientation === "vertical" ? rec.textOrientation : "auto", fieldTextColor = normalizeExactHex(rec.fieldTextColor), fieldTextBold = rec.fieldTextBold === !0 ? !0 : void 0, fieldTextItalic = rec.fieldTextItalic === !0 ? !0 : void 0, attrTextColor = normalizeExactHex(rec.attrTextColor), attrTextBold = rec.attrTextBold === !0 ? !0 : void 0, attrTextItalic = rec.attrTextItalic === !0 ? !0 : void 0;
  return {
    title: typeof rec.title == "string" && rec.title.trim() ? rec.title.trim() : "Register Bitfield",
    totalBits,
    lanes,
    msbLeft: rec.msbLeft !== !1,
    showAttrRow: rec.showAttrRow !== !1,
    annotationMode: rec.annotationMode === "table" ? "table" : "callout",
    scaleMode,
    topLabelMode,
    textOrientation,
    ...fieldTextColor ? { fieldTextColor } : {},
    ...fieldTextBold ? { fieldTextBold } : {},
    ...fieldTextItalic ? { fieldTextItalic } : {},
    ...attrTextColor ? { attrTextColor } : {},
    ...attrTextBold ? { attrTextBold } : {},
    ...attrTextItalic ? { attrTextItalic } : {},
    fields
  };
}
function computeBitfieldLayout(doc) {
  let usedBits = doc.fields.reduce((sum, f) => sum + f.bits, 0), effectiveTotal = Math.max(doc.totalBits, usedBits), lanes = Math.max(1, doc.lanes), bitsPerLane = Math.ceil(effectiveTotal / lanes), isFreeMultiLane = doc.scaleMode === "free" && lanes > 1, fieldsPerLane = Math.ceil(doc.fields.length / lanes), cells = [], cursorFromStart = 0;
  return doc.fields.forEach((field, index) => {
    let startOffset = cursorFromStart, endOffset = cursorFromStart + field.bits - 1;
    cursorFromStart += field.bits;
    let msb = doc.msbLeft ? effectiveTotal - 1 - startOffset : endOffset, lsb = doc.msbLeft ? effectiveTotal - 1 - endOffset : startOffset, laneIndex = isFreeMultiLane ? Math.min(lanes - 1, Math.floor(index / Math.max(1, fieldsPerLane))) : Math.min(lanes - 1, Math.floor(startOffset / bitsPerLane)), laneOffsetBits = startOffset - laneIndex * bitsPerLane;
    cells.push({
      field,
      index,
      msb,
      lsb,
      laneIndex,
      laneOffsetBits,
      laneBits: bitsPerLane
    });
  }), {
    cells,
    usedBits,
    overflow: usedBits > doc.totalBits,
    bitsPerLane
  };
}
function createRvvLoadBitfieldTemplate() {
  return {
    title: "RVV Vector Load Instruction (32-bit)",
    totalBits: 32,
    lanes: 1,
    msbLeft: !0,
    showAttrRow: !1,
    fields: [
      { id: "bf-nf", bits: 3, name: "nf", color: "white", note: "fields" },
      { id: "bf-mop", bits: 3, name: "mop", color: "white", note: `000 unit
010 strided` },
      { id: "bf-vm", bits: 1, name: "vm", color: "white", note: "mask" },
      { id: "bf-lumop", bits: 5, name: "lumop", color: "white", note: `00000 norm
10000 ff` },
      { id: "bf-rs1", bits: 5, name: "rs1", color: "cyan", note: "base address" },
      { id: "bf-width", bits: 3, name: "width", color: "white", note: "EEW" },
      { id: "bf-vd", bits: 5, name: "vd", color: "rose", note: "destination of load" },
      { id: "bf-op", bits: 7, name: "0000111", color: "white", note: "LOAD-FP opcode" }
    ]
  };
}
function createPllCsrBitfieldTemplate() {
  return {
    title: "PLL_CTRL_REG (Offset 0x04 \xB7 32-bit CSR)",
    totalBits: 32,
    lanes: 1,
    msbLeft: !0,
    showAttrRow: !0,
    fields: [
      { id: "bf-rsvd", bits: 8, name: "Reserved", attr: "RO", reset: "0x00", color: "white", reserved: !0, note: "Write ignored" },
      { id: "bf-lock", bits: 1, name: "LOCK", attr: "RO", reset: "0", color: "green", note: "PLL locked" },
      { id: "bf-byp", bits: 1, name: "BYPASS", attr: "RW", reset: "0", color: "yellow", note: "Bypass PLL" },
      { id: "bf-pdiv", bits: 6, name: "POSTDIV", attr: "RW", reset: "0x02", color: "blue", note: "Output divider" },
      { id: "bf-fbdiv", bits: 10, name: "FBDIV", attr: "RW", reset: "0x040", color: "cyan", note: "Feedback N[9:0]" },
      { id: "bf-rdiv", bits: 5, name: "REFDIV", attr: "RW", reset: "0x01", color: "purple", note: "Ref divider M" },
      { id: "bf-en", bits: 1, name: "EN", attr: "RW", reset: "1", color: "rose", note: "Enable" }
    ]
  };
}
function createSpiFrameBitfieldTemplate() {
  return {
    title: "SPI Control Frame (16-bit)",
    totalBits: 16,
    lanes: 1,
    msbLeft: !0,
    showAttrRow: !0,
    fields: [
      { id: "bf-rw", bits: 1, name: "R/W", attr: "CMD", reset: "0", color: "rose", note: "1=Read" },
      { id: "bf-burst", bits: 1, name: "INC", attr: "CMD", reset: "1", color: "yellow", note: "Auto inc" },
      { id: "bf-addr", bits: 6, name: "ADDR[5:0]", attr: "ADDR", reset: "0x00", color: "blue", note: "Register address" },
      { id: "bf-data", bits: 8, name: "DATA[7:0]", attr: "DATA", reset: "0x00", color: "green", note: "Payload byte" }
    ]
  };
}
function createSpiBurstFrameTemplate() {
  return {
    title: "SPI Burst Write Frame (Variable Length)",
    totalBits: 48,
    lanes: 1,
    msbLeft: !0,
    showAttrRow: !0,
    annotationMode: "table",
    scaleMode: "free",
    topLabelMode: "length",
    fields: [
      { id: "bf-start", bits: 1, name: "START", attr: "SYNC", reset: "0", color: "rose", lengthLabel: "1b", note: "Frame start bit" },
      { id: "bf-rw", bits: 1, name: "R/W", attr: "CMD", reset: "0", color: "yellow", lengthLabel: "1b", note: "0=Write / 1=Read" },
      { id: "bf-addr", bits: 7, name: "ADDR[6:0]", attr: "ADDR", reset: "0x00", color: "blue", lengthLabel: "7b", note: "Target register start address" },
      { id: "bf-len", bits: 8, name: "LEN", attr: "HDR", reset: "N", color: "purple", lengthLabel: "1B", note: "Payload byte count (0..255)" },
      { id: "bf-data", bits: 16, name: "DATA[0] \xB7\xB7\xB7 DATA[N-1]", attr: "PAYLOAD", reset: "Var", color: "cyan", lengthLabel: "N B", variable: !0, note: "Variable burst data bytes" },
      { id: "bf-crc", bits: 16, name: "CRC-16", attr: "CHK", reset: "CCITT", color: "green", lengthLabel: "2B", note: "Checksum over ADDR..DATA" },
      { id: "bf-stop", bits: 1, name: "STOP", attr: "END", reset: "1", color: "white", lengthLabel: "1b", note: "Frame stop bit" }
    ]
  };
}
var BITFIELD_TEMPLATES = [
  { id: "rvv", name: "RISC-V RVV \u6307\u4EE4\u4F4D\u57DF", subtitle: "32-bit \u5411\u91CF\u52A0\u8F7D\u6307\u4EE4\u7F16\u7801", document: createRvvLoadBitfieldTemplate },
  { id: "pll-csr", name: "PLL_CTRL \u5BC4\u5B58\u5668 (CSR)", subtitle: "32-bit \u63A7\u5236\u5BC4\u5B58\u5668\uFF0C\u542B Reserved \u9634\u5F71\u3001RW/RO \u4E0E\u590D\u4F4D\u503C", document: createPllCsrBitfieldTemplate },
  { id: "spi-frame", name: "SPI 16-bit \u534F\u8BAE\u5E27", subtitle: "R/W + INC + 6-bit \u5730\u5740 + 8-bit \u5B9A\u957F\u62A5\u6587", document: createSpiFrameBitfieldTemplate },
  { id: "spi-burst", name: "SPI \u53D8\u957F\u7A81\u53D1\u5E27\uFF08\u81EA\u7531\u5E27\u6BB5\uFF09", subtitle: "\u6DF7\u5408 1b/7b/1B/N B/2B \u53D8\u957F\u901A\u4FE1\u534F\u8BAE\u5E27 + \u8BF4\u660E\u8868", document: createSpiBurstFrameTemplate }
];

// src/model/bitfield-layout.ts
var BASE_BOX_H = 40, MIN_VERT_BOX_H = 58, MAX_BOX_H = 112, H_GAP = 8, STEM_PAD = 6, ELBOW_DX = 13, TEXT_GAP = 5, LINE_H = 15, TABLE_LINE_H = 16, TABLE_HEADER_H = 30, TIER_TOP_PAD = 10, TIER_GAP = 12, CJK_RE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe10-\ufe19\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]/;
function estimateTextWidth(text, fontSize) {
  let units = 0;
  for (let ch of text)
    CJK_RE.test(ch) ? units += 1.02 : "ijlI1.,:;'|! ".includes(ch) ? units += 0.34 : "mwMW@#%&".includes(ch) ? units += 0.86 : ch >= "A" && ch <= "Z" ? units += 0.68 : units += 0.56;
  return units * fontSize;
}
function clamp2(value, min, max) {
  return min > max ? (min + max) / 2 : Math.min(max, Math.max(min, value));
}
function intervalsOverlap(a, b, gap = 0) {
  return a[1] + gap > b[0] && b[1] + gap > a[0];
}
function wrapLineToWidth(line, maxW, fontSize) {
  let trimmed = line.trim();
  if (!trimmed) return [];
  if (estimateTextWidth(trimmed, fontSize) <= maxW) return [trimmed];
  let out = [];
  if (trimmed.includes(" ")) {
    let words = trimmed.split(/\s+/), current = "";
    for (let word of words) {
      let candidate = current ? `${current} ${word}` : word;
      if (estimateTextWidth(candidate, fontSize) <= maxW) {
        current = candidate;
        continue;
      }
      if (current && (out.push(current), current = ""), estimateTextWidth(word, fontSize) <= maxW)
        current = word;
      else {
        let chunk2 = "";
        for (let ch of word) {
          let next = chunk2 + ch;
          chunk2 && estimateTextWidth(next, fontSize) > maxW ? (out.push(chunk2), chunk2 = ch) : chunk2 = next;
        }
        current = chunk2;
      }
    }
    return current && out.push(current), out;
  }
  let chunk = "";
  for (let ch of trimmed) {
    let next = chunk + ch;
    chunk && estimateTextWidth(next, fontSize) > maxW ? (out.push(chunk), chunk = ch) : chunk = next;
  }
  return chunk && out.push(chunk), out;
}
function wrapNoteForTable(note, maxW, fontSize) {
  let rawLines = (note ?? "").split(`
`).map((l) => l.trim()).filter(Boolean);
  if (rawLines.length === 0) return ["\u2014"];
  let wrapped = [];
  for (let raw of rawLines)
    wrapped.push(...wrapLineToWidth(raw, maxW, fontSize));
  return wrapped.length > 0 ? wrapped : ["\u2014"];
}
function makeCandidate(item, kind, minX, maxX) {
  if (kind === "left-elbow") {
    let elbowEndX = item.anchorX - ELBOW_DX, textX2 = elbowEndX - TEXT_GAP;
    return {
      kind,
      textAnchor: "end",
      elbowEndX,
      textX: textX2,
      interval: [textX2 - item.blockW, item.anchorX - 2]
    };
  }
  if (kind === "right-elbow") {
    let elbowEndX = item.anchorX + ELBOW_DX, textX2 = elbowEndX + TEXT_GAP;
    return {
      kind,
      textAnchor: "start",
      elbowEndX,
      textX: textX2,
      interval: [item.anchorX + 2, textX2 + item.blockW]
    };
  }
  let textX = clamp2(item.anchorX, minX + item.blockW / 2, maxX - item.blockW / 2);
  return {
    kind: kind === "direct" ? "direct" : "centered",
    textAnchor: "middle",
    elbowEndX: item.anchorX,
    textX,
    interval: [textX - item.blockW / 2, textX + item.blockW / 2]
  };
}
function layoutLaneCallouts(cells, boxBottom, minX, maxX) {
  let items = [];
  for (let c of cells) {
    if (!c.attrText && c.noteLines.length === 0) continue;
    let attrW = c.attrText ? estimateTextWidth(c.attrText, 10.5) : 0, maxNoteW = c.noteLines.reduce((m, line) => Math.max(m, estimateTextWidth(line, 11)), 0), blockW = Math.ceil(Math.max(attrW, maxNoteW)), blockH = (c.attrText ? LINE_H : 0) + c.noteLines.length * LINE_H, naturalTextX = clamp2(c.cx, minX + blockW / 2, maxX - blockW / 2);
    items.push({
      fieldId: c.cell.field.id,
      cellIndex: c.cell.index,
      anchorX: c.cx,
      cellW: c.w,
      attrText: c.attrText,
      attrColor: c.attrColor,
      attrBold: c.attrBold,
      attrItalic: c.attrItalic,
      noteLines: c.noteLines,
      blockW,
      blockH,
      naturalInterval: [naturalTextX - blockW / 2, naturalTextX + blockW / 2],
      naturalTextX
    });
  }
  if (items.length === 0)
    return { callouts: [], stems: [], bottomY: boxBottom + 6 };
  let collides = new Array(items.length).fill(!1);
  for (let i = 0; i < items.length; i += 1)
    for (let j = i + 1; j < items.length; j += 1)
      intervalsOverlap(items[i].naturalInterval, items[j].naturalInterval, H_GAP) && (collides[i] = !0, collides[j] = !0);
  let tiers = [
    { height: 0, intervals: [] }
  ], recordedStems = [], drafts = [], collidingIndices = [];
  items.forEach((item, idx) => {
    collides[idx] ? collidingIndices.push(idx) : (tiers[0].intervals.push(item.naturalInterval), tiers[0].height = Math.max(tiers[0].height, item.blockH), drafts.push({
      item,
      tier: 0,
      kind: "direct",
      textAnchor: "middle",
      elbowEndX: item.anchorX,
      textX: item.naturalTextX,
      interval: item.naturalInterval,
      hasLeader: !1,
      hasDot: !1
    }));
  });
  let clusters = [];
  for (let idx of collidingIndices) {
    let prevCluster = clusters[clusters.length - 1];
    if (!prevCluster) {
      clusters.push([idx]);
      continue;
    }
    let lastIdx = prevCluster[prevCluster.length - 1];
    intervalsOverlap(items[lastIdx].naturalInterval, items[idx].naturalInterval, H_GAP) ? prevCluster.push(idx) : clusters.push([idx]);
  }
  let queueEntries = [];
  for (let cluster of clusters) {
    let split = Math.ceil(cluster.length / 2), leftHalf = cluster.slice(0, split), rightHalf = cluster.slice(split).reverse();
    for (let idx of leftHalf) queueEntries.push({ idx, side: "left" });
    for (let idx of rightHalf) queueEntries.push({ idx, side: "right" });
  }
  let ensureTier = (t) => {
    for (; tiers.length <= t; )
      tiers.push({ height: 0, intervals: [] });
  }, canPlace = (itemIdx, t, cand, remainingSet2, checkFutureStems) => {
    if (cand.interval[0] < minX || cand.interval[1] > maxX) return !1;
    let tierObj = tiers[t];
    if (tierObj) {
      for (let occ of tierObj.intervals)
        if (intervalsOverlap(cand.interval, occ, H_GAP)) return !1;
    }
    for (let stem of recordedStems)
      if (stem.toTier > t) {
        let corridor = [stem.x - STEM_PAD, stem.x + STEM_PAD];
        if (intervalsOverlap(cand.interval, corridor, 0)) return !1;
      }
    if (checkFutureStems)
      for (let otherIdx of remainingSet2) {
        if (otherIdx === itemIdx) continue;
        let ox = items[otherIdx].anchorX, corridor = [ox - STEM_PAD, ox + STEM_PAD];
        if (intervalsOverlap(cand.interval, corridor, 0)) return !1;
      }
    return !0;
  }, remainingSet = new Set(queueEntries.map((e) => e.idx));
  for (let entry of queueEntries) {
    let item = items[entry.idx], maxTier = queueEntries.length + 4, placed = null;
    for (let checkFuture of [!0, !1]) {
      for (let t2 = 0; t2 <= maxTier; t2 += 1) {
        let kinds = entry.side === "left" ? t2 === 0 ? ["left-elbow", "centered", "right-elbow"] : ["left-elbow", "right-elbow", "centered"] : t2 === 0 ? ["right-elbow", "centered", "left-elbow"] : ["right-elbow", "left-elbow", "centered"];
        for (let kind of kinds) {
          let cand2 = makeCandidate(item, kind, minX, maxX);
          if (canPlace(entry.idx, t2, cand2, remainingSet, checkFuture)) {
            placed = { t: t2, cand: cand2 };
            break;
          }
        }
        if (placed) break;
      }
      if (placed) break;
    }
    placed || (placed = { t: tiers.length, cand: makeCandidate(item, "centered", minX, maxX) });
    let { t, cand } = placed;
    ensureTier(t), tiers[t].intervals.push(cand.interval), tiers[t].height = Math.max(tiers[t].height, item.blockH);
    let finalKind = cand.kind === "centered" && t === 0 && Math.abs(cand.textX - item.anchorX) < 1 ? "direct" : cand.kind, hasLeader = finalKind !== "direct", hasDot = finalKind === "left-elbow" || finalKind === "right-elbow" || finalKind === "centered" && t > 0;
    hasLeader && recordedStems.push({ x: item.anchorX, toTier: t }), drafts.push({
      item,
      tier: t,
      kind: finalKind,
      textAnchor: cand.textAnchor,
      elbowEndX: cand.elbowEndX,
      textX: cand.textX,
      interval: cand.interval,
      hasLeader,
      hasDot
    }), remainingSet.delete(entry.idx);
  }
  let tierTopY = [], y = boxBottom + TIER_TOP_PAD;
  for (let t = 0; t < tiers.length; t += 1)
    tierTopY.push(y), tiers[t].height > 0 && (y += tiers[t].height + TIER_GAP);
  let bottomY = tiers.some((ti) => ti.height > 0) ? y - TIER_GAP + 6 : boxBottom + 6;
  drafts.sort((a, b) => a.item.cellIndex - b.item.cellIndex);
  let callouts = [], stems = [];
  for (let d of drafts) {
    let topY = tierTopY[d.tier], elbowY = topY + 7, toY = d.kind === "centered" ? topY - 4 : elbowY;
    callouts.push({
      fieldId: d.item.fieldId,
      cellIndex: d.item.cellIndex,
      kind: d.kind,
      tier: d.tier,
      anchorX: d.item.anchorX,
      boxBottom,
      elbowY,
      elbowEndX: d.elbowEndX,
      textAnchor: d.textAnchor,
      textX: d.textX,
      topY,
      attrText: d.item.attrText,
      attrColor: d.item.attrColor,
      attrBold: d.item.attrBold,
      attrItalic: d.item.attrItalic,
      noteLines: d.item.noteLines,
      interval: d.interval,
      verticalSpan: [topY, topY + d.item.blockH],
      hasLeader: d.hasLeader,
      hasDot: d.hasDot
    }), d.hasLeader && stems.push({
      fieldId: d.item.fieldId,
      x: d.item.anchorX,
      fromY: boxBottom,
      toY,
      toTier: d.tier
    });
  }
  return { callouts, stems, bottomY };
}
function defaultFreeWeight(cell) {
  let rawName = cell.field.name.trim();
  return Math.max(48, estimateTextWidth(rawName || "Field", 13) + 28) + Math.log2(Math.max(1, cell.field.bits)) * 10 + (cell.field.variable ? 76 : 0);
}
function buildTopBitLabels(cell, x, w, cx) {
  if (cell.field.bits === 1) {
    let text = String(cell.msb), maxW = Math.max(6, w - 4), fontSize = [11, 10, 9, 8.5].find((sz) => estimateTextWidth(text, sz) <= maxW) ?? 8.5, tw = estimateTextWidth(text, fontSize);
    return [
      {
        text,
        x: cx,
        textAnchor: "middle",
        fontSize,
        interval: [cx - tw / 2, cx + tw / 2]
      }
    ];
  }
  let msbStr = String(cell.msb), lsbStr = String(cell.lsb), availW = Math.max(0, w - 8), pairFontSize = [11, 10, 9.5].find(
    (sz) => estimateTextWidth(msbStr, sz) + estimateTextWidth(lsbStr, sz) + 6 <= availW
  );
  if (pairFontSize !== void 0) {
    let msbW = estimateTextWidth(msbStr, pairFontSize), lsbW = estimateTextWidth(lsbStr, pairFontSize);
    return [
      {
        text: msbStr,
        x: x + 4,
        textAnchor: "start",
        fontSize: pairFontSize,
        interval: [x + 4, x + 4 + msbW]
      },
      {
        text: lsbStr,
        x: x + w - 4,
        textAnchor: "end",
        fontSize: pairFontSize,
        interval: [x + w - 4 - lsbW, x + w - 4]
      }
    ];
  }
  let rangeText = `${msbStr}:${lsbStr}`;
  if (estimateTextWidth(rangeText, 9.5) <= Math.max(6, w - 4)) {
    let tw = estimateTextWidth(rangeText, 9.5);
    return [
      {
        text: rangeText,
        x: cx,
        textAnchor: "middle",
        fontSize: 9.5,
        interval: [cx - tw / 2, cx + tw / 2]
      }
    ];
  }
  let fallbackW = estimateTextWidth(msbStr, 9);
  return [
    {
      text: msbStr,
      x: cx,
      textAnchor: "middle",
      fontSize: 9,
      interval: [cx - fallbackW / 2, cx + fallbackW / 2]
    }
  ];
}
function buildBitfieldRenderPlan(doc, options) {
  let annotationMode = doc.annotationMode === "table" ? "table" : "callout", scaleMode = doc.scaleMode === "free" ? "free" : "proportional", topLabelMode = doc.topLabelMode === "bits" || doc.topLabelMode === "length" || doc.topLabelMode === "none" ? doc.topLabelMode : scaleMode === "free" ? "length" : "bits", textOrientation = doc.textOrientation === "horizontal" || doc.textOrientation === "vertical" ? doc.textOrientation : "auto", hasCustomWidths = hasCustomBitfieldWidths(doc), totalWidth = Math.max(760, options?.width ?? 960), padX = 28, plotW = totalWidth - padX * 2, layout = computeBitfieldLayout(doc), lanesCount = Math.max(1, doc.lanes), bitW = plotW / Math.max(1, layout.bitsPerLane), topOffset = options?.topOffset ?? 16, minX = 10, maxX = totalWidth - 10, lanes = [], currentY = topOffset;
  for (let laneIdx = 0; laneIdx < lanesCount; laneIdx += 1) {
    let laneCells = layout.cells.filter((c) => c.laneIndex === laneIdx), hasVariable = laneCells.some((c) => !!c.field.variable), topPad = topLabelMode === "none" ? 10 : topLabelMode === "length" && hasVariable ? 24 : 20, boxY = currentY + topPad, hasLaneCustomWidth = laneCells.some(
      (c) => typeof c.field.widthWeight == "number" && Number.isFinite(c.field.widthWeight) && c.field.widthWeight > 0
    ), geometry = [];
    if (scaleMode === "proportional" && !hasLaneCustomWidth)
      for (let cell of laneCells)
        geometry.push({
          x: padX + cell.laneOffsetBits * bitW,
          w: cell.field.bits * bitW
        });
    else if (scaleMode === "proportional" && hasLaneCustomWidth) {
      let laneUsedBits = laneCells.reduce((s, c) => s + c.field.bits, 0), laneOccupiedW = laneUsedBits >= layout.bitsPerLane ? plotW : Math.min(plotW, laneUsedBits * bitW), weights = laneCells.map(
        (c) => typeof c.field.widthWeight == "number" && c.field.widthWeight > 0 ? c.field.widthWeight : Math.max(1, c.field.bits)
      ), sumW = weights.reduce((s, v) => s + v, 0) || 1, cursorX = padX;
      laneCells.forEach((_, idx) => {
        let w = weights[idx] / sumW * laneOccupiedW;
        geometry.push({ x: cursorX, w }), cursorX += w;
      });
    } else {
      let weights = laneCells.map(
        (c) => typeof c.field.widthWeight == "number" && c.field.widthWeight > 0 ? c.field.widthWeight : defaultFreeWeight(c)
      ), sumW = weights.reduce((s, v) => s + v, 0) || 1, cursorX = padX;
      laneCells.forEach((_, idx) => {
        let w = weights[idx] / sumW * plotW;
        geometry.push({ x: cursorX, w }), cursorX += w;
      });
    }
    let hasVertical = !1, maxVertReqH = MIN_VERT_BOX_H, prelim = laneCells.map((cell, idx) => {
      let { x, w } = geometry[idx], cx = x + w / 2, rawName = cell.field.name.trim(), isBinarySpread = scaleMode === "proportional" && !hasLaneCustomWidth && /^[01xXzZ]+$/.test(rawName) && rawName.length === cell.field.bits && cell.field.bits > 1, labelMode = "none", labelFontSize = 13;
      if (isBinarySpread)
        labelMode = "binary", labelFontSize = Math.min(13, Math.max(9.5, bitW * 0.62));
      else if (rawName) {
        let innerW = Math.max(6, w - 6);
        if (textOrientation === "horizontal")
          labelMode = "horizontal", labelFontSize = [13, 12, 11, 10, 9, 8.5].find((sz) => estimateTextWidth(rawName, sz) <= innerW) ?? 8.5;
        else if (textOrientation === "vertical") {
          labelMode = "vertical";
          let vertSize = w < 20 || estimateTextWidth(rawName, 11.5) > 96 ? 10.5 : 11.5;
          labelFontSize = vertSize, hasVertical = !0, maxVertReqH = Math.max(maxVertReqH, Math.ceil(estimateTextWidth(rawName, vertSize) + 16));
        } else {
          let fitSize = [13, 12, 11, 10, 9.5].find(
            (sz) => estimateTextWidth(rawName, sz) <= Math.max(6, w - 8)
          );
          if (fitSize !== void 0)
            labelMode = "horizontal", labelFontSize = fitSize;
          else {
            labelMode = "vertical";
            let vertSize = w < 20 || estimateTextWidth(rawName, 11.5) > 96 ? 10.5 : 11.5;
            labelFontSize = vertSize, hasVertical = !0, maxVertReqH = Math.max(maxVertReqH, Math.ceil(estimateTextWidth(rawName, vertSize) + 16));
          }
        }
      }
      let attrText = doc.showAttrRow ? [cell.field.attr?.trim(), cell.field.reset?.trim() ? `rst=${cell.field.reset.trim()}` : ""].filter(Boolean).join(" \xB7 ") : "", noteLines = (cell.field.note ?? "").split(`
`).map((l) => l.trim()).filter(Boolean), topLabel = topLabelMode === "length" ? formatBitfieldLengthShort(cell.field) : "", topLabelFontSize = topLabel && topLabelMode === "length" ? [11, 10, 9.5].find((sz) => estimateTextWidth(topLabel, sz) <= Math.max(8, w - 6)) ?? 9.5 : 11, topBitLabels = topLabelMode === "bits" ? buildTopBitLabels(cell, x, w, cx) : [];
      return {
        cell,
        x,
        w,
        cx,
        rawName,
        labelMode,
        labelFontSize,
        topLabel,
        topLabelFontSize,
        topBitLabels,
        variable: !!cell.field.variable,
        showBitTicks: scaleMode === "proportional" && !hasLaneCustomWidth && !cell.field.variable,
        textColor: cell.field.textColor ?? doc.fieldTextColor,
        textBold: cell.field.textBold ?? doc.fieldTextBold ?? !1,
        textItalic: cell.field.textItalic ?? doc.fieldTextItalic ?? !1,
        attrColor: cell.field.attrColor ?? doc.attrTextColor,
        attrBold: cell.field.attrBold ?? doc.attrTextBold ?? !1,
        attrItalic: cell.field.attrItalic ?? doc.attrTextItalic ?? !1,
        attrText,
        noteLines
      };
    }), boxH = hasVertical ? Math.min(MAX_BOX_H, Math.max(MIN_VERT_BOX_H, maxVertReqH)) : scaleMode === "free" ? 44 : BASE_BOX_H, cellPlans = prelim.map((p) => ({
      ...p,
      boxY,
      boxH
    })), dividers = [];
    for (let i = 0; i < cellPlans.length - 1; i += 1) {
      let left = cellPlans[i], right = cellPlans[i + 1];
      dividers.push({
        leftFieldId: left.cell.field.id,
        rightFieldId: right.cell.field.id,
        x: left.x + left.w,
        boxY,
        boxH,
        leftW: left.w,
        rightW: right.w
      });
    }
    let boxBottom = boxY + boxH;
    if (annotationMode === "callout") {
      let { callouts, stems, bottomY } = layoutLaneCallouts(cellPlans, boxBottom, minX, maxX), laneHeight = bottomY - currentY + 12;
      lanes.push({
        laneIndex: laneIdx,
        topY: currentY,
        boxY,
        boxH,
        height: laneHeight,
        cells: cellPlans,
        dividers,
        callouts,
        stems
      }), currentY += laneHeight;
    } else {
      let laneHeight = topPad + boxH + (hasVariable ? 18 : 14);
      lanes.push({
        laneIndex: laneIdx,
        topY: currentY,
        boxY,
        boxH,
        height: laneHeight,
        cells: cellPlans,
        dividers,
        callouts: [],
        stems: []
      }), currentY += laneHeight;
    }
  }
  let table = null, totalHeight = currentY + 12;
  if (annotationMode === "table") {
    let firstColHeader = scaleMode === "free" || topLabelMode === "length" ? "Length" : "Bits", columns = doc.showAttrRow || doc.fields.some((f) => !!f.attr?.trim() || !!f.reset?.trim()) ? {
      showAttrCols: !0,
      bitsX: padX + 14,
      fieldSwatchX: padX + 108,
      fieldNameX: padX + 125,
      accessX: padX + 308,
      resetX: padX + 408,
      descX: padX + 516,
      descMaxW: Math.max(160, plotW - 530)
    } : {
      showAttrCols: !1,
      bitsX: padX + 14,
      fieldSwatchX: padX + 114,
      fieldNameX: padX + 131,
      accessX: padX + 131,
      resetX: padX + 131,
      descX: padX + 328,
      descMaxW: Math.max(200, plotW - 342)
    }, tableTop = currentY + 10, rowY = tableTop + TABLE_HEADER_H, rows = layout.cells.map((cell) => {
      let rangeText = firstColHeader === "Length" ? formatBitfieldLengthLong(cell.field) : cell.msb === cell.lsb ? `[${cell.msb}]` : `[${cell.msb}:${cell.lsb}]`, name = cell.field.name.trim() || (cell.field.reserved ? "Reserved" : "\u2014"), descLines = wrapNoteForTable(cell.field.note, columns.descMaxW, 11.5), height = Math.max(28, 12 + descLines.length * TABLE_LINE_H), row = {
        fieldId: cell.field.id,
        index: cell.index,
        rangeText,
        name,
        color: cell.field.color,
        reserved: !!cell.field.reserved,
        attr: cell.field.attr?.trim() || "\u2014",
        attrColor: cell.field.attrColor ?? doc.attrTextColor,
        attrBold: cell.field.attrBold ?? doc.attrTextBold ?? !1,
        attrItalic: cell.field.attrItalic ?? doc.attrTextItalic ?? !1,
        reset: cell.field.reset?.trim() || "\u2014",
        descLines,
        y: rowY,
        height
      };
      return rowY += height, row;
    }), tableTotalH = TABLE_HEADER_H + rows.reduce((s, r) => s + r.height, 0);
    table = {
      firstColHeader,
      x: padX,
      y: tableTop,
      width: plotW,
      headerHeight: TABLE_HEADER_H,
      columns,
      rows,
      totalHeight: tableTotalH
    }, totalHeight = tableTop + tableTotalH + 18;
  }
  return {
    annotationMode,
    scaleMode,
    topLabelMode,
    textOrientation,
    hasCustomWidths,
    totalWidth,
    padX,
    plotW,
    bitW,
    usedBits: layout.usedBits,
    overflow: layout.overflow,
    lanes,
    table,
    totalHeight
  };
}

// src/model/bitfield-export.ts
function escapeXml(value) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}
function fmt(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, "");
}
function buildBitfieldExportSvg(doc, options) {
  let totalWidth = Math.max(760, options.width ?? 960), titleH = options.includeTitle && doc.title.trim() ? 38 : 12, plan = buildBitfieldRenderPlan(doc, { width: totalWidth, topOffset: titleH }), totalHeight = plan.totalHeight, pal = options.theme === "dark" ? {
    bg: "#141820",
    stroke: "#dfe5ee",
    tick: "#8592a6",
    varTick: "#2dd4bf",
    text: "#f3f6fa",
    muted: "#9aa6b8",
    attr: "#7eb6ff",
    leader: "#64748b",
    rsvdFill: "#1b212c",
    rsvdHatch: "rgba(255,255,255,0.35)",
    tblHeaderBg: "#1a202b",
    tblBorder: "#354157",
    tblDivider: "#232b3a",
    tblHeaderText: "#aab5c6",
    tblBits: "#cbd5e1",
    tblDesc: "#9aa6b8",
    tblSwatchBorder: "#64748b"
  } : {
    bg: "#ffffff",
    stroke: "#000000",
    tick: "#556070",
    varTick: "#0f766e",
    text: "#111111",
    muted: "#4b5563",
    attr: "#0041c4",
    leader: "#64748b",
    rsvdFill: "#f5f6f8",
    rsvdHatch: "rgba(0,0,0,0.35)",
    tblHeaderBg: "#f8fafc",
    tblBorder: "#cbd5e1",
    tblDivider: "#eef2f6",
    tblHeaderText: "#475569",
    tblBits: "#334155",
    tblDesc: "#475569",
    tblSwatchBorder: "#475569"
  }, parts = [];
  if (parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="${fmt(totalHeight)}" viewBox="0 0 ${totalWidth} ${fmt(totalHeight)}">`
  ), parts.push("<defs>"), parts.push(
    `<pattern id="bf-rsvd-hatch" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="${pal.rsvdFill}" /><line x1="0" y1="0" x2="0" y2="6" stroke="${pal.rsvdHatch}" stroke-width="0.7" /></pattern>`
  ), parts.push("</defs>"), parts.push("<style>"), parts.push(
    `.bf-title{font:500 14px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;fill:${pal.text}}.bf-bit{font:400 11px "Helvetica Neue",Helvetica,Arial,sans-serif;fill:${pal.tick}}.bf-short{font:500 11px "Helvetica Neue",Helvetica,Arial,sans-serif;fill:${pal.tick}}.bf-short-var{font:600 11px "Helvetica Neue",Helvetica,Arial,sans-serif;fill:${pal.varTick}}.bf-name{font:400 13px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;fill:${pal.text}}.bf-name-vert{font:500 11.5px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;fill:${pal.text};letter-spacing:0.02em}.bf-attr{font:500 10.5px "Helvetica Neue",Helvetica,Arial,sans-serif;fill:${pal.attr}}.bf-note{font:400 11px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;fill:${pal.muted}}.bf-tbl-hdr{font:600 11.5px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;fill:${pal.tblHeaderText}}.bf-tbl-bits{font:400 11.5px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;font-variant-numeric:tabular-nums;fill:${pal.tblBits}}.bf-tbl-name{font:400 11.5px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;fill:${pal.text}}.bf-tbl-attr{font:400 11.5px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;fill:${pal.attr}}.bf-tbl-attr-rsvd{font:400 11.5px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;fill:${pal.muted}}.bf-tbl-reset{font:400 11.5px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;font-variant-numeric:tabular-nums;fill:${pal.tblBits}}.bf-tbl-desc{font:400 11.5px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;fill:${pal.tblDesc}}`
  ), parts.push("</style>"), parts.push(`<rect width="${totalWidth}" height="${fmt(totalHeight)}" fill="${pal.bg}" />`), options.includeTitle && doc.title.trim()) {
    parts.push(`<text x="${plan.padX}" y="24" class="bf-title">${escapeXml(doc.title)}</text>`);
    let rightMeta = plan.scaleMode === "free" ? "WaveBench" : `${doc.totalBits}-bit \xB7 WaveBench`;
    parts.push(`<text x="${totalWidth - plan.padX}" y="24" text-anchor="end" class="bf-bit">${rightMeta}</text>`);
  }
  for (let lane of plan.lanes) {
    for (let c of lane.cells) {
      let { cell, x, w, cx, boxY, boxH, rawName, labelMode, labelFontSize, topLabel, topLabelFontSize, topBitLabels, variable, showBitTicks, textColor, textBold, textItalic } = c, fill = cell.field.reserved ? "url(#bf-rsvd-hatch)" : getBitfieldFill(cell.field.color, options.theme);
      if (plan.topLabelMode === "bits")
        for (let lbl of topBitLabels) {
          let szAttr = lbl.fontSize !== 11 ? ` style="font-size:${fmt(lbl.fontSize)}px"` : "";
          parts.push(
            `<text x="${fmt(lbl.x)}" y="${fmt(boxY - 6)}" text-anchor="${lbl.textAnchor}" class="bf-bit"${szAttr}>${escapeXml(lbl.text)}</text>`
          );
        }
      else if (plan.topLabelMode === "length" && topLabel) {
        let labelY = variable ? boxY - 12 : boxY - 7, szAttr = topLabelFontSize !== 11 ? ` style="font-size:${fmt(topLabelFontSize)}px"` : "";
        parts.push(
          `<text x="${fmt(cx)}" y="${fmt(labelY)}" text-anchor="middle" class="${variable ? "bf-short-var" : "bf-short"}"${szAttr}>${escapeXml(topLabel)}</text>`
        );
      }
      if (variable) {
        let gapHalf = Math.min(6, w * 0.12), gx1 = cx - gapHalf, gx2 = cx + gapHalf, by2 = boxY + boxH;
        parts.push(`<rect x="${fmt(x)}" y="${fmt(boxY)}" width="${fmt(w)}" height="${fmt(boxH)}" fill="${fill}" stroke="none" />`), parts.push(
          `<path d="M ${fmt(x)} ${fmt(boxY)} H ${fmt(gx1)} M ${fmt(gx2)} ${fmt(boxY)} H ${fmt(x + w)} V ${fmt(by2)} H ${fmt(gx2)} M ${fmt(gx1)} ${fmt(by2)} H ${fmt(x)} Z" fill="none" stroke="${pal.stroke}" stroke-width="1.15" />`
        );
        for (let edgeY of [boxY, by2])
          for (let bx of [gx1 + 1, gx2 + 1])
            parts.push(
              `<path d="M ${fmt(bx + 1)} ${fmt(edgeY - 5)} C ${fmt(bx - 3)} ${fmt(edgeY - 2)}, ${fmt(bx + 1)} ${fmt(edgeY + 2)}, ${fmt(bx - 3)} ${fmt(edgeY + 5)}" fill="none" stroke="${pal.stroke}" stroke-width="1.15" stroke-linecap="round" />`
            );
      } else
        parts.push(
          `<rect x="${fmt(x)}" y="${fmt(boxY)}" width="${fmt(w)}" height="${fmt(boxH)}" fill="${fill}" stroke="${pal.stroke}" stroke-width="1.15" />`
        );
      if (showBitTicks)
        for (let b = 1; b < cell.field.bits; b += 1) {
          let tx = x + b * plan.bitW;
          parts.push(
            `<line x1="${fmt(tx)}" y1="${fmt(boxY)}" x2="${fmt(tx)}" y2="${fmt(boxY + 4)}" stroke="${pal.stroke}" stroke-width="0.7" stroke-opacity="0.45" />`
          ), parts.push(
            `<line x1="${fmt(tx)}" y1="${fmt(boxY + boxH - 4)}" x2="${fmt(tx)}" y2="${fmt(boxY + boxH)}" stroke="${pal.stroke}" stroke-width="0.7" stroke-opacity="0.45" />`
          );
        }
      let colorFillAttr = textColor ? ` fill="${textColor}"` : "", buildStyle = (defaultSize) => {
        let decls = [];
        return labelFontSize !== defaultSize && decls.push(`font-size:${fmt(labelFontSize)}px`), textColor && decls.push(`fill:${textColor}`), textBold && decls.push("font-weight:700"), textItalic && decls.push("font-style:italic"), decls.length ? ` style="${decls.join(";")}"` : "";
      };
      if (labelMode === "binary") {
        let attrs = `${colorFillAttr}${buildStyle(13)}`;
        for (let b = 0; b < rawName.length; b += 1)
          parts.push(
            `<text x="${fmt(x + (b + 0.5) * plan.bitW)}" y="${fmt(boxY + boxH / 2)}" text-anchor="middle" dominant-baseline="central" class="bf-name"${attrs}>${escapeXml(rawName[b])}</text>`
          );
      } else if (labelMode === "horizontal" && rawName) {
        let clipId = `bf-clip-${cell.index}`, attrs = `${colorFillAttr}${buildStyle(13)}`;
        parts.push(
          `<clipPath id="${clipId}"><rect x="${fmt(x + 2)}" y="${fmt(boxY + 2)}" width="${fmt(Math.max(0, w - 4))}" height="${fmt(boxH - 4)}" /></clipPath>`
        ), parts.push(
          `<text x="${fmt(cx)}" y="${fmt(boxY + boxH / 2)}" text-anchor="middle" dominant-baseline="central" class="bf-name"${attrs} clip-path="url(#${clipId})">${escapeXml(rawName)}</text>`
        );
      } else if (labelMode === "vertical" && rawName) {
        let clipId = `bf-clip-${cell.index}`, cy = boxY + boxH / 2, attrs = `${colorFillAttr}${buildStyle(11.5)}`;
        parts.push(
          `<clipPath id="${clipId}"><rect x="${fmt(x + 1.5)}" y="${fmt(boxY + 2)}" width="${fmt(Math.max(0, w - 3))}" height="${fmt(boxH - 4)}" /></clipPath>`
        ), parts.push(
          `<g clip-path="url(#${clipId})"><text x="${fmt(cx)}" y="${fmt(cy)}" text-anchor="middle" dominant-baseline="central" transform="rotate(-90 ${fmt(cx)} ${fmt(cy)})" class="bf-name-vert"${attrs}>${escapeXml(rawName)}</text></g>`
        );
      }
    }
    for (let co of lane.callouts) {
      co.hasLeader && (co.hasDot && parts.push(`<circle cx="${fmt(co.anchorX)}" cy="${fmt(co.boxBottom)}" r="2.2" fill="${pal.leader}" />`), co.kind === "centered" ? parts.push(
        `<line x1="${fmt(co.anchorX)}" y1="${fmt(co.boxBottom)}" x2="${fmt(co.anchorX)}" y2="${fmt(co.topY - 4)}" stroke="${pal.leader}" stroke-width="1" />`
      ) : parts.push(
        `<polyline points="${fmt(co.anchorX)},${fmt(co.boxBottom)} ${fmt(co.anchorX)},${fmt(co.elbowY)} ${fmt(co.elbowEndX)},${fmt(co.elbowY)}" fill="none" stroke="${pal.leader}" stroke-width="1" stroke-linejoin="round" />`
      ));
      let lineY = co.topY + 11;
      if (co.attrText) {
        let aDecls = [];
        co.attrColor && aDecls.push(`fill:${co.attrColor}`), co.attrBold && aDecls.push("font-weight:700"), co.attrItalic && aDecls.push("font-style:italic");
        let aFill = co.attrColor ? ` fill="${co.attrColor}"` : "", aStyle = aDecls.length ? ` style="${aDecls.join(";")}"` : "";
        parts.push(
          `<text x="${fmt(co.textX)}" y="${fmt(lineY)}" text-anchor="${co.textAnchor}" class="bf-attr"${aFill}${aStyle}>${escapeXml(co.attrText)}</text>`
        ), lineY += 15;
      }
      for (let line of co.noteLines)
        parts.push(
          `<text x="${fmt(co.textX)}" y="${fmt(lineY)}" text-anchor="${co.textAnchor}" class="bf-note">${escapeXml(line)}</text>`
        ), lineY += 15;
    }
  }
  if (plan.table) {
    let t = plan.table, cols = t.columns, xEnd = t.x + t.width;
    parts.push(`<rect x="${fmt(t.x)}" y="${fmt(t.y)}" width="${fmt(t.width)}" height="${fmt(t.headerHeight)}" fill="${pal.tblHeaderBg}" />`), parts.push(`<line x1="${fmt(t.x)}" y1="${fmt(t.y)}" x2="${fmt(xEnd)}" y2="${fmt(t.y)}" stroke="${pal.tblBorder}" stroke-width="1" />`), parts.push(`<line x1="${fmt(t.x)}" y1="${fmt(t.y + t.headerHeight)}" x2="${fmt(xEnd)}" y2="${fmt(t.y + t.headerHeight)}" stroke="${pal.tblBorder}" stroke-width="1" />`);
    let hdrCy = t.y + t.headerHeight / 2;
    parts.push(`<text x="${fmt(cols.bitsX)}" y="${fmt(hdrCy)}" dominant-baseline="central" class="bf-tbl-hdr">${t.firstColHeader}</text>`), parts.push(`<text x="${fmt(cols.fieldSwatchX)}" y="${fmt(hdrCy)}" dominant-baseline="central" class="bf-tbl-hdr">Field</text>`), cols.showAttrCols && (parts.push(`<text x="${fmt(cols.accessX)}" y="${fmt(hdrCy)}" dominant-baseline="central" class="bf-tbl-hdr">Access</text>`), parts.push(`<text x="${fmt(cols.resetX)}" y="${fmt(hdrCy)}" dominant-baseline="central" class="bf-tbl-hdr">Reset</text>`)), parts.push(`<text x="${fmt(cols.descX)}" y="${fmt(hdrCy)}" dominant-baseline="central" class="bf-tbl-hdr">Description</text>`), t.rows.forEach((row, rIdx) => {
      let swatchFill = row.reserved ? "url(#bf-rsvd-hatch)" : getBitfieldFill(row.color, options.theme), firstLineCy = row.height <= 30 ? row.y + row.height / 2 : row.y + 14, dividerColor = rIdx === t.rows.length - 1 ? pal.tblBorder : pal.tblDivider;
      if (parts.push(`<text x="${fmt(cols.bitsX)}" y="${fmt(firstLineCy)}" dominant-baseline="central" class="bf-tbl-bits">${escapeXml(row.rangeText)}</text>`), parts.push(
        `<rect x="${fmt(cols.fieldSwatchX)}" y="${fmt(firstLineCy - 5)}" width="10" height="10" rx="2" fill="${swatchFill}" stroke="${pal.tblSwatchBorder}" stroke-width="0.8" />`
      ), parts.push(
        `<text x="${fmt(cols.fieldNameX)}" y="${fmt(firstLineCy)}" dominant-baseline="central" class="bf-tbl-name"${row.reserved ? ` fill="${pal.muted}"` : ""}>${escapeXml(row.name)}</text>`
      ), cols.showAttrCols) {
        let aDecls = [];
        row.attrColor && aDecls.push(`fill:${row.attrColor}`), row.attrBold && aDecls.push("font-weight:700"), row.attrItalic && aDecls.push("font-style:italic");
        let aFill = row.attrColor ? ` fill="${row.attrColor}"` : "", aStyle = aDecls.length ? ` style="${aDecls.join(";")}"` : "", attrCls = row.reserved && !row.attrColor ? "bf-tbl-attr-rsvd" : "bf-tbl-attr";
        parts.push(
          `<text x="${fmt(cols.accessX)}" y="${fmt(firstLineCy)}" dominant-baseline="central" class="${attrCls}"${aFill}${aStyle}>${escapeXml(row.attr)}</text>`
        ), parts.push(
          `<text x="${fmt(cols.resetX)}" y="${fmt(firstLineCy)}" dominant-baseline="central" class="bf-tbl-reset">${escapeXml(row.reset)}</text>`
        );
      }
      row.descLines.forEach((line, lIdx) => {
        let ly = row.descLines.length === 1 && row.height <= 30 ? row.y + row.height / 2 : row.y + 14 + lIdx * 16;
        parts.push(
          `<text x="${fmt(cols.descX)}" y="${fmt(ly)}" dominant-baseline="central" class="bf-tbl-desc">${escapeXml(line)}</text>`
        );
      }), parts.push(`<line x1="${fmt(t.x)}" y1="${fmt(row.y + row.height)}" x2="${fmt(xEnd)}" y2="${fmt(row.y + row.height)}" stroke="${dividerColor}" stroke-width="1" />`);
    });
  }
  return parts.push("</svg>"), parts.join(`
`);
}

// src/model/defaults.ts
var CLOCK_COLOR = "#181c22", BIT_DEFAULT_COLOR = "#0f62fe";
function createSerdesTemplate() {
  return {
    title: "SerDes 4:1 Mux Timing",
    signals: [
      {
        id: "clk2",
        name: "CLK_DIV2",
        kind: "clock",
        period: 4,
        high: 2,
        delay: 0,
        color: CLOCK_COLOR,
        clockArrows: { r1: "up", r3: "up" }
      },
      {
        id: "en",
        name: "TX_EN",
        kind: "bit",
        bitEdgeStyle: "vertical",
        period: 8,
        high: 4,
        delay: 0,
        color: "#0f62fe",
        transitions: [
          { time: 0, level: "0" },
          { time: 3, level: "1" },
          { time: 27, level: "0" }
        ]
      },
      {
        id: "d02",
        name: "D02",
        kind: "data",
        period: 8,
        high: 4,
        delay: 1,
        color: DATA_CELL_COLORS[0].value,
        cellLabels: { 0: "", 1: "D0\u2080", 2: "D2\u2080", 3: "D0\u2081" },
        cellKinds: { 0: "X" }
      },
      {
        id: "d13",
        name: "D13",
        kind: "data",
        period: 8,
        high: 4,
        delay: 3,
        color: DATA_CELL_COLORS[1].value,
        cellLabels: { 0: "", 1: "D1\u2080", 2: "D3\u2080", 3: "D1\u2081" },
        cellKinds: { 0: "X" }
      },
      {
        id: "fclk",
        name: "FCLK",
        kind: "clock",
        period: 16,
        high: 8,
        delay: 0,
        color: CLOCK_COLOR
      },
      {
        id: "dout",
        name: "Dout",
        kind: "data",
        period: 2,
        high: 1,
        delay: 0,
        color: DATA_CELL_COLORS[0].value,
        cellLabels: {
          2: "D0\u2080",
          3: "D1\u2080",
          4: "D2\u2080",
          5: "D3\u2080",
          6: "D0\u2081",
          7: "D1\u2081",
          8: "D2\u2081",
          9: "D3\u2081",
          10: "D0\u2082",
          11: "D1\u2082",
          12: "D2\u2082",
          13: "D3\u2082"
        },
        cellColors: {
          2: DATA_CELL_COLORS[0].value,
          3: DATA_CELL_COLORS[1].value,
          4: DATA_CELL_COLORS[2].value,
          5: DATA_CELL_COLORS[3].value,
          6: DATA_CELL_COLORS[0].value,
          7: DATA_CELL_COLORS[1].value,
          8: DATA_CELL_COLORS[2].value,
          9: DATA_CELL_COLORS[3].value,
          10: DATA_CELL_COLORS[0].value,
          11: DATA_CELL_COLORS[1].value,
          12: DATA_CELL_COLORS[2].value,
          13: DATA_CELL_COLORS[3].value
        },
        cellGroups: [
          { start: 0, end: 2, label: "IDLE", color: "#5c6672", cellKind: "Z" },
          { start: 14, end: 16, label: "IDLE", color: "#5c6672", cellKind: "Z" }
        ]
      }
    ],
    duration: 32,
    snap: 0.5,
    unit: "ns",
    cursors: [
      { id: "cursor-a", name: "A", time: 4, color: "#0f62fe" },
      { id: "cursor-b", name: "B", time: 12, color: "#d9480f" }
    ],
    cursorPair: ["cursor-a", "cursor-b"],
    annotations: [
      {
        id: "ann-tsu",
        kind: "dimension",
        fromSignalId: "en",
        fromTime: 3,
        toSignalId: "clk2",
        toTime: 4,
        label: "t\u209B\u1D64",
        showDelta: !0,
        color: "#0041c4",
        offset: 48
      },
      {
        id: "ann-tco",
        kind: "causal",
        fromSignalId: "clk2",
        fromTime: 12,
        toSignalId: "dout",
        toTime: 12,
        label: "t_co",
        showDelta: !1,
        color: "#cc3b3b",
        offset: 18
      }
    ]
  };
}
function createSpiTemplate() {
  return {
    title: "SPI Mode-0 Transaction",
    signals: [
      {
        id: "cs_n",
        name: "CS_N",
        kind: "bit",
        bitEdgeStyle: "vertical",
        period: 10,
        high: 5,
        delay: 0,
        color: "#cc3b3b",
        transitions: [
          { time: 0, level: "1" },
          { time: 4, level: "0" },
          { time: 44, level: "1" }
        ]
      },
      {
        id: "sclk",
        name: "SCLK",
        kind: "clock",
        period: 4,
        high: 2,
        delay: 6,
        color: CLOCK_COLOR,
        clockArrows: { r0: "up", r1: "up", r2: "up", r3: "up" }
      },
      {
        id: "mosi",
        name: "MOSI",
        kind: "data",
        period: 4,
        high: 2,
        delay: 4,
        color: "#1f77b4",
        cellLabels: { 1: "CMD[7]", 2: "CMD[6]", 3: "CMD[5]", 4: "CMD[4]", 5: "D[3]", 6: "D[2]", 7: "D[1]", 8: "D[0]" },
        cellKinds: { 0: "Z", 9: "X", 10: "Z", 11: "Z" },
        cellGroups: [{ start: 10, end: 12, label: "", color: "#5c6672", cellKind: "Z" }]
      },
      {
        id: "miso",
        name: "MISO",
        kind: "data",
        period: 4,
        high: 2,
        delay: 4,
        color: "#2a8f4c",
        cellLabels: { 5: "R[3]", 6: "R[2]", 7: "R[1]", 8: "R[0]" },
        cellGroups: [
          { start: 0, end: 5, label: "Hi-Z", color: "#5c6672", cellKind: "Z" },
          { start: 9, end: 12, label: "Hi-Z", color: "#5c6672", cellKind: "Z" }
        ]
      }
    ],
    duration: 48,
    snap: 0.5,
    unit: "ns",
    cursors: [
      { id: "cursor-a", name: "A", time: 4, color: "#0f62fe" },
      { id: "cursor-b", name: "B", time: 6, color: "#d9480f" }
    ],
    cursorPair: ["cursor-a", "cursor-b"],
    annotations: [
      {
        id: "ann-css",
        kind: "dimension",
        fromSignalId: "cs_n",
        fromTime: 4,
        toSignalId: "sclk",
        toTime: 6,
        label: "t_css",
        showDelta: !0,
        color: "#0f62fe",
        offset: 0
      },
      {
        id: "ann-tvalid",
        kind: "dimension",
        fromSignalId: "mosi",
        fromTime: 4,
        toSignalId: "sclk",
        toTime: 6,
        label: "t\u209B\u1D64",
        showDelta: !0,
        color: "#2a8f4c",
        offset: 0
      }
    ]
  };
}
function createAxiTemplate() {
  return {
    title: "AXI4-Lite Write Handshake",
    signals: [
      {
        id: "aclk",
        name: "ACLK",
        kind: "clock",
        period: 4,
        high: 2,
        delay: 0,
        color: CLOCK_COLOR,
        clockArrows: { r2: "up", r4: "up", r5: "up" }
      },
      {
        id: "aresetn",
        name: "ARESETn",
        kind: "bit",
        bitEdgeStyle: "vertical",
        period: 4,
        high: 2,
        delay: 0,
        color: "#cc3b3b",
        transitions: [
          { time: 0, level: "0" },
          { time: 4, level: "1" }
        ]
      },
      {
        id: "awvalid",
        name: "AWVALID",
        kind: "bit",
        bitEdgeStyle: "vertical",
        period: 4,
        high: 2,
        delay: 0,
        color: "#0f62fe",
        transitions: [
          { time: 0, level: "0" },
          { time: 8.5, level: "1" },
          { time: 16.5, level: "0" }
        ]
      },
      {
        id: "awready",
        name: "AWREADY",
        kind: "bit",
        bitEdgeStyle: "vertical",
        period: 4,
        high: 2,
        delay: 0,
        color: "#2a8f4c",
        transitions: [
          { time: 0, level: "0" },
          { time: 12.5, level: "1" },
          { time: 16.5, level: "0" }
        ]
      },
      {
        id: "awaddr",
        name: "AWADDR",
        kind: "data",
        period: 4,
        high: 2,
        delay: 0.5,
        color: "#1f77b4",
        cellGroups: [
          { start: 0, end: 2, label: "", color: "#5c6672", cellKind: "X" },
          { start: 2, end: 4, label: "0x4000_0100", color: "#1f77b4", cellKind: "data" },
          { start: 4, end: 8, label: "", color: "#5c6672", cellKind: "X" }
        ]
      },
      {
        id: "wdata",
        name: "WDATA",
        kind: "data",
        period: 4,
        high: 2,
        delay: 0.5,
        color: "#7442b8",
        cellGroups: [
          { start: 0, end: 3, label: "", color: "#5c6672", cellKind: "X" },
          { start: 3, end: 5, label: "0xDEAD_BEEF", color: "#7442b8", cellKind: "data" },
          { start: 5, end: 8, label: "", color: "#5c6672", cellKind: "X" }
        ]
      }
    ],
    duration: 32,
    snap: 0.5,
    unit: "ns",
    cursors: [
      { id: "cursor-a", name: "A", time: 16, color: "#0f62fe" },
      { id: "cursor-b", name: "B", time: 20, color: "#d9480f" }
    ],
    cursorPair: ["cursor-a", "cursor-b"],
    annotations: [
      {
        id: "ann-hs",
        kind: "causal",
        fromSignalId: "aclk",
        fromTime: 16,
        toSignalId: "awaddr",
        toTime: 16.5,
        label: "Handshake",
        showDelta: !1,
        color: "#0f62fe",
        offset: 0
      },
      {
        id: "ann-wait",
        kind: "dimension",
        fromSignalId: "awvalid",
        fromTime: 8.5,
        toSignalId: "awready",
        toTime: 16.5,
        label: "t_wait",
        showDelta: !0,
        color: "#c96a12",
        offset: 0
      }
    ]
  };
}
function createBlankTemplate() {
  return {
    title: "Untitled Timing Diagram",
    signals: [
      { id: "clk", name: "CLK", kind: "clock", period: 4, high: 2, delay: 0, color: CLOCK_COLOR },
      {
        id: "en",
        name: "EN",
        kind: "bit",
        bitEdgeStyle: "vertical",
        period: 4,
        high: 2,
        delay: 0,
        color: BIT_DEFAULT_COLOR,
        transitions: [
          { time: 0, level: "0" },
          { time: 4, level: "1" },
          { time: 20, level: "0" }
        ]
      },
      {
        id: "data",
        name: "DATA",
        kind: "data",
        period: 4,
        high: 2,
        delay: 0,
        color: DATA_CELL_COLORS[0].value,
        cellLabels: { 1: "D0", 2: "D1", 3: "D2", 4: "D3" },
        cellKinds: { 0: "X" }
      }
    ],
    duration: 32,
    snap: 0.5,
    unit: "ns",
    cursors: [
      { id: "cursor-a", name: "A", time: 4, color: "#0f62fe" },
      { id: "cursor-b", name: "B", time: 12, color: "#d9480f" }
    ],
    cursorPair: ["cursor-a", "cursor-b"],
    annotations: []
  };
}
var TEMPLATE_PRESETS = [
  { id: "serdes", name: "SerDes 4:1 Mux", subtitle: "\u591A\u76F8\u65F6\u949F + \u4F7F\u80FD + \u6570\u636E\u603B\u7EBF + \u65F6\u5E8F\u6807\u6CE8", document: createSerdesTemplate },
  { id: "spi", name: "SPI Mode-0", subtitle: "\u7247\u9009\u63A7\u5236 + \u4E32\u884C\u65F6\u949F + \u9AD8\u963B\u6001 Hi-Z \u603B\u7EBF", document: createSpiTemplate },
  { id: "axi", name: "AXI4-Lite Write", subtitle: "\u590D\u4F4D + VALID/READY \u63E1\u624B + \u56E0\u679C\u7BAD\u5934", document: createAxiTemplate },
  { id: "blank", name: "\u7A7A\u767D\u6A21\u677F", subtitle: "\u57FA\u7840 CLK / EN / DATA \u8D77\u6B65\u753B\u5E03", document: createBlankTemplate }
];

// src/model/time-view.ts
function viewLabel(value, span) {
  let digits = Math.min(9, Math.max(3, 3 - Math.floor(Math.log10(span))));
  return String(Number(value.toFixed(digits)));
}

// src/model/geometry.ts
var ROW_HEIGHT = 56, BASE_HEADER_HEIGHT = 44, LABEL_WIDTH = 128, RIGHT_PAD = 36, BOTTOM_PAD = 24;
function makeTimeMapper(viewStart, viewEnd, plotLeft, plotWidth) {
  let span = Math.max(1e-9, viewEnd - viewStart);
  return (time) => plotLeft + (time - viewStart) / span * plotWidth;
}
function getNiceTickStep(span, targetTicks = 10) {
  let roughStep = Math.max(1e-9, span) / Math.max(2, targetTicks), magnitude = 10 ** Math.floor(Math.log10(roughStep)), normalized = roughStep / magnitude;
  return (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) * magnitude;
}
function buildTicks(viewStart, viewEnd, targetTicks = 10) {
  let step = getNiceTickStep(viewEnd - viewStart, targetTicks), firstIndex = Math.ceil(viewStart / step - 1e-9), ticks = [];
  for (let i = firstIndex; i < firstIndex + 40; i += 1) {
    let t = Number((i * step).toFixed(9));
    if (t > viewEnd + step * 1e-3) break;
    t >= viewStart - step * 1e-3 && ticks.push(t);
  }
  return ticks;
}
function buildClockWavePath(transitions, duration, rowTop, toX, viewStart = 0, viewEnd = duration) {
  let highY = rowTop + 16, lowY = rowTop + 40, level = 0, path = "";
  for (let transition of transitions) {
    if (transition.time < viewStart) {
      level = transition.level;
      continue;
    }
    if (transition.time > viewEnd) break;
    path || (path = `M ${toX(viewStart)} ${level ? highY : lowY}`);
    let tx = toX(transition.time);
    path += ` H ${tx}`, transition.level !== level && (path += ` V ${transition.level ? highY : lowY}`, level = transition.level);
  }
  return path || (path = `M ${toX(viewStart)} ${level ? highY : lowY}`), path += ` H ${toX(viewEnd)}`, path;
}
function buildDataSegments(signal, duration, rowTop, toX, viewStart = 0, viewEnd = duration) {
  let topY = rowTop + 16, middleY = rowTop + 28, bottomY = rowTop + 40, boundaries = buildDataBoundaries(signal, duration), cellCount = boundaries.length - 1;
  return buildDataCellRuns(signal, cellCount).filter((run) => boundaries[run.end] > viewStart && boundaries[run.start] < viewEnd).map((run) => {
    let startTime = boundaries[run.start], endTime = boundaries[run.end], visibleLeft = toX(Math.max(viewStart, startTime)), visibleRight = toX(Math.min(viewEnd, endTime)), startX = Math.max(visibleLeft - 10, toX(startTime)), endX = Math.min(visibleRight + 10, toX(endTime)), width = Math.max(0, endX - startX), cellKind = getDataCellKind(signal, run.start), shoulder = Math.min(4.8, width / 4), leftX = startTime === 0 ? startX : startX + shoulder, rightX = endTime === duration ? endX : endX - shoulder, upperStartY = startTime === 0 ? topY : middleY, lowerStartY = startTime === 0 ? bottomY : middleY, upperEndY = endTime === duration ? topY : middleY, lowerEndY = endTime === duration ? bottomY : middleY, envelopePath = cellKind === "Z" ? "" : [
      `M ${startX} ${upperStartY} L ${leftX} ${topY} H ${rightX} L ${endX} ${upperEndY}`,
      `M ${startX} ${lowerStartY} L ${leftX} ${bottomY} H ${rightX} L ${endX} ${lowerEndY}`
    ].join(" "), fillPolygon = cellKind === "Z" ? "" : `M ${startX} ${upperStartY} L ${leftX} ${topY} H ${rightX} L ${endX} ${upperEndY} L ${endX} ${lowerEndY} L ${rightX} ${bottomY} H ${leftX} L ${startX} ${lowerStartY} Z`, zLinePath = cellKind === "Z" ? `M ${startX} ${middleY} H ${endX}` : "", labelInset = Math.min(9, Math.max(3, width / 4));
    return {
      segmentIndex: run.start,
      cellEnd: run.end,
      cellCount,
      startTime,
      endTime,
      startX,
      endX,
      merged: run.merged,
      label: getDataCellLabel(signal, run.start),
      color: getDataCellColor(signal, run.start),
      cellKind,
      envelopePath,
      fillPolygon,
      zLinePath,
      showLabel: visibleRight - visibleLeft >= 24,
      labelX: (visibleLeft + (startTime <= viewStart ? 0 : labelInset) + visibleRight - (endTime >= viewEnd ? 0 : labelInset)) / 2,
      labelY: middleY
    };
  });
}
function buildBitGeometry(signal, duration, rowTop, toX, viewStart = 0, viewEnd = duration) {
  let highY = rowTop + 16, midY = rowTop + 28, lowY = rowTop + 40, minX = toX(viewStart) - 10, maxX = toX(viewEnd) + 10, rawSegments = buildBitSegments(signal.transitions, duration).filter((seg) => toX(seg.end) >= minX && toX(seg.start) <= maxX), strokeParts = [], zParts = [], xRects = [], transitions = [], levelY = (level) => level === "1" ? highY : level === "0" ? lowY : midY;
  return {
    segments: rawSegments.map((seg, i) => {
      let startX = Math.max(minX, toX(seg.start)), endX = Math.min(maxX, toX(seg.end)), prev = i > 0 ? rawSegments[i - 1] : null, next = i + 1 < rawSegments.length ? rawSegments[i + 1] : null, segW = Math.max(0, endX - startX);
      i > 0 && transitions.push({ index: seg.index, time: seg.start, x: startX });
      let sloped = signal.bitEdgeStyle !== "vertical" && seg.level !== "X", slantIn = sloped && prev && prev.level !== "X" ? Math.min(3, segW / 3, Math.max(0, startX - toX(prev.start)) / 3) : 0, slantOut = sloped && next && next.level !== "X" ? Math.min(3, segW / 3, Math.max(0, toX(next.end) - endX) / 3) : 0;
      if (seg.level === "0" || seg.level === "1") {
        let y = levelY(seg.level);
        if (prev && (prev.level === "0" || prev.level === "1" || prev.level === "Z")) {
          let py = levelY(prev.level);
          strokeParts.push(`M ${startX - slantIn} ${py} L ${startX + slantIn} ${y} H ${endX - slantOut}`);
        } else
          strokeParts.push(`M ${startX} ${y} H ${endX - slantOut}`);
        next || strokeParts.push(`M ${endX - slantOut} ${y} H ${endX}`);
      } else seg.level === "Z" ? (prev && (prev.level === "0" || prev.level === "1") && strokeParts.push(`M ${startX - slantIn} ${levelY(prev.level)} L ${startX + slantIn} ${midY}`), zParts.push(`M ${startX + slantIn} ${midY} H ${endX - slantOut}`), next || zParts.push(`M ${endX - slantOut} ${midY} H ${endX}`)) : seg.level === "X" && xRects.push({
        x: startX,
        y: highY,
        width: segW,
        height: lowY - highY,
        index: seg.index
      });
      return {
        index: seg.index,
        startTime: seg.start,
        endTime: seg.end,
        startX,
        endX,
        level: seg.level
      };
    }),
    strokePath: strokeParts.join(" "),
    zPath: zParts.join(" "),
    xRects,
    transitions
  };
}

// src/model/rich-text.ts
var UNICODE_SUB_TO_ASCII = {
  "\u208B": "-",
  "\u208A": "+",
  "\u2080": "0",
  "\u2081": "1",
  "\u2082": "2",
  "\u2083": "3",
  "\u2084": "4",
  "\u2085": "5",
  "\u2086": "6",
  "\u2087": "7",
  "\u2088": "8",
  "\u2089": "9",
  "\u2090": "a",
  "\u2091": "e",
  "\u2095": "h",
  "\u1D62": "i",
  "\u2C7C": "j",
  "\u2096": "k",
  "\u2097": "l",
  "\u2098": "m",
  "\u2099": "n",
  "\u2092": "o",
  "\u209A": "p",
  "\u1D63": "r",
  "\u209B": "s",
  "\u209C": "t",
  "\u1D64": "u",
  "\u1D65": "v",
  "\u2093": "x"
}, UNICODE_SUB_REGEX = /[₋₊₀-₉ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ]+/g;
function pushRun(runs, text, sub = !1, italic = !1) {
  if (!text) return;
  let last = runs[runs.length - 1];
  last && !!last.sub === sub && !!last.italic === italic ? last.text += text : runs.push({ text, ...sub ? { sub: !0 } : {}, ...italic ? { italic: !0 } : {} });
}
function appendWithUnicodeSubs(runs, segment, italicizeLeadingT) {
  let cursor = 0;
  UNICODE_SUB_REGEX.lastIndex = 0;
  let match;
  for (; (match = UNICODE_SUB_REGEX.exec(segment)) !== null; ) {
    let before = segment.slice(cursor, match.index);
    italicizeLeadingT && /(^|[\s(=+\-])([tT])$/.test(before) ? (pushRun(runs, before.slice(0, -1), !1, !1), pushRun(runs, before.slice(-1), !1, !0)) : pushRun(runs, before, !1, !1);
    let ascii = [...match[0]].map((ch) => UNICODE_SUB_TO_ASCII[ch] ?? ch).join("");
    pushRun(runs, ascii, !0, !1), cursor = match.index + match[0].length;
  }
  pushRun(runs, segment.slice(cursor), !1, !1);
}
function parseRichText(text, parseTimingNotation = !1) {
  if (!text) return [];
  let runs = [];
  if (!parseTimingNotation)
    return appendWithUnicodeSubs(runs, text, !1), runs;
  let timingRegex = /(^|[\s(=+\-])([tT])_([A-Za-z0-9]+)/g, cursor = 0, match;
  for (; (match = timingRegex.exec(text)) !== null; ) {
    let prefix = match[1], sym = match[2], sub = match[3], before = text.slice(cursor, match.index) + prefix;
    appendWithUnicodeSubs(runs, before, !0), pushRun(runs, sym, !1, !0), pushRun(runs, sub, !0, !1), cursor = match.index + match[0].length;
  }
  return appendWithUnicodeSubs(runs, text.slice(cursor), !0), runs;
}
function estimateRichTextWidth(text, charWidth, parseTimingNotation = !1) {
  let runs = parseRichText(text, parseTimingNotation), total = 0;
  for (let run of runs) {
    let scale = run.sub ? 0.74 : 1;
    for (let ch of run.text) {
      let wide = ch.charCodeAt(0) > 11903 ? 1.65 : 1;
      total += charWidth * scale * wide;
    }
  }
  return total;
}
function escapeXml2(value) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}
function renderRichSvgSpans(text, parseTimingNotation = !1, subDy = 2.6) {
  let runs = parseRichText(text, parseTimingNotation), inSub = !1, out = "";
  for (let run of runs) {
    let isSub = !!run.sub, attrs = [];
    isSub && !inSub ? (attrs.push(`dy="${subDy}"`, 'font-size="74%"'), inSub = !0) : !isSub && inSub && (attrs.push(`dy="${-subDy}"`), inSub = !1), run.italic && attrs.push('font-style="italic"');
    let content = escapeXml2(run.text);
    out += attrs.length ? `<tspan ${attrs.join(" ")}>${content}</tspan>` : content;
  }
  return out;
}

// src/model/export.ts
function escapeXml3(value) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}
function buildExportSvg(doc, options) {
  let visibleSignals = doc.signals.filter((s) => !s.hidden), viewStart = options.viewStart ?? 0, viewEnd = options.viewEnd ?? doc.duration, span = viewEnd - viewStart, totalWidth = Math.max(760, options.width ?? 1200), plotLeft = LABEL_WIDTH, plotWidth = totalWidth - LABEL_WIDTH - RIGHT_PAD, toX = makeTimeMapper(viewStart, viewEnd, plotLeft, plotWidth), uLabel = unitLabel(doc.unit), cursorLayout = options.includeCursors ? layoutCursorMarkers(doc.cursors, viewStart, viewEnd, plotLeft, plotWidth, uLabel) : { markers: [], laneCount: 1 }, titleHeight = options.includeTitle && doc.title.trim() ? 36 : 0, headerHeight = titleHeight + BASE_HEADER_HEIGHT + (options.includeCursors ? (cursorLayout.laneCount - 1) * 24 : 0), totalHeight = headerHeight + Math.max(1, visibleSignals.length) * ROW_HEIGHT + BOTTOM_PAD, palette = options.theme === "dark" ? {
    bg: "#141820",
    name: "#7eb6ff",
    text: "#e6ebf2",
    cellText: "#f3f6fa",
    muted: "#8592a6",
    grid: "#283142",
    axis: "#525e74",
    rowSep: "#1c222e",
    clock: "#eef2f7",
    busStroke: "#dfe5ee",
    zStroke: "#9aa6b8",
    xFill: "#1b212c",
    xHatch: "rgba(255, 255, 255, 0.38)",
    xStroke: "#dfe5ee",
    pillBg: "#1a202c"
  } : {
    bg: "#ffffff",
    name: "#0041c4",
    text: "#14181f",
    cellText: "#111111",
    muted: "#6c7788",
    grid: "#cfd6e0",
    axis: "#9aa3b2",
    rowSep: "#f1f3f6",
    clock: "#000000",
    busStroke: "#000000",
    zStroke: "#374151",
    xFill: "#f6f7f9",
    xHatch: "rgba(0, 0, 0, 0.45)",
    xStroke: "#000000",
    pillBg: "#ffffff"
  }, parts = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="${totalHeight}" viewBox="0 0 ${totalWidth} ${totalHeight}">`
  ), parts.push("<defs>"), parts.push(
    `<pattern id="wb-hatch-x" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="${palette.xFill}" /><line x1="0" y1="0" x2="0" y2="6" stroke="${palette.xHatch}" stroke-width="0.7" /></pattern>`
  ), parts.push(
    `<clipPath id="wb-plot-clip"><rect x="${plotLeft}" y="${titleHeight}" width="${plotWidth}" height="${totalHeight - titleHeight}" /></clipPath>`
  ), parts.push("</defs>"), parts.push("<style>"), parts.push(
    `.wb-title{font:500 14px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;fill:${palette.text}}.wb-tick{font:400 11px "Helvetica Neue",Helvetica,Arial,sans-serif;fill:${palette.muted}}.wb-name{font:400 14px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;fill:${palette.name}}.wb-meta{font:400 10px "Helvetica Neue",Helvetica,Arial,sans-serif;fill:${palette.muted}}.wb-cell{font:400 13px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;fill:${palette.cellText}}.wb-ann{font:400 12px "Helvetica Neue",Helvetica,Arial,sans-serif}.wb-cur{font:500 11px "Helvetica Neue",Helvetica,Arial,sans-serif}`
  ), parts.push("</style>"), parts.push(`<rect width="${totalWidth}" height="${totalHeight}" fill="${palette.bg}" />`), titleHeight > 0 && (parts.push(`<text x="18" y="24" class="wb-title">${escapeXml3(doc.title)}</text>`), parts.push(
    `<text x="${totalWidth - RIGHT_PAD}" y="24" text-anchor="end" class="wb-meta">${viewLabel(viewStart, span)}\u2013${viewLabel(viewEnd, span)} ${escapeXml3(uLabel)} \xB7 WaveBench</text>`
  ));
  let ticks = buildTicks(viewStart, viewEnd, 10), axisY = headerHeight - 8;
  for (let tick of ticks) {
    let x = toX(tick);
    options.includeGrid && parts.push(
      `<line x1="${x}" y1="${axisY}" x2="${x}" y2="${totalHeight - BOTTOM_PAD + 6}" stroke="${palette.grid}" stroke-width="1" stroke-dasharray="1 3" />`
    ), parts.push(`<line x1="${x}" y1="${axisY - 4}" x2="${x}" y2="${axisY}" stroke="${palette.axis}" stroke-width="1" />`), parts.push(`<text x="${x}" y="${titleHeight + 15}" text-anchor="middle" class="wb-tick">${viewLabel(tick, span)}</text>`);
  }
  parts.push(`<text x="${plotLeft + plotWidth + 8}" y="${titleHeight + 15}" class="wb-tick">${escapeXml3(uLabel)}</text>`), parts.push(`<line x1="${plotLeft}" y1="${titleHeight + 20}" x2="${plotLeft}" y2="${totalHeight - BOTTOM_PAD + 6}" stroke="${palette.axis}" stroke-width="1" />`), parts.push(`<line x1="${plotLeft}" y1="${axisY}" x2="${plotLeft + plotWidth}" y2="${axisY}" stroke="${palette.axis}" stroke-width="1" />`);
  let rowIndexMap = /* @__PURE__ */ new Map();
  if (visibleSignals.forEach((signal, index) => {
    rowIndexMap.set(signal.id, index);
    let rowTop = headerHeight + index * ROW_HEIGHT, rowMidY = rowTop + 28;
    parts.push(`<line x1="12" y1="${rowTop + ROW_HEIGHT}" x2="${totalWidth - RIGHT_PAD}" y2="${rowTop + ROW_HEIGHT}" stroke="${palette.rowSep}" stroke-width="1" />`);
    let nameFill = signal.nameColor ?? doc.signalNameColor, nameBold = signal.nameBold ?? doc.signalNameBold ?? !1, nameItalic = signal.nameItalic ?? doc.signalNameItalic ?? !1, nameDecls = [];
    nameFill && nameDecls.push(`fill:${nameFill}`), nameBold && nameDecls.push("font-weight:700"), nameItalic && nameDecls.push("font-style:italic");
    let nameFillAttr = nameFill ? ` fill="${nameFill}"` : "", nameStyleAttr = nameDecls.length ? ` style="${nameDecls.join(";")}"` : "";
    if (parts.push(`<text x="${plotLeft - 14}" y="${rowMidY}" text-anchor="end" dominant-baseline="central" class="wb-name"${nameFillAttr}${nameStyleAttr}>${escapeXml3(signal.name)}</text>`), parts.push('<g clip-path="url(#wb-plot-clip)">'), signal.kind === "clock") {
      let edges = buildClockEdges(signal, doc.duration, viewStart, viewEnd), d = buildClockWavePath(edges, doc.duration, rowTop, toX, viewStart, viewEnd);
      if (parts.push(`<path d="${d}" fill="none" stroke="${palette.clock}" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="miter" />`), signal.clockArrows)
        for (let edge of edges) {
          if (edge.key === "seed") continue;
          let dir = signal.clockArrows[edge.key];
          if (!dir) continue;
          let ex = toX(edge.time);
          parts.push(
            `<path d="${buildClockArrowPath(dir)}" fill="${palette.clock}" transform="translate(${ex} ${rowTop + 16}) scale(1.2)" />`
          );
        }
    } else if (signal.kind === "bit") {
      let geom = buildBitGeometry(signal, doc.duration, rowTop, toX, viewStart, viewEnd);
      for (let rect of geom.xRects)
        parts.push(
          `<rect x="${rect.x}" y="${rect.y}" width="${rect.width}" height="${rect.height}" fill="url(#wb-hatch-x)" stroke="${palette.xStroke}" stroke-width="1.15" />`
        );
      geom.zPath && parts.push(`<path d="${geom.zPath}" fill="none" stroke="${palette.zStroke}" stroke-width="1.15" stroke-linecap="round" />`), geom.strokePath && parts.push(`<path d="${geom.strokePath}" fill="none" stroke="${palette.clock}" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="miter" />`);
    } else {
      let segments = buildDataSegments(signal, doc.duration, rowTop, toX, viewStart, viewEnd);
      for (let seg of segments)
        if (seg.cellKind === "Z")
          parts.push(`<path d="${seg.zLinePath}" fill="none" stroke="${palette.zStroke}" stroke-width="1.15" stroke-linecap="round" />`), seg.showLabel && seg.label && parts.push(
            `<text x="${seg.labelX}" y="${rowMidY - 8}" text-anchor="middle" class="wb-meta">${escapeXml3(seg.label)}</text>`
          );
        else {
          if (seg.cellKind === "X")
            parts.push(`<path d="${seg.fillPolygon}" fill="url(#wb-hatch-x)" />`);
          else {
            let fill = getDataCellFill(seg.color, options.theme);
            parts.push(`<path d="${seg.fillPolygon}" fill="${fill}" />`);
          }
          if (parts.push(`<path d="${seg.envelopePath}" fill="none" stroke="${seg.cellKind === "X" ? palette.xStroke : palette.busStroke}" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="miter" />`), seg.showLabel && seg.label) {
            let clipId = `wb-c-${index}-${seg.segmentIndex}`, clipW = Math.max(0, seg.endX - seg.startX - 8);
            parts.push(`<clipPath id="${clipId}"><rect x="${seg.startX + 4}" y="${rowTop + 14}" width="${clipW}" height="28" /></clipPath>`), parts.push(
              `<text x="${seg.labelX}" y="${seg.labelY}" text-anchor="middle" dominant-baseline="central" class="wb-cell" clip-path="url(#${clipId})">${renderRichSvgSpans(seg.label, !1, 2.5)}</text>`
            );
          }
        }
    }
    parts.push("</g>");
  }), doc.gaps?.length) {
    parts.push('<g clip-path="url(#wb-plot-clip)">');
    for (let gap of doc.gaps) {
      if (gap.time < viewStart - 1e-9 || gap.time > viewEnd + 1e-9) continue;
      let gx = toX(gap.time);
      if (visibleSignals.forEach((_, rowIdx) => {
        let y1 = headerHeight + rowIdx * ROW_HEIGHT + 11, y2 = headerHeight + rowIdx * ROW_HEIGHT + 45, ym1 = y1 + 11, ym2 = y2 - 11, maskPath = `M ${gx - 2.6} ${y1} C ${gx - 6.6} ${ym1} ${gx + 1.4} ${ym2} ${gx - 2.6} ${y2} L ${gx + 2.6} ${y2} C ${gx + 6.6} ${ym2} ${gx - 1.4} ${ym1} ${gx + 2.6} ${y1} Z`, leftWave = `M ${gx - 2.6} ${y1} C ${gx - 6.6} ${ym1} ${gx + 1.4} ${ym2} ${gx - 2.6} ${y2}`, rightWave = `M ${gx + 2.6} ${y1} C ${gx - 1.4} ${ym1} ${gx + 6.6} ${ym2} ${gx + 2.6} ${y2}`;
        parts.push(`<path d="${maskPath}" fill="${palette.bg}" stroke="none" />`), parts.push(`<path d="${leftWave}" fill="none" stroke="${palette.clock}" stroke-width="1.15" stroke-linecap="round" />`), parts.push(`<path d="${rightWave}" fill="none" stroke="${palette.clock}" stroke-width="1.15" stroke-linecap="round" />`);
      }), gap.label?.trim()) {
        let pillW = Math.max(36, gap.label.trim().length * 7 + 12);
        parts.push(`<rect x="${gx - pillW / 2}" y="${headerHeight - 16}" width="${pillW}" height="16" rx="3" fill="${palette.pillBg}" stroke="${palette.axis}" stroke-width="0.85" />`), parts.push(`<text x="${gx}" y="${headerHeight - 8}" text-anchor="middle" dominant-baseline="central" class="wb-meta">${escapeXml3(gap.label.trim())}</text>`);
      }
    }
    parts.push("</g>");
  }
  options.includeCursors && doc.cursors.forEach((cursor, index) => {
    let marker = cursorLayout.markers[index];
    if (!marker?.visible) return;
    let mx = Math.max(plotLeft, Math.min(plotLeft + plotWidth - marker.markerWidth, marker.side === "left" ? marker.x - marker.markerWidth : marker.x)), my = titleHeight + 22 + marker.lane * 22;
    parts.push(`<line x1="${marker.x}" y1="${my + 19}" x2="${marker.x}" y2="${totalHeight - BOTTOM_PAD + 8}" stroke="${cursor.color}" stroke-width="1.2" stroke-dasharray="4 3" />`), parts.push(`<rect x="${mx}" y="${my}" width="${marker.markerWidth}" height="19" rx="3" fill="${cursor.color}" />`), parts.push(
      `<text x="${mx + marker.markerWidth / 2}" y="${my + 9.5}" text-anchor="middle" dominant-baseline="central" class="wb-cur" fill="${cursorTextColor(cursor.color)}">${escapeXml3(cursor.name)} ${escapeXml3(formatTime(cursor.time, span))} ${escapeXml3(uLabel)}</text>`
    );
  }), parts.push('<g clip-path="url(#wb-plot-clip)">');
  for (let ann of visibleAnnotations(doc.annotations, visibleSignals, doc.duration)) {
    let r1 = rowIndexMap.get(ann.fromSignalId), r2 = rowIndexMap.get(ann.toSignalId);
    if (r1 === void 0 || r2 === void 0) continue;
    let x1 = toX(ann.fromTime), x2 = toX(ann.toTime), y1 = headerHeight + r1 * ROW_HEIGHT + 28, y2 = headerHeight + r2 * ROW_HEIGHT + 28, label = formatAnnotationText(ann, doc.unit);
    if (ann.kind === "dimension") {
      let barY = Math.min(y1, y2) - 22 + (ann.offset ?? 0);
      parts.push(`<line x1="${x1}" y1="${y1}" x2="${x1}" y2="${barY}" stroke="${ann.color}" stroke-width="1" stroke-dasharray="3 2" stroke-opacity="0.75" />`), parts.push(`<line x1="${x2}" y1="${y2}" x2="${x2}" y2="${barY}" stroke="${ann.color}" stroke-width="1" stroke-dasharray="3 2" stroke-opacity="0.75" />`), parts.push(`<line x1="${x1}" y1="${barY}" x2="${x2}" y2="${barY}" stroke="${ann.color}" stroke-width="1.35" />`);
      let leftX = Math.min(x1, x2), rightX = Math.max(x1, x2);
      if (rightX - leftX >= 10 && (parts.push(`<path d="M ${leftX} ${barY} L ${leftX + 6} ${barY - 3} L ${leftX + 6} ${barY + 3} Z" fill="${ann.color}" />`), parts.push(`<path d="M ${rightX} ${barY} L ${rightX - 6} ${barY - 3} L ${rightX - 6} ${barY + 3} Z" fill="${ann.color}" />`)), label) {
        let midX = (x1 + x2) / 2, pillW = Math.max(38, Math.ceil(estimateRichTextWidth(label, 6.8, !0)) + 14);
        parts.push(`<rect x="${midX - pillW / 2}" y="${barY - 10}" width="${pillW}" height="20" rx="3" fill="${palette.pillBg}" stroke="${ann.color}" stroke-width="0.9" />`), parts.push(`<text x="${midX}" y="${barY}" text-anchor="middle" dominant-baseline="central" class="wb-ann" fill="${ann.color}">${renderRichSvgSpans(label, !0, 2.4)}</text>`);
      }
    } else {
      let arc = buildCausalArcPath(x1, y1, x2, y2, ann.offset ?? 0);
      if (parts.push(`<path d="${arc.path}" fill="none" stroke="${ann.color}" stroke-width="1.45" />`), parts.push(`<circle cx="${x1}" cy="${y1}" r="2.8" fill="${ann.color}" />`), parts.push(`<path d="M 0 0 L -7 -3.2 L -5.5 0 L -7 3.2 Z" fill="${ann.color}" transform="translate(${x2} ${y2}) rotate(${arc.angleDeg})" />`), label) {
        let pillW = Math.max(34, Math.ceil(estimateRichTextWidth(label, 6.8, !0)) + 12);
        parts.push(`<rect x="${arc.labelX - pillW / 2}" y="${arc.labelY - 10}" width="${pillW}" height="19" rx="3" fill="${palette.pillBg}" stroke="${ann.color}" stroke-width="0.85" />`), parts.push(`<text x="${arc.labelX}" y="${arc.labelY - 0.5}" text-anchor="middle" dominant-baseline="central" class="wb-ann" fill="${ann.color}">${renderRichSvgSpans(label, !0, 2.4)}</text>`);
      }
    }
  }
  return parts.push("</g>"), parts.push("</svg>"), parts.join(`
`);
}

// src/model/normalize.ts
var VALID_UNITS = new Set(TIME_UNITS.map((u) => u.value)), VALID_HEX4 = /^#[0-9a-f]{6}$/i;
function normalizeExactHexColor(value) {
  if (typeof value != "string") return;
  let trimmed = value.trim();
  return VALID_HEX4.test(trimmed) ? trimmed.toLowerCase() : void 0;
}
function normalizeUnit(value) {
  return typeof value == "string" && VALID_UNITS.has(value) ? value : "ns";
}
function normalizeSignals(value, duration) {
  if (!Array.isArray(value)) return [];
  let seenIds = /* @__PURE__ */ new Set();
  return value.flatMap((item, index) => {
    if (!item || typeof item != "object") return [];
    let candidate = item;
    if (typeof candidate.name != "string") return [];
    let kind = candidate.kind === "clock" || candidate.kind === "data" || candidate.kind === "bit" ? candidate.kind : /clk|clock|fclk|sclk/i.test(candidate.name) ? "clock" : "data", period = typeof candidate.period == "number" && Number.isFinite(candidate.period) && candidate.period > 0 ? candidate.period : kind === "bit" ? 4 : null;
    if (period === null) return [];
    let rawHigh = typeof candidate.high == "number" && Number.isFinite(candidate.high) && candidate.high > 0 ? candidate.high : period / 2, high = kind === "clock" ? clampClockHigh(rawHigh, period) : rawHigh, delay = typeof candidate.delay == "number" && Number.isFinite(candidate.delay) && candidate.delay >= 0 ? candidate.delay : kind === "bit" ? 0 : null;
    if (delay === null) return [];
    let id = typeof candidate.id == "string" && candidate.id.trim() ? candidate.id : `sig-${Date.now()}-${index}`;
    for (; seenIds.has(id); ) id = `${id}-${index}`;
    seenIds.add(id);
    let color = kind === "clock" ? CLOCK_COLOR : normalizeHexColor(candidate.color) ?? (kind === "bit" ? BIT_DEFAULT_COLOR : DATA_CELL_COLORS[index % DATA_CELL_COLORS.length].value), nameColor = normalizeExactHexColor(candidate.nameColor), nameBold = typeof candidate.nameBold == "boolean" ? candidate.nameBold : void 0, nameItalic = typeof candidate.nameItalic == "boolean" ? candidate.nameItalic : void 0, signal = {
      id,
      name: candidate.name,
      kind,
      period,
      high,
      delay,
      color,
      ...nameColor ? { nameColor } : {},
      ...nameBold !== void 0 ? { nameBold } : {},
      ...nameItalic !== void 0 ? { nameItalic } : {},
      hidden: candidate.hidden === !0 ? !0 : void 0,
      locked: candidate.locked === !0 ? !0 : void 0
    };
    return kind === "clock" ? (signal.clockArrows = normalizeClockArrows(candidate.clockArrows), signal.clockLevels = normalizeClockLevels(candidate.clockLevels)) : kind === "data" ? (Array.isArray(candidate.labels) && (signal.labels = candidate.labels.map((label) => typeof label == "string" ? label : "")), signal.cellLabels = normalizeCellLabels(candidate.cellLabels), signal.cellColors = normalizeCellColors(candidate.cellColors), signal.cellKinds = normalizeCellKinds(candidate.cellKinds), signal.cellGroups = normalizeCellGroups(candidate.cellGroups)) : (signal.transitions = normalizeBitTransitions(candidate.transitions, duration), signal.bitEdgeStyle = candidate.bitEdgeStyle === "vertical" ? "vertical" : "slanted"), [signal];
  });
}
function normalizeGaps(value, duration) {
  if (!Array.isArray(value)) return [];
  let seen = /* @__PURE__ */ new Set(), range = Number.isFinite(duration) && duration > 0 ? duration : 32;
  return value.flatMap((item, idx) => {
    if (!item || typeof item != "object") return [];
    let rec = item;
    if (typeof rec.time != "number" || !Number.isFinite(rec.time)) return [];
    let id = typeof rec.id == "string" && rec.id.trim() ? rec.id : `gap-${idx}`;
    for (; seen.has(id); ) id = `${id}-${idx}`;
    seen.add(id);
    let time = Number(Math.min(range, Math.max(0, rec.time)).toFixed(9));
    return [{ id, time, ...typeof rec.label == "string" && rec.label.trim() ? { label: rec.label } : {} }];
  });
}
function normalizeDocument(value) {
  if (!value || typeof value != "object") return null;
  let candidate = value, duration = typeof candidate.duration == "number" && Number.isFinite(candidate.duration) && candidate.duration > 0 ? Math.min(1e9, Math.max(1e-4, candidate.duration)) : null;
  if (duration === null) return null;
  let snap = typeof candidate.snap == "number" && Number.isFinite(candidate.snap) && candidate.snap > 0 ? Math.min(duration, Math.max(1e-4, candidate.snap)) : Math.min(duration, 0.5), signals = normalizeSignals(candidate.signals, duration);
  if (!signals.length) return null;
  let cursorState = normalizeCursorState(candidate, duration), annotations = normalizeAnnotations(candidate.annotations, signals, duration), gaps = normalizeGaps(candidate.gaps, duration), title = typeof candidate.title == "string" && candidate.title.trim() ? candidate.title.trim() : typeof candidate.name == "string" && candidate.name.trim() ? candidate.name.trim() : "Timing Diagram", signalNameColor = normalizeExactHexColor(candidate.signalNameColor), signalNameBold = candidate.signalNameBold === !0 ? !0 : void 0, signalNameItalic = candidate.signalNameItalic === !0 ? !0 : void 0;
  return {
    title,
    signals,
    duration,
    snap,
    unit: normalizeUnit(candidate.unit),
    cursors: cursorState.cursors,
    cursorPair: cursorState.cursorPair,
    annotations,
    gaps,
    ...signalNameColor ? { signalNameColor } : {},
    ...signalNameBold ? { signalNameBold } : {},
    ...signalNameItalic ? { signalNameItalic } : {}
  };
}

// mcp/adapter.ts
var NAMED_COLOR_MAP = {
  blue: "#1f77b4",
  green: "#2a8f4c",
  red: "#cc3b3b",
  purple: "#7442b8",
  yellow: "#c96a12",
  orange: "#c96a12",
  white: "#1a202c",
  black: "#1a202c",
  ink: "#1a202c"
};
function resolveColor(input, fallback) {
  if (typeof input == "string") {
    let named = NAMED_COLOR_MAP[input.trim().toLowerCase()];
    if (named) return named;
    let hex = normalizeHexColor(input.trim());
    if (hex) return hex;
  }
  return fallback;
}
function resolveOptionalColor(input) {
  if (typeof input != "string") return;
  let trimmed = input.trim();
  if (!trimmed) return;
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.toLowerCase();
  let named = NAMED_COLOR_MAP[trimmed.toLowerCase()];
  if (named) return named;
}
function buildSignalFromSpec(spec, index, duration) {
  let id = typeof spec.id == "string" && spec.id.trim() ? spec.id.trim() : `sig-${spec.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || index}-${index}`, kind = spec.kind === "clock" || spec.kind === "bit" || spec.kind === "data" ? spec.kind : "data", period = typeof spec.period == "number" && Number.isFinite(spec.period) && spec.period > 0 ? spec.period : 4, rawHigh = typeof spec.high == "number" && Number.isFinite(spec.high) && spec.high > 0 ? spec.high : period / 2, high = kind === "clock" ? clampClockHigh(rawHigh, period) : rawHigh, delay = typeof spec.delay == "number" && Number.isFinite(spec.delay) && spec.delay >= 0 ? spec.delay : 0, defaultColor = kind === "clock" ? CLOCK_COLOR : kind === "bit" ? BIT_DEFAULT_COLOR : DATA_CELL_COLORS[index % DATA_CELL_COLORS.length].value, color = kind === "clock" ? CLOCK_COLOR : resolveColor(spec.color, defaultColor), nameColor = resolveOptionalColor(spec.nameColor), nameBold = typeof spec.nameBold == "boolean" ? spec.nameBold : void 0, nameItalic = typeof spec.nameItalic == "boolean" ? spec.nameItalic : void 0, signal = {
    id,
    name: spec.name,
    kind,
    period,
    high,
    delay,
    color,
    ...nameColor ? { nameColor } : {},
    ...nameBold !== void 0 ? { nameBold } : {},
    ...nameItalic !== void 0 ? { nameItalic } : {}
  };
  if (kind === "clock")
    return signal.clockArrows = normalizeClockArrows(spec.clockArrows), signal.clockLevels = normalizeClockLevels(spec.clockLevels), signal;
  if (kind === "bit")
    return signal.transitions = normalizeBitTransitions(spec.transitions, duration), signal.bitEdgeStyle = spec.bitEdgeStyle === "slanted" ? "slanted" : "vertical", signal;
  if (Array.isArray(spec.cells) && spec.cells.length > 0) {
    let cellLabels = {}, cellColors = {}, cellKinds = {}, cellGroups = [], cursor = 0;
    for (let cell of spec.cells) {
      let span = typeof cell.span == "number" && Number.isInteger(cell.span) && cell.span >= 1 ? Math.min(cell.span, 200) : 1, cellKind = cell.kind === "X" || cell.kind === "Z" ? cell.kind : "data", cellColor = resolveColor(cell.color, color), label = typeof cell.label == "string" ? cell.label : "";
      span > 1 ? cellGroups.push({ start: cursor, end: cursor + span, label, color: cellColor, cellKind }) : (cellLabels[cursor] = label, cellColors[cursor] = cellColor, cellKind !== "data" && (cellKinds[cursor] = cellKind)), cursor += span;
    }
    Object.keys(cellLabels).length && (signal.cellLabels = cellLabels), Object.keys(cellColors).length && (signal.cellColors = cellColors), Object.keys(cellKinds).length && (signal.cellKinds = cellKinds), cellGroups.length && (signal.cellGroups = cellGroups);
  } else
    spec.cellLabels && (signal.cellLabels = spec.cellLabels), spec.cellColors && (signal.cellColors = spec.cellColors), spec.cellKinds && (signal.cellKinds = spec.cellKinds), spec.cellGroups && (signal.cellGroups = spec.cellGroups);
  return signal;
}
function resolveSignalId(signals, idOrName) {
  let byId = signals.find((s) => s.id === idOrName);
  if (byId) return byId.id;
  let byExactName = signals.find((s) => s.name === idOrName);
  if (byExactName) return byExactName.id;
  let lower = idOrName.toLowerCase(), byCiName = signals.find((s) => s.name.toLowerCase() === lower);
  return byCiName ? byCiName.id : null;
}
function buildAnnotationsFromSpec(specs, signals, duration) {
  if (!Array.isArray(specs)) return { annotations: [], warnings: [] };
  let annotations = [], warnings = [];
  return specs.forEach((item, idx) => {
    let fromId = resolveSignalId(signals, String(item.fromSignal ?? "")), toId = resolveSignalId(signals, String(item.toSignal ?? ""));
    if (!fromId || !toId) {
      warnings.push(`Skipped annotation #${idx + 1}: unknown signal "${fromId ? item.toSignal : item.fromSignal}".`);
      return;
    }
    let kind = item.kind === "causal" ? "causal" : "dimension";
    annotations.push(markFreeAnnotationEndpoints({
      id: typeof item.id == "string" && item.id.trim() ? item.id.trim() : `ann-${idx + 1}`,
      kind,
      fromSignalId: fromId,
      fromTime: Math.min(duration, Math.max(0, Number(item.fromTime) || 0)),
      toSignalId: toId,
      toTime: Math.min(duration, Math.max(0, Number(item.toTime) || 0)),
      label: typeof item.label == "string" ? item.label : "",
      showDelta: item.showDelta !== void 0 ? !!item.showDelta : kind === "dimension",
      color: resolveColor(item.color, kind === "causal" ? "#cc3b3b" : "#0041c4"),
      offset: typeof item.offset == "number" && Number.isFinite(item.offset) ? item.offset : 0
    }, signals, duration));
  }), { annotations, warnings };
}
async function writeTextFile(targetPath, content) {
  let abs = resolve(targetPath);
  return await mkdir(dirname(abs), { recursive: !0 }), await writeFile(abs, content, "utf8"), abs;
}
function parseTheme(value) {
  return value === "dark" ? "dark" : "light";
}
async function handleCreateTimingDiagram(args) {
  let rawSignals = args.signals;
  if (!Array.isArray(rawSignals) || rawSignals.length === 0)
    throw new Error("`signals` must be a non-empty array of clock, bit, or data signal specs.");
  let duration = typeof args.duration == "number" && Number.isFinite(args.duration) && args.duration > 0 ? args.duration : 32, snap = typeof args.snap == "number" && Number.isFinite(args.snap) && args.snap > 0 ? Math.min(duration, args.snap) : Math.min(duration, 0.5), unit = normalizeUnit(args.unit), title = typeof args.title == "string" && args.title.trim() ? args.title.trim() : "Timing Diagram", signalNameColor = resolveOptionalColor(args.signalNameColor), signalNameBold = args.signalNameBold === !0 ? !0 : void 0, signalNameItalic = args.signalNameItalic === !0 ? !0 : void 0, signals = rawSignals.map(
    (spec, idx) => buildSignalFromSpec(spec, idx, duration)
  ), cursorState = normalizeCursorState(
    Array.isArray(args.cursors) ? { cursors: args.cursors } : { cursors: [] },
    duration
  ), { annotations, warnings } = buildAnnotationsFromSpec(
    args.annotations,
    signals,
    duration
  ), gaps = normalizeGaps(args.gaps, duration), doc = normalizeDocument({
    title,
    signals,
    duration,
    snap,
    unit,
    ...cursorState,
    annotations,
    gaps,
    ...signalNameColor ? { signalNameColor } : {},
    ...signalNameBold !== void 0 ? { signalNameBold } : {},
    ...signalNameItalic !== void 0 ? { signalNameItalic } : {}
  });
  if (!doc) throw new Error("Failed to normalize timing diagram document.");
  let writtenFiles = {}, serialized = {
    ...doc,
    ...serializeCursorState({ cursors: doc.cursors, cursorPair: doc.cursorPair })
  };
  typeof args.outputJsonPath == "string" && args.outputJsonPath.trim() && (writtenFiles.json = await writeTextFile(args.outputJsonPath, `${JSON.stringify(serialized, null, 2)}
`));
  let svg;
  return (args.returnSvg || typeof args.outputSvgPath == "string" && args.outputSvgPath.trim().length > 0) && (svg = buildExportSvg(doc, {
    theme: parseTheme(args.theme),
    includeTitle: args.includeTitle !== !1,
    includeCursors: args.includeCursors !== !1,
    includeGrid: args.includeGrid !== !1,
    width: typeof args.width == "number" && args.width >= 760 ? args.width : void 0
  }), typeof args.outputSvgPath == "string" && args.outputSvgPath.trim() && (writtenFiles.svg = await writeTextFile(args.outputSvgPath, svg))), {
    kind: "timing",
    title: doc.title,
    duration: doc.duration,
    unit: doc.unit,
    signalCount: doc.signals.length,
    signals: doc.signals.map((s) => ({ id: s.id, name: s.name, kind: s.kind })),
    annotationCount: doc.annotations.length,
    gapCount: doc.gaps?.length ?? 0,
    cursorCount: doc.cursors.length,
    writtenFiles,
    warnings,
    ...args.returnJson ? { document: serialized } : {},
    ...args.returnSvg && svg ? { svg } : {}
  };
}
async function handleEditTimingDiagram(args) {
  if (typeof args.inputJsonPath != "string" || !args.inputJsonPath.trim())
    throw new Error("`inputJsonPath` is required.");
  let absIn = resolve(args.inputJsonPath), parsed = JSON.parse(await readFile(absIn, "utf8")), base = normalizeDocument(parsed);
  if (!base) throw new Error(`File "${absIn}" is not a valid WaveBench timing diagram JSON.`);
  let duration = typeof args.duration == "number" && Number.isFinite(args.duration) && args.duration > 0 ? args.duration : base.duration, snap = typeof args.snap == "number" && Number.isFinite(args.snap) && args.snap > 0 ? Math.min(duration, args.snap) : Math.min(duration, base.snap), unit = args.unit !== void 0 ? normalizeUnit(args.unit) : base.unit, title = typeof args.title == "string" && args.title.trim() ? args.title.trim() : base.title, signalNameColor = args.signalNameColor === "" ? void 0 : args.signalNameColor !== void 0 ? resolveOptionalColor(args.signalNameColor) ?? base.signalNameColor : base.signalNameColor, signalNameBold = typeof args.signalNameBold == "boolean" ? args.signalNameBold ? !0 : void 0 : base.signalNameBold, signalNameItalic = typeof args.signalNameItalic == "boolean" ? args.signalNameItalic ? !0 : void 0 : base.signalNameItalic, signals = [...base.signals];
  if (Array.isArray(args.removeSignals) && args.removeSignals.length > 0) {
    let removeSet = new Set(args.removeSignals.map((x) => String(x).toLowerCase()));
    signals = signals.filter(
      (s) => !removeSet.has(s.id.toLowerCase()) && !removeSet.has(s.name.toLowerCase())
    );
  }
  if (Array.isArray(args.addSignals) && args.addSignals.length > 0) {
    let added = args.addSignals.map(
      (spec, idx) => buildSignalFromSpec(spec, signals.length + idx, duration)
    );
    signals = [...signals, ...added];
  }
  if (!signals.length) throw new Error("Cannot remove all signals from a timing diagram.");
  if (Array.isArray(args.signalEdits))
    for (let op of args.signalEdits) {
      if (!op || typeof op.signal != "string") throw new Error("signalEdits requires a signal name or id.");
      let id = resolveSignalId(signals, op.signal), idx = signals.findIndex((s) => s.id === id), signal = signals[idx];
      if (!signal || signal.locked) throw new Error(`Signal missing or locked: ${op.signal}`);
      let nextSignal = signal, handled = !1;
      if (op.nameColor !== void 0) {
        let nc = op.nameColor === "" ? void 0 : resolveOptionalColor(op.nameColor);
        nextSignal = { ...nextSignal, nameColor: nc }, handled = !0;
      }
      if (typeof op.nameBold == "boolean" && (nextSignal = { ...nextSignal, nameBold: op.nameBold }, handled = !0), typeof op.nameItalic == "boolean" && (nextSignal = { ...nextSignal, nameItalic: op.nameItalic }, handled = !0), signal.kind === "bit" && (op.bitEdgeStyle === "slanted" || op.bitEdgeStyle === "vertical"))
        nextSignal = { ...nextSignal, bitEdgeStyle: op.bitEdgeStyle }, handled = !0;
      else if (signal.kind === "clock" && op.action !== void 0) {
        if (!["left", "right", "split", "low", "high", "restore", "reset"].includes(op.action))
          throw new Error(`Invalid clock action for ${op.signal}`);
        if (op.action !== "reset" && (!Number.isFinite(op.at) || op.at < 0 || op.at >= duration))
          throw new Error("Clock edit requires at in [0, duration).");
        if (["low", "high", "restore"].includes(op.action) && (!Number.isFinite(op.until) || op.until <= op.at || op.until > duration))
          throw new Error("Clock range requires at < until <= duration.");
        nextSignal = { ...nextSignal, clockLevels: editClock(nextSignal, duration, op.action, op.at, op.until) }, handled = !0;
      }
      if (!handled)
        throw new Error(`Invalid signal edit for ${op.signal}`);
      signals[idx] = nextSignal;
    }
  let { annotations: addedAnns, warnings } = buildAnnotationsFromSpec(
    args.addAnnotations,
    signals,
    duration
  ), validIds = new Set(signals.map((s) => s.id)), annotations = [
    ...base.annotations.filter((a) => validIds.has(a.fromSignalId) && validIds.has(a.toSignalId)),
    ...addedAnns
  ], addedGaps = normalizeGaps(args.addGaps, duration).map((g, i) => ({
    ...g,
    id: `gap-${Date.now()}-${i}`
  })), gaps = [...base.gaps ?? [], ...addedGaps], cursorState = Array.isArray(args.setCursors) ? normalizeCursorState({ cursors: args.setCursors }, duration) : normalizeCursorState({ cursors: base.cursors, cursorPair: base.cursorPair }, duration), updated = normalizeDocument({
    title,
    signals,
    duration,
    snap,
    unit,
    ...cursorState,
    annotations,
    gaps,
    ...signalNameColor ? { signalNameColor } : {},
    ...signalNameBold !== void 0 ? { signalNameBold } : {},
    ...signalNameItalic !== void 0 ? { signalNameItalic } : {}
  });
  if (!updated) throw new Error("Failed to normalize updated timing diagram.");
  let outJsonPath = typeof args.outputJsonPath == "string" && args.outputJsonPath.trim() ? args.outputJsonPath : absIn, serialized = {
    ...updated,
    ...serializeCursorState({ cursors: updated.cursors, cursorPair: updated.cursorPair })
  }, writtenFiles = {
    json: await writeTextFile(outJsonPath, `${JSON.stringify(serialized, null, 2)}
`)
  };
  if (typeof args.outputSvgPath == "string" && args.outputSvgPath.trim()) {
    let svg = buildExportSvg(updated, {
      theme: parseTheme(args.theme),
      includeTitle: args.includeTitle !== !1,
      includeCursors: args.includeCursors !== !1,
      includeGrid: args.includeGrid !== !1
    });
    writtenFiles.svg = await writeTextFile(args.outputSvgPath, svg);
  }
  return {
    kind: "timing",
    title: updated.title,
    signalCount: updated.signals.length,
    annotationCount: updated.annotations.length,
    gapCount: updated.gaps?.length ?? 0,
    writtenFiles,
    warnings
  };
}
async function handleCreateBitfieldDiagram(args) {
  let rawFields = args.fields;
  if (!Array.isArray(rawFields) || rawFields.length === 0)
    throw new Error("`fields` must be a non-empty array of bitfield definitions.");
  let totalBits = typeof args.totalBits == "number" && Number.isInteger(args.totalBits) && args.totalBits >= 4 && args.totalBits <= 128 ? args.totalBits : 32, lanes = typeof args.lanes == "number" && Number.isInteger(args.lanes) && args.lanes >= 1 && args.lanes <= 4 ? args.lanes : totalBits >= 64 ? 2 : 1, fields = rawFields.map((f, idx) => {
    let textColor = resolveOptionalColor(f.textColor), attrColor = resolveOptionalColor(f.attrColor), lengthLabel = typeof f.lengthLabel == "string" && f.lengthLabel.trim() ? f.lengthLabel.trim() : void 0, widthWeight = typeof f.widthWeight == "number" && Number.isFinite(f.widthWeight) && f.widthWeight > 0 ? f.widthWeight : void 0;
    return {
      id: typeof f.id == "string" && f.id.trim() ? f.id.trim() : `bf-${idx + 1}`,
      bits: typeof f.bits == "number" && Number.isInteger(f.bits) && f.bits >= 1 ? f.bits : 1,
      name: typeof f.name == "string" ? f.name : "",
      attr: typeof f.attr == "string" ? f.attr : "",
      reset: typeof f.reset == "string" ? f.reset : "",
      note: typeof f.note == "string" ? f.note : "",
      color: normalizeBitfieldColor(f.color),
      reserved: f.reserved === !0 ? !0 : void 0,
      ...lengthLabel !== void 0 ? { lengthLabel } : {},
      ...f.variable === !0 ? { variable: !0 } : {},
      ...widthWeight !== void 0 ? { widthWeight } : {},
      ...textColor ? { textColor } : {},
      ...typeof f.textBold == "boolean" ? { textBold: f.textBold } : {},
      ...typeof f.textItalic == "boolean" ? { textItalic: f.textItalic } : {},
      ...attrColor ? { attrColor } : {},
      ...typeof f.attrBold == "boolean" ? { attrBold: f.attrBold } : {},
      ...typeof f.attrItalic == "boolean" ? { attrItalic: f.attrItalic } : {}
    };
  }), fieldTextColor = resolveOptionalColor(args.fieldTextColor), attrTextColor = resolveOptionalColor(args.attrTextColor), scaleMode = args.scaleMode === "free" ? "free" : "proportional", topLabelMode = args.topLabelMode === "bits" || args.topLabelMode === "length" || args.topLabelMode === "none" ? args.topLabelMode : scaleMode === "free" ? "length" : "bits", textOrientation = args.textOrientation === "horizontal" || args.textOrientation === "vertical" ? args.textOrientation : "auto", doc = normalizeBitfieldDocument({
    title: typeof args.title == "string" && args.title.trim() ? args.title.trim() : "Register Bitfield",
    totalBits,
    lanes,
    msbLeft: args.msbLeft !== !1,
    showAttrRow: args.showAttrRow !== !1,
    annotationMode: args.annotationMode === "table" ? "table" : "callout",
    scaleMode,
    topLabelMode,
    textOrientation,
    ...fieldTextColor ? { fieldTextColor } : {},
    ...args.fieldTextBold === !0 ? { fieldTextBold: !0 } : {},
    ...args.fieldTextItalic === !0 ? { fieldTextItalic: !0 } : {},
    ...attrTextColor ? { attrTextColor } : {},
    ...args.attrTextBold === !0 ? { attrTextBold: !0 } : {},
    ...args.attrTextItalic === !0 ? { attrTextItalic: !0 } : {},
    fields
  });
  if (!doc) throw new Error("Failed to normalize bitfield document.");
  let layout = computeBitfieldLayout(doc), warnings = [];
  layout.overflow ? warnings.push(`Field bits (${layout.usedBits}) exceed declared totalBits (${doc.totalBits}).`) : layout.usedBits < doc.totalBits && warnings.push(`Fields cover ${layout.usedBits}/${doc.totalBits} bits (${doc.totalBits - layout.usedBits} bits unallocated).`);
  let writtenFiles = {}, serialized = { kind: "bitfield", ...doc };
  typeof args.outputJsonPath == "string" && args.outputJsonPath.trim() && (writtenFiles.json = await writeTextFile(args.outputJsonPath, `${JSON.stringify(serialized, null, 2)}
`));
  let svg;
  return (args.returnSvg || typeof args.outputSvgPath == "string" && args.outputSvgPath.trim().length > 0) && (svg = buildBitfieldExportSvg(doc, {
    theme: parseTheme(args.theme),
    includeTitle: args.includeTitle !== !1,
    width: typeof args.width == "number" && args.width >= 760 ? args.width : void 0
  }), typeof args.outputSvgPath == "string" && args.outputSvgPath.trim() && (writtenFiles.svg = await writeTextFile(args.outputSvgPath, svg))), {
    kind: "bitfield",
    title: doc.title,
    totalBits: doc.totalBits,
    usedBits: layout.usedBits,
    overflow: layout.overflow,
    annotationMode: doc.annotationMode,
    scaleMode: doc.scaleMode,
    topLabelMode: doc.topLabelMode,
    fields: layout.cells.map((c) => ({
      name: c.field.name || (c.field.reserved ? "Reserved" : ""),
      range: c.msb === c.lsb ? `[${c.msb}]` : `[${c.msb}:${c.lsb}]`,
      bits: c.field.bits,
      attr: c.field.attr || void 0,
      reset: c.field.reset || void 0
    })),
    writtenFiles,
    warnings,
    ...args.returnJson ? { document: serialized } : {},
    ...args.returnSvg && svg ? { svg } : {}
  };
}
async function handleRenderSvg(args) {
  if (typeof args.inputJsonPath != "string" || !args.inputJsonPath.trim())
    throw new Error("`inputJsonPath` is required.");
  let absIn = resolve(args.inputJsonPath), raw = JSON.parse(await readFile(absIn, "utf8")), theme = parseTheme(args.theme), includeTitle = args.includeTitle !== !1, width = typeof args.width == "number" && args.width >= 760 ? args.width : void 0, kind, svg;
  if (raw && typeof raw == "object" && !Array.isArray(raw) && raw.kind === "bitfield") {
    let bf = normalizeBitfieldDocument(raw);
    if (!bf) throw new Error("Invalid bitfield JSON.");
    kind = "bitfield", svg = buildBitfieldExportSvg(bf, { theme, includeTitle, width });
  } else {
    let timing = normalizeDocument(raw);
    if (!timing) throw new Error("Invalid timing diagram JSON.");
    kind = "timing", svg = buildExportSvg(timing, {
      theme,
      includeTitle,
      includeCursors: args.includeCursors !== !1,
      includeGrid: args.includeGrid !== !1,
      viewStart: typeof args.viewStart == "number" ? args.viewStart : void 0,
      viewEnd: typeof args.viewEnd == "number" ? args.viewEnd : void 0,
      width
    });
  }
  let writtenFiles = {};
  return typeof args.outputSvgPath == "string" && args.outputSvgPath.trim() && (writtenFiles.svg = await writeTextFile(args.outputSvgPath, svg)), {
    kind,
    inputJsonPath: absIn,
    svgBytes: Buffer.byteLength(svg, "utf8"),
    writtenFiles,
    ...args.returnSvg ? { svg } : {}
  };
}
async function handleListTemplates(args) {
  let all = [
    ...TEMPLATE_PRESETS.map((t) => ({ id: t.id, kind: "timing", name: t.name, subtitle: t.subtitle })),
    ...BITFIELD_TEMPLATES.map((t) => ({ id: t.id, kind: "bitfield", name: t.name, subtitle: t.subtitle }))
  ];
  if (typeof args.templateId != "string" || !args.templateId.trim())
    return { templates: all };
  let tid = args.templateId.trim(), timingPreset = TEMPLATE_PRESETS.find((t) => t.id === tid), bitfieldPreset = BITFIELD_TEMPLATES.find((t) => t.id === tid);
  if (!timingPreset && !bitfieldPreset)
    throw new Error(`Unknown templateId "${tid}". Available: ${all.map((t) => t.id).join(", ")}`);
  let writtenFiles = {};
  if (timingPreset) {
    let doc = timingPreset.document(), serialized = {
      ...doc,
      ...serializeCursorState({ cursors: doc.cursors, cursorPair: doc.cursorPair })
    };
    if (typeof args.outputJsonPath == "string" && args.outputJsonPath.trim() && (writtenFiles.json = await writeTextFile(args.outputJsonPath, `${JSON.stringify(serialized, null, 2)}
`)), typeof args.outputSvgPath == "string" && args.outputSvgPath.trim()) {
      let svg = buildExportSvg(doc, {
        theme: parseTheme(args.theme),
        includeTitle: !0,
        includeCursors: !0,
        includeGrid: !0
      });
      writtenFiles.svg = await writeTextFile(args.outputSvgPath, svg);
    }
    return { instantiated: { id: tid, kind: "timing", title: doc.title }, writtenFiles };
  }
  let bfDoc = bitfieldPreset.document();
  if (typeof args.outputJsonPath == "string" && args.outputJsonPath.trim() && (writtenFiles.json = await writeTextFile(
    args.outputJsonPath,
    `${JSON.stringify({ kind: "bitfield", ...bfDoc }, null, 2)}
`
  )), typeof args.outputSvgPath == "string" && args.outputSvgPath.trim()) {
    let svg = buildBitfieldExportSvg(bfDoc, {
      theme: parseTheme(args.theme),
      includeTitle: !0
    });
    writtenFiles.svg = await writeTextFile(args.outputSvgPath, svg);
  }
  return { instantiated: { id: tid, kind: "bitfield", title: bfDoc.title }, writtenFiles };
}
async function handleValidateJson(args) {
  let raw;
  if (typeof args.inputJsonPath == "string" && args.inputJsonPath.trim())
    raw = JSON.parse(await readFile(resolve(args.inputJsonPath), "utf8"));
  else if (typeof args.jsonText == "string" && args.jsonText.trim())
    raw = JSON.parse(args.jsonText);
  else
    throw new Error("Provide either `inputJsonPath` or `jsonText`.");
  if (raw && typeof raw == "object" && !Array.isArray(raw) && raw.kind === "bitfield") {
    let doc2 = normalizeBitfieldDocument(raw);
    if (!doc2) return { valid: !1, kind: "bitfield", error: "Invalid bitfield schema." };
    let layout = computeBitfieldLayout(doc2);
    return {
      valid: !layout.overflow,
      kind: "bitfield",
      title: doc2.title,
      totalBits: doc2.totalBits,
      usedBits: layout.usedBits,
      overflow: layout.overflow,
      fields: layout.cells.map((c) => ({
        name: c.field.name || (c.field.reserved ? "Reserved" : ""),
        range: c.msb === c.lsb ? `[${c.msb}]` : `[${c.msb}:${c.lsb}]`
      }))
    };
  }
  let doc = normalizeDocument(raw);
  return doc ? {
    valid: !0,
    kind: "timing",
    title: doc.title,
    duration: doc.duration,
    unit: doc.unit,
    signalCount: doc.signals.length,
    annotationCount: doc.annotations.length,
    gapCount: doc.gaps?.length ?? 0,
    cursorCount: doc.cursors.length
  } : { valid: !1, kind: "timing", error: "Invalid timing diagram schema." };
}

// mcp/server.mjs
var __dirname = dirname2(fileURLToPath(import.meta.url)), BUNDLED_VERSION = "0.8.3";
async function loadServerVersion() {
  if (BUNDLED_VERSION) return BUNDLED_VERSION;
  try {
    let pkg = JSON.parse(await readFile2(resolve2(__dirname, "../package.json"), "utf8"));
    return typeof pkg.version == "string" ? pkg.version : "0.0.0";
  } catch {
    return "0.0.0";
  }
}
var SERVER_VERSION = await loadServerVersion(), TOOLS = [
  {
    name: "wavebench_create_timing_diagram",
    description: "Create a WaveBench digital timing diagram (WaveDrom style) with clocks, single-bit control signals (0/1/X/Z), data buses (Data/X/Z with spans), time breaks (//), cursors, and inter-edge timing annotations (t_su, t_h, t_co). Optionally writes an editable WaveBench .json file and/or a publication-grade standalone .svg file.",
    inputSchema: {
      type: "object",
      required: ["signals"],
      properties: {
        title: { type: "string", description: "Diagram title shown in header/export." },
        duration: { type: "number", description: "Total timeline range (default 32)." },
        snap: { type: "number", description: "Grid snap step (default 0.5)." },
        unit: { type: "string", enum: ["ps", "ns", "us", "ms", "UI", "cyc"], description: "Time unit (default ns)." },
        signalNameColor: { type: "string", description: "Optional global font color for the left signal-name column (named color or #rrggbb)." },
        signalNameBold: { type: "boolean", description: "Bold left signal-name column globally." },
        signalNameItalic: { type: "boolean", description: "Italicize left signal-name column globally." },
        signals: {
          type: "array",
          description: "Ordered list of waveform rows.",
          items: {
            type: "object",
            required: ["name", "kind"],
            properties: {
              id: { type: "string" },
              name: { type: "string" },
              kind: { type: "string", enum: ["clock", "bit", "data"] },
              period: { type: "number", description: "Clock period or data bus cell width." },
              high: { type: "number", description: "Clock high time (< period)." },
              delay: { type: "number", description: "Initial phase delay." },
              color: { type: "string", description: "Color name (blue/green/red/purple/yellow/white) or #rrggbb hex." },
              nameColor: { type: "string", description: "Optional per-signal font color override for the left signal name (named color or #rrggbb)." },
              nameBold: { type: "boolean", description: "Optional per-signal bold override for the signal name." },
              nameItalic: { type: "boolean", description: "Optional per-signal italic override for the signal name." },
              clockArrows: { type: "object", description: 'Map of edge key (r0, f0, r1...) to "up" or "down".' },
              clockLevels: { type: "object", additionalProperties: { enum: [0, 1] }, description: "Optional half-cycle overrides. r0:0 suppresses high pulse 0; f1:1 bridges low pulse 1." },
              bitEdgeStyle: { type: "string", enum: ["vertical", "slanted"], description: "BIT edge style. New signals default to vertical." },
              transitions: {
                type: "array",
                description: 'For kind="bit": sorted [{ time, level: "0"|"1"|"X"|"Z" }].',
                items: {
                  type: "object",
                  required: ["time", "level"],
                  properties: {
                    time: { type: "number" },
                    level: { type: "string", enum: ["0", "1", "X", "Z"] }
                  }
                }
              },
              cells: {
                type: "array",
                description: 'For kind="data": ordered cells [{ label?, color?, kind?: "data"|"X"|"Z", span?: number }].',
                items: {
                  type: "object",
                  properties: {
                    label: { type: "string" },
                    color: { type: "string" },
                    kind: { type: "string", enum: ["data", "X", "Z"] },
                    span: { type: "integer", minimum: 1 }
                  }
                }
              }
            }
          }
        },
        cursors: {
          type: "array",
          items: {
            type: "object",
            required: ["time"],
            properties: {
              name: { type: "string" },
              time: { type: "number" },
              color: { type: "string" }
            }
          }
        },
        annotations: {
          type: "array",
          description: "Inter-edge timing constraints (dimension t_su/t_h) or causal arrows (t_co).",
          items: {
            type: "object",
            required: ["fromSignal", "fromTime", "toSignal", "toTime"],
            properties: {
              kind: { type: "string", enum: ["dimension", "causal"] },
              fromSignal: { type: "string", description: "Signal name or id." },
              fromTime: { type: "number" },
              toSignal: { type: "string", description: "Signal name or id." },
              toTime: { type: "number" },
              label: { type: "string", description: "Supports timing notation like t_su, t_co, t_h." },
              showDelta: { type: "boolean" },
              color: { type: "string" },
              offset: { type: "number" }
            }
          }
        },
        gaps: {
          type: "array",
          description: "WaveDrom double-wave time break markers (//).",
          items: {
            type: "object",
            required: ["time"],
            properties: {
              time: { type: "number" },
              label: { type: "string" }
            }
          }
        },
        outputJsonPath: { type: "string", description: "Optional file path to save editable WaveBench JSON." },
        outputSvgPath: { type: "string", description: "Optional file path to export standalone SVG." },
        theme: { type: "string", enum: ["light", "dark"] },
        includeTitle: { type: "boolean" },
        includeCursors: { type: "boolean" },
        includeGrid: { type: "boolean" },
        returnSvg: { type: "boolean" },
        returnJson: { type: "boolean" }
      }
    }
  },
  {
    name: "wavebench_edit_timing_diagram",
    description: "Incrementally edit an existing WaveBench timing diagram JSON file (add/remove signals, add annotations or // time breaks, update cursors or timeline settings) and optionally re-render SVG.",
    inputSchema: {
      type: "object",
      required: ["inputJsonPath"],
      properties: {
        inputJsonPath: { type: "string" },
        outputJsonPath: { type: "string", description: "Defaults to overwriting inputJsonPath." },
        outputSvgPath: { type: "string" },
        title: { type: "string" },
        duration: { type: "number" },
        snap: { type: "number" },
        unit: { type: "string", enum: ["ps", "ns", "us", "ms", "UI", "cyc"] },
        signalNameColor: { type: "string", description: 'Set global signal-name column font color (named color or #rrggbb, or "" to reset to theme default).' },
        signalNameBold: { type: "boolean", description: "Set or clear global bold for the signal-name column." },
        signalNameItalic: { type: "boolean", description: "Set or clear global italic for the signal-name column." },
        addSignals: { type: "array", items: { type: "object" } },
        signalEdits: {
          type: "array",
          description: "Apply in sequence. Supports nameColor/nameBold/nameItalic (per-signal font style). BIT: bitEdgeStyle. CLK: left/right merge same-level neighbors around at, split there, hold low/high or restore original slots intersecting [at,until), or reset whole clock.",
          items: { type: "object", required: ["signal"], properties: {
            signal: { type: "string", description: "Signal name or ID." },
            nameColor: { type: "string", description: 'Per-signal name font color (named color or #rrggbb, or "" to inherit global).' },
            nameBold: { type: "boolean", description: "Per-signal bold override." },
            nameItalic: { type: "boolean", description: "Per-signal italic override." },
            bitEdgeStyle: { enum: ["vertical", "slanted"] },
            action: { enum: ["left", "right", "split", "low", "high", "restore", "reset"] },
            at: { type: "number" },
            until: { type: "number" }
          } }
        },
        removeSignals: { type: "array", items: { type: "string" }, description: "Signal names or IDs to remove." },
        addAnnotations: { type: "array", items: { type: "object" } },
        addGaps: { type: "array", items: { type: "object" } },
        setCursors: { type: "array", items: { type: "object" } },
        theme: { type: "string", enum: ["light", "dark"] }
      }
    }
  },
  {
    name: "wavebench_create_bitfield_diagram",
    description: "Create a WaveBench Register / Instruction Bitfield diagram (WaveDrom reg style) with automatic [msb:lsb] numbering, binary opcode spread, Reserved hatching, RW/RO + reset row, and multi-line notes. Optionally saves editable JSON and standalone SVG.",
    inputSchema: {
      type: "object",
      required: ["fields"],
      properties: {
        title: { type: "string" },
        totalBits: { type: "integer", minimum: 4, maximum: 128, description: "Register width (e.g. 8, 16, 32, 64)." },
        lanes: { type: "integer", minimum: 1, maximum: 4, description: "Number of stacked bitfield rows (default 1, or 2 for 64-bit)." },
        msbLeft: { type: "boolean", description: "True for standard MSB..LSB left-to-right (default true)." },
        showAttrRow: { type: "boolean", description: "Show RW/RO and reset value row below boxes (default true)." },
        annotationMode: { type: "string", enum: ["callout", "table"], description: 'Bitfield layout mode: "callout" (default, smart vertical labels + anti-overlap staggered leaders) or "table" (clean boxes + Datasheet field table below).' },
        scaleMode: { type: "string", enum: ["proportional", "free"], description: '"proportional" (strict bit widths, default) or "free" (readability-weighted packet/frame widths).' },
        topLabelMode: { type: "string", enum: ["bits", "length", "none"], description: 'Top label style: "bits" (pure bit indices), "length" (minimal short length tags like 1b/1B/N B), or "none" (blank top).' },
        textOrientation: { type: "string", enum: ["auto", "horizontal", "vertical"], description: 'Box label orientation: "auto" (default), "horizontal" (all horizontal), or "vertical" (all -90 deg).' },
        fieldTextColor: { type: "string", description: "Optional global default font color for box labels (named color or #rrggbb)." },
        fieldTextBold: { type: "boolean", description: "Bold box labels globally." },
        fieldTextItalic: { type: "boolean", description: "Italicize box labels globally." },
        attrTextColor: { type: "string", description: "Optional global default font color for RO/RW access attributes (named color or #rrggbb)." },
        attrTextBold: { type: "boolean", description: "Bold RO/RW access attributes globally." },
        attrTextItalic: { type: "boolean", description: "Italicize RO/RW access attributes globally." },
        fields: {
          type: "array",
          description: "Ordered list of bitfields from MSB to LSB (when msbLeft=true).",
          items: {
            type: "object",
            required: ["bits"],
            properties: {
              bits: { type: "integer", minimum: 1 },
              name: { type: "string", description: 'Field name or fixed binary string (e.g. "0000111").' },
              attr: { type: "string", description: "Access attribute (e.g. RW, RO, W1C)." },
              reset: { type: "string", description: "Reset value (e.g. 0x00, 1'b0)." },
              note: { type: "string", description: "Description text below the box (supports \\n newlines)." },
              color: { type: "string", enum: ["white", "cyan", "rose", "blue", "green", "yellow", "purple"] },
              reserved: { type: "boolean", description: "Draw hatched Reserved field." },
              lengthLabel: { type: "string", description: 'Optional short custom length label (e.g. "1b", "7b", "N B").' },
              variable: { type: "boolean", description: "Draw double S-wave variable-length break ticks (//) on top & bottom borders." },
              widthWeight: { type: "number", description: "Optional positive visual width weight (does not alter bit counts)." },
              textColor: { type: "string", description: "Optional per-field font color override for the box label (named color or #rrggbb)." },
              textBold: { type: "boolean", description: "Optional per-field bold override for box label." },
              textItalic: { type: "boolean", description: "Optional per-field italic override for box label." },
              attrColor: { type: "string", description: "Optional per-field color override for RO/RW access attribute." },
              attrBold: { type: "boolean", description: "Optional per-field bold override for RO/RW access attribute." },
              attrItalic: { type: "boolean", description: "Optional per-field italic override for RO/RW access attribute." }
            }
          }
        },
        outputJsonPath: { type: "string" },
        outputSvgPath: { type: "string" },
        theme: { type: "string", enum: ["light", "dark"] },
        includeTitle: { type: "boolean" },
        returnSvg: { type: "boolean" },
        returnJson: { type: "boolean" }
      }
    }
  },
  {
    name: "wavebench_render_svg",
    description: "Render any existing WaveBench Timing Diagram (v0.4/v0.5/v0.6) or Register Bitfield JSON file into a standalone publication-grade SVG.",
    inputSchema: {
      type: "object",
      required: ["inputJsonPath"],
      properties: {
        inputJsonPath: { type: "string" },
        outputSvgPath: { type: "string" },
        theme: { type: "string", enum: ["light", "dark"] },
        includeTitle: { type: "boolean" },
        includeCursors: { type: "boolean" },
        includeGrid: { type: "boolean" },
        viewStart: { type: "number" },
        viewEnd: { type: "number" },
        width: { type: "number" },
        returnSvg: { type: "boolean" }
      }
    }
  },
  {
    name: "wavebench_list_templates",
    description: "List built-in IC timing and register bitfield templates, or instantiate a specific templateId directly to JSON and/or SVG.",
    inputSchema: {
      type: "object",
      properties: {
        templateId: { type: "string", description: "Optional template ID (serdes, spi, axi, blank, rvv, pll-csr, spi-frame)." },
        outputJsonPath: { type: "string" },
        outputSvgPath: { type: "string" },
        theme: { type: "string", enum: ["light", "dark"] }
      }
    }
  },
  {
    name: "wavebench_validate_json",
    description: "Validate a WaveBench Timing Diagram or Bitfield JSON file/string and inspect its signals or computed [msb:lsb] bitfield layout.",
    inputSchema: {
      type: "object",
      properties: {
        inputJsonPath: { type: "string" },
        jsonText: { type: "string" }
      }
    }
  }
];
async function dispatchTool(name, args) {
  switch (name) {
    case "wavebench_create_timing_diagram":
      return handleCreateTimingDiagram(args);
    case "wavebench_edit_timing_diagram":
      return handleEditTimingDiagram(args);
    case "wavebench_create_bitfield_diagram":
      return handleCreateBitfieldDiagram(args);
    case "wavebench_render_svg":
      return handleRenderSvg(args);
    case "wavebench_list_templates":
      return handleListTemplates(args);
    case "wavebench_validate_json":
      return handleValidateJson(args);
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}
function sendMessage(message) {
  process.stdout.write(`${JSON.stringify(message)}
`);
}
async function handleRequest(msg) {
  let { id, method, params } = msg, isNotification = id == null;
  try {
    if (method === "initialize") {
      let requestedVersion = typeof params?.protocolVersion == "string" ? params.protocolVersion : "2024-11-05";
      sendMessage({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: requestedVersion,
          capabilities: { tools: {} },
          serverInfo: {
            name: "wavebench-mcp",
            version: SERVER_VERSION
          },
          instructions: "Use wavebench_create_timing_diagram to draw digital waveforms (clocks, bit controls, data buses, // time breaks, t_su/t_co annotations) and wavebench_create_bitfield_diagram to draw register/instruction bitfields. Both can write editable WaveBench JSON and standalone SVG files."
        }
      });
      return;
    }
    if (method === "notifications/initialized" || method === "notifications/cancelled")
      return;
    if (method === "ping") {
      isNotification || sendMessage({ jsonrpc: "2.0", id, result: {} });
      return;
    }
    if (method === "tools/list") {
      sendMessage({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
      return;
    }
    if (method === "tools/call") {
      let toolName = params?.name, toolArgs = params?.arguments && typeof params.arguments == "object" ? params.arguments : {};
      try {
        let result = await dispatchTool(toolName, toolArgs);
        sendMessage({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify(result, null, 2) }]
          }
        });
      } catch (err) {
        sendMessage({
          jsonrpc: "2.0",
          id,
          result: {
            isError: !0,
            content: [{ type: "text", text: err instanceof Error ? err.message : String(err) }]
          }
        });
      }
      return;
    }
    isNotification || sendMessage({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${method}` }
    });
  } catch (err) {
    isNotification || sendMessage({
      jsonrpc: "2.0",
      id,
      error: { code: -32603, message: err instanceof Error ? err.message : String(err) }
    });
  }
}
var buffer = "", queue = Promise.resolve();
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  for (buffer += chunk; ; ) {
    let newlineIdx = buffer.indexOf(`
`);
    if (newlineIdx === -1) break;
    let rawLine = buffer.slice(0, newlineIdx).trim();
    if (buffer = buffer.slice(newlineIdx + 1), !!rawLine)
      try {
        let parsed = JSON.parse(rawLine);
        queue = queue.then(() => handleRequest(parsed));
      } catch (err) {
        sendMessage({
          jsonrpc: "2.0",
          id: null,
          error: { code: -32700, message: `Parse error: ${err instanceof Error ? err.message : String(err)}` }
        });
      }
  }
});
process.stdin.on("error", (err) => {
  process.stderr.write(`[wavebench-mcp] stdin error: ${err.message}
`);
});
export {
  TOOLS
};
