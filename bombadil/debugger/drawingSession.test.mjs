// drawingSession.ts: how far one session of the drawing spec is (none,
// stepping, ended), the drawings compared in it, and when it may be left.
import { describe, it } from 'node:test';
import { expectCall, expectSameFirst, load } from './configTestKit.mjs';

const { NO_DRAWING_SESSION, drawingSessionTransition, isSessionDone } = await load('./drawingSession.ts');

const NONE = { status: 'none' };
const stepping = (compared, known = false) => ({ status: 'stepping', known, compared });
const ended = (compared, known = false) => ({ status: 'ended', known, compared });
const COMPILED = { type: 'compiled' };
const COMPARED = { type: 'compared' };
const ENDED = { type: 'ended' };
const started = (known) => ({ type: 'started', known });

const next = (state, event, expected, why) => expectCall('drawingSessionTransition', drawingSessionTransition, [state, event], expected, why);
const same = (state, event, why) => expectSameFirst('drawingSessionTransition', drawingSessionTransition, [state, event], why);

describe('drawingSessionTransition', () => {
  it('Compile drops the session from any stage', () => {
    for (const state of [NONE, stepping(3), ended(9, true)]) next(state, COMPILED, NONE, 'the page empties its timeline on Compile');
  });
  it('a session starts once, with nothing compared', () => {
    next(NO_DRAWING_SESSION, started(true), stepping(0, true), 'it is an unedited known program');
    next(NO_DRAWING_SESSION, started(false), stepping(0), 'it is a generated program');
    for (const state of [stepping(3), ended(9)]) same(state, started(true), 'it has started already');
  });
  it('comparisons are counted while there is a session, also after its end', () => {
    same(NONE, COMPARED, 'the empty drawing after Compile belongs to no session');
    next(stepping(3), COMPARED, stepping(4), 'one more drawing was compared');
    next(ended(3, true), COMPARED, ended(4, true), 'steps back and slider moves compare too');
  });
  it('the end is reached once, and keeps the count', () => {
    next(stepping(3, true), ENDED, ended(3, true), 'its last step was reached');
    same(ended(3), ENDED, 'it had ended already');
    same(NONE, ENDED, 'there is no session to end');
  });
});

describe('isSessionDone', () => {
  const done = (state, expected, why) => expectCall('isSessionDone', isSessionDone, [state], expected, why);
  it('needs 12 comparisons before the end', () => {
    done(NONE, false, 'nothing has started');
    done(stepping(11), false, 'its end was not reached, so it goes on');
    done(stepping(12), true, 'enough was compared without the end');
    done(stepping(11, true), false, 'a known program must also get on to its end');
  });
  it('needs 8 after the end, or 4 for a known program', () => {
    done(ended(7), false, 'the steps are all there, so more moves are cheap');
    done(ended(8), true, 'enough was compared');
    done(ended(3, true), false, 'a known program has few lines to compare, but these are too few');
    done(ended(4, true), true, 'enough for a known program');
  });
});
