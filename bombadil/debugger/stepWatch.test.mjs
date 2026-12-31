import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { endLineOf, mergeRuns, NO_SESSION } from './stepWatch.ts';
import {
  BLANK, BROKEN, broken, busy, COUNTER, COUNTER_LINES, deepFreeze, ended, expectObserve, fetching, fetchingThenPlay,
  finished, HELLO, HELLO_LINES, ready, SAME, session, show, stopped, SUM, SUM_LINES, view, waiting,
} from './stepWatchTestKit.mjs';

// Pages are built by view() and its variants, which show no spinner (buffering: false).
const L3 = COUNTER_LINES.slice(0, 3);
const L4 = COUNTER_LINES.slice(0, 4);

const ACTIONS = ['forward', 'back', 'other'];
const SOME_STATES = [
  [NO_SESSION, 'noSession'],
  [ready(COUNTER, L3, 1), 'ready'],
  [fetching(COUNTER, L3, 2), 'fetching'],
  [finished(HELLO, HELLO_LINES, 1), 'finished'],
  [broken(1), 'broken'],
];

describe('NO_SESSION', () => {
  it('is the noSession state', () => {
    assert.deepEqual(NO_SESSION, { status: 'noSession' }, `NO_SESSION should be {"status":"noSession"}; got ${show(NO_SESSION)}`);
  });
});

describe('observe with a null session', () => {
  it('leaves every status for noSession, whatever the page shows', () => {
    for (const [state, name] of SOME_STATES.slice(1)) {
      for (const action of ACTIONS) expectObserve(state, action, view(L3, 2), { status: 'noSession' }, `no compile has started (from ${name})`, null);
    }
  });
  it('keeps noSession as the same object, even with an old timeline still shown', () => {
    for (const page of [BLANK, view(L3, 2), ended(HELLO_LINES)]) expectObserve(NO_SESSION, 'other', page, SAME, 'a compile in progress may still show the previous timeline', null);
  });
});

describe('observe a new session', () => {
  it('starts ready with no steps from every status, ignoring the action', () => {
    for (const [state, name] of SOME_STATES) {
      for (const action of ACTIONS) {
        expectObserve(state, action, BLANK, ready(HELLO, [], -1, 2), `requestId 2 is another session than ${name}'s; the action belongs to the old page`, session(2, HELLO));
      }
    }
  });
  it('accepts forward still disabled while a step of the old session loads', () => {
    expectObserve(fetching(COUNTER, L3, 2), 'forward', { ...BLANK, forwardDisabled: true }, ready(COUNTER, [], -1, 2), 'Compile clicked while a step was being fetched', session(2, COUNTER));
  });
  it('treats any other requestId as a new session, an older one too', () => {
    expectObserve(ready(COUNTER, L3, 2, 5), 'other', BLANK, ready(HELLO, [], -1, 3), 'the contract says "another requestId than the state\'s"', session(3, HELLO));
  });
  it('breaks on leftovers of the old session or wrong buttons', () => {
    for (const [page, why] of [
      [view(L3, 2), 'the whole old timeline is still shown'],
      [{ ...BLANK, max: 2 }, 'max 2 left over, expected -1'],
      [{ ...BLANK, index: 0 }, 'index 0 left over, expected -1'],
      [{ ...BLANK, line: 4 }, 'line 4 highlighted, expected none'],
      [{ ...BLANK, backDisabled: false }, 'back enabled with no steps'],
      [{ ...BLANK, active: false }, 'a started session has Play enabled'],
    ]) expectObserve(ready(COUNTER, L3, 2), 'other', page, BROKEN, why, session(2, HELLO));
  });
});

describe('observe a broken session', () => {
  it('stays the same object for its own requestId, whatever is shown', () => {
    for (const action of ACTIONS) {
      for (const page of [BLANK, view(L3, 1), ended(HELLO_LINES)]) expectObserve(broken(1), action, page, SAME, 'once broken, a session stays broken', session(1, COUNTER));
    }
  });
});

describe('observe from ready', () => {
  it('forward below the latest step moves the index only', () => {
    expectObserve(ready(COUNTER, L3, 1), 'forward', view(L3, 2), ready(COUNTER, L3, 2), 'index 1 + 1, max stays 2');
    expectObserve(ready(COUNTER, L3, 0), 'forward', view(L3, 1), ready(COUNTER, L3, 1), 'index 0 + 1, max stays 2');
  });
  it('forward at the latest step: a new step, fetching, finished or waiting for input (2b.3 rule 1)', () => {
    for (const [state, page, expected, why] of [
      [ready(COUNTER, L3, 2), view(L4, 3), ready(COUNTER, L4, 3), 'a new step on line 3: max and index 3'],
      [ready(COUNTER, [], -1), view([2], 0), ready(COUNTER, [2], 0), 'the first step on line 2'],
      [ready(COUNTER, L3, 2), busy(L3), fetching(COUNTER, L3, 2), 'nothing yet, forward disabled'],
      [ready(COUNTER, [], -1), busy([]), fetching(COUNTER, [], -1), 'the first step is being fetched'],
      [ready(HELLO, [4], 0), busy([4]), fetching(HELLO, [4], 0), 'the second step is being fetched'],
      [ready(SUM, SUM_LINES, 1), busy(SUM_LINES), fetching(SUM, SUM_LINES, 1), 'sum_input.c asks again at the input'],
      [ready(HELLO, HELLO_LINES, 1), ended(HELLO_LINES), finished(HELLO, HELLO_LINES, 1), 'hello.c has only 2 steps'],
      [ready(SUM, SUM_LINES, 1), view(SUM_LINES, 1), waiting(SUM, SUM_LINES, 1), 'sum_input.c waits for input, forward enabled again: the session has mayWait true, so the status becomes waiting'],
    ]) expectObserve(state, 'forward', page, expected, why);
  });
  it('back moves the index down only above 0', () => {
    expectObserve(ready(COUNTER, L3, 2), 'back', view(L3, 1), ready(COUNTER, L3, 1), 'index 2 - 1');
    expectObserve(ready(COUNTER, L3, 1), 'back', view(L3, 0), ready(COUNTER, L3, 0), 'index 1 - 1');
    expectObserve(ready(COUNTER, L3, 0), 'back', view(L3, 0), SAME, 'back at index 0 changes nothing');
    expectObserve(ready(COUNTER, [], -1), 'back', BLANK, SAME, 'back with no steps changes nothing');
  });
  it('other changes nothing', () => {
    for (const [state, page] of [
      [ready(COUNTER, L3, 1), view(L3, 1)],
      [ready(COUNTER, L3, 2), view(L3, 2)],
      [ready(COUNTER, [], -1), BLANK],
      [ready(COUNTER, [], -1), { ...BLANK, forwardDisabled: true }],
    ]) expectObserve(state, 'other', page, SAME, `the page still shows index ${page.index} of max ${page.max}`);
  });
});

describe('observe from fetching', () => {
  it('has the same four outcomes whatever the action', () => {
    for (const action of ACTIONS) {
      for (const [state, page, expected, why] of [
        [fetching(COUNTER, L3, 2), busy(L3), SAME, 'still nothing, both buttons disabled'],
        [fetching(COUNTER, L3, 2), view(L4, 3), ready(COUNTER, L4, 3), 'the new step arrived'],
        [fetching(COUNTER, [], -1), busy([]), SAME, 'the first step is still loading'],
        [fetching(COUNTER, [], -1), view([2], 0), ready(COUNTER, [2], 0), 'the first step arrived'],
        [fetching(COUNTER, L3, 2), ended(L3), finished(COUNTER, L3, 2), 'the program ended'],
        [fetching(HELLO, [], -1), ended([]), finished(HELLO, [], -1), 'the program could not be run'],
        [fetching(SUM, SUM_LINES, 1), view(SUM_LINES, 1), waiting(SUM, SUM_LINES, 1), 'sum_input.c waits for input (mayWait true): waiting'],
        [fetching(COUNTER, L3, 2), view(L3, 2), BROKEN, 'the step did nothing and counter.c reads no input'],
        [fetching(COUNTER, L3, 2), view(L3, 1), BROKEN, 'the index went down while fetching'],
      ]) expectObserve(state, action, page, expected, `${why} (action ${action})`);
    }
  });
});

describe('observe from finished', () => {
  it('moves back and forward but never fetches', () => {
    for (const [state, action, page, expected, why] of [
      [finished(HELLO, HELLO_LINES, 1), 'forward', ended(HELLO_LINES), SAME, 'forward at the latest step of a finished session'],
      [finished(HELLO, HELLO_LINES, 1), 'back', ended(HELLO_LINES, 0), finished(HELLO, HELLO_LINES, 0), 'index 1 - 1'],
      [finished(HELLO, HELLO_LINES, 1), 'other', ended(HELLO_LINES), SAME, 'nothing happened'],
      [finished(HELLO, HELLO_LINES, 0), 'forward', ended(HELLO_LINES, 1), finished(HELLO, HELLO_LINES, 1), 'forward works again after stepping back'],
      [finished(HELLO, HELLO_LINES, 0), 'back', ended(HELLO_LINES, 0), SAME, 'back at index 0'],
      [finished(HELLO, HELLO_LINES, 0), 'other', ended(HELLO_LINES, 0), SAME, 'nothing happened'],
      [finished(COUNTER, COUNTER_LINES, 8), 'back', ended(COUNTER_LINES, 7), finished(COUNTER, COUNTER_LINES, 7), 'index 8 - 1'],
      [finished(HELLO, [], -1), 'forward', ended([]), SAME, 'a session that ended with no steps'],
    ]) expectObserve(state, action, page, expected, why);
  });
});

describe('observe while the buttons catch up', () => {
  it('accepts both buttons disabled for a moment after a step or the end arrives', () => {
    const off = { backDisabled: true, forwardDisabled: true };
    for (const [state, page, expected, why] of [
      [fetching(COUNTER, L3, 2), { ...view(L4, 3), ...off }, ready(COUNTER, L4, 3), 'the step shows before the buttons are enabled again'],
      [ready(COUNTER, L4, 3), { ...view(L4, 3), ...off }, SAME, 'still catching up'],
      [ready(COUNTER, L4, 3), view(L4, 3), SAME, 'caught up'],
      [fetching(HELLO, HELLO_LINES, 1), { ...ended(HELLO_LINES), ...off }, finished(HELLO, HELLO_LINES, 1), 'the end shows before back is enabled again'],
      [finished(HELLO, HELLO_LINES, 1), ended(HELLO_LINES), SAME, 'caught up after the end'],
      [finished(HELLO, HELLO_LINES, 0), { ...ended(HELLO_LINES, 0), ...off }, SAME, 'the end came while the slider was at step 0 (B10)'],
    ]) expectObserve(state, 'other', page, expected, `${why} (stepControlsRecover limits how long)`);
  });
});

describe('observe while the page moves to a step that has arrived', () => {
  const off = { backDisabled: true, forwardDisabled: true };
  // The page adds the step, then moves to it. With no steps before it, step 0 shows at once (B11).
  const added = (extra = {}) => ({ ...view(L4, 2), ...off, ...extra });
  const firstAdded = (extra = {}) => ({ ...view([2], 0), line: null, ...off, ...extra });
  it('is still fetching, whatever variables show', () => {
    for (const [state, action, page, expected, why] of [
      [ready(COUNTER, L3, 2), 'forward', added(), fetching(COUNTER, L3, 2), 'the last step went up, the index not yet'],
      [fetching(COUNTER, L3, 2), 'other', added(), SAME, 'the same while fetching'],
      [fetching(COUNTER, [2, 3, { line: 4, variables: ['int i'] }], 2), 'other', added({ variables: ['int j'] }), SAME, 'the variables shown are not compared in this moment'],
      [fetching(COUNTER, L3, 2), 'other', added({ variables: ['int j'] }), SAME, 'step 2\'s list is not known, and what shows in this moment is not remembered as its own'],
    ]) expectObserve(state, action, page, expected, why);
  });
  it('then takes the step', () => {
    expectObserve(fetching(COUNTER, L3, 2), 'other', view(L4, 3), ready(COUNTER, L4, 3), 'the page has moved to it');
    expectObserve(fetching(COUNTER, [], -1), 'other', view([2], 0), ready(COUNTER, [2], 0), 'the first step has its line');
    expectObserve(ready(COUNTER, [], -1), 'forward', { ...view([2], 0), ...off }, ready(COUNTER, [2], 0), 'step 0 shown on its line at once (B11), the buttons still catching up');
    expectObserve(fetching(COUNTER, [], -1), 'other', { ...view([2], 0), ...off }, ready(COUNTER, [2], 0), 'step 0 shown on its line at once (B11), the buttons still catching up');
  });
  it('breaks when the page has not moved and is no longer fetching, or shows something else', () => {
    for (const [state, page, why] of [
      [fetching(COUNTER, L3, 2), added({ backDisabled: false, forwardDisabled: false }), 'the fetch is over but the page never moved'],
      [fetching(COUNTER, L3, 2), added({ backDisabled: false }), 'back enabled while fetching'],
      [fetching(COUNTER, L3, 2), added({ active: false }), 'a new step and the end arrived together'],
      [fetching(COUNTER, L3, 2), added({ line: 6 }), 'another line than step 2 had'],
      [fetching(COUNTER, L3, 2), added({ index: 1, line: 3 }), 'the page moved back by itself'],
      [fetching(COUNTER, [], -1), firstAdded({ forwardDisabled: false }), 'the fetch is over but the first step has no line'],
      [fetching(COUNTER, [], -1), firstAdded(), 'step 0 arrived without its line, even with both buttons disabled (B11)'],
      [fetching(COUNTER, [], -1), firstAdded({ index: -1 }), 'step 0 arrived, the slider still at -1 (B11)'],
    ]) expectObserve(state, 'other', page, BROKEN, why);
    expectObserve(ready(COUNTER, [], -1), 'forward', firstAdded(), BROKEN, 'step 0 arrived without its line, even with both buttons disabled (B11)');
    expectObserve(ready(COUNTER, [], -1), 'forward', firstAdded({ index: -1 }), BROKEN, 'step 0 arrived, the slider still at -1 (B11)');
  });
});

describe('observe breaks the model', () => {
  const cases = [
    // index or max jumping
    [ready(COUNTER, L3, 0), 'forward', view(L3, 2), 'forward below the latest step moved the index by 2'],
    [ready(COUNTER, L3, 1), 'forward', view(L3, 1), 'forward below the latest step did not move the index'],
    [ready(COUNTER, L3, 1), 'forward', view(L4, 2), 'forward below the latest step grew max'],
    [ready(COUNTER, L3, 2), 'back', view(L3, 2), 'back at index 2 did not move'],
    [ready(COUNTER, L3, 2), 'back', view(L3, 0), 'back moved the index by 2'],
    [ready(COUNTER, L3, 1), 'other', view(L3, 2), 'the index moved without a click'],
    [ready(COUNTER, L3, 1), 'other', view(L4, 1), 'max grew without forward'],
    [ready(COUNTER, L3, 1), 'other', view(L3.slice(0, 2), 1), 'max shrank'],
    [ready(COUNTER, L3, 2), 'forward', view(COUNTER_LINES.slice(0, 5), 4), 'max grew by 2'],
    [ready(COUNTER, L3, 2), 'forward', view(L4, 2), 'max grew but the index stayed'],
    [fetching(COUNTER, L3, 2), 'other', view(COUNTER_LINES.slice(0, 5), 4), 'max grew by 2 while fetching'],
    [finished(COUNTER, COUNTER_LINES, 8), 'back', ended(COUNTER_LINES, 6), 'back in a finished session moved by 2'],
    // a changed line on a revisited step
    [ready(COUNTER, L3, 2), 'back', { ...view(L3, 1), line: 4 }, 'step 1 was first seen on line 3'],
    [ready(COUNTER, L3, 1), 'other', { ...view(L3, 1), line: 2 }, 'step 1 was first seen on line 3'],
    [fetching(COUNTER, L3, 2), 'other', { ...busy(L3), line: 3 }, 'step 2 was first seen on line 4'],
    [finished(HELLO, HELLO_LINES, 1), 'back', { ...ended(HELLO_LINES, 0), line: 5 }, 'step 0 was first seen on line 4'],
    // a line outside the file
    ...[0, -1, 8, 2.5, null].map((line) => [ready(COUNTER, L3, 2), 'forward', { ...view(L4, 3), line }, `a new step on line ${line} is not in counter.c's 7 lines`]),
    [ready(HELLO, [], -1), 'forward', { ...view([7], 0) }, 'line 7 is past hello.c\'s 6 lines'],
    [ready(COUNTER, [], -1), 'other', { ...BLANK, line: 4 }, 'line 4 highlighted with no steps'],
    // a session ending by itself
    [ready(COUNTER, L3, 1), 'other', { ...view(L3, 1), active: false }, 'Play went off without a click'],
    [ready(COUNTER, L3, 2), 'back', { ...view(L3, 1), active: false }, 'Play went off on back'],
    [ready(COUNTER, L3, 0), 'forward', { ...view(L3, 1), active: false }, 'Play went off on forward below the latest step'],
    [ready(COUNTER, [], -1), 'other', { ...BLANK, active: false }, 'Play went off before any step'],
    // a finished session growing or becoming active
    [finished(HELLO, HELLO_LINES, 1), 'forward', ended([4, 5, 6], 2), 'max grew after the end'],
    [finished(HELLO, HELLO_LINES, 1), 'other', { ...ended(HELLO_LINES), active: true }, 'Play came back after the end'],
    [finished(HELLO, HELLO_LINES, 0), 'forward', { ...ended(HELLO_LINES, 1), active: true }, 'Play came back on forward'],
    // wrong button states
    [ready(COUNTER, L3, 1), 'other', { ...view(L3, 1), backDisabled: true }, 'back disabled at index 1'],
    [ready(COUNTER, L3, 0), 'other', { ...view(L3, 0), backDisabled: false }, 'back enabled at index 0'],
    [ready(COUNTER, [], -1), 'other', { ...BLANK, backDisabled: false }, 'back enabled with no steps'],
    [ready(COUNTER, L3, 1), 'other', { ...view(L3, 1), forwardDisabled: true }, 'forward disabled but back enabled in ready'],
    [ready(COUNTER, L3, 2), 'forward', { ...view(L4, 3), forwardDisabled: true }, 'forward disabled but back enabled after the new step arrived'],
    [ready(COUNTER, L3, 2), 'forward', { ...busy(L3), backDisabled: false }, 'back enabled while fetching'],
    [fetching(COUNTER, L3, 2), 'other', { ...busy(L3), backDisabled: false }, 'back enabled while fetching'],
    [finished(HELLO, HELLO_LINES, 1), 'back', { ...ended(HELLO_LINES, 0), backDisabled: false, forwardDisabled: true }, 'wrong buttons that are not both disabled'],
    [fetching(COUNTER, L3, 2), 'other', { ...view(L4, 3), active: false, forwardDisabled: true }, 'a new step and the end arrived together'],
    [finished(HELLO, HELLO_LINES, 1), 'other', { ...ended(HELLO_LINES), forwardDisabled: false }, 'forward enabled at the latest step after the end'],
    [finished(COUNTER, COUNTER_LINES, 3), 'other', { ...ended(COUNTER_LINES, 3), forwardDisabled: true }, 'only forward disabled below the latest step after the end'],
    [finished(HELLO, HELLO_LINES, 0), 'other', { ...ended(HELLO_LINES, 0), backDisabled: false }, 'back enabled at index 0 after the end'],
    // a step that does nothing
    [ready(HELLO, HELLO_LINES, 1), 'forward', view(HELLO_LINES, 1), 'hello.c reads no input'],
    [ready(COUNTER, [], -1), 'forward', BLANK, 'counter.c reads no input, not even for its first step'],
  ];
  it('ends in broken with a reason', () => {
    for (const [state, action, page, why] of cases) expectObserve(state, action, page, BROKEN, why);
  });
});

describe('observe compares the variables of the step shown', () => {
  const T = ['total'];
  const TI = ['total', 'i'];
  const IT = ['i', 'total'];
  const v = (line, variables) => ({ line, variables });
  const KNOWN = [v(2, []), v(3, T), v(4, TI)];
  const UNSEEN = [v(2, null), v(3, null), v(4, null)];
  const withVars = (page, variables) => ({ ...page, variables });
  /** `steps` with the list of the step at `index` filled in. */
  const filled = (steps, index, variables) => steps.map((step, i) => (i === index ? { ...step, variables } : step));
  const table = (rows) => rows.forEach((row) => expectObserve(...row));
  it('remembers a new step\'s variables, null included', () => {
    table([
      [ready(COUNTER, KNOWN.slice(0, 2), 1), 'forward', withVars(view(KNOWN, 2), TI), ready(COUNTER, KNOWN, 2), 'the new step showed total, i'],
      [ready(COUNTER, KNOWN.slice(0, 2), 1), 'forward', view(KNOWN, 2), ready(COUNTER, filled(KNOWN, 2, null), 2), 'the list was not on screen'],
    ]);
  });
  it('accepts the list remembered for the step shown, at the latest step and before it', () => {
    table([
      [ready(COUNTER, KNOWN, 2), 'other', withVars(view(KNOWN, 2), TI), SAME, 'step 2 had total, i'],
      [ready(COUNTER, KNOWN, 2), 'back', withVars(view(KNOWN, 1), T), ready(COUNTER, KNOWN, 1), 'back to step 1, which had total'],
      [ready(COUNTER, KNOWN, 1), 'back', withVars(view(KNOWN, 0), []), ready(COUNTER, KNOWN, 0), 'back to step 0, which had none'],
      [ready(COUNTER, KNOWN, 0), 'forward', withVars(view(KNOWN, 1), T), ready(COUNTER, KNOWN, 1), 'forward to step 1 again'],
      [ready(COUNTER, KNOWN, 2), { jumpTo: [0] }, withVars(view(KNOWN, 0), []), ready(COUNTER, KNOWN, 0), 'the slider jumped to step 0, which had none'],
      [ready(COUNTER, KNOWN, 1), 'other', view(KNOWN, 1), SAME, 'the list is not on screen: nothing to compare, and total is still remembered'],
    ]);
  });
  it('breaks on another list than the step shown had, in every live status', () => {
    table([
      [ready(COUNTER, KNOWN, 2), 'other', withVars(view(KNOWN, 2), T), BROKEN, 'total, i was seen at the latest step, total shown'],
      [ready(COUNTER, KNOWN, 2), 'other', withVars(view(KNOWN, 2), IT), BROKEN, 'order matters'],
      [ready(COUNTER, KNOWN, 1), 'forward', withVars(view(KNOWN, 2), T), BROKEN, 'forward onto the latest step showed the list of the step before'],
      [ready(COUNTER, KNOWN, 2), 'back', withVars(view(KNOWN, 1), TI), BROKEN, 'back to step 1 still showed the latest step\'s list (B9)'],
      [ready(COUNTER, KNOWN, 1), 'other', withVars(view(KNOWN, 1), TI), BROKEN, 'step 1 had total, the latest step\'s list is shown (B9)'],
      [ready(COUNTER, KNOWN, 0), 'forward', withVars(view(KNOWN, 1), []), BROKEN, 'forward to step 1 showed an empty list, it had total'],
      [ready(COUNTER, KNOWN, 2), { jumpTo: [0] }, withVars(view(KNOWN, 0), TI), BROKEN, 'a jump to step 0, which had none, showed the latest step\'s list (B9)'],
      [fetching(COUNTER, KNOWN, 2), 'other', withVars(busy(KNOWN), []), BROKEN, 'an empty list while fetching'],
      [fetchingThenPlay(COUNTER, KNOWN, 2), 'other', withVars(busy(KNOWN), T), BROKEN, 'another list while fetching before Play'],
      [waiting(COUNTER, KNOWN, 1), 'other', withVars(view(KNOWN, 1), TI), BROKEN, 'an earlier step while the program waits for input'],
      [finished(COUNTER, KNOWN, 2), 'other', withVars(ended(KNOWN), T), BROKEN, 'another list after the end'],
      [finished(COUNTER, KNOWN, 1), 'other', withVars(ended(KNOWN, 1), TI), BROKEN, 'an earlier step after the end'],
      [stopped(COUNTER, KNOWN, 2), 'back', withVars(ended(KNOWN, 1), TI), BROKEN, 'an earlier step after Ctrl+C'],
    ]);
  });
  it('fills in a list not seen before, for the step shown only', () => {
    table([
      [ready(COUNTER, UNSEEN, 2), 'other', withVars(view(UNSEEN, 2), TI), ready(COUNTER, filled(UNSEEN, 2, TI), 2), 'the latest step\'s list appeared'],
      [ready(COUNTER, UNSEEN, 0), 'other', withVars(view(UNSEEN, 0), []), ready(COUNTER, filled(UNSEEN, 0, []), 0), 'step 0\'s empty list appeared: empty is a list'],
      [ready(COUNTER, UNSEEN, 2), 'back', withVars(view(UNSEEN, 1), T), ready(COUNTER, filled(UNSEEN, 1, T), 1), 'back onto step 1 showed its list'],
      [ready(COUNTER, UNSEEN, 2), { jumpTo: [0] }, withVars(view(UNSEEN, 0), T), ready(COUNTER, filled(UNSEEN, 0, T), 0), 'a jump to step 0 showed its list'],
      [fetching(COUNTER, UNSEEN, 2), 'other', withVars(busy(UNSEEN), TI), fetching(COUNTER, filled(UNSEEN, 2, TI), 2), 'the list appeared while fetching'],
      [waiting(COUNTER, UNSEEN, 1), 'other', withVars(view(UNSEEN, 1), T), waiting(COUNTER, filled(UNSEEN, 1, T), 1), 'an earlier step while waiting for input'],
      [finished(COUNTER, UNSEEN, 1), 'other', withVars(ended(UNSEEN, 1), T), finished(COUNTER, filled(UNSEEN, 1, T), 1), 'an earlier step after the end'],
    ]);
  });
  it('then holds the filled-in list when the step is shown again', () => {
    let s = expectObserve(ready(COUNTER, UNSEEN, 2), 'back', withVars(view(UNSEEN, 1), T), ready(COUNTER, filled(UNSEEN, 1, T), 1), 'step 1 first seen with total');
    s = expectObserve(s, 'back', withVars(view(UNSEEN, 0), []), ready(COUNTER, filled(filled(UNSEEN, 1, T), 0, []), 0), 'step 0 first seen with none');
    expectObserve(s, 'forward', withVars(view(UNSEEN, 1), T), ready(COUNTER, filled(filled(UNSEEN, 1, T), 0, []), 1), 'step 1 shows total again');
    expectObserve(s, 'forward', withVars(view(UNSEEN, 1), TI), BROKEN, 'step 1 was first seen with total, now total, i');
  });
  it('allows only an empty list while no step exists (index -1)', () => {
    const loaded = [null, null];
    table([
      [ready(HELLO, [], -1), 'other', withVars(BLANK, []), SAME, 'after Compile the list is empty'],
      [ready(HELLO, [], -1), 'forward', withVars(view([4], 0), T), ready(HELLO, [v(4, T)], 0), 'step 0 arrived and is shown with its list'],
      [ready(HELLO, loaded, -1), 'other', withVars(view(HELLO_LINES, -1), []), BROKEN, 'steps are loaded but none is shown (B11), even with an empty list'],
      [ready(HELLO, loaded, -1), 'other', view(HELLO_LINES, -1), BROKEN, 'steps are loaded but none is shown (B11), the list not on screen'],
      [ready(HELLO, [], -1), 'other', withVars(BLANK, T), BROKEN, 'a variable listed before any step'],
      [ready(HELLO, loaded, -1), 'other', withVars(view(HELLO_LINES, -1), T), BROKEN, 'a loaded step\'s variable listed though no step is shown (B9)'],
      [fetching(HELLO, [], -1), 'other', withVars(busy([]), T), BROKEN, 'a variable listed while the first step is fetched'],
      [finished(HELLO, [], -1), 'other', withVars(ended([]), T), BROKEN, 'a variable listed after an end with no step'],
      [ready(COUNTER, KNOWN, 2), 'other', withVars(BLANK, TI), BROKEN, 'a new session still lists the old one\'s variables', session(2, HELLO)],
    ]);
  });
});

describe('observe whole walks', () => {
  const walk = (program, moves) => {
    const sess = session(1, program);
    let s = expectObserve(NO_SESSION, 'other', BLANK, ready(program, [], -1), `Compile started ${program.name}`, sess);
    for (const [action, page, expected, why] of moves) s = expectObserve(s, action, page, expected, `${program.name}: ${why}`, sess);
    return s;
  };
  it('hello.c: forward to the end, back, forward again, forward after the end', () => {
    walk(HELLO, [
      ['forward', busy([]), fetching(HELLO, [], -1), 'the first step is fetched'],
      ['other', view([4], 0), ready(HELLO, [4], 0), 'step 0 on line 4'],
      ['forward', view(HELLO_LINES, 1), ready(HELLO, HELLO_LINES, 1), 'step 1 on line 5 arrived in the same tick'],
      ['forward', busy(HELLO_LINES), fetching(HELLO, HELLO_LINES, 1), 'one more forward fetches'],
      ['other', ended(HELLO_LINES), finished(HELLO, HELLO_LINES, 1), 'the program finished'],
      ['forward', ended(HELLO_LINES), SAME, 'forward after the end changes nothing'],
      ['back', ended(HELLO_LINES, 0), finished(HELLO, HELLO_LINES, 0), 'back to line 4'],
      ['back', ended(HELLO_LINES, 0), SAME, 'back at index 0'],
      ['forward', ended(HELLO_LINES, 1), finished(HELLO, HELLO_LINES, 1), 'forward to line 5 again'],
    ]);
  });
  it('counter.c: forward through 9 steps, back 3, forward again, then past the end and back', () => {
    const moves = COUNTER_LINES.flatMap((line, i) => [
      ['forward', busy(COUNTER_LINES.slice(0, i)), fetching(COUNTER, COUNTER_LINES.slice(0, i), i - 1), `forward at step ${i - 1} fetches`],
      ['other', view(COUNTER_LINES.slice(0, i + 1), i), ready(COUNTER, COUNTER_LINES.slice(0, i + 1), i), `step ${i} arrives on line ${line}`],
    ]);
    for (const index of [7, 6, 5]) moves.push(['back', view(COUNTER_LINES, index), ready(COUNTER, COUNTER_LINES, index), `back to step ${index}`]);
    for (const index of [6, 7, 8]) moves.push(['forward', view(COUNTER_LINES, index), ready(COUNTER, COUNTER_LINES, index), `forward to step ${index} again`]);
    moves.push(
      ['forward', ended(COUNTER_LINES), finished(COUNTER, COUNTER_LINES, 8), 'the program finished straight away'],
      ['back', ended(COUNTER_LINES, 7), finished(COUNTER, COUNTER_LINES, 7), 'back after the end'],
      ['forward', ended(COUNTER_LINES, 8), finished(COUNTER, COUNTER_LINES, 8), 'forward to the last step'],
      ['forward', ended(COUNTER_LINES), SAME, 'nothing after the end'],
    );
    walk(COUNTER, moves);
  });
  it('sum_input.c: waits for input at step 1 and stays waiting while it steps back and forth', () => {
    walk(SUM, [
      ['forward', view([4], 0), ready(SUM, [4], 0), 'step 0 on line 4'],
      ['forward', busy([4]), fetching(SUM, [4], 0), 'step 1 is fetched'],
      ['other', view(SUM_LINES, 1), ready(SUM, SUM_LINES, 1), 'step 1 on line 6'],
      ['forward', busy(SUM_LINES), fetching(SUM, SUM_LINES, 1), 'forward at the input fetches'],
      ['other', view(SUM_LINES, 1), waiting(SUM, SUM_LINES, 1), 'nothing new: it waits for input (mayWait true)'],
      ['forward', view(SUM_LINES, 1), SAME, 'forward in waiting at the latest step showed nothing new: still waiting'],
      ['back', view(SUM_LINES, 0), waiting(SUM, SUM_LINES, 0), 'back to line 4, still waiting'],
      ['forward', view(SUM_LINES, 1), waiting(SUM, SUM_LINES, 1), 'forward to line 6 again, still waiting'],
    ]);
  });
});

describe('endLineOf', () => {
  it('returns each of the six endings', () => {
    for (const line of [
      'The program finished with exit code 0.',
      'The program finished with exit code 1.',
      'The program crashed: memory access out of bounds',
      'The program was stopped after 100,000 steps, the most the debugger records.',
      'The program was stopped because it ran for too long (over 10 seconds).',
      'The program was stopped because its memory changed too much for the debugger to record every step.',
      'The program could not be run: The program runner failed to start: no worker',
      'The program was stopped.',
    ]) assert.equal(endLineOf(line), line, `endLineOf(${show(line)}) should return the line because it reports how the program ended; got ${show(endLineOf(line))}`);
  });
  it('returns null for other console lines', () => {
    for (const [line, why] of [
      ['hello from structs', 'program output'],
      ['total 6', 'program output'],
      ['', 'an empty line'],
      ['structs.sh/root % gcc -g counter.c -o a', 'the gcc line'],
      ['Output: The program finished with exit code 0.', 'program output that contains an ending, not at the start'],
      ['I think The program was stopped.', 'program output that contains an ending, not at the start'],
      ["[The program's output was stopped after 10,000 characters.]", 'the output limit notice is not an ending'],
      ['The program is waiting for input.', 'waiting for input is not an ending'],
      ['The program finished early.', 'not the exact ending'],
      ['The program was stopped', 'the ending without its full stop'],
      [' The program was stopped.', 'an ending after a space'],
      ['the program was stopped.', 'another case'],
    ]) assert.equal(endLineOf(line), null, `endLineOf(${show(line)}) should be null because it is ${why}; got ${show(endLineOf(line))}`);
  });
});

describe('mergeRuns', () => {
  // A run's stop: null (not known to stop there), 'ended' (the program finished there) or 'waiting' (it waits for input there).
  const run = (lines, stop = null) => ({ lines, stop });
  const call = (known, seen) => `mergeRuns(${show(known)}, ${show(seen)})`;
  const expectMerged = (known, seen, expected, why) => {
    const actual = mergeRuns(deepFreeze(known), deepFreeze(seen));
    assert.deepEqual(actual, expected, `${call(known, seen)} should be ${show(expected)} because ${why}; got ${show(actual)}`);
  };
  it('keeps what is known longest, and whether that is the whole run', () => {
    for (const [known, seen, expected, why] of [
      [run([]), run([]), run([]), 'nothing seen yet'],
      [run([]), run([2, 3]), run([2, 3]), 'the first run'],
      [run([2, 3]), run([2, 3, 4]), run([2, 3, 4]), 'got further'],
      [run([2, 3, 4]), run([2]), run([2, 3, 4]), 'not as far yet'],
      [run([2, 3]), run([2, 3], 'ended'), run([2, 3], 'ended'), 'the end was reached'],
      [run([2, 3], 'ended'), run([2]), run([2, 3], 'ended'), 'on its way to the known end'],
      [run([2, 3], 'ended'), run([2, 3]), run([2, 3], 'ended'), 'at the last step, not ended yet'],
      [run([2, 3], 'ended'), run([2, 3], 'ended'), run([2, 3], 'ended'), 'the same run again'],
    ]) expectMerged(known, seen, expected, why);
  });
  it('is null when the runs contradict each other', () => {
    for (const [known, seen, why] of [
      [run([2, 3, 4]), run([2, 4]), 'another line at step 1'],
      [run([2, 3]), run([2, 4, 5]), 'another line, and further'],
      [run([2, 3, 4]), run([2, 3], 'ended'), 'ended before a step seen earlier'],
      [run([2, 3], 'ended'), run([2, 3, 4]), 'went on after the known end'],
      [run([2, 3], 'ended'), run([2], 'ended'), 'ended earlier than before'],
    ]) expectMerged(known, seen, null, why);
  });
});

describe('mergeRuns with stops at an input (2b.3: stop null, ended or waiting)', () => {
  const run = (lines, stop = null) => ({ lines, stop });
  const call = (known, seen) => `mergeRuns(${show(known)}, ${show(seen)})`;
  it('learns a stop: null agrees with ended and waiting and is filled in', () => {
    for (const [known, seen, expected, why] of [
      [run([4, 6]), run([4, 6], 'waiting'), run([4, 6], 'waiting'), 'the program was found waiting after the 2 steps known'],
      [run([4]), run([4, 6], 'waiting'), run([4, 6], 'waiting'), 'got further and found it waiting'],
      [run([4, null]), run([null, 6], 'waiting'), run([4, 6], 'waiting'), 'holes filled, waiting learned'],
    ]) {
      const actual = mergeRuns(deepFreeze(known), deepFreeze(seen));
      assert.deepEqual(actual, expected, `${call(known, seen)} should be ${show(expected)} because ${why}; got ${show(actual)}`);
    }
  });
  it('returns the known run itself when the seen run adds nothing', () => {
    for (const [known, seen, why] of [
      [run([4, 6], 'waiting'), run([4, 6]), 'the same steps without a stop yet'],
      [run([4, 6], 'waiting'), run([4]), 'on its way to the known wait'],
      [run([4, 6], 'waiting'), run([4, 6], 'waiting'), 'the same wait again'],
      [run([4, 6, 7], 'ended'), run([null, 6]), 'a shorter run with a hole'],
    ]) {
      const k = deepFreeze(known);
      const actual = mergeRuns(k, deepFreeze(seen));
      assert.equal(actual, k, `${call(known, seen)} should return the known run object itself because ${why}; got ${show(actual)}${actual === k ? '' : ' (a different object)'}`);
    }
  });
  it('is null when a stop comes before the other run\'s last step, or the stops differ at the same length', () => {
    for (const [known, seen, why] of [
      [run([4, 6], 'waiting'), run([4, 6, 7]), 'it waited at 2 steps with the same input, yet a third step was seen'],
      [run([4, 6, 7]), run([4, 6], 'waiting'), 'found waiting at 2 steps after a third step was seen'],
      [run([4], 'waiting'), run([4, 6], 'ended'), 'a wait at 1 step, an end at 2'],
      [run([4, 6], 'ended'), run([4], 'waiting'), 'an end at 2 steps, a wait at 1'],
      [run([4, 6], 'waiting'), run([4, 6], 'ended'), 'the same 2 steps, once waiting, once ended'],
      [run([4, 6], 'ended'), run([4, 6], 'waiting'), 'the same 2 steps, once ended, once waiting'],
      [run([4, 6], 'waiting'), run([4, 7]), 'the same length, but another line at step 1'],
    ]) {
      const actual = mergeRuns(deepFreeze(known), deepFreeze(seen));
      assert.equal(actual, null, `${call(known, seen)} should be null because ${why}; got ${show(actual)}`);
    }
  });
});
