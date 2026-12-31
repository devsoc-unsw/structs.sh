// Checkpoint 2b.2: Play's 30-step buffer, jumps on the timeline slider and
// stepThenPlay, as stepWatch.ts's observe sees them, plus mergeRuns with steps
// a buffer loaded but the page never showed (line null).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
// A namespace import, so a missing BUFFER_STEPS fails its own test instead of the whole file.
import * as stepWatch from './stepWatch.ts';
import {
  BLANK, BROKEN, buffering, busy, COUNTER, COUNTER_LINES, deepFreeze, ended, expectObserve, fetching,
  fetchingThenPlay, finished, HELLO, HELLO_LINES, known, LONG, LONG_LINES, ready, SAME, session, show,
  spinning, SUM, SUM_LINES, view, waiting,
} from './stepWatchTestKit.mjs';

// long.c's first n steps; K: as the watch knows them (lines at the indexes shown, null where only loaded).
const L = (n) => LONG_LINES.slice(0, n);
const K = (total, shown) => known(LONG_LINES, total, shown);
/** Indexes 0 to n - 1, then `more`. */
const upTo = (n, ...more) => [...Array.from({ length: n }, (_, i) => i), ...more];
/** Pages of long.c with `n` steps: `at` without the spinner, `spin` with it. */
const at = (n, index, extra) => view(L(n), index, extra);
const spin = (n, index, extra) => spinning(L(n), index, extra);
const off = { backDisabled: true, forwardDisabled: true };
const { mergeRuns, NO_SESSION } = stepWatch;
const L3 = COUNTER_LINES.slice(0, 3);
const L4 = COUNTER_LINES.slice(0, 4);
const table = (rows) => {
  for (const [state, action, page, expected, why] of rows) expectObserve(state, action, page, expected, why);
};

describe('BUFFER_STEPS', () => {
  it('is 30', () => assert.equal(stepWatch.BUFFER_STEPS, 30, `BUFFER_STEPS should be 30 (a buffer loads 30 steps); got ${show(stepWatch.BUFFER_STEPS)}`));
});

describe('observe play from ready (rule 3)', () => {
  it('starts a buffer from the number of steps and accepts any moment of it', () => {
    table([
      [ready(LONG, L(5), 2), 'play', spin(5, 2), buffering(LONG, L(5), 2, 5), 'just started: spinner on, nothing added yet'],
      [ready(LONG, L(5), 2), 'play', spin(20, 2), buffering(LONG, K(20, 5), 2, 5), 'half way: 15 loaded steps, not shown yet'],
      [ready(LONG, L(5), 2), 'play', spin(35, 2), buffering(LONG, K(35, 5), 2, 5), 'all 30 added, spinner still on'],
      [ready(LONG, L(5), 2), 'play', at(35, 2), ready(LONG, K(35, 5), 2), 'the whole buffer between two observations: 30 added, spinner gone'],
      [ready(COUNTER, L3, 2), 'play', spinning(COUNTER_LINES, 2, { active: false }), buffering(COUNTER, known(COUNTER_LINES, 9, 3), 2, 3), 'counter.c ended in the buffer, spinner still on'],
      [ready(COUNTER, L3, 2), 'play', ended(COUNTER_LINES, 2), finished(COUNTER, known(COUNTER_LINES, 9, 3), 2), 'the whole buffer and the end of counter.c between two observations'],
      [ready(COUNTER, COUNTER_LINES, 8), 'play', ended(COUNTER_LINES), finished(COUNTER, COUNTER_LINES, 8), 'counter.c ended at once: nothing added'],
    ]);
  });
  it('does nothing with 30 or more steps ahead (steps - index), and breaks on a spinner or new steps then', () => {
    table([
      [ready(LONG, L(30), 1), 'play', spin(30, 1), buffering(LONG, L(30), 1, 30), '29 ahead: a buffer from 30 starts'],
      [ready(LONG, L(30), 1), 'play', at(60, 1), ready(LONG, K(60, 30), 1), '29 ahead: the buffer completed'],
      [ready(LONG, L(30), 0), 'play', at(30, 0), SAME, '30 ahead: only a "Buffer completed." toast'],
      [ready(LONG, L(30), 0), 'play', spin(30, 0), BROKEN, '30 ahead, yet the spinner shows'],
      [ready(LONG, L(30), 0), 'play', at(31, 0), BROKEN, '30 ahead, yet a step was added'],
      [ready(LONG, L(30), 0), 'play', at(60, 0), BROKEN, '30 ahead, yet a whole buffer was added'],
    ]);
  });
});

describe('observe a buffer as it goes on (rule 4)', () => {
  const B = buffering(LONG, K(10, 5), 2, 5);
  it('adds loaded steps up to from + 30 and ends ready, or finished when the program ended', () => {
    table([
      [B, 'other', spin(10, 2), SAME, 'nothing new'],
      [B, 'other', spin(15, 2), buffering(LONG, K(15, 5), 2, 5), '5 more loaded'],
      [B, 'other', spin(34, 2, { active: false }), buffering(LONG, K(34, 5), 2, 5), 'the program ended with 29 added, spinner still on'],
      [buffering(LONG, K(35, 5), 2, 5), 'other', spin(35, 2), SAME, 'all 30 added, spinner still on'],
      [buffering(LONG, K(35, 5), 2, 5), 'other', at(35, 2), ready(LONG, K(35, 5), 2), 'the spinner went'],
      [B, 'other', at(35, 2), ready(LONG, K(35, 5), 2), '30 added and the spinner went'],
      [B, 'other', ended(L(34), 2), finished(LONG, K(34, 5), 2), '29 added and the program ended'],
      [B, 'other', ended(L(10), 2), finished(LONG, K(10, 5), 2), '5 added and the program ended'],
    ]);
  });
  it('breaks on 31 added, a shrinking timeline or a buffer that stopped early', () => {
    table([
      [B, 'other', spin(36, 2), BROKEN, '31 added, spinner on'],
      [B, 'other', at(36, 2), BROKEN, '31 added, spinner gone'],
      [B, 'other', ended(L(36), 2), BROKEN, '31 added before the end'],
      [B, 'other', spin(9, 2), BROKEN, 'the last step went down'],
      [B, 'other', at(34, 2), BROKEN, '29 added, spinner gone, Play enabled: long.c reads no input'],
      [B, 'other', at(10, 2), BROKEN, 'the spinner went with 5 added and Play enabled'],
      [B, 'other', ended(L(35), 2), BROKEN, '30 added and Play disabled: a buffer that ends the program adds at most 29'],
    ]);
  });
  it('keeps the index, the line and the buttons as they were, and breaks on anything else', () => {
    table([
      [B, 'other', spin(15, 3), BROKEN, 'the index moved by itself'],
      [B, 'other', spin(15, 2, { line: 4 }), BROKEN, `step 2 was seen on line ${LONG_LINES[2]}`],
      [B, 'other', spin(15, 2, { line: null }), BROKEN, 'step 2 lost its line'],
      [B, 'other', spin(15, 2, { backDisabled: true }), BROKEN, 'back disabled at index 2'],
      [B, 'other', spin(15, 2, { forwardDisabled: true }), BROKEN, 'forward disabled below the latest step'],
      [B, 'other', spin(15, 2, off), BROKEN, 'both disabled while the spinner shows at index 2'],
      [buffering(LONG, K(10, 5), 0, 5), 'other', spin(15, 0, { backDisabled: false }), BROKEN, 'back enabled at index 0'],
      [buffering(LONG, L(10), 9, 5), 'other', spin(10, 9), SAME, 'at the latest step forward is disabled'],
      [buffering(LONG, L(10), 9, 5), 'other', spin(10, 9, { forwardDisabled: false }), BROKEN, 'forward enabled at the latest step'],
      [buffering(LONG, L(9), 8, 5), 'other', spin(10, 8, { forwardDisabled: true }), BROKEN, 'a step arrived, yet forward is still disabled'],
      [buffering(LONG, L(10), 9, 5), 'other', spin(15, 9), buffering(LONG, K(15, 10), 9, 5), 'more steps arrived: forward enabled again'],
    ]);
  });
});

describe('observe the variables in a buffer', () => {
  /** `steps` as the watch knows them, with the list of the step at `index`. */
  const listed = (steps, index, variables) => steps.map((line, i) => (i === index ? { line, variables } : line));
  const X = { variables: ['x'] };
  const XY = { variables: ['x', 'y'] };
  const B = buffering(LONG, listed(K(10, 5), 2, ['x']), 2, 5);
  it('holds the list of the step shown while steps load behind it', () => {
    table([
      [B, 'other', spin(15, 2, X), buffering(LONG, listed(K(15, 5), 2, ['x']), 2, 5), 'step 2 still lists x, and the loaded steps have no list yet'],
      [B, 'other', at(35, 2, X), ready(LONG, listed(K(35, 5), 2, ['x']), 2), 'the buffer completed'],
      [B, 'other', spin(15, 2, XY), BROKEN, 'step 2 had x, a loaded step\'s list is shown (B9)'],
      [B, 'other', at(35, 2, XY), BROKEN, 'the buffer completed and the list became the latest step\'s (B9)'],
      [B, 'other', ended(L(20), 2), finished(LONG, listed(K(20, 5), 2, ['x']), 2), 'the program ended, the list is not on screen'],
    ]);
  });
  it('fills in the step shown, never a loaded one', () => {
    table([
      [buffering(LONG, K(10, 5), 2, 5), 'other', spin(15, 2, X), buffering(LONG, listed(K(15, 5), 2, ['x']), 2, 5), 'the list of step 2 seen for the first time'],
      [buffering(LONG, K(20, 5), 4, 5), 'forward', spin(25, 5, X), buffering(LONG, listed(K(25, 6), 5, ['x']), 5, 5), 'forward onto a loaded step shows its line and list'],
      [fetchingThenPlay(LONG, L(5), 4), 'other', spin(16, 5, X), buffering(LONG, listed(K(16, 6), 5, ['x']), 5, 6), 'the fetched step\'s list, with 10 loaded after it'],
    ]);
  });
  it('allows only an empty list before step 0 arrives, then holds step 0\'s list (B11)', () => {
    const S0 = buffering(LONG, listed(K(10, 1), 0, ['x']), 0, 0);
    table([
      [ready(LONG, [], -1), 'play', spinning([], -1, { variables: [] }), buffering(LONG, [], -1, 0), 'Play on a fresh session, no step yet: lists nothing'],
      [ready(LONG, [], -1), 'play', spinning([], -1, X), BROKEN, 'a variable listed before any step arrived (B9)'],
      [ready(LONG, [], -1), 'play', spin(10, 0, X), S0, 'step 0 arrived and is shown at once: its list is step 0\'s'],
      [buffering(LONG, [], -1, 0), 'other', spin(10, 0, X), S0, 'step 0 arrived during the buffer'],
      [S0, 'other', spin(20, 0, X), buffering(LONG, listed(K(20, 1), 0, ['x']), 0, 0), 'step 0 still lists x while 10 more load'],
      [S0, 'other', at(30, 0, X), ready(LONG, listed(K(30, 1), 0, ['x']), 0), 'the buffer completed on step 0'],
      [S0, 'other', spin(20, 0, XY), BROKEN, 'step 0 had x, a loaded step\'s list is shown (B9)'],
      [ready(LONG, [], -1), 'play', spin(10, -1, { variables: [] }), BROKEN, '10 loaded, yet no step shown, even with an empty list'],
    ]);
  });
});

describe('observe a program that reads input in a buffer (2b.3 rule 2: the session has mayWait true)', () => {
  it('ends waiting with fewer than 30 added, which breaks a session without mayWait', () => {
    table([
      [ready(SUM, [], -1), 'play', spinning([], -1), buffering(SUM, [], -1, 0), 'just started on a fresh session'],
      [ready(SUM, [], -1), 'play', spinning(SUM_LINES, 0), buffering(SUM, [4, null], 0, 0), '2 steps, step 0 shown at once (B11), then it waits'],
      [ready(SUM, [], -1), 'play', view(SUM_LINES, 0), waiting(SUM, [4, null], 0), 'the whole buffer: 2 steps, step 0 shown, waiting for input'],
      [buffering(SUM, [4, null], 0, 0), 'other', view(SUM_LINES, 0), waiting(SUM, [4, null], 0), 'the spinner went at the input'],
      [ready(SUM, [], -1), 'play', view(SUM_LINES, -1), BROKEN, '2 steps loaded and waiting, yet no step shown (B11)'],
      [buffering(SUM, SUM_LINES, 1, 2), 'other', view(SUM_LINES, 1), waiting(SUM, SUM_LINES, 1), 'nothing added: it already waited'],
      [ready(SUM, SUM_LINES, 1), 'play', view(SUM_LINES, 1), waiting(SUM, SUM_LINES, 1), 'a buffer that added nothing'],
      [buffering(COUNTER, known(COUNTER_LINES, 5, 3), 2, 3), 'other', view(COUNTER_LINES.slice(0, 5), 2), BROKEN, 'counter.c reads no input: the buffer stopped early'],
    ]);
  });
});

describe('observe Play on a fresh session (rule 2, B11)', () => {
  it('shows step 0 on its line as soon as it arrives, then moves on from it like any step', () => {
    table([
      [ready(LONG, [], -1), 'play', spinning([], -1), buffering(LONG, [], -1, 0), 'just started: no steps, so index -1 and forward at the latest step'],
      [ready(LONG, [], -1), 'play', spin(10, 0), buffering(LONG, K(10, 1), 0, 0), 'half way: step 0 shown'],
      [buffering(LONG, [], -1, 0), 'other', spin(10, 0), buffering(LONG, K(10, 1), 0, 0), 'the first steps arrived during the buffer'],
      [buffering(LONG, K(10, 1), 0, 0), 'other', spin(20, 0), buffering(LONG, K(20, 1), 0, 0), '10 more loaded behind step 0'],
      [ready(LONG, [], -1), 'play', at(30, 0), ready(LONG, K(30, 1), 0), 'completed: max 29, step 0 shown'],
      [buffering(LONG, K(10, 1), 0, 0), 'other', at(30, 0), ready(LONG, K(30, 1), 0), 'the spinner went with 30 loaded'],
      [ready(HELLO, [], -1), 'play', ended(HELLO_LINES, 0), finished(HELLO, [4, null], 0), 'hello.c ended in the buffer'],
      [ready(LONG, K(30, 1), 0), 'forward', at(30, 1), ready(LONG, K(30, 2), 1), 'forward from step 0 to step 1'],
      [ready(LONG, K(30, 1), 0), 'stepThenPlay', spin(30, 1), buffering(LONG, K(30, 2), 1, 30), 'forward to step 1, then 29 ahead: a buffer'],
      [finished(HELLO, [4, null], 0), 'forward', ended(HELLO_LINES, 1), finished(HELLO, HELLO_LINES, 1), 'step 1 after the end'],
    ]);
  });
  it('breaks once steps exist but none is shown (index -1, or 0 without a line)', () => {
    table([
      [ready(LONG, [], -1), 'play', spin(10, -1), BROKEN, '10 loaded, the index still -1'],
      [buffering(LONG, [], -1, 0), 'other', spin(10, -1), BROKEN, '10 loaded during the buffer, the index still -1'],
      [ready(LONG, [], -1), 'play', spin(10, 0, { line: null }), BROKEN, 'the slider says 0 but no line is shown'],
      [ready(LONG, [], -1), 'play', at(30, -1), BROKEN, 'completed, the index still -1'],
      [ready(LONG, [], -1), 'play', at(30, 0, { line: null }), BROKEN, 'completed, the slider says 0 but no line is shown'],
      [ready(HELLO, [], -1), 'play', ended(HELLO_LINES, -1), BROKEN, 'hello.c ended in the buffer, the index still -1'],
      [ready(HELLO, [], -1), 'play', { ...ended(HELLO_LINES, 0), line: null }, BROKEN, 'hello.c ended, the slider says 0 but no line is shown'],
    ]);
  });
  it('breaks on a wrong line, buttons or count at step 0', () => {
    table([
      [ready(LONG, [], -1), 'play', at(30, 0, { line: 21 }), BROKEN, 'line 21 is past long.c\'s 20 lines'],
      [ready(LONG, [], -1), 'play', at(30, 0, { backDisabled: false }), BROKEN, 'back enabled at step 0'],
      [ready(LONG, [], -1), 'play', spin(10, 0, { forwardDisabled: true }), BROKEN, 'forward disabled below the latest step in the buffer'],
      [ready(LONG, [], -1), 'play', at(29, 0), BROKEN, '29 added, Play enabled'],
      [ready(LONG, [], -1), 'play', at(31, 0), BROKEN, '31 added'],
    ]);
  });
});

describe('observe forward and back during a buffer (rule 6)', () => {
  const B = buffering(LONG, K(20, 5), 2, 5);
  const T = buffering(LONG, L(20), 19, 5);
  it('moves below the latest step known', () => {
    table([
      [B, 'back', spin(25, 1), buffering(LONG, K(25, 5), 1, 5), 'back from 2'],
      [buffering(LONG, K(20, 5), 0, 5), 'back', spin(20, 0), SAME, 'back at 0'],
      [B, 'forward', spin(25, 3), buffering(LONG, K(25, 5), 3, 5), 'forward from 2'],
      [buffering(LONG, K(20, 5), 4, 5), 'forward', spin(25, 5), buffering(LONG, K(25, 6), 5, 5), 'forward onto a loaded step shows its line'],
      [buffering(LONG, K(20, 5), 4, 5), 'forward', spin(25, 5, { line: null }), BROKEN, 'a loaded step shown without a line'],
      [buffering(LONG, K(20, 5), 4, 5), 'forward', spin(25, 5, { line: 21 }), BROKEN, 'line 21 is past long.c\'s 20 lines'],
      [B, 'forward', spin(25, 2), BROKEN, 'forward below the latest step did not move'],
      [B, 'forward', spin(25, 4), BROKEN, 'forward moved by 2'],
      [B, 'back', spin(25, 2), BROKEN, 'back at 2 did not move'],
    ]);
  });
  it('at the latest step known: did nothing, or moved onto a step that arrived', () => {
    table([
      [T, 'forward', spin(20, 19), SAME, 'forward was disabled and nothing arrived'],
      [T, 'forward', spin(25, 19), buffering(LONG, K(25, 20), 19, 5), 'forward was still disabled'],
      [T, 'forward', spin(25, 20), buffering(LONG, K(25, 21), 20, 5), 'step 20 arrived first'],
      [T, 'forward', at(35, 19), ready(LONG, K(35, 20), 19), 'the buffer completed, forward came too late'],
      [T, 'forward', at(35, 20), ready(LONG, K(35, 21), 20), 'the buffer completed and forward moved'],
      [T, 'forward', ended(L(20), 19), finished(LONG, L(20), 19), 'the buffer ended the program without another step'],
      [buffering(LONG, [], -1, 0), 'forward', spin(5, 0), buffering(LONG, K(5, 1), 0, 0), 'fresh session: step 0 arrived first'],
      [T, 'forward', spin(25, 21), BROKEN, 'moved by 2'],
      [T, 'forward', { ...spin(20, 19), index: 20, line: LONG_LINES[20] }, BROKEN, 'moved past the last step shown'],
    ]);
  });
});

describe('observe Play and jumps during a buffer (rule 5)', () => {
  const B = buffering(LONG, K(10, 5), 2, 5);
  it('change nothing while the spinner shows', () => {
    table([
      [B, 'play', spin(10, 2), SAME, 'Play during a buffer'],
      [B, 'play', spin(15, 2), buffering(LONG, K(15, 5), 2, 5), 'Play during a buffer, which goes on'],
      [B, { jumpTo: [7] }, spin(15, 2), buffering(LONG, K(15, 5), 2, 5), 'the slider ignores the pointer while loading'],
      [B, 'play', spin(15, 3), BROKEN, 'Play moved the index'],
      [B, { jumpTo: [7] }, spin(15, 7), BROKEN, 'the slider moved while loading'],
    ]);
  });
  it('just after the buffer ended: Play did nothing, a jump worked or not', () => {
    const shown = (...more) => K(35, upTo(5, ...more));
    table([
      [B, 'play', at(35, 2), ready(LONG, K(35, 5), 2), 'no second buffer'],
      [B, 'play', ended(L(20), 2), finished(LONG, K(20, 5), 2), 'the program ended'],
      [B, { jumpTo: [7] }, at(35, 2), ready(LONG, K(35, 5), 2), 'the jump came while still loading'],
      [B, { jumpTo: [7] }, at(35, 7), ready(LONG, shown(7), 7), 'the jump came after: step 7 shown for the first time'],
      [B, { jumpTo: [7, 8] }, at(35, 8), ready(LONG, shown(8), 8), 'the pointer was halfway: 8 is accepted'],
      [B, { jumpTo: [7, 8] }, at(35, 7), ready(LONG, shown(7), 7), 'the pointer was halfway: 7 is accepted'],
      [B, { jumpTo: [3] }, at(35, 3), ready(LONG, K(35, 5), 3), 'a jump to a step already seen'],
      [B, { jumpTo: [7] }, ended(L(20), 7), finished(LONG, K(20, upTo(5, 7)), 7), 'a jump after the buffer ended the program'],
      [B, { jumpTo: [7] }, at(35, 8), BROKEN, 'neither the old index nor the jump'],
      [B, { jumpTo: [3] }, at(35, 3, { line: 4 }), BROKEN, `step 3 was seen on line ${LONG_LINES[3]}`],
      [B, { jumpTo: [7] }, at(35, 7, { line: null }), BROKEN, 'step 7 shown without a line'],
    ]);
  });
});

describe('observe jumps in ready and finished (rule 8)', () => {
  const R = ready(LONG, K(35, 5), 2);
  it('the page must be at one of the indexes jumpTo allows', () => {
    table([
      [R, { jumpTo: [10] }, at(35, 10), ready(LONG, K(35, upTo(5, 10)), 10), 'a click on step 10'],
      [R, { jumpTo: [10, 11] }, at(35, 11), ready(LONG, K(35, upTo(5, 11)), 11), 'halfway: 11'],
      [R, { jumpTo: [10, 11] }, at(35, 10), ready(LONG, K(35, upTo(5, 10)), 10), 'halfway: 10'],
      [R, { jumpTo: [3] }, at(35, 3), ready(LONG, K(35, 5), 3), 'a step already seen'],
      [R, { jumpTo: [0] }, at(35, 0), ready(LONG, K(35, 5), 0), 'Home'],
      [R, { jumpTo: [34] }, at(35, 34), ready(LONG, K(35, upTo(5, 34)), 34), 'End: forward stays enabled in ready'],
      [R, { jumpTo: [2] }, at(35, 2), SAME, 'a click on the step already shown'],
      [ready(LONG, K(30, 1), 0), { jumpTo: [0] }, at(30, 0), SAME, 'Home on step 0, shown since it arrived'],
      [ready(LONG, K(30, 1), 0), { jumpTo: [1] }, at(30, 1), ready(LONG, K(30, 2), 1), 'ArrowRight from step 0 (B11): step 1, nothing skipped'],
      [finished(HELLO, HELLO_LINES, 1), { jumpTo: [0] }, ended(HELLO_LINES, 0), finished(HELLO, HELLO_LINES, 0), 'the slider works after the end'],
      [finished(LONG, K(20, 5), 2), { jumpTo: [19] }, ended(L(20), 19), finished(LONG, K(20, upTo(5, 19)), 19), 'End after the end: forward disabled'],
    ]);
  });
  it('breaks on another index, line or timeline', () => {
    table([
      [R, { jumpTo: [10, 11] }, at(35, 12), BROKEN, '12 is neither 10 nor 11'],
      [R, { jumpTo: [10] }, at(35, 2), BROKEN, 'the slider did not move'],
      [R, { jumpTo: [3] }, at(35, 3, { line: 5 }), BROKEN, `step 3 was seen on line ${LONG_LINES[3]}`],
      [R, { jumpTo: [10] }, at(35, 10, { line: null }), BROKEN, 'step 10 shown without a line'],
      [R, { jumpTo: [10] }, at(35, 10, { line: 21 }), BROKEN, 'line 21 is past long.c\'s 20 lines'],
      [R, { jumpTo: [10] }, spin(35, 10), BROKEN, 'a jump started a buffer'],
      [R, { jumpTo: [10] }, at(36, 10), BROKEN, 'a jump added a step'],
      [R, { jumpTo: [10] }, at(35, 10, { active: false }), BROKEN, 'a jump ended the session'],
      [R, { jumpTo: [10] }, at(35, 10, { backDisabled: true }), BROKEN, 'back disabled at 10'],
      [ready(LONG, K(30, 1), 0), { jumpTo: [0] }, at(30, 0, { line: null }), BROKEN, 'step 0 lost its line (B11)'],
      [finished(HELLO, HELLO_LINES, 1), { jumpTo: [0] }, ended(HELLO_LINES, 1), BROKEN, 'the slider did not move after the end'],
    ]);
  });
  it('is ignored while a step is fetched with Play waiting (never generated; fetchWatch.test.mjs has a plain fetch)', () => {
    table([
      [fetchingThenPlay(COUNTER, L3, 2), { jumpTo: [0] }, busy(L3), SAME, 'still fetching before Play'],
    ]);
  });
});

describe('observe stepThenPlay below the latest step (rule 7)', () => {
  const R = ready(LONG, L(10), 3);
  it('moves +1, then Play from there', () => {
    table([
      [R, 'stepThenPlay', spin(10, 4), buffering(LONG, L(10), 4, 10), 'moved, the buffer just started'],
      [R, 'stepThenPlay', spin(20, 4), buffering(LONG, K(20, 10), 4, 10), 'moved, half way'],
      [R, 'stepThenPlay', spin(20, 4, { active: false }), buffering(LONG, K(20, 10), 4, 10), 'moved, ended with the spinner on'],
      [R, 'stepThenPlay', at(40, 4), ready(LONG, K(40, 10), 4), 'moved, buffer completed'],
      [R, 'stepThenPlay', ended(L(25), 4), finished(LONG, K(25, 10), 4), 'moved, the program ended in the buffer'],
      [ready(LONG, K(35, 10), 9), 'stepThenPlay', spin(40, 10), buffering(LONG, K(40, 11), 10, 35), 'onto a loaded step, 25 ahead'],
      [ready(LONG, K(35, 5), 3), 'stepThenPlay', at(35, 4), ready(LONG, K(35, 5), 4), '31 ahead after the move: no buffer'],
      [ready(LONG, K(35, 5), 4), 'stepThenPlay', at(35, 5), ready(LONG, K(35, 6), 5), '30 ahead after the move: no buffer'],
      [ready(LONG, K(35, 6), 5), 'stepThenPlay', spin(35, 6), buffering(LONG, K(35, 7), 6, 35), '29 ahead after the move: a buffer'],
    ]);
  });
  it('breaks when it did not move or the buffer is wrong', () => {
    table([
      [R, 'stepThenPlay', spin(20, 3), BROKEN, 'did not move'],
      [R, 'stepThenPlay', spin(20, 5), BROKEN, 'moved by 2'],
      [R, 'stepThenPlay', at(39, 4), BROKEN, 'the buffer stopped at 29'],
      [R, 'stepThenPlay', at(10, 4), BROKEN, 'moved, but no buffer though 6 were ahead'],
      [ready(LONG, K(35, 5), 3), 'stepThenPlay', spin(35, 4), BROKEN, '31 ahead, yet the spinner shows'],
    ]);
  });
});

describe('observe stepThenPlay at the latest step (rule 7)', () => {
  const R = ready(LONG, L(5), 4);
  const F = fetchingThenPlay(LONG, L(5), 4);
  const moving = { ...view(L(6), 4), ...off };
  const aboutToStart = view(L(6), 5, off);
  it('fetches first, with the same in-between pages as fetching', () => {
    table([
      [R, 'stepThenPlay', busy(L(5)), F, 'nothing yet'],
      [R, 'stepThenPlay', moving, F, 'the step was added, the index not moved yet'],
      [F, 'other', busy(L(5)), SAME, 'still nothing'],
      [F, 'other', moving, SAME, 'still moving'],
      [ready(LONG, [], -1), 'stepThenPlay', busy([]), fetchingThenPlay(LONG, [], -1), 'the first step on a fresh session'],
      [fetchingThenPlay(LONG, [], -1), 'other', { ...view([3], 0), ...off }, buffering(LONG, [3], 0, 1), 'step 0 shown on its line at once (B11), the buffer about to start'],
    ]);
  });
  it('then takes the step and starts a buffer from the new number of steps', () => {
    table([
      [F, 'other', spin(6, 5), buffering(LONG, L(6), 5, 6), 'the step shown with the spinner'],
      [F, 'other', spin(16, 5), buffering(LONG, K(16, 6), 5, 6), 'the step, then 10 loaded'],
      [F, 'other', aboutToStart, buffering(LONG, L(6), 5, 6), 'the step shown, both disabled, no spinner yet'],
      [buffering(LONG, L(6), 5, 6), 'other', aboutToStart, SAME, 'still about to start'],
      [buffering(LONG, L(6), 5, 6), 'other', spin(10, 5), buffering(LONG, K(10, 6), 5, 6), 'the buffer started'],
      [F, 'other', at(36, 5), ready(LONG, K(36, 6), 5), 'the step and a whole buffer'],
      [F, 'other', ended(L(20), 5), finished(LONG, K(20, 6), 5), 'the step, then the program ended in the buffer'],
      [R, 'stepThenPlay', spin(6, 5), buffering(LONG, L(6), 5, 6), 'all in one observation from ready'],
      [R, 'stepThenPlay', at(36, 5), ready(LONG, K(36, 6), 5), 'the step and a whole buffer from ready'],
      [ready(COUNTER, L3, 2), 'stepThenPlay', ended(COUNTER_LINES, 3), finished(COUNTER, known(COUNTER_LINES, 9, 4), 3), 'counter.c: step 3, then the end in the buffer'],
      [fetchingThenPlay(LONG, [], -1), 'other', spin(1, 0), buffering(LONG, L(1), 0, 1), 'step 0 with the spinner'],
      [buffering(LONG, L(1), 0, 1), 'other', spin(12, 0), buffering(LONG, K(12, 1), 0, 1), '11 loaded after step 0'],
      [buffering(LONG, K(12, 1), 0, 1), 'other', at(31, 0), ready(LONG, K(31, 1), 0), '30 after step 0'],
    ]);
  });
  it('ignores the action until the step arrives', () => {
    for (const action of ['forward', 'back', 'other', 'play', 'stepThenPlay', { jumpTo: [0] }]) {
      expectObserve(F, action, busy(L(5)), SAME, `still fetching (action ${show(action)})`);
      expectObserve(F, action, spin(6, 5), buffering(LONG, L(6), 5, 6), `the step arrived (action ${show(action)})`);
    }
  });
  it('ends finished when the session ended instead, and waits at an input', () => {
    table([
      [ready(HELLO, HELLO_LINES, 1), 'stepThenPlay', ended(HELLO_LINES), finished(HELLO, HELLO_LINES, 1), 'hello.c ended: nothing added'],
      [fetchingThenPlay(HELLO, HELLO_LINES, 1), 'other', ended(HELLO_LINES), finished(HELLO, HELLO_LINES, 1), 'hello.c ended while fetching'],
      [fetchingThenPlay(SUM, SUM_LINES, 1), 'other', view(SUM_LINES, 1), waiting(SUM, SUM_LINES, 1), 'no step at the input, forward enabled: waiting (mayWait true)'],
      [fetchingThenPlay(SUM, SUM_LINES, 1), 'other', spinning(SUM_LINES, 1), buffering(SUM, SUM_LINES, 1, 2), 'no step at the input: a buffer from 2'],
      [ready(SUM, SUM_LINES, 1), 'stepThenPlay', view(SUM_LINES, 1), waiting(SUM, SUM_LINES, 1), 'no step and no buffer at the input: waiting (mayWait true)'],
    ]);
  });
  it('breaks on a wrong line, no buffer or a step that did nothing', () => {
    table([
      [F, 'other', spin(5, 4), BROKEN, 'the spinner without the step fetched first: long.c reads no input'],
      [fetching(LONG, L(5), 4), 'other', { ...moving, buffering: true }, BROKEN, 'the spinner during a single fetch'],
      [F, 'other', spin(6, 5, { line: 21 }), BROKEN, 'line 21 is past long.c\'s 20 lines'],
      [F, 'other', at(6, 5), BROKEN, 'the step came, buttons back to normal, but no buffer: long.c reads no input'],
      [F, 'other', at(35, 5), BROKEN, 'only 29 after the new step'],
      [F, 'other', at(37, 5), BROKEN, '31 after the new step'],
      [F, 'other', { ...moving, backDisabled: false, forwardDisabled: false }, BROKEN, 'the fetch is over but the page never moved'],
      [fetchingThenPlay(COUNTER, L3, 2), 'other', view(L3, 2), BROKEN, 'the step did nothing and counter.c reads no input'],
      [fetchingThenPlay(LONG, [], -1), 'other', { ...view([3], 0), line: null, ...off }, BROKEN, 'step 0 arrived without its line (B11)'],
      [fetchingThenPlay(LONG, [], -1), 'other', { ...view([3], 0), line: null, ...off, index: -1 }, BROKEN, 'step 0 arrived, the index still -1 (B11)'],
    ]);
  });
});

describe('observe Play and stepThenPlay after the end (rule 9)', () => {
  it('Play changes nothing, stepThenPlay is forward', () => {
    table([
      [finished(HELLO, HELLO_LINES, 1), 'play', ended(HELLO_LINES), SAME, 'Play is disabled'],
      [finished(HELLO, HELLO_LINES, 0), 'play', ended(HELLO_LINES, 0), SAME, 'Play is disabled below the latest step too'],
      [finished(HELLO, HELLO_LINES, 0), 'stepThenPlay', ended(HELLO_LINES, 1), finished(HELLO, HELLO_LINES, 1), 'forward to step 1'],
      [finished(HELLO, HELLO_LINES, 1), 'stepThenPlay', ended(HELLO_LINES), SAME, 'forward at the end'],
      [finished(HELLO, [4, null], 0), 'stepThenPlay', ended(HELLO_LINES, 1), finished(HELLO, HELLO_LINES, 1), 'forward onto a loaded step'],
      [finished(HELLO, HELLO_LINES, 1), 'play', { ...ended(HELLO_LINES), buffering: true }, BROKEN, 'a spinner after the end'],
      [finished(HELLO, HELLO_LINES, 0), 'stepThenPlay', ended(HELLO_LINES, 0), BROKEN, 'forward below the latest step did not move'],
    ]);
  });
});

describe('observe a new session (rule 10)', () => {
  it('breaks when it shows the spinner', () => {
    expectObserve(NO_SESSION, 'other', spinning([], -1), BROKEN, 'a new session never buffers', session(1, LONG));
    expectObserve(buffering(LONG, K(20, 5), 2, 5), 'other', spinning([], -1), BROKEN, 'the old buffer\'s spinner in a new session', session(2, LONG));
    expectObserve(buffering(LONG, K(20, 5), 2, 5), 'other', BLANK, ready(LONG, [], -1, 2), 'Compile during a buffer: an empty timeline', session(2, LONG));
  });
});

describe('observe steps shown for the first time (rule 1)', () => {
  it('fills in the line, then holds it', () => {
    let s = expectObserve(ready(LONG, K(35, 5), 4), 'forward', at(35, 5), ready(LONG, K(35, 6), 5), 'step 5 shown for the first time');
    s = expectObserve(s, 'back', at(35, 4), ready(LONG, K(35, 6), 4), 'back to step 4');
    expectObserve(s, 'forward', at(35, 5), ready(LONG, K(35, 6), 5), 'step 5 on the same line again');
    expectObserve(s, 'forward', at(35, 5, { line: 4 }), BROKEN, `step 5 was first shown on line ${LONG_LINES[5]}`);
    s = expectObserve(ready(LONG, K(35, upTo(5, 10)), 10), 'back', at(35, 9), ready(LONG, K(35, upTo(5, 9, 10)), 9), 'back into a hole');
    expectObserve(s, { jumpTo: [9] }, at(35, 9, { line: 3 }), BROKEN, `step 9 was first shown on line ${LONG_LINES[9]}`);
  });
  it('fills in the variables, then holds them', () => {
    const steps = K(20, upTo(5, 19)).map((line, i) => (i === 19 ? { line, variables: ['n'] } : line));
    const s = expectObserve(finished(LONG, K(20, 5), 18), 'forward', { ...ended(L(20), 19), variables: ['n'] }, finished(LONG, steps, 19), 'the latest step shown for the first time');
    expectObserve(s, 'other', { ...ended(L(20), 19), variables: ['m'] }, BROKEN, 'step 19 was first shown with n');
  });
});

describe('observe a whole walk through long.c', () => {
  it('Play, forward, jumps, stepThenPlay and the end', () => {
    const shown = [0, 1, 2, 59, 60];
    let s = expectObserve(NO_SESSION, 'other', BLANK, ready(LONG, [], -1), 'Compile', session(1, LONG));
    for (const [action, page, expected, why] of [
      ['play', spinning([], -1), buffering(LONG, [], -1, 0), 'Play on a fresh session'],
      ['other', spin(12, 0), buffering(LONG, K(12, 1), 0, 0), 'half way: step 0 shown as soon as it arrived (B11)'],
      ['other', at(30, 0), ready(LONG, K(30, 1), 0), 'completed'],
      ['play', at(30, 0), SAME, '30 ahead'],
      [{ jumpTo: [1] }, at(30, 1), ready(LONG, K(30, 2), 1), 'ArrowRight to step 1'],
      ['play', spin(31, 1), buffering(LONG, K(31, 2), 1, 30), '29 ahead: a buffer from 30'],
      ['forward', spin(45, 2), buffering(LONG, K(45, 3), 2, 30), 'forward in the buffer'],
      ['back', spin(50, 1), buffering(LONG, K(50, 3), 1, 30), 'back in the buffer'],
      ['play', spin(55, 1), buffering(LONG, K(55, 3), 1, 30), 'Play in the buffer'],
      ['other', at(60, 1), ready(LONG, K(60, 3), 1), 'completed with 60'],
      [{ jumpTo: [59] }, at(60, 59), ready(LONG, K(60, upTo(3, 59)), 59), 'End'],
      ['stepThenPlay', busy(L(60)), fetchingThenPlay(LONG, K(60, upTo(3, 59)), 59), 'stepThenPlay at the latest step'],
      ['other', spin(61, 60), buffering(LONG, K(61, shown), 60, 61), 'step 60 with the spinner'],
      ['other', at(91, 60), ready(LONG, K(91, shown), 60), 'completed with 91'],
      [{ jumpTo: [90] }, at(91, 90), ready(LONG, K(91, [...shown, 90]), 90), 'End again'],
      ['play', spin(100, 90, { active: false }), buffering(LONG, K(100, [...shown, 90]), 90, 91), 'the program ended, spinner still on'],
      ['other', ended(LONG_LINES, 90), finished(LONG, K(100, [...shown, 90]), 90), 'the spinner went'],
      ['forward', ended(LONG_LINES, 91), finished(LONG, K(100, [...shown, 90, 91]), 91), 'step 91 after the end'],
      ['play', ended(LONG_LINES, 91), SAME, 'Play is disabled'],
    ]) s = expectObserve(s, action, page, expected, why, session(1, LONG));
  });
});

describe('mergeRuns with steps loaded but not shown (line null)', () => {
  // A run's stop: null, 'ended' or 'waiting' (2b.3).
  const run = (lines, stop = null) => ({ lines, stop });
  const merge = (known, seen) => mergeRuns(deepFreeze(known), deepFreeze(seen));
  const call = (known, seen) => `mergeRuns(${show(known)}, ${show(seen)})`;
  it('fills holes from the other run, both ways round', () => {
    for (const [known, seen, expected, why] of [
      [run([2, null, 4]), run([2, 3]), run([2, 3, 4]), 'the hole in the known run is filled'],
      [run([2, 3]), run([null, null, 4]), run([2, 3, 4]), 'the holes in the seen run are filled'],
      [run([null, 3, null]), run([2, null, 4, 5]), run([2, 3, 4, 5]), 'holes in both, at different steps'],
      [run([null, null]), run([null, 5]), run([null, 5]), 'a hole in both stays a hole'],
      [run([2, null, 4], 'ended'), run([null, 3, null]), run([2, 3, 4], 'ended'), 'the end is kept'],
      [run([2, null]), run([null, 3], 'ended'), run([2, 3], 'ended'), 'the end is learned'],
      [run([2, null], 'waiting'), run([null, 3]), run([2, 3], 'waiting'), 'the wait is kept'],
    ]) {
      const actual = merge(known, seen);
      assert.deepEqual(actual, expected, `${call(known, seen)} should be ${show(expected)} because ${why}; got ${show(actual)}`);
    }
  });
  it('is null when known lines differ or a run goes past an end', () => {
    for (const [known, seen, why] of [
      [run([2, null, 4]), run([2, 3, 5]), 'step 2 was 4, now 5'],
      [run([null, 3]), run([2, 4]), 'step 1 was 3, now 4'],
      [run([null, null], 'ended'), run([2, 3, 4]), 'past the known end'],
      [run([2, null, 4]), run([null, null], 'ended'), 'ended before a step seen earlier'],
      [run([null, null], 'waiting'), run([2, 3, 4]), 'past a known wait'],
    ]) {
      const actual = merge(known, seen);
      assert.equal(actual, null, `${call(known, seen)} should be null because ${why}; got ${show(actual)}`);
    }
  });
  it('returns the known run itself when nothing changes, else a new run', () => {
    for (const [known, seen, why] of [
      [run([2, 3, 4]), run([2, null]), 'a shorter run with a hole'],
      [run([2, null]), run([null, null]), 'holes where the known run has holes'],
      [run([2, 3], 'ended'), run([2, 3]), 'the same run, not ended yet'],
      [run([]), run([]), 'nothing at all'],
    ]) {
      const k = deepFreeze(known);
      const actual = mergeRuns(k, deepFreeze(seen));
      assert.equal(actual, k, `${call(known, seen)} should return the known object because ${why}; got ${show(actual)}`);
    }
    const k = deepFreeze(run([2, null]));
    const actual = mergeRuns(k, deepFreeze(run([2, 3])));
    assert.ok(actual !== k && actual.lines[1] === 3 && k.lines[1] === null, `${call(k, run([2, 3]))} should fill a new run and leave the known one alone; got ${show(actual)}`);
  });
});
