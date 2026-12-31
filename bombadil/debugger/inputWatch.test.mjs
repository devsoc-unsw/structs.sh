// Checkpoint 2b.3: console input and Ctrl+C as stepWatch.ts's observe sees
// them. The session carries mayWait (whether the program may be waiting for
// input now; the kit defaults it to the program's readsInput). New statuses:
// `waiting` (same fields as ready) and `stopped` (same fields as finished).
// New actions: 'input', 'interrupt', 'inputAndForward', 'playThenInput'.
import { describe, it } from 'node:test';
import {
  BLANK, BROKEN, buffering, busy, COUNTER, COUNTER_LINES, ended, expectObserve, fetching, fetchingThenPlay,
  finished, HELLO, HELLO_LINES, known, LONG, LONG_LINES, ready, SAME, session, show, spinning, stopped, SUM,
  SUM_LINES, SUM_MORE_LINES, view, waiting,
} from './stepWatchTestKit.mjs';

const L = (n) => LONG_LINES.slice(0, n);
const K = (total, shown) => known(LONG_LINES, total, shown);
const at = (n, index, extra) => view(L(n), index, extra);
const spin = (n, index, extra) => spinning(L(n), index, extra);
const L3 = COUNTER_LINES.slice(0, 3);
const off = { backDisabled: true, forwardDisabled: true };
/** A session of sum_input.c (or `program`) with mayWait set explicitly. */
const mayWait = (program = SUM) => session(1, program, true);
const mayNotWait = (program = SUM) => session(1, program, false);
/** Rows of [state, action, page, expected, why, session?]. */
const table = (rows) => {
  for (const [state, action, page, expected, why, sess] of rows) {
    if (sess === undefined) expectObserve(state, action, page, expected, why);
    else expectObserve(state, action, page, expected, `${why} (mayWait ${sess.mayWait})`, sess);
  }
};

describe('rule 1: forward at the latest step with nothing new and forward enabled', () => {
  it('is waiting when the session has mayWait, whatever the program', () => {
    table([
      [ready(SUM, SUM_LINES, 1), 'forward', view(SUM_LINES, 1), waiting(SUM, SUM_LINES, 1), 'sum_input.c waits at step 1', mayWait()],
      [fetching(SUM, SUM_LINES, 1), 'other', view(SUM_LINES, 1), waiting(SUM, SUM_LINES, 1), 'the fetch ended with nothing new', mayWait()],
      [ready(SUM, [], -1), 'forward', BLANK, waiting(SUM, [], -1), 'waiting before the first step', mayWait()],
      [ready(HELLO, HELLO_LINES, 1), 'forward', view(HELLO_LINES, 1), waiting(HELLO, HELLO_LINES, 1), 'observe uses mayWait, not program.readsInput', mayWait(HELLO)],
    ]);
  });
  it('is broken when the session has no mayWait, even for a program that reads input', () => {
    table([
      [ready(SUM, SUM_LINES, 1), 'forward', view(SUM_LINES, 1), BROKEN, 'the program cannot be waiting (say after end of input), so the step did nothing', mayNotWait()],
      [fetching(SUM, SUM_LINES, 1), 'other', view(SUM_LINES, 1), BROKEN, 'the fetch ended with nothing new and nothing to wait for', mayNotWait()],
    ]);
  });
  it('still fetches, steps or ends as before, with or without mayWait', () => {
    for (const sess of [mayWait(), mayNotWait()]) {
      table([
        [ready(SUM, SUM_LINES, 1), 'forward', busy(SUM_LINES), fetching(SUM, SUM_LINES, 1), 'both buttons disabled: still fetching', sess],
        [ready(SUM, SUM_LINES, 1), 'forward', view(SUM_MORE_LINES.slice(0, 3), 2), ready(SUM, SUM_MORE_LINES.slice(0, 3), 2), 'a new step on line 7', sess],
        [ready(SUM, SUM_LINES, 1), 'forward', ended(SUM_LINES), finished(SUM, SUM_LINES, 1), 'the program ended: finished, not stopped (rule 8)', sess],
      ]);
    }
  });
});

describe('rule 2: a buffer that is over with Play enabled', () => {
  it('with fewer than 30 steps is waiting when the session has mayWait, broken without', () => {
    table([
      [ready(SUM, [], -1), 'play', view(SUM_LINES, 0), waiting(SUM, [4, null], 0), '2 steps loaded, step 0 shown at once (B11), then it waits', mayWait()],
      [ready(SUM, [], -1), 'play', view(SUM_LINES, 0), BROKEN, 'the buffer stopped early with nothing to wait for', mayNotWait()],
      [ready(SUM, [], -1), 'play', view(SUM_LINES, -1), BROKEN, '2 steps loaded and waiting, yet no step shown (B11)', mayWait()],
      [buffering(LONG, K(10, 1), 0, 0), 'other', at(12, 0), waiting(LONG, K(12, 1), 0), '12 steps, then the spinner went: observe uses mayWait', mayWait(LONG)],
      [buffering(LONG, K(10, 1), 0, 0), 'other', at(12, 0), BROKEN, 'long.c cannot wait', mayNotWait(LONG)],
    ]);
  });
  it('with exactly 30 steps is ready, with or without mayWait', () => {
    for (const sess of [mayWait(LONG), mayNotWait(LONG)]) {
      table([[ready(LONG, [], -1), 'play', at(30, 0), ready(LONG, K(30, 1), 0), 'a full buffer of 30 on a fresh session, step 0 shown (B11)', sess]]);
    }
  });
  it('after Step forward and Play with no new step: waiting with mayWait, broken without', () => {
    table([
      [fetchingThenPlay(SUM, SUM_LINES, 1), 'other', view(SUM_LINES, 1), waiting(SUM, SUM_LINES, 1), 'no step, no buffer: it waits', mayWait()],
      [fetchingThenPlay(SUM, SUM_LINES, 1), 'other', view(SUM_LINES, 1), BROKEN, 'no step, no buffer, nothing to wait for', mayNotWait()],
      [ready(SUM, SUM_LINES, 1), 'stepThenPlay', view(SUM_LINES, 1), waiting(SUM, SUM_LINES, 1), 'both in one tick at the input', mayWait()],
      [fetchingThenPlay(SUM, SUM_LINES, 1), 'other', spinning(SUM_LINES, 1), buffering(SUM, SUM_LINES, 1, 2), 'no step: a buffer from 2 that will load nothing', mayWait()],
      [fetchingThenPlay(SUM, SUM_LINES, 1), 'other', spinning(SUM_LINES, 1), BROKEN, 'the spinner without a step first, and nothing to wait for', mayNotWait()],
    ]);
  });
});

describe('rule 3: in waiting', () => {
  const W = waiting(SUM, SUM_LINES, 1);
  it('forward at the latest step shows nothing new, or the page is still fetching', () => {
    table([
      [W, 'forward', view(SUM_LINES, 1), SAME, 'no input came: nothing new'],
      [W, 'forward', busy(SUM_LINES), SAME, 'a page still fetching (both buttons disabled) stays waiting'],
      [W, 'other', busy(SUM_LINES), SAME, 'still fetching after the click'],
      [W, 'other', view(SUM_LINES, 1), SAME, 'other changes nothing'],
      [waiting(SUM, [], -1), 'forward', BLANK, SAME, 'waiting before the first step'],
    ]);
  });
  it('forward at the latest step breaks on a new step or the end: no input came', () => {
    table([
      [W, 'forward', view(SUM_MORE_LINES.slice(0, 3), 2), BROKEN, 'a new step on line 7 without input'],
      [W, 'forward', ended(SUM_LINES), BROKEN, 'the program ended without input'],
      [W, 'other', view(SUM_MORE_LINES.slice(0, 3), 2), BROKEN, 'a new step with no click and no input'],
    ]);
  });
  it('forward below the latest step, back and jumps move as in ready and stay waiting', () => {
    table([
      [W, 'back', view(SUM_LINES, 0), waiting(SUM, SUM_LINES, 0), 'back from 1 to 0'],
      [waiting(SUM, SUM_LINES, 0), 'forward', view(SUM_LINES, 1), waiting(SUM, SUM_LINES, 1), 'forward from 0 to 1, a known step'],
      [waiting(SUM, SUM_LINES, 0), 'back', view(SUM_LINES, 0), SAME, 'back at 0'],
      [W, { jumpTo: [0] }, view(SUM_LINES, 0), waiting(SUM, SUM_LINES, 0), 'the slider moved to 0'],
      [waiting(SUM, [4, null], 0), 'forward', view(SUM_LINES, 1), waiting(SUM, SUM_LINES, 1), 'a loaded step shown for the first time on line 6'],
    ]);
  });
  it('checks buttons, active, index and line as in ready', () => {
    table([
      [W, 'other', view(SUM_LINES, 1, { backDisabled: true }), BROKEN, 'back disabled at index 1 with forward enabled'],
      [waiting(SUM, SUM_LINES, 0), 'other', view(SUM_LINES, 0, { backDisabled: false }), BROKEN, 'back enabled at index 0'],
      [W, 'other', view(SUM_LINES, 1, { active: false }), BROKEN, 'Play went off with no Ctrl+C and no end'],
      [W, 'other', view(SUM_LINES, 0), BROKEN, 'the index moved by itself'],
      [W, 'other', view(SUM_LINES, 1, { line: 9 }), BROKEN, 'step 1 was first seen on line 6'],
      [W, 'back', view(SUM_LINES, 1), BROKEN, 'back did not move'],
      [W, 'other', spinning(SUM_LINES, 1), BROKEN, 'a spinner without Play'],
    ]);
  });
  it('play: a buffer that loads nothing, back to waiting', () => {
    table([
      [W, 'play', view(SUM_LINES, 1), waiting(SUM, SUM_LINES, 1), 'the buffer is already over and loaded nothing'],
      [W, 'play', spinning(SUM_LINES, 1), buffering(SUM, SUM_LINES, 1, 2), 'the spinner shows: a buffer from 2'],
      [buffering(SUM, SUM_LINES, 1, 2), 'other', view(SUM_LINES, 1), waiting(SUM, SUM_LINES, 1), 'the spinner went with nothing loaded'],
      [W, 'play', view(SUM_MORE_LINES.slice(0, 3), 1), BROKEN, 'Play loaded a step without input'],
    ]);
  });
});

describe("rule 4: 'input' and 'inputAndForward'", () => {
  it("'input' takes waiting to ready", () => {
    table([
      [waiting(SUM, SUM_LINES, 1), 'input', view(SUM_LINES, 1), ready(SUM, SUM_LINES, 1), 'a line was sent: the program may run on'],
      [waiting(SUM, SUM_LINES, 0), 'input', view(SUM_LINES, 0), ready(SUM, SUM_LINES, 0), 'below the latest step too'],
      [waiting(SUM, [], -1), 'input', BLANK, ready(SUM, [], -1), 'before the first step'],
      [waiting(SUM, SUM_LINES, 1), 'input', view(SUM_MORE_LINES.slice(0, 3), 2), BROKEN, 'input alone adds no step'],
    ]);
  });
  it("'input' changes nothing in any other status", () => {
    table([
      [ready(SUM, SUM_LINES, 1), 'input', view(SUM_LINES, 1), SAME, 'ready'],
      [fetching(SUM, SUM_LINES, 1), 'input', busy(SUM_LINES), SAME, 'fetching, still nothing'],
      [buffering(LONG, K(10, 1), 0, 0), 'input', spin(10, 0), SAME, 'a buffer, nothing new'],
      [finished(SUM, SUM_LINES, 1), 'input', ended(SUM_LINES), SAME, 'finished'],
      [stopped(SUM, SUM_LINES, 1), 'input', ended(SUM_LINES), SAME, 'stopped'],
      [ready(SUM, SUM_LINES, 1), 'input', view(SUM_MORE_LINES.slice(0, 3), 2), BROKEN, 'input alone adds no step in ready either'],
    ]);
  });
  it("'inputAndForward' is input, then forward from ready", () => {
    const W = waiting(SUM, SUM_LINES, 1);
    const three = SUM_MORE_LINES.slice(0, 3);
    table([
      [W, 'inputAndForward', view(three, 2), ready(SUM, three, 2), 'the new step arrived', mayWait()],
      [W, 'inputAndForward', busy(SUM_LINES), fetching(SUM, SUM_LINES, 1), 'the step is being fetched', mayWait()],
      [W, 'inputAndForward', ended(SUM_LINES), finished(SUM, SUM_LINES, 1), 'end of input: the program ended (rule 8)', mayNotWait()],
      [W, 'inputAndForward', view(SUM_LINES, 1), waiting(SUM, SUM_LINES, 1), 'nothing new: still waiting (rule 1)', mayWait()],
      [W, 'inputAndForward', view(SUM_LINES, 1), BROKEN, 'nothing new and nothing to wait for (rule 1)', mayNotWait()],
      [waiting(SUM, SUM_LINES, 0), 'inputAndForward', view(SUM_LINES, 1), ready(SUM, SUM_LINES, 1), 'below the latest step: forward moves'],
      [ready(SUM, SUM_LINES, 1), 'inputAndForward', view(three, 2), ready(SUM, three, 2), 'from ready at the latest step: the new step'],
      [ready(SUM, SUM_LINES, 1), 'inputAndForward', view(SUM_LINES, 1), waiting(SUM, SUM_LINES, 1), 'from ready, nothing new', mayWait()],
      [finished(SUM, SUM_LINES, 0), 'inputAndForward', ended(SUM_LINES, 1), finished(SUM, SUM_LINES, 1), 'after the end only forward moves'],
      [finished(SUM, SUM_LINES, 1), 'inputAndForward', ended(SUM_LINES), SAME, 'after the end at the latest step: nothing'],
    ]);
  });
});

describe("rule 5: 'playThenInput' (the buffer may stop early)", () => {
  const W = waiting(SUM, SUM_LINES, 1);
  it('any number of steps from 0 to 30 is ready, with or without mayWait', () => {
    for (const sess of [mayWait(), mayNotWait()]) {
      table([
        [W, 'playThenInput', view(SUM_LINES, 1), ready(SUM, SUM_LINES, 1), 'Play asked before the input came: 0 steps', sess],
        [W, 'playThenInput', view(SUM_MORE_LINES, 1), ready(SUM, [4, 6, null, null], 1), '2 steps, then it waits again', sess],
        [ready(SUM, SUM_LINES, 1), 'playThenInput', view(SUM_MORE_LINES, 1), ready(SUM, [4, 6, null, null], 1), 'from ready', sess],
      ]);
    }
    for (const sess of [mayWait(LONG), mayNotWait(LONG)]) {
      table([
        [waiting(LONG, L(5), 4), 'playThenInput', at(20, 4), ready(LONG, K(20, 5), 4), '15 steps', sess],
        [waiting(LONG, L(5), 4), 'playThenInput', at(35, 4), ready(LONG, K(35, 5), 4), 'a full 30', sess],
        [waiting(LONG, L(5), 4), 'playThenInput', at(36, 4), BROKEN, '31 steps: more than a buffer loads', sess],
      ]);
    }
  });
  it('ends as in any buffer, and a buffer still running is buffering', () => {
    table([
      [W, 'playThenInput', ended(SUM_MORE_LINES, 1), finished(SUM, [4, 6, null, null], 1), 'end of input: 2 steps, then the end'],
      [W, 'playThenInput', ended(SUM_LINES, 1), finished(SUM, SUM_LINES, 1), 'the end with no step'],
      [waiting(LONG, L(5), 4), 'playThenInput', ended(L(34), 4), finished(LONG, K(34, 5), 4), '29 steps, then the end'],
      [waiting(LONG, L(5), 4), 'playThenInput', ended(L(35), 4), BROKEN, '30 steps and the end: a buffer that ends the program loads at most 29'],
      [W, 'playThenInput', spinning(SUM_MORE_LINES, 1), buffering(SUM, [4, 6, null, null], 1, 2), 'the spinner still shows: a buffer from 2'],
    ]);
  });
  it('changes nothing after the end (Play is disabled)', () => {
    table([
      [finished(SUM, SUM_LINES, 1), 'playThenInput', ended(SUM_LINES), SAME, 'finished'],
      [stopped(SUM, SUM_LINES, 1), 'playThenInput', ended(SUM_LINES), SAME, 'stopped'],
    ]);
  });
});

describe("rule 6: 'interrupt' (Ctrl+C)", () => {
  it('from ready, waiting, fetching and fetchingThenPlay: the same steps and index, stopped', () => {
    table([
      [ready(COUNTER, L3, 1), 'interrupt', ended(L3, 1), stopped(COUNTER, L3, 1), 'ready below the latest step'],
      [ready(COUNTER, L3, 2), 'interrupt', ended(L3), stopped(COUNTER, L3, 2), 'ready at the latest step'],
      [ready(SUM, [], -1), 'interrupt', ended([]), stopped(SUM, [], -1), 'no step yet (max -1)'],
      [waiting(SUM, SUM_LINES, 1), 'interrupt', ended(SUM_LINES), stopped(SUM, SUM_LINES, 1), 'waiting for input'],
      [waiting(SUM, SUM_LINES, 0), 'interrupt', ended(SUM_LINES, 0), stopped(SUM, SUM_LINES, 0), 'waiting, below the latest step'],
      [fetching(SUM, SUM_LINES, 1), 'interrupt', ended(SUM_LINES), stopped(SUM, SUM_LINES, 1), 'Step forward then Ctrl+C in one tick: no step added'],
      [fetching(SUM, SUM_LINES, 1), 'interrupt', { ...ended(SUM_LINES), ...off }, stopped(SUM, SUM_LINES, 1), 'both buttons still disabled for a moment'],
      [fetchingThenPlay(COUNTER, L3, 2), 'interrupt', ended(L3), stopped(COUNTER, L3, 2), 'Step forward and Play, then Ctrl+C'],
    ]);
  });
  it('also stands for Step forward and Ctrl+C in one tick at the latest step', () => {
    table([
      [ready(SUM, SUM_LINES, 1), 'interrupt', ended(SUM_LINES), stopped(SUM, SUM_LINES, 1), 'stopped before the step was fetched'],
      [ready(SUM, SUM_LINES, 1), 'interrupt', { ...ended(SUM_LINES), ...off }, stopped(SUM, SUM_LINES, 1), 'the buttons have not recovered yet'],
    ]);
  });
  it('from buffering: at least the known steps, within the buffer\'s 30', () => {
    const B = buffering(LONG, K(20, 5), 2, 5);
    table([
      [B, 'interrupt', ended(L(20), 2), stopped(LONG, K(20, 5), 2), 'stopped with the 20 steps known'],
      [B, 'interrupt', ended(L(25), 2), stopped(LONG, K(25, 5), 2), '5 more loaded before the stop'],
      [B, 'interrupt', ended(L(35), 2), stopped(LONG, K(35, 5), 2), 'the whole 30 from 5 loaded before the stop'],
      [B, 'interrupt', ended(L(36), 2), BROKEN, '31 loaded: more than a buffer loads'],
      [B, 'interrupt', ended(L(19), 2), BROKEN, 'fewer steps than known'],
      [B, 'interrupt', ended(L(20), 3), BROKEN, 'the index moved'],
      [B, 'interrupt', spin(20, 2), BROKEN, 'still active: the session must show it ended'],
      [buffering(LONG, [], -1, 0), 'interrupt', ended(L(5), 0), stopped(LONG, K(5, 1), 0), 'a fresh session\'s buffer stopped after 5 loaded: step 0 shown (B11)'],
      [buffering(LONG, K(3, 1), 0, 0), 'interrupt', ended(L(5), 0), stopped(LONG, K(5, 1), 0), 'the same, step 0 already shown'],
      [buffering(SUM, [], -1, 0), 'interrupt', ended([]), stopped(SUM, [], -1), 'a fresh session\'s buffer stopped before any step loaded'],
      [buffering(LONG, [], -1, 0), 'interrupt', ended(L(5), -1), BROKEN, '5 loaded, yet no step shown (B11)'],
    ]);
  });
  it('breaks when the session is still active, a step was added or the index or a line changed', () => {
    table([
      [ready(COUNTER, L3, 1), 'interrupt', view(L3, 1), BROKEN, 'Play still enabled after Ctrl+C'],
      [waiting(SUM, SUM_LINES, 1), 'interrupt', view(SUM_LINES, 1), BROKEN, 'still waiting after Ctrl+C'],
      [fetching(SUM, SUM_LINES, 1), 'interrupt', busy(SUM_LINES), BROKEN, 'still fetching after Ctrl+C'],
      [ready(SUM, SUM_LINES, 1), 'interrupt', ended(SUM_MORE_LINES.slice(0, 3)), BROKEN, 'a step was added'],
      [fetching(SUM, SUM_LINES, 1), 'interrupt', ended(SUM_MORE_LINES.slice(0, 3)), BROKEN, 'the fetched step arrived after all'],
      [ready(COUNTER, L3, 2), 'interrupt', ended(L3, 1), BROKEN, 'the index moved'],
      [ready(COUNTER, L3, 2), 'interrupt', { ...ended(L3), line: 6 }, BROKEN, 'step 2 was first seen on line 4'],
    ]);
  });
  it('changes nothing from finished or stopped', () => {
    table([
      [finished(HELLO, HELLO_LINES, 1), 'interrupt', ended(HELLO_LINES), SAME, 'finished'],
      [finished(HELLO, HELLO_LINES, 0), 'interrupt', ended(HELLO_LINES, 0), SAME, 'finished below the latest step'],
      [stopped(SUM, SUM_LINES, 1), 'interrupt', ended(SUM_LINES), SAME, 'stopped'],
      [stopped(SUM, [], -1), 'interrupt', ended([]), SAME, 'stopped with no step'],
    ]);
  });
});

describe('rule 7: stopped behaves like finished', () => {
  const S = stopped(COUNTER, L3, 2);
  it('moves back and forward, jumps, never fetches, Play disabled for good', () => {
    table([
      [S, 'back', ended(L3, 1), stopped(COUNTER, L3, 1), 'back from 2'],
      [stopped(COUNTER, L3, 1), 'forward', ended(L3, 2), stopped(COUNTER, L3, 2), 'forward to the latest step'],
      [S, 'forward', ended(L3), SAME, 'forward at the latest step does nothing'],
      [S, 'other', ended(L3), SAME, 'nothing happened'],
      [S, 'play', ended(L3), SAME, 'Play is disabled'],
      [S, 'stepThenPlay', ended(L3), SAME, 'only Step forward, at the latest step'],
      [stopped(COUNTER, L3, 0), 'stepThenPlay', ended(L3, 1), stopped(COUNTER, L3, 1), 'only Step forward, below the latest step'],
      [S, { jumpTo: [0] }, ended(L3, 0), stopped(COUNTER, L3, 0), 'the slider works after a stop'],
      [stopped(SUM, [], -1), 'forward', ended([]), SAME, 'stopped before any step'],
      [stopped(COUNTER, L3, 2), 'other', { ...ended(L3), ...off }, SAME, 'both buttons disabled for a moment at the latest step'],
    ]);
  });
  it('breaks as finished would', () => {
    table([
      [S, 'other', { ...ended(L3), active: true }, BROKEN, 'Play came back after the stop'],
      [S, 'forward', ended([...L3, 3], 3), BROKEN, 'a step after the stop'],
      [S, 'other', { ...ended(L3), forwardDisabled: false }, BROKEN, 'forward enabled at the latest step after the stop'],
      [stopped(COUNTER, L3, 1), 'other', { ...ended(L3, 1), forwardDisabled: true }, BROKEN, 'forward disabled below the latest step after the stop'],
      [S, 'back', ended(L3, 2), BROKEN, 'back did not move'],
      [S, 'other', { ...ended(L3), buffering: true }, BROKEN, 'a spinner after the stop'],
      [S, { jumpTo: [0] }, ended(L3, 2), BROKEN, 'the slider did not move'],
    ]);
  });
});

describe("rule 8: without 'interrupt' an ended page is finished", () => {
  it('is finished, never stopped', () => {
    table([
      [ready(COUNTER, COUNTER_LINES, 8), 'forward', ended(COUNTER_LINES), finished(COUNTER, COUNTER_LINES, 8), 'counter.c ended'],
      [fetching(SUM, SUM_LINES, 1), 'other', ended(SUM_LINES), finished(SUM, SUM_LINES, 1), 'sum_input.c ended after end of input'],
      [waiting(SUM, SUM_LINES, 1), 'inputAndForward', ended(SUM_LINES), finished(SUM, SUM_LINES, 1), 'input then forward'],
    ]);
  });
});

describe('a whole sum_input.c session with input', () => {
  it('waits, takes a line, waits again, then Ctrl+C stops it', () => {
    const sess = session(1, SUM);
    const three = SUM_MORE_LINES.slice(0, 3);
    let s = ready(SUM, [], -1);
    for (const [action, page, expected, why] of [
      ['forward', view([4], 0), ready(SUM, [4], 0), 'step 0 on line 4'],
      ['forward', view(SUM_LINES, 1), ready(SUM, SUM_LINES, 1), 'step 1 on line 6'],
      ['forward', busy(SUM_LINES), fetching(SUM, SUM_LINES, 1), 'forward at the scanf'],
      ['other', view(SUM_LINES, 1), waiting(SUM, SUM_LINES, 1), 'nothing new: waiting'],
      ['forward', view(SUM_LINES, 1), SAME, 'still nothing'],
      ['input', view(SUM_LINES, 1), ready(SUM, SUM_LINES, 1), '"2" was sent'],
      ['forward', busy(SUM_LINES), fetching(SUM, SUM_LINES, 1), 'forward fetches'],
      ['other', view(three, 2), ready(SUM, three, 2), 'step 2 on line 7'],
      ['forward', view(SUM_MORE_LINES, 3), ready(SUM, SUM_MORE_LINES, 3), 'step 3 on line 6'],
      ['forward', view(SUM_MORE_LINES, 3), waiting(SUM, SUM_MORE_LINES, 3), 'waits again'],
      ['back', view(SUM_MORE_LINES, 2), waiting(SUM, SUM_MORE_LINES, 2), 'back to step 2'],
      ['interrupt', ended(SUM_MORE_LINES, 2), stopped(SUM, SUM_MORE_LINES, 2), 'Ctrl+C'],
      ['forward', ended(SUM_MORE_LINES, 3), stopped(SUM, SUM_MORE_LINES, 3), 'forward after the stop'],
      ['forward', ended(SUM_MORE_LINES, 3), SAME, 'nothing after the stop'],
    ]) s = expectObserve(s, action, page, expected, `sum_input.c: ${why} (action ${show(action)})`, sess);
  });
});
