// shareWatch.ts: Share and the clipboard's stand-in (3a.4). The watch holds the
// share note's state (quiet, copied, failed) and how many texts the stand-in
// placed last must hold. A new arrival or leaving makes it quiet with none; a
// new stand-in starts with none and keeps the note; Share with a stand-in that
// copies or refuses adds one text, with none (missing) adds nothing but fails.
// Every state and event pair is written out by hand; inputs are frozen, and an
// event that changes nothing must return the same object.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, expectCall, expectSame, show } from './crumbsTestKit.mjs';

const { QUIET, shareShows, shareTransition } = await import('./shareWatch.ts');

const watch = (status, asked) => ({ status, asked });
const ARRIVED = { type: 'arrived' };
const PLACED = { type: 'placed' };
const shared = (mode) => ({ type: 'shared', mode });

describe('QUIET', () => {
  it('is quiet with no texts asked', () => assert.deepEqual(QUIET, watch('quiet', 0), 'a page starts with an empty note and no Share'));
});

describe('shareTransition: every state and event', () => {
  // [state, event, next state, or null for the same object]
  const table = [
    [watch('quiet', 0), ARRIVED, null],
    [watch('quiet', 0), PLACED, null],
    [watch('quiet', 0), shared('copies'), watch('copied', 1)],
    [watch('quiet', 0), shared('refuses'), watch('failed', 1)],
    [watch('quiet', 0), shared('missing'), watch('failed', 0)],
    [watch('quiet', 2), ARRIVED, watch('quiet', 0)],
    [watch('quiet', 2), PLACED, watch('quiet', 0)],
    [watch('quiet', 2), shared('copies'), watch('copied', 3)],
    [watch('quiet', 2), shared('refuses'), watch('failed', 3)],
    [watch('quiet', 2), shared('missing'), watch('failed', 2)],
    [watch('copied', 0), ARRIVED, watch('quiet', 0)],
    [watch('copied', 0), PLACED, null],
    [watch('copied', 0), shared('copies'), watch('copied', 1)],
    [watch('copied', 0), shared('refuses'), watch('failed', 1)],
    [watch('copied', 0), shared('missing'), watch('failed', 0)],
    [watch('copied', 1), ARRIVED, watch('quiet', 0)],
    [watch('copied', 1), PLACED, watch('copied', 0)],
    [watch('copied', 1), shared('copies'), watch('copied', 2)],
    [watch('copied', 1), shared('refuses'), watch('failed', 2)],
    [watch('copied', 1), shared('missing'), watch('failed', 1)],
    [watch('failed', 0), ARRIVED, watch('quiet', 0)],
    [watch('failed', 0), PLACED, null],
    [watch('failed', 0), shared('copies'), watch('copied', 1)],
    [watch('failed', 0), shared('refuses'), watch('failed', 1)],
    [watch('failed', 0), shared('missing'), null],
    [watch('failed', 3), ARRIVED, watch('quiet', 0)],
    [watch('failed', 3), PLACED, watch('failed', 0)],
    [watch('failed', 3), shared('copies'), watch('copied', 4)],
    [watch('failed', 3), shared('refuses'), watch('failed', 4)],
    [watch('failed', 3), shared('missing'), null],
  ];
  for (const [state, event, next] of table) {
    it(`${show(state)}, ${show(event)}: ${next === null ? 'the same' : show(next)}`, () => {
      if (next === null) expectSame('shareTransition', shareTransition, [{ ...state }, { ...event }], `${show(event)} changes nothing in ${show(state)}`);
      else expectCall('shareTransition', shareTransition, [{ ...state }, { ...event }], next, `${show(event)} in ${show(state)} is in the contract`);
    });
  }
});

describe('shareTransition: a game\'s Shares', () => {
  const walk = (events) => events.reduce((state, event) => shareTransition(deepFreeze(state), deepFreeze(event)), QUIET);
  it('Copied!, then a refusing stand-in, then Copied! again', () => {
    const events = [PLACED, shared('copies'), shared('copies'), PLACED, shared('refuses'), PLACED, shared('copies')];
    assert.deepEqual(walk(events), watch('copied', 1), 'the last stand-in copied once');
  });
  it('no clipboard at all keeps none asked, however often Share is clicked', () => {
    assert.deepEqual(walk([PLACED, shared('missing'), shared('missing'), shared('missing')]), watch('failed', 0), 'nothing was asked of a missing clipboard');
  });
  it('a reload after Shares is quiet again, and the stand-in is gone', () => {
    assert.deepEqual(walk([PLACED, shared('copies'), shared('refuses'), ARRIVED]), QUIET, 'a new arrival starts quiet');
  });
  it('QUIET itself is never changed', () => {
    const before = JSON.stringify(QUIET);
    walk([shared('copies'), shared('refuses'), PLACED, ARRIVED]);
    assert.equal(JSON.stringify(QUIET), before, 'QUIET is the same as before');
  });
});

describe('shareShows: whether one more Share would show', () => {
  const HIDDEN = [['failed', 'missing'], ['quiet', null], ['copied', null], ['failed', null]];
  for (const status of ['quiet', 'copied', 'failed']) {
    for (const mode of ['copies', 'refuses', 'missing', null]) {
      const shows = !HIDDEN.some(([note, stand]) => note === status && stand === mode);
      it(`the note ${status}, the stand-in ${mode ?? 'not placed'}: ${shows ? 'shows' : 'does not show'}`, () => {
        for (const asked of [0, 2]) assert.equal(shareShows(deepFreeze(watch(status, asked)), mode), shows, `${asked} asked`);
      });
    }
  }
});
