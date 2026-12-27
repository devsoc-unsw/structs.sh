import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  HEAP_CAPACITY,
  isHeapCountBounded,
  isHeapOrderPickerConsistent,
  isSettledHeapValid,
  isValidHeapOrder,
  parseHeapOperationTitle,
  readDrawnHeapKeys,
} from './heapChecks.ts';

const finite = (_key, x) => (typeof x === 'number' && !Number.isFinite(x) ? String(x) : x);
const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value, finite));

const expectResult = (name, fn, args, expected, why, shownArgs = args) => {
  const actual = fn(...args);
  assert.deepEqual(
    actual,
    expected,
    `${name}(${shownArgs.map(show).join(', ')}) should be ${show(expected)} because ${why}; got ${show(actual)}`,
  );
};

// ---------- Fixtures (matching heapScene.ts & getPointerStartEndCoordinates) ----------

const absent = { kind: 'absent' };
const int = (value, cx, cy, opacity = 1) => ({ kind: 'integer', value, cx, cy, opacity });
const pos = (i, d = Math.floor(Math.log2(i + 1)), w = 2 ** d) => [(800 * (i + 1 - w + 0.5)) / w, 80 + 75 * d];
const node = (key, i, [cx, cy] = pos(i), labelPos = [cx, cy]) => ({
  cx, cy, opacity: 1, label: int(key, labelPos[0], labelPos[1]),
});
const bar = (key, i, cx = 60 + 50 * i, labelCx = cx) => ({
  cx, opacity: 1, label: int(key, labelCx, 230),
});
const indexLabel = (i, cx = 60 + 50 * i) => ({
  cx, opacity: 1, label: int(i, cx, 252),
});

/** Exact parent->child edge from `getPointerStartEndCoordinates` (radius 26, arrow offset 33.5). */
const edgeBetween = (parent, child, opacity = 1) => {
  const dx = child.cx - parent.cx;
  const dy = child.cy - parent.cy;
  const len = Math.hypot(dx, dy) || 1;
  const [ux, uy] = [dx / len, dy / len];
  return { x1: parent.cx + 26 * ux, y1: parent.cy + 26 * uy, x2: child.cx - 33.5 * ux, y2: child.cy - 33.5 * uy, opacity };
};

const heap = (keys, over = {}) => {
  const nodes = keys.map((k, i) => node(k, i));
  const edges = nodes.slice(1).map((child, j) => edgeBetween(nodes[Math.floor(j / 2)], child));
  return {
    kind: 'drawn',
    nodes,
    edges,
    bars: keys.map((k, i) => bar(k, i)),
    indexLabels: keys.map((_, i) => indexLabel(i)),
    ...over,
  };
};

const at = (list, i, overrides) => list.map((x, j) => (j === i ? { ...x, ...overrides } : x));
const brief = (s) => (s?.kind !== 'drawn' ? s : { n: s.nodes.length, e: s.edges.length, b: s.bars.length, idx: s.indexLabels.length });

const [MAX6, MIN6] = [[50, 30, 40, 10, 20, 35], [10, 30, 20, 40, 35, 25]];
const range = (length, f) => Array.from({ length }, (_, i) => f(i));
const [MAX15, MIN15, MAX16] = [range(15, (i) => 99 - i), range(15, (i) => i), range(16, (i) => 99 - i)];
const picker = (...checkedOrders) => ({
  kind: 'present', optionCount: 2, hasMax: true, hasMin: true, checkedOrders, anyDisabled: false,
});
const [pMax, pMin] = [picker('max'), picker('min')];
const ops = (operationCount) => ({ kind: 'present', selectedOp: operationCount ? 'Insert' : null, operationCount, inputs: [], errorText: '' });
const transport = (status, readout, off = status === 'idle') => ({
  kind: 'present', status, readout, allTransportButtonsDisabled: off, anyTransportButtonDisabled: off,
  sliderDisabled: off, hasSlider: true, sliderValue: off ? 0 : 100, speed: 1,
});
const [idle, complete, completeOne] = [
  transport('idle', { kind: 'idle' }),
  transport('complete', { kind: 'steps', step: 4, total: 4 }),
  transport('complete', { kind: 'steps', step: 1, total: 1 }),
];
const [playing, paused] = [
  transport('playing', { kind: 'steps', step: 1, total: 4 }),
  transport('paused', { kind: 'steps', step: 2, total: 4 }),
];
const code = (narrationState, narrationTitle) => ({
  kind: 'present', hasCode: narrationState !== 'idle', lineCount: narrationState === 'idle' ? 0 : 8,
  activeLines: [], narrationState, narrationTitle, narrationHasDoneBody: narrationState === 'done',
});
const [quiet, done] = [code('idle', ''), (title) => code('done', title)];

describe('isValidHeapOrder', () => {
  const name = 'isValidHeapOrder';
  it('accepts empty, single-key, duplicate and full heaps in the matching order', () => {
    for (const [order, keys, why] of [
      ['max', [], 'an empty heap has no pairs'], ['min', [42], 'a single key has no children'],
      ['max', MAX6, 'every parent >= children'], ['max', [50, 50, 30, 50], 'duplicates allowed in max-heap'],
      ['max', MAX15, 'full 15-key max-heap'], ['min', MIN6, 'every parent <= children'],
      ['min', [10, 10, 20, 10], 'duplicates allowed in min-heap'], ['min', MIN15, 'full 15-key min-heap'],
    ]) expectResult(name, isValidHeapOrder, [order, keys], true, why);
  });
  it('rejects order violations, out-of-range/non-integer keys, and > 15 keys', () => {
    for (const [order, keys, why] of [
      ['max', [30, 50, 20], 'root 30 < left child 50'], ['max', [50, 30, 40, 35, 20], 'index 3 (35) > parent 30'],
      ['min', [20, 10, 30], 'root 20 > left child 10'], ['min', [10, 30, 20, 40, 29], 'index 4 (29) < parent 30'],
      ['max', [50, -1], 'key -1 < 0'], ['min', [100], 'key 100 > 99'], ['min', [1, 1.5], 'non-integer'],
      ['max', [NaN], 'NaN'], ['max', MAX16, `16 keys exceed HEAP_CAPACITY ${HEAP_CAPACITY}`],
    ]) expectResult(name, isValidHeapOrder, [order, keys], false, why);
  });
});

describe('isHeapOrderPickerConsistent', () => {
  const name = 'isHeapOrderPickerConsistent';
  it('accepts absent, single-checked, and pre-attach loading frame with 0 checked', () => {
    expectResult(name, isHeapOrderPickerConsistent, [absent], true, 'picker absent off heaps topic');
    expectResult(name, isHeapOrderPickerConsistent, [pMax, ops(2)], true, 'max checked');
    expectResult(name, isHeapOrderPickerConsistent, [pMin, ops(2)], true, 'min checked');
    expectResult(name, isHeapOrderPickerConsistent, [picker(), ops(0)], true, 'pre-attach loading frame has 0 ops');
  });
  it('rejects broken options, disabled options, 2 checked, or 0 checked once attached', () => {
    for (const [args, why] of [
      [[{ ...pMax, optionCount: 1 }], 'only 1 option'], [[{ ...pMax, hasMax: false }], 'missing Max-heap'],
      [[{ ...pMax, hasMin: false }], 'missing Min-heap'], [[{ ...pMin, anyDisabled: true }], 'disabled option'],
      [[picker('max', 'min'), ops(2)], 'both orders checked'], [[picker(), ops(2)], 'none checked once attached'],
      [[picker()], 'none checked without loading-frame ops'],
    ]) expectResult(name, isHeapOrderPickerConsistent, args, false, why);
  });
});

describe('isHeapCountBounded', () => {
  const name = 'isHeapCountBounded';
  it('accepts absent, empty and full 15-key heaps and rejects overflow counts', () => {
    expectResult(name, isHeapCountBounded, [absent], true, 'absent', [absent]);
    expectResult(name, isHeapCountBounded, [heap([])], true, 'empty', [brief(heap([]))]);
    const full = heap(MAX15);
    expectResult(name, isHeapCountBounded, [full], true, '15 nodes and 14 edges', [brief(full)]);
    const over = [
      [heap(MAX15, { nodes: [...full.nodes, node(1, 0)] }), '16 nodes'],
      [heap(MAX15, { edges: [...full.edges, full.edges[0]] }), '15 edges'],
      [heap(MAX15, { bars: [...full.bars, bar(1, 15)] }), '16 bars'],
      [heap(MAX15, { indexLabels: [...full.indexLabels, indexLabel(15)] }), '16 index labels'],
    ];
    for (const [s, why] of over) expectResult(name, isHeapCountBounded, [s], false, why, [brief(s)]);
  });
});

describe('parseHeapOperationTitle & readDrawnHeapKeys', () => {
  it('parses Insert, Pop, Switch titles and rejects others', () => {
    for (const [title, expected] of [
      ['Insert 45', { kind: 'insert', key: 45 }], ['  insert   0  ', { kind: 'insert', key: 0 }],
      ['Pop', { kind: 'pop' }], ['Switch to min-heap', { kind: 'switchToMin' }],
      ['SWITCH TO MAX-HEAP', { kind: 'switchToMax' }], ['Insert 100', { kind: 'other' }], ['New heap', { kind: 'other' }],
    ]) expectResult('parseHeapOperationTitle', parseHeapOperationTitle, [title], expected, title);
  });
  it('reads bars left-to-right regardless of DOM order and rejects invalid bars', () => {
    const h = heap(MAX6);
    expectResult('readDrawnHeapKeys', readDrawnHeapKeys, [heap(MAX6, { bars: [...h.bars].reverse() })], MAX6, 'sorted by cx', ['reversed']);
    expectResult('readDrawnHeapKeys', readDrawnHeapKeys, [absent], null, 'absent', [absent]);
    expectResult('readDrawnHeapKeys', readDrawnHeapKeys, [heap(MAX6, { bars: at(h.bars, 0, { label: { kind: 'missing' } }) })], null, 'missing bar label', ['missing']);
  });
});

describe('isSettledHeapValid', () => {
  const name = 'isSettledHeapValid';
  const check = (args, expected, why) => expectResult(name, isSettledHeapValid, args, expected, why, [brief(args[0]), ...args.slice(1)]);
  const h6 = heap(MAX6);

  it('ignores absent or unsettled playback and accepts valid settled heaps', () => {
    check([absent, pMax, idle, quiet], true, 'absent');
    check([heap(MAX6, { edges: [] }), pMax, playing, code('playing', 'Insert 45')], true, 'playing is unsettled');
    check([heap(MAX6, { edges: [] }), pMax, paused, code('paused', 'Insert 45')], true, 'paused is unsettled');
    for (const [s, p, why] of [
      [heap([]), pMax, 'empty max-heap'], [heap([]), pMin, 'empty min-heap'],
      [h6, pMax, '6-key max-heap'], [heap(MIN6), pMin, '6-key min-heap'], [heap(MAX15), pMax, '15-key max-heap'],
      [heap(MAX6, { nodes: [...h6.nodes].reverse(), edges: [...h6.edges].reverse(), bars: [...h6.bars].reverse(), indexLabels: [...h6.indexLabels].reverse() }), pMax, 'reversed DOM order'],
    ]) check([s, p, idle, quiet], true, why);
  });

  it('rejects missing picker, wrong edges, shifted labels, close nodes, bad geometry and order violations', () => {
    const stubEdge = { x1: 400, y1: 106, x2: 368, y2: 155, opacity: 1 };
    const shiftedNode = node(50, 0, pos(0), [pos(0)[0] + 20, pos(0)[1]]);
    const shiftedBar = bar(50, 0, 60, 80);
    const shiftedBarY = { ...bar(50, 0), label: { ...bar(50, 0).label, cy: 265 } };
    const shiftedIdx = indexLabel(0, 80);
    const shiftedIdxY = { ...indexLabel(0), label: { ...indexLabel(0).label, cy: 290 } };
    const closeNodes = [node(50, 0, [400, 80]), node(30, 1, [360, 100])];
    const badCases = [
      [h6, absent, 'settled drawn heap requires present picker'],
      [h6, picker(), 'no order checked'],
      [heap(MAX6, { edges: at(h6.edges, 0, stubEdge) }), pMax, 'edge 0 is a dangling stub, not joining parent to child'],
      [heap(MAX6, { edges: at(h6.edges, 0, h6.edges[1]) }), pMax, 'duplicate edge leaves another child unconnected'],
      [heap(MAX6, { edges: at(h6.edges, 0, { opacity: 0.5 }) }), pMax, 'edge is not fully shown'],
      [heap(MAX6, { nodes: at(h6.nodes, 0, shiftedNode) }), pMax, 'node label is 20 units off its circle'],
      [heap(MAX6, { bars: at(h6.bars, 0, shiftedBar) }), pMax, 'bar label is 20 units off its bar'],
      [heap(MAX6, { bars: at(h6.bars, 0, shiftedBarY) }), pMax, 'bar label is 35 units off the bar-label row'],
      [heap(MAX6, { indexLabels: at(h6.indexLabels, 0, shiftedIdx) }), pMax, 'index label 0 is 20 units off bar 0'],
      [heap(MAX6, { indexLabels: at(h6.indexLabels, 0, shiftedIdxY) }), pMax, 'index label 0 is 38 units off the index row'],
      [heap([50, 30], { nodes: closeNodes, edges: [edgeBetween(closeNodes[0], closeNodes[1])] }), pMax, 'nodes 44.7 apart overlap (< 50)'],
      [heap(MAX6, { bars: at(h6.bars, 2, bar(99, 2)) }), pMax, 'tree/array value mismatch'],
      [heap(MIN6), pMax, 'min-heap keys under Max-heap picker'],
      [heap(MAX6), pMin, 'max-heap keys under Min-heap picker'],
    ];
    for (const [s, p, why] of badCases) check([s, p, idle, quiet], false, why);
  });

  it('enforces completed Insert, Pop and Switch outcomes using step totals', () => {
    check([heap([50, 45, 40, 10, 20, 35]), pMax, complete, done('Insert 45')], true, 'multi-step insert includes 45');
    check([heap(MAX15), pMax, completeOne, done('Insert 45')], true, '1-step HeapFull on 15-key heap');
    check([heap(MAX15), pMax, complete, done('Insert 45')], false, 'multi-step 14->15 insert must include 45');
    check([h6, pMax, complete, done('Insert 45')], false, 'multi-step insert missing 45');
    check([heap([]), pMax, completeOne, done('Pop')], true, '1-step Empty pop leaves empty heap');
    check([h6, pMax, completeOne, done('Pop')], false, '1-step Empty pop cannot have 6 keys');
    check([heap(MAX15), pMax, complete, done('Pop')], false, 'completed Pop cannot leave 15 keys');
    check([heap(MIN6), pMin, complete, done('Switch to min-heap')], true, 'switch to min ends on min');
    check([h6, pMax, complete, done('Switch to min-heap')], false, 'switch to min still on max');
    check([h6, pMax, complete, done('Switch to max-heap')], true, 'switch to max ends on max');
    check([heap(MIN6), pMin, complete, done('Switch to max-heap')], false, 'switch to max still on min');
  });
});
