import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  areLinkedListMarkersValid,
  isIndexRangeError,
  isIndexRangeErrorIsolated,
  isSettledLinkedListValid,
  parseLinkedListExpectedCount,
  sameValueSequence,
  visibleValuesOf,
} from './linkedListChecks.ts';

const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value));

const expectResult = (name, fn, args, expected, why) => {
  const actual = fn(...args);
  assert.deepEqual(
    actual,
    expected,
    `${name}(${args.map(show).join(', ')}) should be ${show(expected)} because ${why}; got ${show(actual)}`,
  );
};

// ---------- Fixtures (JSON-safe discriminated unions matching the extractors) ----------

const absent = { kind: 'absent' };
const emptySvg = { kind: 'empty-svg' };

const transport = (status, readout) => {
  const off = status === 'idle';
  const controls = { allTransportButtonsDisabled: off, anyTransportButtonDisabled: off, sliderDisabled: off };
  return { kind: 'present', status, readout, ...controls, hasSlider: true, sliderValue: off ? 0 : 50, speed: 1 };
};
const idle = transport('idle', { kind: 'idle' });
const complete = transport('complete', { kind: 'steps', step: 3, total: 3 });
const playing = transport('playing', { kind: 'steps', step: 1, total: 3 });
const paused = transport('paused', { kind: 'steps', step: 2, total: 3 });

const ROW_Y = 150;
const POINTER_Y = 189;
const hidden = { kind: 'hidden' };
const pointerAt = (cx, cy = POINTER_Y) => ({ kind: 'shown', cx, cy });
const headArrowTo = (firstCx, overrides) => ({
  kind: 'shown',
  startX: 52,
  startY: ROW_Y,
  endX: firstCx - 33.5,
  endY: ROW_Y,
  ...overrides,
});
const linkBetween = (fromCx, toCx, overrides) => ({
  kind: 'shown',
  startX: fromCx + 26,
  startY: ROW_Y,
  endX: toCx - 33.5,
  endY: ROW_Y,
  ...overrides,
});
const node = (cx, val, arrow = hidden, overrides) => ({
  cx,
  cy: ROW_Y,
  label: val === null ? { kind: 'invalid' } : { kind: 'integer', value: val },
  arrow,
  ...overrides,
});
const threeNodes = [
  node(128, 1, linkBetween(128, 230)),
  node(230, 2, linkBetween(230, 332)),
  node(332, 3, hidden),
];

/** A drawn list; defaults to a settled, well-formed 3-node list with hidden pointers. */
const drawn = (overrides) => ({
  kind: 'drawn',
  headLabelCount: 1,
  headArrow: headArrowTo(128),
  currGroupCount: 1,
  prevGroupCount: 1,
  curr: hidden,
  prev: hidden,
  nodes: threeNodes,
  allNodeCxSpan: { min: 128, max: 332 },
  expectedCount: 3,
  ...overrides,
});
const emptyList = (overrides) =>
  drawn({ nodes: [], headArrow: hidden, allNodeCxSpan: null, expectedCount: 0, ...overrides });
const oneNode = drawn({
  nodes: [node(128, 42, hidden)],
  allNodeCxSpan: { min: 128, max: 128 },
  expectedCount: 1,
});
const traversing = (overrides) => drawn({ curr: pointerAt(230), prev: pointerAt(128), ...overrides });
const withNodes = (nodes) => drawn({ nodes });

const input = (label, kind, invalid) => ({ label, kind, value: '7', invalid, focused: false });
const value = (invalid) => input('Value', 'value', invalid);
const index = (invalid) => input('Index', 'index', invalid);
const ops = (selectedOp, inputs, errorText) => ({ kind: 'present', selectedOp, operationCount: 6, inputs, errorText });

describe('parseLinkedListExpectedCount', () => {
  const name = 'parseLinkedListExpectedCount';
  it('reads the node count implied by Insert at index', () => {
    for (const [op, placeholder, expected, why] of [
      ['Insert at index', '0', 0, 'an insert range of 0 means the list is empty'],
      ['Insert at index', '0–5', 5, '0–max allows inserting at the end, so max nodes exist'],
      ['Insert at index', '0-5', 5, 'ASCII hyphen reads the same as en-dash'],
      ['Insert at index', ' 0–12 ', 12, 'surrounding whitespace is ignored'],
      ['Insert at index', '0–99', 99, 'two-digit max is valid'],
      ['insert at index', '0–5', 5, 'operation name is case-insensitive'],
      ['Insert at index', 'Empty', null, 'Insert never shows Empty'],
      ['Insert at index', '', null, 'blank placeholder carries no count'],
      ['Insert at index', null, null, 'missing placeholder carries no count'],
      ['Insert at index', undefined, null, 'missing placeholder carries no count'],
      ['Insert at index', '0–abc', null, 'non-numeric max is unrecognised'],
      ['Insert at index', '0–-1', null, 'negative max is unrecognised'],
      ['Insert at index', '1–5', null, 'index ranges always start at 0'],
    ]) expectResult(name, parseLinkedListExpectedCount, [op, placeholder], expected, why);
  });

  it('reads the node count implied by Delete at index', () => {
    for (const [op, placeholder, expected, why] of [
      ['Delete at index', 'Empty', 0, 'Empty means 0 nodes'],
      ['Delete at index', ' empty ', 0, 'Empty is trimmed and case-insensitive'],
      ['Delete at index', '0', 1, 'a delete range of 0 means 1 node exists'],
      ['Delete at index', '0–4', 5, '0–max covers max + 1 nodes'],
      ['Delete at index', '0-4', 5, 'ASCII hyphen reads the same as en-dash'],
      ['delete at index', '0–4', 5, 'operation name is case-insensitive'],
      ['Delete at index', '', null, 'blank placeholder carries no count'],
      ['Delete at index', null, null, 'missing placeholder carries no count'],
      ['Delete at index', undefined, null, 'missing placeholder carries no count'],
      ['Delete at index', 'abc', null, 'non-numeric placeholder is unrecognised'],
      ['Delete at index', '1–4', null, 'index ranges always start at 0'],
    ]) expectResult(name, parseLinkedListExpectedCount, [op, placeholder], expected, why);
  });

  it('returns null for operations without an index placeholder', () => {
    for (const op of ['Append', 'Prepend', 'Search', null]) {
      expectResult(name, parseLinkedListExpectedCount, [op, '0–99'], null, 'only Insert/Delete imply a count');
    }
  });
});

describe('isIndexRangeError', () => {
  it('recognises the friendly index-range errors', () => {
    for (const text of [
      'Index needs to be 0.',
      'Index needs to be between 0 and 4.',
      'Index needs to be between 0 and 12.',
      'The list is empty, so there is nothing to remove.',
      '  Index needs to be 0.  ',
    ]) expectResult('isIndexRangeError', isIndexRangeError, [text], true, 'this is an index-range error');
  });

  it('rejects other errors and malformed index messages', () => {
    for (const [text, why] of [
      ['', 'no error is shown'],
      ['Fill in every box first.', 'not an index-range error'],
      ['Use whole numbers only.', 'not an index-range error'],
      ['Values need to be between 0 and 99.', 'value range, not index range'],
      ['Index needs to be between 0 and -1.', 'negative upper bound is invalid'],
      ['Index needs to be', 'truncated message'],
    ]) expectResult('isIndexRangeError', isIndexRangeError, [text], false, why);
  });
});

describe('visibleValuesOf and sameValueSequence', () => {
  it('lists node values left to right by cx', () => {
    for (const [list, expected, why] of [
      [absent, [], 'absent stage has no nodes'],
      [emptySvg, [], 'empty svg has no nodes'],
      [emptyList(), [], 'drawn empty list has no nodes'],
      [withNodes([node(332, 3), node(128, 1), node(230, 2)]), [1, 2, 3], 'ordered by cx, not DOM order'],
      [withNodes([node(230, null), node(128, -1), node(332, 0, hidden, { label: { kind: 'missing' } })]), [-1, null, null], 'negatives kept and missing/invalid labels become null'],
    ]) expectResult('visibleValuesOf', visibleValuesOf, [list], expected, why);
  });

  it('compares value sequences element by element', () => {
    for (const [a, b, expected, why] of [
      [[], [], true, 'two empty sequences are equal'],
      [[1, 2, 3], [1, 2, 3], true, 'identical sequences are equal'],
      [[1, null], [1, null], true, 'null placeholders match'],
      [[1, 2], [1, 2, 3], false, 'different lengths'],
      [[1, 2, 3], [3, 2, 1], false, 'order matters'],
      [[1, 2, 3], [1, 2, 4], false, 'different values'],
      [[1, null], [1, 0], false, 'null is not 0'],
    ]) expectResult('sameValueSequence', sameValueSequence, [a, b], expected, why);
  });
});

describe('areLinkedListMarkersValid', () => {
  const name = 'areLinkedListMarkersValid';
  const lastNodeDelete = traversing({ nodes: [], prev: hidden, curr: pointerAt(128), allNodeCxSpan: { min: 128, max: 128 } });
  it('accepts well-formed head, curr and prev markers', () => {
    for (const [list, why] of [
      [absent, 'nothing is drawn yet'],
      [emptySvg, 'empty svg has no markers'],
      [emptyList(), 'empty list has one head label and hidden pointers'],
      [drawn({}), 'settled list has one head label and hidden pointers'],
      [traversing(), 'curr and prev sit on node centres in the pointer row'],
      [traversing({ curr: pointerAt(180) }), 'curr may be mid-tween between two nodes'],
      [traversing({ curr: pointerAt(83), prev: pointerAt(377) }), 'pointers may sit up to 45px outside the node span'],
      [lastNodeDelete, 'deleting the last node keeps the fading circle in the span'],
    ]) expectResult(name, areLinkedListMarkersValid, [list], true, why);
  });

  it('rejects duplicated, missing, floating or detached markers', () => {
    for (const [list, why] of [
      [drawn({ headLabelCount: 0 }), 'head label is missing'],
      [drawn({ headLabelCount: 2 }), 'head label is duplicated'],
      [drawn({ currGroupCount: 0 }), 'curr group is missing'],
      [drawn({ currGroupCount: 2 }), 'curr group is duplicated'],
      [drawn({ prevGroupCount: 0 }), 'prev group is missing'],
      [drawn({ prevGroupCount: 2 }), 'prev group is duplicated'],
      [emptyList({ curr: pointerAt(128) }), 'curr is visible with no nodes'],
      [emptyList({ prev: pointerAt(128) }), 'prev is visible with no nodes'],
      [traversing({ curr: pointerAt(128 - 46) }), 'curr is >45px left of first node'],
      [traversing({ curr: pointerAt(332 + 46) }), 'curr is >45px right of last node'],
      [traversing({ curr: pointerAt(230, 150) }), 'curr sits on the node row'],
      [traversing({ curr: pointerAt(230, 235) }), 'curr sits below the pointer row'],
      [traversing({ prev: pointerAt(Number.NaN) }), 'prev has NaN cx'],
      [traversing({ prev: pointerAt(128, Number.POSITIVE_INFINITY) }), 'prev has Infinity cy'],
      [traversing({ prev: pointerAt(null, POINTER_Y) }), 'prev has JSON-null cx (serialized NaN/Infinity)'],
    ]) expectResult(name, areLinkedListMarkersValid, [list], false, why);
  });
});

describe('isSettledLinkedListValid', () => {
  const name = 'isSettledLinkedListValid';
  const broken = traversing({ nodes: [node(128, 1, linkBetween(128, 230)), node(230, 2, hidden, { cy: 238.3 })] });
  it('accepts anything mid-animation and well-formed settled lists', () => {
    for (const [list, playback, why] of [
      [absent, idle, 'nothing is drawn yet'],
      [emptySvg, complete, 'empty svg'],
      [broken, absent, 'without a transport the list is not settled'],
      [broken, playing, 'nodes and pointers may move while playing'],
      [broken, paused, 'nodes and pointers may be mid-step while paused'],
      [emptyList(), idle, 'empty list has no nodes, hidden head arrow and hidden pointers'],
      [emptyList({ expectedCount: null }), complete, 'empty list without expected count'],
      [oneNode, idle, 'one labelled node with straight head arrow and hidden tail arrow'],
      [drawn({}), complete, 'three evenly spaced nodes chained head to tail'],
      [withNodes([threeNodes[2], threeNodes[0], threeNodes[1]]), idle, 'checked in cx order, not DOM order'],
      [drawn({ expectedCount: null }), complete, 'Append/Prepend/Search give no expected count'],
    ]) expectResult(name, isSettledLinkedListValid, [list, playback], true, why);
  });

  it('rejects malformed settled lists', () => {
    const curvedHead = headArrowTo(128, { startX: 18.4, startY: 131.6, endY: 126.3 });
    const curvedLink = linkBetween(128, 230, { startY: 131.6, endY: 126.3 });
    const settledRejects = [
      [drawn({ curr: pointerAt(230) }), 'curr stays visible once settled'],
      [drawn({ prev: pointerAt(128) }), 'prev stays visible once settled'],
      [emptyList({ headArrow: headArrowTo(128) }), 'head arrow points at nothing'],
      [drawn({ headArrow: hidden }), 'non-empty list is missing its head arrow'],
      [drawn({ headArrow: curvedHead }), 'head arrow stayed curved instead of straightening'],
      [drawn({ headArrow: headArrowTo(230) }), 'head arrow skips the first node'],
      [withNodes([threeNodes[0], threeNodes[1], node(332, 3, linkBetween(332, 434))]), 'tail has a dangling arrow'],
      [withNodes([threeNodes[0], node(230, 2, hidden), threeNodes[2]]), 'non-tail link is missing'],
      [withNodes([node(128, 1, curvedLink), threeNodes[1], threeNodes[2]]), 'node arrow stayed curved'],
      [withNodes([node(128, 1, linkBetween(128, 332)), threeNodes[1], threeNodes[2]]), 'node arrow skips its neighbour'],
      [withNodes([threeNodes[0], node(230, 2, linkBetween(230, 332), { label: { kind: 'missing' } }), threeNodes[2]]), 'node is unlabelled'],
      [withNodes([threeNodes[0], node(230, null, linkBetween(230, 332)), threeNodes[2]]), 'node label is not an integer'],
      [withNodes([threeNodes[0], node(230, 1.5, linkBetween(230, 332)), threeNodes[2]]), 'node value is fractional'],
      [withNodes([threeNodes[0], node(230, 2, linkBetween(230, 332), { cy: 238.3 }), threeNodes[2]]), 'node stranded below the row'],
      [withNodes([threeNodes[0], node(230, 2, linkBetween(230, 332), { cy: 140 }), threeNodes[2]]), 'node sits above the row'],
      [drawn({ nodes: [node(128, 1, linkBetween(128, 160)), node(160, 2, hidden)], expectedCount: 2 }), 'nodes overlap (gap < 50)'],
      [drawn({ nodes: [threeNodes[0], node(230, 2, hidden)] }), '2 nodes drawn but 3 expected'],
      [{ ...oneNode, expectedCount: 0 }, '1 node drawn but placeholder implies empty'],
    ];
    for (const playback of [idle, complete]) {
      for (const [list, why] of settledRejects) {
        expectResult(name, isSettledLinkedListValid, [list, playback], false, `${why} (status ${playback.status})`);
      }
    }
  });
});

describe('isIndexRangeErrorIsolated', () => {
  const name = 'isIndexRangeErrorIsolated';
  it('accepts index-range errors that flag only the index input, and other errors', () => {
    for (const [state, why] of [
      [absent, 'operations panel has not loaded'],
      [ops('Insert at index', [value(true), index(true)], 'Fill in every box first.'), 'not an index-range error'],
      [ops('Insert at index', [value(true), index(false)], 'Use whole numbers only.'), 'not an index-range error'],
      [ops('Insert at index', [value(false), index(false)], ''), 'no error is shown'],
      [ops('Insert at index', [value(false), index(true)], 'Index needs to be between 0 and 3.'), 'only Index flagged'],
      [ops('Delete at index', [index(true)], 'The list is empty, so there is nothing to remove.'), 'only Index flagged'],
    ]) expectResult(name, isIndexRangeErrorIsolated, [state], true, why);
  });

  it('rejects index-range errors that flag the wrong inputs', () => {
    const error = 'Index needs to be between 0 and 3.';
    for (const [inputs, why] of [
      [[value(true), index(true)], 'Value is also flagged'],
      [[value(false), index(false)], 'Index is not flagged'],
      [[value(true)], 'no Index input exists'],
    ]) expectResult(name, isIndexRangeErrorIsolated, [ops('Insert at index', inputs, error)], false, why);
  });
});
