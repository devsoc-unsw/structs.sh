// The line of a step while another file is open (B8): the page highlights
// none, so stepWatch.ts's observe gets line 'hidden'. It then compares no
// line, but everything else as strictly as ever, and the line again once the
// session's own file is back.
import { describe, it } from 'node:test';
import {
  BLANK, BROKEN, buffering, busy, COUNTER, COUNTER_LINES, ended, expectObserve, fetching, finished, known, LONG,
  LONG_LINES, ready, SAME, session, spinning, stopped, view,
} from './stepWatchTestKit.mjs';

const L3 = COUNTER_LINES.slice(0, 3);
const L4 = COUNTER_LINES.slice(0, 4);
/** The fourth step added while its line was hidden. */
const L3_UNSEEN = [...L3, null];
const HIDDEN = { line: 'hidden' };
const hidden = (page) => ({ ...page, ...HIDDEN });
/** Rows of [state, action, page, expected, why, session?]. */
const table = (rows) => rows.forEach((row) => expectObserve(...row));

describe('a hidden line', () => {
  it('contradicts no step, whatever its line was', () => {
    table([
      [ready(COUNTER, L3, 2), 'other', hidden(view(L3, 2)), SAME, 'another file was opened at step 2'],
      [ready(COUNTER, L3, 2), 'back', hidden(view(L3, 1)), ready(COUNTER, L3, 1), 'stepping back works; line 3 is remembered'],
      [finished(COUNTER, L3, 2), 'other', hidden(ended(L3)), SAME, 'also after the session finished'],
      [stopped(COUNTER, L3, 2), 'back', hidden(ended(L3, 1)), stopped(COUNTER, L3, 1), 'and after Ctrl+C'],
      [ready(COUNTER, L3, 2), { jumpTo: [0] }, hidden(view(L3, 0)), ready(COUNTER, L3, 0), 'the slider jumped to step 0'],
    ]);
  });
  it('leaves a new step\'s line unknown', () => {
    table([
      [ready(COUNTER, L3, 2), 'forward', hidden(view(L4, 3)), ready(COUNTER, L3_UNSEEN, 3), 'step 3 arrived'],
      [ready(COUNTER, [], -1), 'forward', hidden(view([2], 0)), ready(COUNTER, [null], 0), 'the first step arrived'],
      [ready(COUNTER, [], -1), 'forward', hidden(view([2], 0, { forwardDisabled: true })), ready(COUNTER, [null], 0), 'the first step shown at once (B11), the buttons still catching up'],
    ]);
  });
  it('allows a session to start and to wait for its first step', () => {
    table([
      [ready(COUNTER, L3, 2), 'other', hidden(BLANK), ready(COUNTER, [], -1, 2), 'another file was opened while compiling', session(2, COUNTER)],
      [ready(COUNTER, [], -1), 'forward', hidden(busy([])), fetching(COUNTER, [], -1), 'the first step is being fetched'],
      [fetching(COUNTER, L3, 2), 'other', hidden(view(L4, 2, { backDisabled: true, forwardDisabled: true })), SAME, 'step 3 was added, not shown yet'],
      [ready(LONG, [], -1), 'play', hidden(spinning(LONG_LINES.slice(0, 5), 0, { forwardDisabled: false })), buffering(LONG, known(LONG_LINES, 5, 0), 0, 0), 'step 0 shown as soon as it arrived (B11), its line still unknown'],
    ]);
  });
  it('hides nothing else: a wrong step, end, button or buffer still breaks', () => {
    table([
      [ready(COUNTER, L3, 2), 'other', hidden(view(L3, 1)), BROKEN, 'the index moved by itself'],
      [ready(COUNTER, L3, 2), 'back', hidden(view(L3, 2)), BROKEN, 'Step back did nothing'],
      [ready(COUNTER, L3, 2), 'other', hidden(view(L4, 2)), BROKEN, 'a step was added by itself'],
      [ready(COUNTER, L3, 2), 'forward', hidden(view(L3, 2)), BROKEN, 'Step forward did nothing'],
      [ready(COUNTER, L3, 1), { jumpTo: [0] }, hidden(view(L3, 2)), BROKEN, 'the slider landed elsewhere'],
      [ready(COUNTER, L3, 2), 'other', hidden(ended(L3)), BROKEN, 'the session ended by itself'],
      [finished(COUNTER, L3, 2), 'other', hidden(view(L3, 2)), BROKEN, 'the ended session runs again'],
      [ready(COUNTER, L3, 1), 'other', hidden(view(L3, 1, { backDisabled: true })), BROKEN, 'Step back is disabled at step 1'],
      [ready(COUNTER, L3, 2), 'other', hidden(spinning(L3, 2)), BROKEN, 'a buffer started by itself'],
      [ready(COUNTER, [], -1), 'forward', hidden(view([2], -1, { forwardDisabled: true })), BROKEN, 'the first step arrived, the slider still at -1 (B11)'],
      [ready(LONG, [], -1), 'play', hidden(spinning(LONG_LINES.slice(0, 5), -1)), BROKEN, '5 steps loaded, the slider still at -1 (B11)'],
    ]);
  });
});

describe('the session\'s own file open again', () => {
  it('must highlight the step\'s remembered line', () => {
    table([
      [ready(COUNTER, L3, 2), 'other', view(L3, 2), SAME, 'line 4 is back'],
      [ready(COUNTER, L3, 2), 'other', view(L3, 2, { line: null }), BROKEN, 'the highlight did not come back'],
      [ready(COUNTER, L3, 2), 'other', view(L3, 2, { line: 3 }), BROKEN, 'step 2 was on line 4'],
      [finished(COUNTER, L3, 2), 'other', { ...ended(L3), line: null }, BROKEN, 'the highlight must come back after the end too'],
    ]);
  });
  it('fills in the line of a step first shown while it was hidden', () => {
    table([
      [ready(COUNTER, L3_UNSEEN, 3), 'other', view(L4, 3), ready(COUNTER, L4, 3), 'step 3 is on line 3'],
      [ready(COUNTER, L3_UNSEEN, 3), 'other', view(L4, 3, { line: null }), BROKEN, 'a shown step has a line'],
      [ready(COUNTER, L3_UNSEEN, 3), 'other', view(L4, 3, { line: COUNTER.lineCount + 1 }), BROKEN, 'counter.c has 7 lines'],
      [ready(COUNTER, [null], 0), 'other', view([2], 0, { line: null }), BROKEN, 'the first step was never shown'],
    ]);
  });
  it('accepts the next step on its way before that line was seen', () => {
    const moving = { backDisabled: true, forwardDisabled: true };
    table([
      [ready(COUNTER, L3_UNSEEN, 3), 'forward', view(COUNTER_LINES.slice(0, 5), 3, moving), fetching(COUNTER, L3_UNSEEN, 3), 'step 4 was added, step 3 still shown'],
      [ready(COUNTER, L3_UNSEEN, 3), 'forward', view(COUNTER_LINES.slice(0, 5), 3, { ...moving, line: null }), BROKEN, 'step 3 is still shown, so it has a line'],
      [ready(COUNTER, L3_UNSEEN, 3), 'forward', view(COUNTER_LINES.slice(0, 5), 3, { ...moving, line: COUNTER.lineCount + 1 }), BROKEN, 'counter.c has 7 lines'],
    ]);
  });
});
