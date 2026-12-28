// Moving the slider while a single step is fetched, as stepWatch.ts's observe
// sees it (B10): in the same tick as Step forward (stepThenJumpTo) or later
// (jumpTo). The page stays on the step chosen once the new step has arrived;
// only at the step the fetch started from does it move on.
import { describe, it } from 'node:test';
import {
  BROKEN, busy, COUNTER, COUNTER_LINES, ended, expectObserve, fetching, finished, HELLO, HELLO_LINES, known,
  LONG, LONG_LINES, ready, SAME, session, stopped, SUM, SUM_LINES, view, waiting,
} from './stepWatchTestKit.mjs';

const L3 = COUNTER_LINES.slice(0, 3);
const L4 = COUNTER_LINES.slice(0, 4);
/** counter.c with step 3 arrived but not shown. */
const L4_UNSEEN = [...L3, null];
const HOME = { stepThenJumpTo: [0] };
const off = { backDisabled: true, forwardDisabled: true };
const table = (rows) => rows.forEach(([state, action, page, expected, why]) => expectObserve(state, action, page, expected, why));

describe('observe Step forward and a slider jump in one tick at the latest step', () => {
  const R = ready(COUNTER, L3, 2);
  it('stays on the step chosen, with the new step loaded', () => {
    table([
      [R, HOME, view(L4, 0), ready(COUNTER, L4_UNSEEN, 0), 'the step arrived, the page stayed at 0'],
      [R, { stepThenJumpTo: [1] }, view(L4, 1), ready(COUNTER, L4_UNSEEN, 1), 'ArrowLeft to 1'],
      [R, { stepThenJumpTo: [0, 1] }, view(L4, 1), ready(COUNTER, L4_UNSEEN, 1), 'halfway between 0 and 1'],
      [ready(LONG, known(LONG_LINES, 9, 3), 8), { stepThenJumpTo: [5] }, view(LONG_LINES.slice(0, 10), 5), ready(LONG, known(LONG_LINES, 10, [0, 1, 2, 5]), 5), 'onto a step a buffer loaded, shown for the first time'],
    ]);
  });
  it('is fetching at the step chosen until the new step has arrived', () => {
    table([
      [R, HOME, busy(L3, 0), fetching(COUNTER, L3, 0), 'nothing yet'],
      [fetching(COUNTER, L3, 0), 'other', busy(L3, 0), SAME, 'still nothing'],
      [fetching(COUNTER, L3, 0), 'other', view(L4, 0), ready(COUNTER, L4_UNSEEN, 0), 'the step arrived'],
    ]);
  });
  it('moves on when the slider stayed on, or went back to, the latest step', () => {
    table([
      [R, { stepThenJumpTo: [2] }, view(L4, 3), ready(COUNTER, L4, 3), 'End changes nothing'],
      [R, { stepThenJumpTo: [1, 2] }, view(L4, 3), ready(COUNTER, L4, 3), 'halfway, landed on the latest'],
      [R, { stepThenJumpTo: [1, 2] }, view(L4, 1), ready(COUNTER, L4_UNSEEN, 1), 'halfway, landed below it'],
      [R, { stepThenJumpTo: [2] }, busy(L3), fetching(COUNTER, L3, 2), 'nothing yet'],
      [ready(COUNTER, L3.slice(0, 1), 0), HOME, view(L3.slice(0, 2), 1), ready(COUNTER, L3.slice(0, 2), 1), 'Home at the only step'],
    ]);
  });
  it('stays on the step chosen when the program ended, was stopped or waits for input instead', () => {
    table([
      [ready(HELLO, HELLO_LINES, 1), HOME, ended(HELLO_LINES, 0), finished(HELLO, HELLO_LINES, 0), 'hello.c ended'],
      [fetching(COUNTER, L3, 0), 'interrupt', ended(L3, 0), stopped(COUNTER, L3, 0), 'Ctrl+C'],
      [ready(SUM, SUM_LINES, 1), HOME, view(SUM_LINES, 0), waiting(SUM, SUM_LINES, 0), 'sum_input.c waits'],
      [waiting(SUM, SUM_LINES, 1), HOME, view(SUM_LINES, 0), waiting(SUM, SUM_LINES, 0), 'sum_input.c still waits'],
    ]);
  });
  it('takes the step or the end at once, and gives the buttons time to come back (stepControlsRecover limits it)', () => {
    const walk = (state, rows) => rows.reduce((s, [action, page, expected, why]) => expectObserve(s, action, page, expected, why), state);
    const arrived = ready(COUNTER, L4_UNSEEN, 0);
    const added = walk(R, [
      [HOME, view(L4, 0, off), arrived, 'the step was added, the buttons still disabled'],
      ['other', view(L4, 0, off), SAME, 'still disabled'],
    ]);
    expectObserve(added, 'other', view(L4, 0), SAME, 'the buttons are back');
    expectObserve(added, 'other', view(L3, 0), BROKEN, 'the step that had arrived is gone');
    expectObserve(added, 'other', view(L4, 1), BROKEN, 'B10, once the buttons are back');
    const unseen = expectObserve(ready(LONG, known(LONG_LINES, 9, [8]), 8), HOME, view(LONG_LINES.slice(0, 10), 0, off), ready(LONG, known(LONG_LINES, 10, [0, 8]), 0), 'step 0 shown for the first time, the buttons still disabled');
    expectObserve(unseen, 'other', view(LONG_LINES.slice(0, 10), 0, { line: 4 }), BROKEN, `step 0 was first shown on line ${LONG_LINES[0]}`);
    walk(ready(HELLO, HELLO_LINES, 1), [
      [HOME, { ...ended(HELLO_LINES, 0), ...off }, finished(HELLO, HELLO_LINES, 0), 'hello.c ended, the buttons still disabled'],
      ['other', { ...ended(HELLO_LINES, 0), ...off }, SAME, 'still disabled'],
      ['other', ended(HELLO_LINES, 0), SAME, 'the buttons are back'],
    ]);
  });
  it('breaks when the page ends anywhere else', () => {
    table([
      [R, HOME, view(L4, 1), BROKEN, 'B10: moved on from the step chosen'],
      [R, HOME, view(L4, 3), BROKEN, 'the new step shown'],
      [R, { stepThenJumpTo: [1] }, view(L4, 2), BROKEN, 'B10 from step 1'],
      [R, { stepThenJumpTo: [2] }, view(L4, 2), BROKEN, 'never moved on from the latest step'],
      [R, HOME, view(L4, 0, { line: 3 }), BROKEN, `step 0 was first shown on line ${COUNTER_LINES[0]}`],
      [R, HOME, view(COUNTER_LINES.slice(0, 5), 0), BROKEN, 'two steps arrived'],
      [R, HOME, view(L3, 0), BROKEN, 'the step did nothing and counter.c reads no input'],
      [R, HOME, view(L4, 1, off), BROKEN, 'B10, the buttons still disabled'],
      [fetching(COUNTER, L3, 0), 'other', view(L4, 1), BROKEN, 'B10, seen after a fetching page'],
    ]);
  });
});

describe('observe a slider jump while a step is fetched', () => {
  const F = fetching(COUNTER, L3, 2);
  it('ends on the step jumped to once the new step has arrived', () => {
    table([
      [F, { jumpTo: [0] }, busy(L3, 0), fetching(COUNTER, L3, 0), 'still fetching'],
      [F, { jumpTo: [0] }, view(L4, 0), ready(COUNTER, L4_UNSEEN, 0), 'the step arrived'],
      [fetching(COUNTER, L3, 0), { jumpTo: [1] }, busy(L3, 1), fetching(COUNTER, L3, 1), 'a second jump'],
      [fetching(COUNTER, L3, 0), { jumpTo: [2] }, view(L4, 3), ready(COUNTER, L4, 3), 'back to the latest step, then on'],
      [F, { jumpTo: [0] }, view(L4, 1), BROKEN, 'B10'],
      [F, { jumpTo: [0] }, view(L4, 3), BROKEN, 'the jump was lost'],
    ]);
  });
});

describe('observe Step forward and a slider jump where no step is fetched', () => {
  it('is only the jump', () => {
    table([
      [ready(COUNTER, L4, 1), HOME, view(L4, 0), ready(COUNTER, L4, 0), 'below the latest step'],
      [finished(HELLO, HELLO_LINES, 1), HOME, ended(HELLO_LINES, 0), finished(HELLO, HELLO_LINES, 0), 'after the end'],
      [ready(COUNTER, L4, 1), HOME, view(L4, 1), BROKEN, 'the slider did not move'],
    ]);
  });
});

describe('observe a walk with the slider moved during fetches', () => {
  it('counter.c: Home during a fetch, forward again, End, then to the end', () => {
    let s = ready(COUNTER, L3, 2);
    for (const [action, page, expected, why] of [
      [HOME, view(L4, 0), ready(COUNTER, L4_UNSEEN, 0), 'step 3 arrived behind the view'],
      ['forward', view(L4, 1), ready(COUNTER, L4_UNSEEN, 1), 'forward through known steps'],
      [{ jumpTo: [3] }, view(L4, 3), ready(COUNTER, L4, 3), 'End shows step 3 for the first time'],
      ['back', view(L4, 2), ready(COUNTER, L4, 2), 'back'],
    ]) s = expectObserve(s, action, page, expected, why, session(1, COUNTER));
  });
});
