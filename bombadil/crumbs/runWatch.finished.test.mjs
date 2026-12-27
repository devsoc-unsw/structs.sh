// runWatch.ts, coming back to a finished game (3a.4): `shown` may carry the
// game the player already finished, its last arrangement and its three tries.
// From loading it puts the watch straight into over, with an empty live line;
// with no finished game (absent or null) it is a fresh game, as in 3a.3. It
// throws unless there are exactly three tries. States are written out by hand;
// every input is deep-frozen, so a function that mutates one throws.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ARRAY_NAMES, START_OF, deepFreeze, expectCall, expectSame, show } from './crumbsTestKit.mjs';
import { AWAY, GAMES, LOADING, free, missed, over, plain, ready, running, solved } from './endTestKit.mjs';

const { MOST_TRIES, runTransition } = await import('./runWatch.ts');

const NAMES = [...ARRAY_NAMES, ...ARRAY_NAMES.map((name) => `slow-${name}`)];
const shown = (reply, finished) => (finished === undefined ? { type: 'shown', reply } : { type: 'shown', reply, finished });
const next = (state, event, expected, why) => expectCall('runTransition', runTransition, [state, event], expected, why);
const same = (state, event, why) => expectSame('runTransition', runTransition, [state, event], why);
const throwsOn = (state, event, why) =>
  assert.throws(() => runTransition(deepFreeze(state), deepFreeze(event)), Error, `runTransition(${show(state)}, ${show(event)}) should throw: ${why}`);

/** A last arrangement for each crumb, other than its first, by hand (locked slots kept). */
const LAST_OF = {
  quicksort: [8, 1, 5, 3, 2, 6, 4, 7],
  undated: [8, 1, 5, 3, 2, 6, 4, 7],
  bubble: [4, 2, 8, 1, 5, 3, 7, 6],
  insertion: [5, 3, 2, 6, 7, 1, 4, 8],
  avl: [5, 1, 2, 8, 6, 7, 3, 4],
  'forced-order': [6, 3, 9, 5, 1, 2, 4, 7, 8, 10],
  upset: [3, 2, 8, 13, 14, 1, 10, 9, 6, 12, 11, 7, 4, 5],
};
const game = (reply) => ({ values: LAST_OF[plain(reply)], tries: GAMES[plain(reply)] });

describe('shown with a finished game', () => {
  it('MOST_TRIES is still 3', () => assert.equal(MOST_TRIES, 3, 'a game has three tries'));

  it('from loading, puts every array reply straight into over, slots frozen on the last arrangement and an empty live line', () => {
    for (const name of NAMES) {
      const tries = GAMES[plain(name)];
      next(LOADING, shown(name, game(name)), { status: 'over', board: free(name, LAST_OF[plain(name)], ''), tries }, `${name} was finished, so it comes back over with its own tries`);
    }
  });

  it('keeps the tries in their order, a best try that is not the last and all-missed games too', () => {
    const allMissed = [missed('Took 5 passes — needed 4'), missed('Took 1 pass — needed 4'), missed('Took 3 passes — needed 4')];
    const bestFirst = [solved(11, true), solved(9, false), missed('Took 5 passes — needed 4')];
    for (const tries of [allMissed, bestFirst]) {
      next(LOADING, shown('bubble', { values: START_OF.bubble, tries }), over('bubble', tries), `the tries come back as they were: ${show(tries)}`);
    }
  });

  it('with no finished game, absent or null, is a fresh game as before', () => {
    for (const name of NAMES) {
      const fresh = ready(name, [], 'before');
      next(LOADING, shown(name), fresh, `${name} with no finished game starts from its first arrangement`);
      next(LOADING, shown(name, null), fresh, `${name} with finished null starts from its first arrangement`);
    }
  });

  it('throws unless there are exactly three tries', () => {
    const tried = solved(30, false);
    for (const count of [0, 1, 2, 4, 5]) {
      const tries = Array.from({ length: count }, () => tried);
      throwsOn(LOADING, shown('quicksort', { values: START_OF.quicksort, tries }), `a finished game has three tries, not ${count}`);
    }
  });

  it('changes nothing in any state but loading', () => {
    const states = {
      away: AWAY,
      ready: ready('quicksort', [solved(30, false)], 'after'),
      running: running('quicksort', [solved(30, false)], true),
      over: over('quicksort', GAMES.quicksort),
    };
    for (const [name, state] of Object.entries(states)) {
      same(state, shown('bubble', game('bubble')), `shown counts only while loading, not while ${name}`);
      same(state, shown('quicksort', game('quicksort')), `shown counts only while loading, not while ${name}, even for its own reply`);
      same(state, shown('bubble', null), `shown with finished null counts only while loading, not while ${name}`);
    }
  });

  it('a game that came back over stays over: clicks, Run, Skip and steps change nothing; a reload or leaving start again', () => {
    const back = runTransition(deepFreeze(LOADING), deepFreeze(shown('bubble', game('bubble'))));
    assert.deepEqual(back, over('bubble', GAMES.bubble, LAST_OF.bubble), 'bubble comes back over');
    const nothing = [
      ...LAST_OF.bubble.map((value) => ({ type: 'clicked', value })),
      { type: 'ran' }, { type: 'skipped' }, { type: 'stepped', step: 3, of: 48 }, { type: 'stepped', step: 48, of: 48 },
      shown('bubble', game('bubble')), shown('bubble'),
    ];
    for (const event of nothing) same(back, event, `bubble came back over, so ${show(event)} changes nothing`);
    next(back, { type: 'arrived' }, LOADING, 'a reload starts again');
    next(back, { type: 'left' }, AWAY, 'leaving forgets the game');
  });

  it('a reload of a finished game comes back over again, and the same again after that', () => {
    let state = AWAY;
    for (let round = 0; round < 3; round += 1) {
      state = runTransition(deepFreeze(state), deepFreeze({ type: 'arrived' }));
      assert.deepEqual(state, LOADING, `round ${round}: the page mounts`);
      state = runTransition(state, deepFreeze(shown('avl', game('avl'))));
      assert.deepEqual(state, over('avl', GAMES.avl, LAST_OF.avl), `round ${round}: avl comes back over`);
    }
  });

  it('does not change the finished game it was given', () => {
    const given = deepFreeze(game('upset'));
    const before = JSON.stringify(given);
    const state = runTransition(LOADING, deepFreeze(shown('upset', given)));
    assert.equal(JSON.stringify(given), before, 'the finished game is the same as before');
    assert.deepEqual(state.board.values, LAST_OF.upset, 'the slots hold the last arrangement');
    assert.deepEqual(state.tries, GAMES.upset, 'the tries are the finished game\'s');
  });
});
