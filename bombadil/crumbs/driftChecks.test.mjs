// driftChecks.ts (3c.1): pure simulation, OperationBuilder, live readout,
// linked-list drawing, and lower-wins ScoreCard/strip checks for
// `linked-list-index-drift`. Inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';

const {
  describeOp,
  draftOpOf,
  driftDrawingDifference,
  driftEditorDifference,
  driftReadoutsDifference,
  driftScoreDifference,
  simulateDrift,
  validateQueue,
} = await import('./driftChecks.ts');

const START = deepFreeze([8, 3, 6, 1]);
const TARGET = deepFreeze([3, 6, 5, 1]);
const GOAL = 6;
const UNSOLVED = deepFreeze([{ kind: 'insert', value: 5, index: 0 }]);
const CHEAP = deepFreeze([{ kind: 'delete', index: 0 }, { kind: 'insert', value: 5, index: 2 }]);
const COSTLY = deepFreeze([
  { kind: 'delete', index: 3 },
  { kind: 'delete', index: 0 },
  { kind: 'insert', value: 5, index: 2 },
  { kind: 'insert', value: 1, index: 3 },
]);

describe('describeOp, validateQueue and simulateDrift', () => {
  it('describes and simulates DRIFT_26 unsolved, cheap and costly sequences', () => {
    assert.equal(describeOp(deepFreeze({ kind: 'insert', value: 5, index: 2 })), 'insert(5, 2)');
    assert.equal(describeOp(deepFreeze({ kind: 'delete', index: 0 })), 'delete(0)');

    const u = simulateDrift(START, TARGET, GOAL, UNSOLVED);
    assert.deepEqual(u, {
      finalList: [5, 8, 3, 6, 1],
      operations: 1,
      walked: 0,
      cost: 1,
      tried: { kind: 'missed', reason: 'That sequence leaves a different list from the target.' },
    });

    const c = simulateDrift(START, TARGET, GOAL, CHEAP);
    assert.deepEqual(c, {
      finalList: [3, 6, 5, 1],
      operations: 2,
      walked: 3,
      cost: 5,
      tried: { kind: 'solved', score: 5, goal: true },
    });

    const hi = simulateDrift(START, TARGET, GOAL, COSTLY);
    assert.deepEqual(hi, {
      finalList: [3, 6, 5, 1],
      operations: 4,
      walked: 10,
      cost: 14,
      tried: { kind: 'solved', score: 14, goal: false },
    });
  });

  it('clamps insert index past length and flags out-of-range deletes', () => {
    const clamped = simulateDrift(START, TARGET, GOAL, deepFreeze([{ kind: 'insert', value: 9, index: 99 }]));
    assert.deepEqual(clamped.finalList, [8, 3, 6, 1, 9]);
    assert.equal(clamped.walked, 4);
    assert.equal(clamped.cost, 5);

    const bad = validateQueue(4, deepFreeze([{ kind: 'delete', index: 4 }]));
    assert.deepEqual(bad, {
      status: 'invalid',
      invalidAt: 0,
      reason: 'Step 1 (delete(4)) is out of range — only indices 0 to 3 exist at step 1.',
    });

    const empty = validateQueue(1, deepFreeze([{ kind: 'delete', index: 0 }, { kind: 'delete', index: 0 }]));
    assert.deepEqual(empty, {
      status: 'invalid',
      invalidAt: 1,
      reason: 'Step 2 (delete(0)) is out of range — the list is empty at step 2.',
    });
  });
});

describe('driftEditorDifference', () => {
  const baseEditor = (over = {}) =>
    deepFreeze({
      start: ['8', '3', '6', '1'],
      target: ['3', '6', '5', '1'],
      kind: 'insert',
      valueInput: '',
      indexInput: '',
      kindDisabled: false,
      valueDisabled: false,
      indexDisabled: false,
      addDisabled: true,
      clearDisabled: true,
      runDisabled: true,
      skipDisabled: true,
      hint: '',
      items: [],
      hasKeyboardHelp: false,
      ...over,
    });
  const DEL4 = deepFreeze([{ kind: 'delete', index: 4 }]);
  const DEL0 = deepFreeze([{ kind: 'delete', index: 0 }]);

  it('accepts valid empty, invalid-draft, invalid-queue (with valid draft), running, and scoring editors', () => {
    assert.equal(driftEditorDifference(START, TARGET, [], baseEditor(), 'ready'), null);
    assert.deepEqual(draftOpOf('insert', '5', '2', 4), { ok: true, op: { kind: 'insert', value: 5, index: 2 } });

    const invalidDraft = baseEditor({
      kind: 'delete',
      valueDisabled: null,
      indexInput: '4',
      hint: 'Delete takes an index from 0 to 3.',
      addDisabled: true,
    });
    assert.equal(driftEditorDifference(START, TARGET, [], invalidDraft, 'ready'), null);

    // Valid insert draft while queue is invalid: queue hint wins and Add stays disabled.
    const invalidQueueValidDraft = baseEditor({
      valueInput: '7',
      indexInput: '1',
      items: [{ text: 'delete(4)', invalid: true, hasRemove: true }],
      clearDisabled: false,
      runDisabled: true,
      addDisabled: true,
      hint: 'Step 1 (delete(4)) is out of range — only indices 0 to 3 exist at step 1.',
    });
    assert.equal(driftEditorDifference(START, TARGET, DEL4, invalidQueueValidDraft, 'ready'), null);

    const frozenFields = { kindDisabled: true, valueDisabled: true, indexDisabled: true };
    const running = baseEditor({
      ...frozenFields,
      items: [{ text: 'delete(0)', invalid: false, hasRemove: false }],
      skipDisabled: false,
    });
    assert.equal(driftEditorDifference(START, TARGET, DEL0, running, 'running'), null);

    // During scoring, editor stays frozen while Skip is disabled.
    const scoring = baseEditor({ ...frozenFields, items: [{ text: 'delete(0)', invalid: false, hasRemove: false }] });
    assert.equal(driftEditorDifference(START, TARGET, DEL0, scoring, 'scoring'), null);
  });

  it('rejects DOM queue mismatch, unlocked inputs when frozen, enabled Add/Run on invalid queue, or stray help', () => {
    // Independent expected queue catches a client bug removing the wrong op!
    const wrongDomQueue = baseEditor({
      items: [{ text: 'insert(9, 4)', invalid: false, hasRemove: true }],
      clearDisabled: false,
      runDisabled: false,
    });
    assert.ok(driftEditorDifference(START, TARGET, DEL4, wrongDomQueue, 'ready') !== null);

    // Removing disabled={frozen} on select/inputs is caught.
    const unfrozenSelect = baseEditor({
      kindDisabled: false,
      valueDisabled: true,
      indexDisabled: true,
      items: [{ text: 'delete(0)', invalid: false, hasRemove: false }],
      skipDisabled: false,
    });
    assert.ok(driftEditorDifference(START, TARGET, DEL0, unfrozenSelect, 'running') !== null);

    // Enabling Add on invalid queue even with a valid insert draft is caught.
    const badAddOnInvalidQueue = baseEditor({
      valueInput: '7',
      indexInput: '1',
      items: [{ text: 'delete(4)', invalid: true, hasRemove: true }],
      clearDisabled: false,
      addDisabled: false,
      hint: 'Step 1 (delete(4)) is out of range — only indices 0 to 3 exist at step 1.',
    });
    assert.ok(driftEditorDifference(START, TARGET, DEL4, badAddOnInvalidQueue, 'ready') !== null);

    const wrongHint = baseEditor({ kind: 'delete', valueDisabled: null, indexInput: '4', hint: '' });
    assert.ok(driftEditorDifference(START, TARGET, [], wrongHint, 'ready') !== null);

    assert.ok(driftEditorDifference(START, TARGET, [], baseEditor({ hasKeyboardHelp: true }), 'ready') !== null);
  });
});

describe('driftReadoutsDifference', () => {
  const r = (label, value) => ({ label, value: String(value) });
  const cheapSim = simulateDrift(START, TARGET, GOAL, CHEAP); // ops 2, walked 3, cost 5

  it('enforces Cost === Operations + Nodes walked and bounds across phases', () => {
    const zero = deepFreeze([r('Cost', 0), r('Operations', 0), r('Nodes walked', 0)]);
    assert.equal(driftReadoutsDifference(zero, 'before', null), null);

    const mid = deepFreeze([r('Cost', 3), r('Operations', 1), r('Nodes walked', 2)]);
    assert.equal(driftReadoutsDifference(mid, 'running', cheapSim), null);

    const badSum = deepFreeze([r('Cost', 4), r('Operations', 1), r('Nodes walked', 2)]);
    assert.ok(driftReadoutsDifference(badSum, 'running', cheapSim) !== null, 'Cost !== ops + walked must fail');

    const walkedBeforeOp = deepFreeze([r('Cost', 1), r('Operations', 0), r('Nodes walked', 1)]);
    assert.ok(driftReadoutsDifference(walkedBeforeOp, 'running', cheapSim) !== null, 'walked > 0 with 0 ops must fail');

    const done = deepFreeze([r('Cost', 5), r('Operations', 2), r('Nodes walked', 3)]);
    assert.equal(driftReadoutsDifference(done, 'complete', cheapSim), null);
    assert.ok(driftReadoutsDifference(mid, 'complete', cheapSim) !== null, 'incomplete readout at complete must fail');
  });
});

describe('driftDrawingDifference', () => {
  function settledList(values) {
    const nodes = values.map((value, i) => {
      const cx = 100 + i * 90;
      const arrow =
        i < values.length - 1
          ? { kind: 'shown', startX: cx + 26, startY: 150, endX: cx + 90 - 33.5, endY: 150 }
          : { kind: 'hidden' };
      return { cx, cy: 150, label: { kind: 'integer', value }, arrow };
    });
    return deepFreeze({
      kind: 'drawn',
      headLabelCount: 1,
      headArrow: values.length > 0 ? { kind: 'shown', startX: 52, startY: 150, endX: 100 - 33.5, endY: 150 } : { kind: 'hidden' },
      currGroupCount: 1,
      prevGroupCount: 1,
      curr: { kind: 'hidden' },
      prev: { kind: 'hidden' },
      nodes,
      allNodeCxSpan: values.length > 0 ? { min: 100, max: 100 + (values.length - 1) * 90 } : null,
      expectedCount: null,
    });
  }

  it('validates settled start and final lists, defers while fading, and rejects stuck fades or wrong order', () => {
    assert.equal(driftDrawingDifference(settledList(START), 'still', 'before', START), null);
    assert.equal(driftDrawingDifference(settledList(TARGET), 'still', 'complete', TARGET), null);
    assert.ok(driftDrawingDifference(settledList(START), 'still', 'complete', TARGET) !== null);
    assert.equal(driftDrawingDifference(settledList([]), 'fading', 'before', START), null);
    const stuck = driftDrawingDifference(settledList(START), 'stuck', 'before', START);
    assert.match(stuck ?? '', /fade/i, `expected fade failure, got ${show(stuck)}`);
  });
});

describe('driftScoreDifference (lower-wins)', () => {
  const missed = simulateDrift(START, TARGET, GOAL, UNSOLVED).tried;
  const costly = simulateDrift(START, TARGET, GOAL, COSTLY).tried;
  const cheap = simulateDrift(START, TARGET, GOAL, CHEAP).tried;

  it('checks mid-game goal nudge, lower-wins Lowest 5 at game over, and phone strip', () => {
    const midGoal = deepFreeze({
      status: 'ready',
      tries: [cheap],
      liveCost: '5',
      chips: ['5 ⭐', '–', '–'],
      triesLeft: '2',
      scoreLabel: 'Score 5',
      badge: 'Goal reached ⭐',
      miss: null,
      messages: ['Goal reached! Try a shorter sequence to go lower.'],
      sharePresent: false,
      strip: { value: '5', goal: '/ 6', mark: '⭐', comparison: null, left: '2 left' },
      viewportWidth: 390,
    });
    assert.equal(driftScoreDifference(GOAL, midGoal), null);

    const overOk = deepFreeze({
      status: 'over',
      tries: [missed, costly, cheap],
      liveCost: '5',
      chips: ['✗', '14', '5 ⭐'],
      triesLeft: '0',
      scoreLabel: 'Lowest 5',
      badge: 'Goal reached ⭐',
      miss: null,
      messages: ['', 'You reached the goal! Your lowest score was 5.'],
      sharePresent: true,
      strip: null,
      viewportWidth: 1280,
    });
    assert.equal(driftScoreDifference(GOAL, overOk), null);

    const wrongLowest = deepFreeze({ ...overOk, scoreLabel: 'Lowest 1' });
    assert.ok(driftScoreDifference(GOAL, wrongLowest) !== null, 'missed cost 1 must not be counted as Lowest');

    const wrongHighest = deepFreeze({ ...overOk, scoreLabel: 'Highest 14' });
    assert.ok(driftScoreDifference(GOAL, wrongHighest) !== null, 'lower-wins must pick Lowest 5, not Highest 14');
  });
});
