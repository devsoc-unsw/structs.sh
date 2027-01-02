// The resize spec's watch over one SetViewport (requested, then observed at
// the new size), its watch over one click on a popup's trigger, its
// coverage-driven choice of the next resize goal, and the control each goal
// must be able to click.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  goalSubjectKey,
  goalTargetDifference,
  INITIAL_RESIZE_COVERAGE,
  nextResizeGoal,
  spotForGoal,
} from './resizePlan.ts';
import {
  INITIAL_OPERATION_WATCH,
  INITIAL_POPUP_WATCH,
  INITIAL_RESIZE_WATCH,
  operationWatchDifference,
  operationWatchTransition,
  popupTriggerAt,
  popupWatchDifference,
  popupWatchTransition,
  resizeWatchDifference,
  resizeWatchTransition,
  settledMidRun,
  shouldCheckStageFitted,
  watchesAfterAction,
  watchesForPath,
} from './resizeWatch.ts';

const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value));
const deepFreeze = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};
const copy = (value) => JSON.parse(JSON.stringify(value));

// ---------- Fixtures ----------

const rect = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height, width, height });
const vp = (width, height) => ({ width, height });
const DESKTOP = vp(1280, 800);
const PHONE = vp(390, 844);
const LANDSCAPE = vp(844, 390);
const NARROW = vp(320, 568);
const STAGE = rect(0, 56, 1280, 400);

const IDLE = { status: 'idle' };
const expecting = (target, { width, height }, hadShapes = true, prevStage = STAGE, midRun = false) =>
  ({ status: 'expecting', target, width, height, hadShapes, prevStage, midRun });
const requested = (target, { width, height }, hadShapes = true, prevStage = STAGE, midRun = false) =>
  ({ type: 'requested', target, width, height, hadShapes, prevStage, midRun });
const observed = (viewport, layoutDiff = null, visibleShapeCount = 3) =>
  ({ type: 'observed', viewport, layoutDiff, visibleShapeCount });
const RESET = { type: 'reset' };

/** `transition(state, event)` on deep-frozen inputs deep-equals `expected` and leaves the inputs unchanged. */
const expectTransitionOf = (transition) => (state, event, expected, why) => {
  const before = copy([state, event]);
  const frozen = deepFreeze(copy([state, event]));
  const actual = transition(frozen[0], frozen[1]);
  const call = `${transition.name}(${show(state)}, ${show(event)})`;
  assert.deepEqual(actual, expected, `${call} should be ${show(expected)} because ${why}; got ${show(actual)}`);
  assert.deepEqual(frozen, before, `${call} must not change its inputs`);
};
const expectTransition = expectTransitionOf(resizeWatchTransition);

// ---------- ResizeWatch ----------

describe('INITIAL_RESIZE_WATCH', () => {
  it('is idle', () => assert.deepEqual(INITIAL_RESIZE_WATCH, IDLE, `INITIAL_RESIZE_WATCH should be ${show(IDLE)}; got ${show(INITIAL_RESIZE_WATCH)}`));
});

describe('resizeWatchTransition', () => {
  const landscape = expecting('landscape', LANDSCAPE);
  const rows = [
    [IDLE, requested('landscape', LANDSCAPE), landscape, 'a SetViewport starts expecting the new size'],
    [IDLE, requested('phone', PHONE, false, null), expecting('phone', PHONE, false, null), 'an empty stage with no box is remembered as such'],
    [landscape, requested('phone', PHONE), expecting('phone', PHONE), 'a newer SetViewport replaces the earlier one'],
    [IDLE, requested('landscape', LANDSCAPE, true, STAGE, true), expecting('landscape', LANDSCAPE, true, STAGE, true), 'a SetViewport while a run plays is remembered as mid-run'],
    [expecting('landscape', LANDSCAPE, true, STAGE, true), requested('phone', PHONE), expecting('phone', PHONE), 'a newer SetViewport after the run stopped is not mid-run'],
    [expecting('landscape', LANDSCAPE, true, STAGE, true), observed(LANDSCAPE), IDLE, 'a mid-run resize settles like any other'],
    [landscape, observed(LANDSCAPE), IDLE, 'the page reached 844x390 with a valid layout and its shapes'],
    [landscape, observed(DESKTOP), landscape, 'the page is still at the old 1280x800 size'],
    [landscape, observed(vp(844, 391)), landscape, 'one pixel off is not the requested size'],
    [landscape, observed(LANDSCAPE, 'speed trigger clipped'), landscape, 'the layout is still invalid at the new size'],
    [landscape, observed(LANDSCAPE, null, 0), landscape, 'the shapes have not come back after the resize yet'],
    [expecting('narrow', NARROW, false), observed(NARROW, null, 0), IDLE, 'a stage that had no shapes may stay empty'],
    [expecting('narrow', NARROW, false), observed(NARROW, null, 2), IDLE, 'shapes appearing is fine too'],
    [IDLE, observed(PHONE), IDLE, 'an idle watch ignores observations'],
    [IDLE, observed(PHONE, 'brand missing', 0), IDLE, 'an idle watch ignores even broken observations'],
    [landscape, RESET, IDLE, 'reset drops the pending resize'],
    [IDLE, RESET, IDLE, 'reset is a no-op when idle'],
  ];
  for (const [state, event, expected, why] of rows) it(why, () => expectTransition(state, event, expected, why));
});

describe('resizeWatchDifference', () => {
  const check = (watch, viewport, count, why) => {
    const actual = resizeWatchDifference(deepFreeze(copy(watch)), deepFreeze(copy(viewport)), count);
    const call = `resizeWatchDifference(${show(watch)}, ${show(viewport)}, ${count})`;
    return { actual, message: (expected) => `${call} should ${expected} because ${why}; got ${show(actual)}` };
  };
  const expectNull = (watch, viewport, count, why) => {
    const { actual, message } = check(watch, viewport, count, why);
    assert.equal(actual, null, message('be null'));
  };
  const expectDiagnostic = (watch, viewport, count, why, mentions) => {
    const { actual, message } = check(watch, viewport, count, why);
    assert.ok(typeof actual === 'string' && actual.trim().length > 0, message('be a non-empty diagnostic'));
    for (const text of mentions) {
      const found = text instanceof RegExp ? text.test(actual) : actual.includes(text);
      assert.ok(found, message(`mention ${String(text)}`));
    }
  };

  it('is null when idle, whatever the page shows', () => {
    expectNull(IDLE, DESKTOP, 0, 'no resize is pending');
    expectNull(IDLE, vp(1, 1), -1, 'no resize is pending');
  });
  it('is null when the page matches the requested size and kept its shapes', () => {
    expectNull(expecting('landscape', LANDSCAPE), LANDSCAPE, 4, 'the resize landed with shapes');
    expectNull(expecting('phone', PHONE, false), PHONE, 0, 'a stage that had no shapes may stay empty');
    expectNull(expecting('phone', PHONE, false), PHONE, 5, 'shapes appearing is fine');
  });
  it('names the expected and observed sizes when the viewport differs', () => {
    expectDiagnostic(expecting('landscape', LANDSCAPE), DESKTOP, 3, 'the page is still 1280x800', ['844', '390', '1280', '800']);
    expectDiagnostic(expecting('phone', PHONE), vp(390, 700), 3, 'only the height is off', ['844', '700']);
    expectDiagnostic(expecting('narrow', NARROW), vp(321, 568), 3, 'only the width is off', ['320', '321']);
  });
  it('reports shapes that disappeared after the resize', () => {
    expectDiagnostic(expecting('landscape', LANDSCAPE), LANDSCAPE, 0, 'the stage had shapes and now has none', [/shape/i]);
    expectDiagnostic(expecting('phone', PHONE), PHONE, -1, 'a negative count is no shapes either', [/shape/i]);
  });
});

describe('shouldCheckStageFitted', () => {
  for (const [playback, idle, expectingResize] of [
    ['idle', true, true], ['complete', true, true], ['playing', false, false], ['paused', false, true],
  ]) {
    for (const [status, expected] of [['idle', idle], ['expecting', expectingResize]]) {
      it(`requires fitting = ${expected} when playback is ${playback} and the resize is ${status}`, () => {
        assert.equal(shouldCheckStageFitted(playback, status), expected,
          `Stage fit for playback ${playback} and resize ${status} should be ${expected}`);
      });
    }
  }
});

describe('OperationWatch for Run before a mid-run resize', () => {
  const submitted = { type: 'submitted' };
  const awaiting = { status: 'awaitingPlayback' };
  const seen = (playbackStatus, testedMidRunResize = false) => ({ type: 'observed', playbackStatus, testedMidRunResize });
  const transition = expectTransitionOf(operationWatchTransition);
  for (const [state, event, expected, why] of [
    [INITIAL_OPERATION_WATCH, submitted, awaiting, 'Run starts a wait for playback'],
    [IDLE, seen('playing'), IDLE, 'playback without a guided click starts no wait'],
    [awaiting, seen('playing'), IDLE, 'playing permits the next resize'],
    [awaiting, seen('idle', true), IDLE, 'exploration needs no guided operation after coverage'],
    [awaiting, RESET, IDLE, 'a reset cancels the outstanding operation'],
  ]) it(why, () => transition(state, event, expected, why));

  it('keeps the original wait on a second click', () => {
    const pending = deepFreeze(operationWatchTransition(IDLE, submitted));
    assert.equal(operationWatchTransition(pending, submitted), pending, 'repeated Run must not restart the playback deadline');
  });
  for (const playback of ['idle', 'complete', 'paused', 'unknown']) {
    it(`keeps waiting and reports a Run that leaves playback ${playback}`, () => {
      transition(awaiting, seen(playback), awaiting, `${playback} is no evidence of playback`);
      assert.match(operationWatchDifference(awaiting, playback) ?? '', /Run/i, `Run left playback ${playback}, so report the stall`);
    });
  }
  it('has no pending error before Run or once playback starts', () => {
    assert.equal(operationWatchDifference(INITIAL_OPERATION_WATCH, 'idle'), null, 'no Run has been requested');
    assert.equal(operationWatchDifference(awaiting, 'playing'), null, 'Run started playback');
  });
});

describe('resize watches across clicks and topic changes', () => {
  const linked = '/visualiser/linked-lists';
  const tree = '/visualiser/binary-search-trees';
  const previous = deepFreeze({
    pathname: linked, visibleShapeCount: 3, stageBox: STAGE, playbackStatus: 'idle',
    popupKind: 'closed', triggers: { speed: null, menu: null, dialog: null },
    guidedRunBox: rect(150, 680, 84, 32),
  });
  it('keeps the first guided Run deadline when a second click arrives before playback', () => {
    const initial = deepFreeze({
      watch: IDLE, popupWatch: IDLE, operationWatch: IDLE, epoch: 7, popupOpenSeq: 5, operationSeq: 2,
    });
    const click = { x: 192, y: 696 };
    const first = deepFreeze(watchesAfterAction(initial, previous, linked, null, click));
    assert.equal(first.operationWatch.status, 'awaitingPlayback', 'clicking Run must start the playback wait');
    assert.equal(first.operationSeq, 3, 'the first Run click must start a new deadline');
    const second = watchesAfterAction(first, previous, linked, null, click);
    assert.deepEqual(second, first, 'a repeated Run click must preserve the watch and its original operationSeq');
  });

  const pending = deepFreeze({
    watch: expecting('landscape', LANDSCAPE, true, STAGE, true),
    popupWatch: { status: 'expectOpen', expected: 'speed' },
    operationWatch: { status: 'awaitingPlayback' },
    epoch: 7, popupOpenSeq: 5, operationSeq: 2,
  });
  it('discards a stale mid-run resize before observing a clean layout on another topic', () => {
    const playing = deepFreeze({ ...previous, playbackStatus: 'playing', guidedRunBox: null });
    const next = watchesAfterAction(pending, playing, tree, LANDSCAPE, null);
    assert.deepEqual(next, {
      watch: IDLE, popupWatch: IDLE, operationWatch: IDLE, epoch: 8, popupOpenSeq: 6, operationSeq: 3,
    }, 'leaving linked lists must cancel all three waits and invalidate their subjects');
    const after = resizeWatchTransition(next.watch, observed(LANDSCAPE));
    assert.equal(settledMidRun(next.watch, after), false, 'a clean tree layout cannot complete the list resize');
  });
  it('keeps same-topic waits and credits only a successfully observed mid-run resize', () => {
    const next = watchesForPath(pending, linked, linked);
    assert.deepEqual(next, pending, 'another observation on the same topic must not restart deadlines');
    const stillPending = resizeWatchTransition(next.watch, observed(PHONE));
    assert.equal(settledMidRun(next.watch, stillPending), false, 'the previous viewport cannot earn credit');
    const after = resizeWatchTransition(stillPending, observed(LANDSCAPE));
    assert.equal(settledMidRun(stillPending, after), true, 'a clean landscape linked list completes the requested rotation');
    assert.equal(settledMidRun(expecting('landscape', LANDSCAPE), IDLE), false, 'a resize requested at rest is never mid-run');
  });
});

// ---------- nextResizeGoal ----------

const ALL_VPS = ['phone', 'landscape', 'desktop', 'narrow'];
const ALL_TOPICS = ['linked-lists', 'binary-search-trees', 'sorting-algorithms', 'hash-tables'];
const DONE = {
  visitedViewports: ALL_VPS,
  testedSpeedMenuViewports: ALL_VPS,
  deferredSpeedMenuViewports: [],
  testedMoreMenuOnPhone: true,
  testedShortcutsOnLandscape: true,
  testedMidRunResize: true,
  testedTopics: ALL_TOPICS,
};
const coverage = (overrides) => ({ ...DONE, ...overrides });
const context = (overrides) => ({
  currentTopic: 'linked-lists',
  viewport: PHONE,
  popupOpen: false,
  playbackStatus: 'idle',
  hasVisibleShapes: true,
  ...overrides,
});

/** `nextResizeGoal` on deep-frozen coverage and context deep-equals `expected`. */
const expectGoal = (cov, ctx, expected, why) => {
  const actual = nextResizeGoal(deepFreeze(copy(cov)), deepFreeze(copy(ctx)));
  assert.deepEqual(
    actual,
    expected,
    `nextResizeGoal(${show(cov)}, ${show(ctx)}) should be ${show(expected)} because ${why}; got ${show(actual)}`,
  );
};
const goalTable = (rows) => {
  for (const [cov, ctx, expected, why] of rows) it(why, () => expectGoal(cov, ctx, expected, why));
};

describe('INITIAL_RESIZE_COVERAGE', () => {
  it('has nothing covered', () => {
    const expected = { visitedViewports: [], testedSpeedMenuViewports: [], deferredSpeedMenuViewports: [], testedMoreMenuOnPhone: false, testedShortcutsOnLandscape: false, testedMidRunResize: false, testedTopics: [] };
    assert.deepEqual(INITIAL_RESIZE_COVERAGE, expected, `INITIAL_RESIZE_COVERAGE should be ${show(expected)}; got ${show(INITIAL_RESIZE_COVERAGE)}`);
  });
});

describe('nextResizeGoal priority 1: close an open popup', () => {
  goalTable([
    [INITIAL_RESIZE_COVERAGE, context({ popupOpen: true }), { kind: 'closePopup' }, 'an open popup is closed before anything else'],
    [DONE, context({ popupOpen: true }), { kind: 'closePopup' }, 'a popup is closed even with full coverage'],
    [INITIAL_RESIZE_COVERAGE, context({ popupOpen: true, playbackStatus: 'playing' }), { kind: 'closePopup' }, 'closing beats a mid-run resize'],
  ]);
});

describe('nextResizeGoal priority 2: open the speed menu at a named viewport', () => {
  goalTable([
    [INITIAL_RESIZE_COVERAGE, context(), { kind: 'openSpeedMenu', viewport: 'phone' }, 'the phone speed menu is untested'],
    [coverage({ testedSpeedMenuViewports: ['phone', 'desktop', 'narrow'] }), context({ viewport: LANDSCAPE }), { kind: 'openSpeedMenu', viewport: 'landscape' }, 'the landscape speed menu is untested'],
    [coverage({ testedSpeedMenuViewports: [], testedMidRunResize: false }), context({ viewport: LANDSCAPE, playbackStatus: 'playing' }), { kind: 'openSpeedMenu', viewport: 'landscape' }, 'the speed menu beats a mid-run resize'],
    [coverage({ testedSpeedMenuViewports: ['phone'] }), context({ viewport: NARROW }), { kind: 'openSpeedMenu', viewport: 'narrow' }, 'the narrow speed menu is untested'],
    [coverage({ testedSpeedMenuViewports: ['phone', 'landscape', 'desktop'], deferredSpeedMenuViewports: ['narrow'], testedTopics: ['linked-lists'] }), context({ viewport: NARROW }), { kind: 'switchTopic', topic: 'binary-search-trees' }, 'a deferred B72 narrow speed menu moves on to remaining goals instead of looping'],
    [coverage({ testedSpeedMenuViewports: ['phone', 'landscape', 'desktop'], deferredSpeedMenuViewports: ['narrow'] }), context({ viewport: PHONE }), null, 'a deferred B72 narrow speed menu does not force resizing back to narrow'],
    [coverage({ testedSpeedMenuViewports: [] }), context({ viewport: vp(1024, 768) }), { kind: 'resize', target: 'phone' }, 'an unnamed viewport has no speed menu goal, so it resizes to the untested phone'],
  ]);
});

describe('nextResizeGoal priority 3: open More on the phone', () => {
  goalTable([
    [coverage({ testedMoreMenuOnPhone: false }), context(), { kind: 'openMoreMenu' }, 'the phone More menu is untested'],
    [coverage({ testedMoreMenuOnPhone: false, testedMidRunResize: false }), context({ playbackStatus: 'playing' }), { kind: 'openMoreMenu' }, 'More beats a mid-run resize'],
    [coverage({ testedMoreMenuOnPhone: false }), context({ viewport: LANDSCAPE }), { kind: 'resize', target: 'phone' }, 'More is only tested on the phone, so landscape goes back to it'],
    [coverage({ testedMoreMenuOnPhone: false }), context({ viewport: NARROW }), { kind: 'resize', target: 'phone' }, 'narrow does not count as the phone'],
  ]);
});

describe('nextResizeGoal priority 3b: open Shortcuts on the landscape phone', () => {
  goalTable([
    [coverage({ testedShortcutsOnLandscape: false }), context({ viewport: LANDSCAPE }), { kind: 'openShortcuts' }, 'the landscape Shortcuts dialog is untested'],
    [coverage({ testedShortcutsOnLandscape: false, testedMidRunResize: false }), context({ viewport: LANDSCAPE, playbackStatus: 'playing' }), { kind: 'openShortcuts' }, 'Shortcuts beats a mid-run resize'],
    [coverage({ testedShortcutsOnLandscape: false, testedSpeedMenuViewports: ['phone'] }), context({ viewport: LANDSCAPE }), { kind: 'openSpeedMenu', viewport: 'landscape' }, 'the Speed menu comes first'],
    [coverage({ testedShortcutsOnLandscape: false }), context(), { kind: 'resize', target: 'landscape' }, 'from the phone, landscape is revisited for its Shortcuts dialog'],
    [coverage({ testedShortcutsOnLandscape: false }), context({ viewport: DESKTOP }), { kind: 'resize', target: 'landscape' }, 'from desktop, too'],
  ]);
});

describe('nextResizeGoal priority 4: resize mid-run', () => {
  const cov = coverage({ testedMidRunResize: false });
  goalTable([
    [cov, context({ playbackStatus: 'playing' }), { kind: 'resize', target: 'landscape' }, 'playing on the phone rotates to landscape'],
    [cov, context({ playbackStatus: 'paused' }), { kind: 'runOperation' }, 'a paused run is not playing, so the phone starts a new run'],
    [cov, context({ viewport: LANDSCAPE, playbackStatus: 'playing' }), { kind: 'resize', target: 'phone' }, 'playing on landscape rotates to the phone'],
    [cov, context({ viewport: LANDSCAPE, playbackStatus: 'paused' }), { kind: 'runOperation' }, 'paused on landscape starts a new run too'],
    [cov, context({ viewport: DESKTOP, playbackStatus: 'playing' }), { kind: 'resize', target: 'landscape' }, 'playing on desktop resizes to landscape'],
    [cov, context({ viewport: vp(1024, 768), playbackStatus: 'playing' }), { kind: 'resize', target: 'landscape' }, 'playing on an unnamed viewport resizes to landscape'],
    [cov, context({ viewport: DESKTOP, playbackStatus: 'paused' }), null, 'paused on desktop is no mid-run resize; the rest is covered'],
    [cov, context({ playbackStatus: 'idle' }), { kind: 'runOperation' }, 'idle on the phone starts a run first'],
    [cov, context({ playbackStatus: 'complete' }), { kind: 'runOperation' }, 'a finished run on the phone needs a new run'],
    [cov, context({ viewport: LANDSCAPE, playbackStatus: 'unknown' }), { kind: 'runOperation' }, 'unknown playback on landscape starts a run'],
    [cov, context({ viewport: DESKTOP, playbackStatus: 'idle' }), null, 'runs are only started on phone or landscape; the rest is covered'],
    [cov, context({ viewport: NARROW, playbackStatus: 'complete' }), null, 'narrow does not start a run; the rest is covered'],
    [coverage({ testedMidRunResize: false, visitedViewports: [] }), context({ viewport: DESKTOP }), { kind: 'resize', target: 'phone' }, 'on desktop with nothing playing, viewport coverage comes next'],
  ]);
});

describe('nextResizeGoal priority 5: visit every viewport and its speed menu', () => {
  goalTable([
    [coverage({ visitedViewports: [] }), context({ viewport: DESKTOP }), { kind: 'resize', target: 'phone' }, 'phone comes first in the viewport order'],
    [coverage({ visitedViewports: ['phone'] }), context(), { kind: 'resize', target: 'landscape' }, 'landscape is next after the phone'],
    [coverage({ visitedViewports: ['phone', 'landscape'] }), context(), { kind: 'resize', target: 'desktop' }, 'desktop follows landscape'],
    [coverage({ visitedViewports: ['phone', 'landscape', 'desktop'] }), context(), { kind: 'resize', target: 'narrow' }, 'narrow is last'],
    [coverage({ testedSpeedMenuViewports: ['phone', 'landscape', 'narrow'] }), context(), { kind: 'resize', target: 'desktop' }, 'a visited viewport with an untested speed menu is revisited'],
    [coverage({ visitedViewports: ['landscape', 'desktop', 'narrow'] }), context(), null, 'the only unvisited viewport is the current one; topics are covered'],
    [coverage({ visitedViewports: ['phone', 'landscape', 'desktop'] }), context({ viewport: NARROW }), null, 'narrow is current, so it is not a resize target'],
    [coverage({ visitedViewports: ['phone'] }), context({ viewport: vp(1024, 768) }), { kind: 'resize', target: 'landscape' }, 'from an unnamed viewport the first uncovered one is the target'],
  ]);
});

describe('nextResizeGoal priority 6: switch to an untested topic', () => {
  goalTable([
    [coverage({ testedTopics: [] }), context(), { kind: 'switchTopic', topic: 'binary-search-trees' }, 'the current topic is skipped'],
    [coverage({ testedTopics: [] }), context({ currentTopic: null }), { kind: 'switchTopic', topic: 'linked-lists' }, 'with no topic open, linked lists comes first'],
    [coverage({ testedTopics: ['linked-lists', 'binary-search-trees'] }), context(), { kind: 'switchTopic', topic: 'sorting-algorithms' }, 'sorting follows trees'],
    [coverage({ testedTopics: ['linked-lists', 'binary-search-trees', 'sorting-algorithms'] }), context(), { kind: 'switchTopic', topic: 'hash-tables' }, 'hash tables is last'],
    [coverage({ testedTopics: ['linked-lists', 'binary-search-trees', 'sorting-algorithms'] }), context({ currentTopic: 'hash-tables' }), null, 'the only untested topic is the one already open'],
    [coverage({ testedTopics: [], visitedViewports: ['phone'] }), context(), { kind: 'resize', target: 'landscape' }, 'viewports come before topics'],
  ]);
});

describe('nextResizeGoal priority 7: done', () => {
  goalTable([
    [DONE, context(), null, 'everything is covered on the phone'],
    [DONE, context({ viewport: DESKTOP, playbackStatus: 'playing', currentTopic: 'hash-tables' }), null, 'everything is covered on desktop mid-run'],
    [DONE, context({ hasVisibleShapes: false }), null, 'an empty stage does not add goals'],
  ]);
});

// ---------- PopupWatch ----------

const EXPECT_SPEED = { status: 'expectOpen', expected: 'speed' };
const triggered = (expected) => ({ type: 'triggered', expected });
const seen = (popupKind) => ({ type: 'observed', popupKind });

describe('INITIAL_POPUP_WATCH', () => {
  it('is idle', () => assert.deepEqual(INITIAL_POPUP_WATCH, IDLE, `INITIAL_POPUP_WATCH should be ${show(IDLE)}; got ${show(INITIAL_POPUP_WATCH)}`));
});

describe('popupWatchTransition', () => {
  const expectPopupTransition = expectTransitionOf(popupWatchTransition);
  const rows = [
    [IDLE, triggered('speed'), EXPECT_SPEED, 'a click on the Speed trigger expects the Speed menu'],
    [IDLE, triggered('dialog'), { status: 'expectOpen', expected: 'dialog' }, 'a click on Keyboard shortcuts expects the dialog'],
    [EXPECT_SPEED, triggered('menu'), { status: 'expectOpen', expected: 'menu' }, 'a newer trigger click replaces the earlier one'],
    [EXPECT_SPEED, seen('speed'), IDLE, 'the Speed menu opened'],
    [EXPECT_SPEED, seen('closed'), EXPECT_SPEED, 'nothing opened yet'],
    [EXPECT_SPEED, seen('menu'), EXPECT_SPEED, 'the More menu is not the Speed menu'],
    [{ status: 'expectOpen', expected: 'menu' }, seen('menu'), IDLE, 'the More menu opened'],
    [IDLE, seen('dialog'), IDLE, 'an idle watch ignores what is open'],
    [EXPECT_SPEED, RESET, IDLE, 'a resize or navigation drops the expectation'],
    [IDLE, RESET, IDLE, 'reset is a no-op when idle'],
  ];
  for (const [state, event, expected, why] of rows) it(why, () => expectPopupTransition(state, event, expected, why));
});

describe('popupWatchDifference', () => {
  const check = (watch, popupKind, valid, why, mentions = []) => () => {
    const actual = popupWatchDifference(deepFreeze(copy(watch)), popupKind);
    const call = `popupWatchDifference(${show(watch)}, ${show(popupKind)})`;
    if (valid) return assert.equal(actual, null, `${call} should be null because ${why}; got ${show(actual)}`);
    assert.ok(typeof actual === 'string' && actual.length > 0, `${call} should be a diagnostic because ${why}; got ${show(actual)}`);
    for (const text of mentions) assert.ok(actual.includes(text), `${call} should mention "${text}"; got ${show(actual)}`);
  };
  it('is null when idle', check(IDLE, 'closed', true, 'no trigger was clicked'));
  it('is null once the expected popup is open', check(EXPECT_SPEED, 'speed', true, 'the Speed menu opened'));
  it('names the trigger when nothing opened', check(EXPECT_SPEED, 'closed', false, 'the Speed trigger was clicked', ['Speed trigger', 'nothing']));
  it('names what opened instead', check({ status: 'expectOpen', expected: 'dialog' }, 'menu', false, 'a menu is not the dialog', ['Keyboard shortcuts', 'menu']));
});

describe('popupTriggerAt', () => {
  const triggers = { speed: rect(300, 500, 72, 34), menu: rect(320, 8, 60, 32), dialog: null };
  const rows = [
    [{ x: 336, y: 517 }, 'speed', 'the centre of the Speed trigger'],
    [{ x: 300, y: 500 }, 'speed', 'its top-left corner still counts'],
    [{ x: 350, y: 24 }, 'menu', 'the More button'],
    [{ x: 100, y: 517 }, null, 'left of every trigger'],
    [{ x: 336, y: 535 }, null, 'a pixel below the Speed trigger'],
    [null, null, 'the last action was no click'],
  ];
  for (const [point, expected, why] of rows) {
    it(`${show(expected)}: ${why}`, () => {
      const actual = popupTriggerAt(point, triggers);
      assert.equal(actual, expected, `popupTriggerAt(${show(point)}, ${show(triggers)}) should be ${show(expected)} because ${why}; got ${show(actual)}`);
    });
  }
});

// ---------- spotForGoal / goalTargetDifference ----------

describe('goalTargetDifference: a mandatory click goal needs a clickable control', () => {
  const target = { fingerprint: {}, point: { x: 10, y: 10 } };
  const on = { target, docY: 600 };
  const below = { target: null, docY: 1400 };
  const missing = { target: null, docY: null };
  const spots = (overrides = {}) => ({ speedTrigger: on, moreButton: on, shortcutsButton: on, submitButton: on, ...overrides });
  const rows = [
    [{ kind: 'openSpeedMenu', viewport: 'phone' }, spots(), true, 'the Speed trigger is on screen'],
    [{ kind: 'openSpeedMenu', viewport: 'phone' }, spots({ speedTrigger: below }), false, 'the Speed trigger is below the fold or covered', ['Speed trigger', '1400']],
    [{ kind: 'openMoreMenu' }, spots({ moreButton: missing }), false, 'the More button is missing', ['More button', 'missing']],
    [{ kind: 'openShortcuts' }, spots({ shortcutsButton: below }), false, 'the Shortcuts button cannot be clicked', ['Keyboard shortcuts']],
    [{ kind: 'runOperation' }, spots({ submitButton: missing }), false, 'the submit button is missing', ['submit']],
    [{ kind: 'runOperation' }, spots({ speedTrigger: missing }), true, 'runOperation only needs the submit button'],
    [{ kind: 'closePopup' }, spots({ speedTrigger: missing, submitButton: missing }), true, 'closing a popup clicks none of these'],
    [{ kind: 'resize', target: 'desktop' }, spots({ speedTrigger: missing }), true, 'a resize clicks nothing'],
    [{ kind: 'switchTopic', topic: 'hash-tables' }, spots({ submitButton: missing }), true, 'a topic switch clicks nothing'],
    [null, spots({ speedTrigger: missing }), true, 'no goal needs nothing'],
  ];
  for (const [goal, all, valid, why, mentions = []] of rows) {
    it(`${valid ? 'null' : 'diagnostic'}: ${why}`, () => {
      const spot = spotForGoal(goal, all);
      const actual = goalTargetDifference(goal, spot);
      const call = `goalTargetDifference(${show(goal)}, ${show(spot)})`;
      if (valid) return assert.equal(actual, null, `${call} should be null because ${why}; got ${show(actual)}`);
      assert.ok(typeof actual === 'string' && actual.length > 0, `${call} should be a diagnostic because ${why}; got ${show(actual)}`);
      for (const text of mentions) assert.ok(actual.includes(text), `${call} should mention "${text}"; got ${show(actual)}`);
    });
  }
  it('ties a stall to its goal, so a new goal restarts the wait', () => {
    const keys = [null, { kind: 'openMoreMenu' }, { kind: 'openSpeedMenu', viewport: 'phone' }, { kind: 'openSpeedMenu', viewport: 'narrow' }].map(goalSubjectKey);
    assert.equal(new Set(keys).size, keys.length, `goalSubjectKey should differ for different goals; got ${show(keys)}`);
    assert.equal(goalSubjectKey({ kind: 'openMoreMenu' }), goalSubjectKey({ kind: 'openMoreMenu' }), 'goalSubjectKey should be the same for the same goal');
  });
});
