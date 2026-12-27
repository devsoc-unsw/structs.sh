import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  areSortingPointersValid,
  classifySortingNarration,
  isNonDecreasing,
  isSettledSortingValid,
  isSortingEditZeroStep,
  sameMultiset,
  shouldPreserveSortingMultiset,
  sortedMultisetOf,
} from './sortingChecks.ts';

/** JSON for messages, with NaN/Infinity spelled out instead of collapsing to null. */
const finite = (_key, x) => (typeof x === 'number' && !Number.isFinite(x) ? String(x) : x);
const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value, finite));

/** Runs one table row: calls `fn(...args)` and asserts the result, naming inputs, rule and actual. */
const expectResult = (name, fn, args, expected, why) => {
  const actual = fn(...args);
  assert.deepEqual(
    actual,
    expected,
    `${name}(${args.map(show).join(', ')}) should be ${show(expected)} because ${why}; got ${show(actual)}`,
  );
};

// ---------- Fixtures (JSON-safe snapshots of the sorting stage) ----------

const absent = { kind: 'absent' };
const SORTS = ['Bubble sort', 'Insertion sort', 'Selection sort', 'Merge sort', 'Quick sort'];

const [ROW_BOTTOM, LABEL_Y, POINTER_Y] = [220, 230, 255];
const slot = (i) => 95 + i * 60;
const label = (value, cx, overrides) => ({ kind: 'integer', value, cx, cy: LABEL_Y, opacity: 1, ...overrides });
/** A settled bar in slot `i`; height grows with |value|. */
const bar = (i, value, overrides, labelOverrides) => ({
  x: slot(i) - 20, cx: slot(i), bottom: ROW_BOTTOM, height: Math.abs(value) * 3, opacity: 1,
  label: label(value, slot(i), labelOverrides),
  ...overrides,
});
/** A bar whose rect and label both sit at `cx` instead of its slot. */
const movedBar = (i, value, cx) => bar(i, value, { cx, x: cx - 20 }, { cx });
const drawn = (bars, shownPointers = []) => ({ kind: 'drawn', bars, shownPointers });
const row = (values, shownPointers) => drawn(values.map((v, i) => bar(i, v)), shownPointers);
const pointer = (cx, cy = POINTER_Y) => ({ cx, cy });
const emptyStage = drawn([]);

const transport = (status, readout, overrides) => {
  const off = status === 'idle';
  const controls = { allTransportButtonsDisabled: off, anyTransportButtonDisabled: off, sliderDisabled: off };
  return { kind: 'present', status, readout, ...controls, hasSlider: true, sliderValue: off ? 0 : 50, speed: 1, ...overrides };
};
const idle = transport('idle', { kind: 'idle' });
const complete = transport('complete', { kind: 'steps', step: 3, total: 3 }, { sliderValue: 100 });
const playing = transport('playing', { kind: 'steps', step: 1, total: 3 });
const paused = transport('paused', { kind: 'steps', step: 2, total: 3 });
const unknown = transport('unknown', { kind: 'steps', step: 2, total: 3 });

const code = (narrationState, narrationTitle, overrides) => {
  const loaded = narrationState !== 'idle';
  const listing = { hasCode: loaded, lineCount: loaded ? 8 : 0, activeLines: [] };
  const narration = { narrationState, narrationTitle, narrationHasDoneBody: narrationState === 'done' };
  return { kind: 'present', ...listing, ...narration, ...overrides };
};
const idleCode = code('idle', '');
const editCode = (title = 'Add values 20', overrides) => code('paused', title, { hasCode: false, lineCount: 0, ...overrides });
const doneCode = (title = 'Merge sort') => code('done', title);

describe('classifySortingNarration', () => {
  const name = 'classifySortingNarration';
  it('classifies the five sorts, case- and whitespace-insensitively', () => {
    for (const title of [...SORTS, 'BUBBLE SORT', 'quick sort', '  Merge   sort  ', '\tInsertion\nsort '])
      expectResult(name, classifySortingNarration, [title], 'sort', 'it is exactly one of the five sort names');
  });
  it('classifies Add/Remove values as edits', () => {
    for (const title of ['Add values 10', 'Add values 3, 1, 2', 'Remove values 5', '  Remove   values  ', 'add values 0'])
      expectResult(name, classifySortingNarration, [title], 'edit', 'it starts with "add values" or "remove values"');
  });
  it('classifies everything else as other', () => {
    for (const title of ['', '   ', 'Pick an operation to run on the array', 'Bubble sort 5', 'Append 10', 'Add valuesx', 'Quick'])
      expectResult(name, classifySortingNarration, [title], 'other', 'it is neither an exact sort name nor an edit');
  });
});

describe('sortedMultisetOf, sameMultiset and isNonDecreasing', () => {
  it('sortedMultisetOf reads label values sorted numerically', () => {
    for (const [snapshot, expected, why] of [
      [absent, null, 'nothing is drawn yet'],
      [emptyStage, [], 'an empty array has no values'],
      [row([10, 2, 10, 0]), [0, 2, 10, 10], 'values sort numerically, not lexicographically, keeping duplicates'],
      [row([-3, 5, -10]), [-10, -3, 5], 'negative integers sort numerically'],
      [drawn([bar(0, 1), bar(1, 2, { label: { kind: 'missing' } })]), null, 'a bar has no label'],
      [drawn([bar(0, 1), bar(1, 2, { label: { kind: 'invalid' } })]), null, 'a label is not an integer'],
      [row([1, 2.5]), null, 'a label value is not an integer'],
      [row([1, Number.NaN]), null, 'a label value is NaN'],
      [row([1, Number.POSITIVE_INFINITY]), null, 'a label value is Infinity'],
      [drawn([bar(0, 1, {}, { value: null })]), null, 'a label value is JSON null'],
    ]) expectResult('sortedMultisetOf', sortedMultisetOf, [snapshot], expected, why);
  });

  it('sameMultiset compares values with multiplicity, ignoring order', () => {
    for (const [a, b, expected, why] of [
      [[], [], true, 'two empty multisets are equal'],
      [[2, 5, 2], [5, 2, 2], true, 'order is ignored'],
      [[1, 2], [1, 2, 3], false, 'lengths differ'],
      [[2, 2, 5], [2, 5, 5], false, 'multiplicities differ'],
      [[1, 2, 3], [1, 2, 4], false, 'values differ'],
    ]) expectResult('sameMultiset', sameMultiset, [a, b], expected, why);
  });

  it('isNonDecreasing accepts sorted finite runs only', () => {
    for (const [values, expected, why] of [
      [[], true, 'an empty run is sorted'],
      [[42], true, 'a single value is sorted'],
      [[0, 1, 1, 5, 99], true, 'equal neighbours are allowed'],
      [[-5, 0, 5], true, 'negatives sort before zero'],
      [[2, 1], false, 'a later value is smaller'],
      [[1, 3, 2, 4], false, 'one inversion in the middle'],
      [[1, Number.NaN, 2], false, 'NaN is not orderable'],
      [[1, Number.POSITIVE_INFINITY], false, 'Infinity is not a drawable value'],
    ]) expectResult('isNonDecreasing', isNonDecreasing, [values], expected, why);
  });
});

describe('areSortingPointersValid', () => {
  const name = 'areSortingPointersValid';
  const three = (pointers) => row([30, 10, 20], pointers);
  it('accepts no pointers, or one or two pointers near the bars below the labels', () => {
    for (const [snapshot, why] of [
      [absent, 'nothing is drawn yet'],
      [emptyStage, 'an empty array shows no pointers'],
      [three([]), 'a settled array shows no pointers'],
      [three([pointer(155)]), 'one pointer under the middle bar'],
      [three([pointer(95), pointer(215)]), 'two pointers under the outer bars'],
      [three([pointer(35), pointer(275)]), "Quick sort's pointers may sit one slot beyond either end"],
      [three([pointer(25), pointer(285)]), 'cx exactly 70 beyond either end is allowed'],
      [three([pointer(155, 235), pointer(155, 275)]), 'cy at the 235 and 275 boundaries is allowed'],
      [drawn([bar(2, 20), bar(0, 30), bar(1, 10)], [pointer(35)]), 'bounds use the min/max cx, not DOM order'],
    ]) expectResult(name, areSortingPointersValid, [snapshot], true, why);
  });
  it('rejects extra, stray, misplaced or non-finite pointers', () => {
    const nanBars = drawn([bar(0, 1, { cx: Number.NaN }), bar(1, 2, { cx: null })], [pointer(95)]);
    for (const [snapshot, why] of [
      [three([pointer(95), pointer(155), pointer(215)]), 'at most two pointers are shown'],
      [drawn([], [pointer(95)]), 'an empty array has nothing to point at'],
      [three([pointer(155, 234)]), 'cy above 235 overlaps the labels'],
      [three([pointer(155, 276)]), 'cy below 275 is too low'],
      [three([pointer(24)]), 'cx more than 70 left of the first bar'],
      [three([pointer(286)]), 'cx more than 70 right of the last bar'],
      [three([pointer(Number.NaN)]), 'cx is NaN'],
      [three([pointer(155, Number.POSITIVE_INFINITY)]), 'cy is Infinity'],
      [three([pointer(null)]), 'cx is JSON null (serialized NaN/Infinity)'],
      [nanBars, 'no bar has a finite cx to bound the pointer'],
    ]) expectResult(name, areSortingPointersValid, [snapshot], false, why);
  });
});

describe('isSettledSortingValid', () => {
  const name = 'isSettledSortingValid';
  const check = (snapshot, playback, codePanel, expected, why) =>
    expectResult(name, isSettledSortingValid, [snapshot, playback, codePanel], expected, why);
  const stuck = drawn([bar(0, 10, { bottom: 262 }, { cy: 272 }), bar(1, 20)], [pointer(95)]);

  it('skips unsettled playback and absent stages', () => {
    for (const [playback, why] of [
      [absent, 'the transport is still loading'],
      [playing, 'a sort is mid-animation'],
      [paused, 'a paused sort may show pointers and second-row bars'],
      [unknown, 'an unknown status with steps is not settled'],
    ]) check(stuck, playback, doneCode(), true, why);
    check(absent, complete, doneCode(), true, 'nothing is drawn yet');
  });

  it('accepts settled arrays, sorted or not, with every bar resting in its slot', () => {
    for (const [snapshot, playback, codePanel, why] of [
      [emptyStage, idle, idleCode, 'an empty idle array'],
      [emptyStage, idle, editCode('Remove values 5'), 'an array emptied by an edit'],
      [emptyStage, complete, doneCode('Quick sort'), 'a completed sort of an empty array'],
      [row([30, 10, 20]), idle, idleCode, 'an idle array need not be sorted'],
      [row([30, 10, 20]), idle, editCode('Add values 20'), 'an edited array need not be sorted'],
      [row([0, 5, 10]), idle, idleCode, 'a zero value has zero height'],
      [row([-20, 5, 10]), idle, idleCode, 'height follows |value| for negatives'],
      [drawn([bar(0, 10), bar(1, 10, { height: 30.8 })]), idle, idleCode, 'equal values may differ in height by up to 1'],
      [drawn([movedBar(1, 20, 155), movedBar(0, 10, 95), movedBar(2, 30, 215)]), complete, doneCode('Quick sort'),
        'DOM order stays original after swaps; only left-to-right cx order must be sorted'],
    ]) check(snapshot, playback, codePanel, true, why);
    const tolerant = drawn([bar(0, 5, { bottom: 223.5 }), bar(1, 10, {}, { cy: 237 }), movedBar(2, 10, slot(2) + 5), bar(3, 42)]);
    for (const title of SORTS)
      check(tolerant, complete, doneCode(title), true, `${title} completed with sorted duplicates within tolerance`);
  });

  it('rejects pointers, stuck rows, dimmed bars and bad labels once settled', () => {
    for (const [snapshot, playback, codePanel, why] of [
      [row([10, 20], [pointer(95)]), idle, idleCode, 'an idle array shows no pointers'],
      [row([10, 20], [pointer(95)]), complete, doneCode(), 'a completed sort shows no pointers'],
      [drawn([bar(0, 10, { bottom: 262 }), bar(1, 20)]), complete, doneCode(), "a bar is stuck on merge's second row"],
      [drawn([bar(0, 10, {}, { cy: 272 }), bar(1, 20)]), complete, doneCode(), "a label is stuck on merge's second row"],
      [drawn([bar(0, 10, { bottom: 215 }), bar(1, 20)]), idle, idleCode, 'bottom is more than 4 above the row'],
      [drawn([bar(0, 10, { bottom: 225 }), bar(1, 20)]), idle, idleCode, 'bottom is more than 4 below the row'],
      [drawn([bar(0, 10, {}, { cy: 221 }), bar(1, 20)]), idle, idleCode, 'label cy is more than 8 above its row'],
      [drawn([bar(0, 10, {}, { cy: 239 }), bar(1, 20)]), idle, idleCode, 'label cy is more than 8 below its row'],
      [drawn([bar(0, 10, { opacity: 0.28 }), bar(1, 20)]), complete, doneCode(), 'a bar is stuck dimmed'],
      [drawn([bar(0, 10, { opacity: 0.85 }), bar(1, 20)]), idle, idleCode, 'a bar is still fading in'],
      [drawn([bar(0, 10, {}, { opacity: 0.78 }), bar(1, 20)]), idle, idleCode, 'a label is stuck dimmed'],
      [drawn([bar(0, 10, { label: { kind: 'missing' } })]), idle, idleCode, 'a bar has no label'],
      [drawn([bar(0, 10, { label: { kind: 'invalid' } })]), idle, idleCode, 'a label is not an integer'],
      [row([10, 20.5]), idle, idleCode, 'a label value is not an integer'],
      [drawn([bar(0, 10, {}, { cx: slot(0) + 7 }), bar(1, 20)]), idle, idleCode, 'a label is misaligned with its bar'],
    ]) check(snapshot, playback, codePanel, false, why);
  });

  it('rejects displaced slots, bad heights, non-finite geometry and unsorted completed sorts', () => {
    for (const [snapshot, playback, codePanel, why] of [
      [drawn([bar(0, 10), movedBar(1, 20, slot(1) + 7)]), idle, idleCode, 'a bar is more than 6 off its slot'],
      [drawn([bar(0, 10), movedBar(1, 20, slot(0))]), idle, idleCode, 'two bars are stacked in slot 0'],
      [drawn([bar(0, 10), bar(1, 20), movedBar(2, 30, slot(3))]), idle, idleCode, 'slots leave a gap'],
      [drawn([bar(0, 10, { height: -1 }), bar(1, 20)]), idle, idleCode, 'a bar has negative height'],
      [drawn([bar(0, 30, { height: 20 }), bar(1, 10)]), idle, idleCode, 'a larger |value| is shorter'],
      [drawn([bar(0, 10), bar(1, 20, { height: 30 })]), idle, idleCode, 'a larger |value| has equal height'],
      [drawn([bar(0, 10), bar(1, 10, { height: 32 })]), idle, idleCode, 'equal values differ in height by more than 1'],
      [drawn([bar(0, 10, { cx: null }), bar(1, 20)]), idle, idleCode, 'cx is JSON null (serialized NaN/Infinity)'],
      [drawn([bar(0, 10, { bottom: Number.NaN }), bar(1, 20)]), idle, idleCode, 'bottom is NaN'],
      [row([10, 30, 20]), complete, doneCode('Merge sort'), 'a completed Merge sort must leave values sorted'],
      [row([10, 30, 20]), complete, doneCode('Bubble sort'), 'a completed Bubble sort must leave values sorted'],
    ]) check(snapshot, playback, codePanel, false, why);
  });
});

describe('isSortingEditZeroStep', () => {
  const name = 'isSortingEditZeroStep';
  it('skips missing panels, idle narration, sorts and other titles', () => {
    for (const [codePanel, playback, why] of [
      [absent, playing, 'the code panel is still loading'],
      [editCode(), absent, 'the transport is still loading'],
      [code('idle', 'Add values 10, 20'), playing, 'idle narration ran nothing'],
      [code('playing', 'Bubble sort'), playing, 'sorts have steps'],
      [code('paused', 'Pick an operation to run on the array'), playing, 'other narration is not an edit'],
    ]) expectResult(name, isSortingEditZeroStep, [codePanel, playback], true, why);
  });
  it('requires an edit to leave no steps, code or done body', () => {
    for (const title of ['Add values 10, 20', 'Remove values 10']) {
      expectResult(name, isSortingEditZeroStep, [editCode(title), idle], true, `${title} is a zero-step edit`);
      for (const [codePanel, playback, why] of [
        [editCode(title), { ...idle, readout: { kind: 'steps', step: 1, total: 1 } }, 'the readout shows steps'],
        [editCode(title), { ...idle, status: 'playing' }, 'playback is playing'],
        [editCode(title), { ...idle, status: 'complete' }, 'playback is complete'],
        [editCode(title), { ...idle, allTransportButtonsDisabled: false }, 'transport buttons are enabled'],
        [editCode(title), { ...idle, sliderDisabled: false }, 'the slider is enabled'],
        [editCode(title, { hasCode: true }), idle, 'a code listing is shown'],
        [editCode(title, { lineCount: 3 }), idle, 'the code panel has lines'],
        [editCode(title, { activeLines: [1] }), idle, 'a line is highlighted'],
        [editCode(title, { narrationHasDoneBody: true }), idle, 'a done body is shown'],
      ]) expectResult(name, isSortingEditZeroStep, [codePanel, playback], false, `${title}: ${why}`);
    }
  });
});

describe('shouldPreserveSortingMultiset', () => {
  const name = 'shouldPreserveSortingMultiset';
  it('preserves values only while a sort is loaded', () => {
    for (const [state, title] of ['playing', 'paused', 'done'].flatMap((s) => SORTS.map((t) => [s, t])))
      expectResult(name, shouldPreserveSortingMultiset, [code(state, title)], true, `a ${state} ${title} only reorders`);
    for (const [codePanel, why] of [
      [absent, 'the code panel is still loading'],
      [code('idle', 'Bubble sort'), 'idle narration means no sort is loaded'],
      [editCode('Add values 5'), 'adding values changes the multiset'],
      [editCode('Remove values 5'), 'removing values changes the multiset'],
      [code('paused', ''), 'a blank title is not a sort'],
    ]) expectResult(name, shouldPreserveSortingMultiset, [codePanel], false, why);
  });
});
