// playPlan.ts: what the playback spec's generator is doing (3a.5). The plan
// asks for a crumb (started over, then shown after it), plays its game one
// segment at a time (before a try, the try, the replay), each a list of acts
// done in turn, and chooses endings and what follows a replay by weight, those
// seen least weighing most (the moves are playMoves.test.mjs's). Plans and options
// are written out by hand; inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';

const {
  ENDINGS, ENDING_WORDS, actsOf, endingActs, endingOf, pendingChoice, planTransition, sameSegment, segmentActs, segmentOf, thenActs, thenOptions,
} = await import('./playPlan.ts');

const step = (plan, ...events) => events.reduce((now, event) => planTransition(deepFreeze(now), deepFreeze(event)), deepFreeze(structuredClone(plan)));
const asking = (from = null, startedOver = false) => ({ status: 'asking', reply: 'bubble', from, startedOver });
const game = (acts = [], segment = { kind: 'try', k: 0 }, since = null) => ({ status: 'game', arrival: 'a1', segment, acts, since });
const NEXT = { type: 'button', name: 'next' };
const BACK = { type: 'button', name: 'back' };
const HOLD = { type: 'hold', ms: 900, playing: true };
const never = () => 0;
/** The options' values with the weight each has. */
const weights = (options) => Object.fromEntries(options.map(([weight, value]) => [typeof value === 'string' ? value : show(value), weight]));
const expectSame = (plan, event, why) => {
  const frozen = deepFreeze(structuredClone(plan));
  assert.equal(planTransition(frozen, deepFreeze(event)), frozen, `${show(event)} on ${show(plan)} should change nothing: ${why}`);
};

describe('planTransition: asking for a crumb', () => {
  it('a crumb counts only once started over, and only one shown after the crumb shown then', () => {
    expectSame(asking(), { type: 'shown', arrival: 'a1' }, 'it was not started over yet');
    const over = step(asking(), { type: 'startedOver', from: 'a0' });
    assert.deepEqual(over, asking('a0', true), 'started over while a0 was shown');
    expectSame(over, { type: 'shown', arrival: 'a0' }, 'a0 was shown before it started over');
    assert.deepEqual(step(over, { type: 'shown', arrival: 'a1' }), { status: 'game', arrival: 'a1', segment: null, acts: [], since: null }, 'a1 came after');
  });
  it('started over twice keeps the first', () => expectSame(asking('a0', true), { type: 'startedOver', from: 'a1' }, 'it already started over'));
  it('started over with no crumb shown keeps the crumb it came from', () => {
    assert.deepEqual(step(asking('a3'), { type: 'startedOver', from: null }), asking('a3', true), 'from stays a3');
  });
  it('choosing from a game remembers its arrival, so the same game never counts again', () => {
    assert.deepEqual(step(game([NEXT]), { type: 'chose', reply: 'upset' }), { status: 'asking', reply: 'upset', from: 'a1', startedOver: false }, 'from the game of a1');
    assert.deepEqual(step(asking('a0', true), { type: 'chose', reply: 'avl' }), { status: 'asking', reply: 'avl', from: 'a0', startedOver: false }, 'asking again keeps from');
  });
  it('game events change nothing while asking', () => {
    for (const event of [{ type: 'planned', segment: { kind: 'try', k: 0 }, acts: [NEXT] }, { type: 'done' }, { type: 'began', at: 5 }, { type: 'replaced', acts: [NEXT] }]) {
      expectSame(asking('a0', true), event, 'there is no game');
    }
  });
});

describe('planTransition: the acts of a segment', () => {
  it('planned puts the segment and its acts in place of what was left', () => {
    assert.deepEqual(step(game([BACK], { kind: 'try', k: 0 }, 7), { type: 'planned', segment: { kind: 'replay', k: 0 }, acts: [NEXT] }), game([NEXT], { kind: 'replay', k: 0 }), 'the replay');
  });
  it('done takes the first act away and ends its hold', () => {
    assert.deepEqual(step(game([HOLD, NEXT], undefined, 100), { type: 'done' }), game([NEXT]), 'the hold was done');
    expectSame(game([]), { type: 'done' }, 'no act is left');
  });
  it('began marks when the first act began, once', () => {
    assert.deepEqual(step(game([HOLD]), { type: 'began', at: 100 }), game([HOLD], undefined, 100), 'the hold began at 100');
    expectSame(game([HOLD], undefined, 100), { type: 'began', at: 200 }, 'it began already');
    expectSame(game([]), { type: 'began', at: 200 }, 'no act is left');
  });
  it('replaced puts acts in place of the first', () => {
    assert.deepEqual(step(game([{ type: 'move' }, { type: 'end' }]), { type: 'replaced', acts: [NEXT, BACK] }), game([NEXT, BACK, { type: 'end' }]), 'the move is Next then Previous');
    assert.deepEqual(step(game([{ type: 'move' }, NEXT]), { type: 'replaced', acts: [] }), game([NEXT]), 'a move with no acts');
    expectSame(game([]), { type: 'replaced', acts: [NEXT] }, 'no act is left');
  });
  it('asking events change nothing during a game', () => {
    expectSame(game([NEXT]), { type: 'startedOver', from: 'a1' }, 'it is not asking');
    expectSame(game([NEXT]), { type: 'shown', arrival: 'a2' }, 'it is not asking');
  });
});

describe('segmentOf and sameSegment', () => {
  it('before a try, the try and the replay after it', () => {
    assert.deepEqual(segmentOf('ready', 'before', 0), { kind: 'before', k: 0 }, 'a fresh crumb');
    assert.deepEqual(segmentOf('running', null, 1), { kind: 'try', k: 1 }, 'the second try');
    assert.deepEqual(segmentOf('ready', 'after', 2), { kind: 'replay', k: 1 }, 'after the second try');
    assert.deepEqual(segmentOf('over', null, 3), { kind: 'replay', k: 2 }, 'after the third');
    assert.deepEqual(segmentOf('ready', 'before', 2), { kind: 'before', k: 2 }, 'swapped after the second try');
  });
  it('compares kind and try', () => {
    assert.equal(sameSegment({ kind: 'try', k: 1 }, { kind: 'try', k: 1 }), true);
    assert.equal(sameSegment({ kind: 'try', k: 1 }, { kind: 'try', k: 2 }), false);
    assert.equal(sameSegment({ kind: 'try', k: 1 }, { kind: 'replay', k: 1 }), false);
    assert.equal(sameSegment(null, { kind: 'try', k: 0 }), false);
  });
});

describe('endingOf', () => {
  it('is a way seen least', () => {
    const seen = (word) => (word === ENDING_WORDS.nearPlay ? 0 : 2);
    assert.equal(endingOf(seen, (list) => list[0]), 'nearPlay', 'only Play until the end was never seen');
    const picked = [];
    endingOf(never, (list) => { picked.push(...list); return list[0]; });
    assert.deepEqual(picked, [...ENDINGS], 'all five when none was seen');
  });
});

describe('thenOptions', () => {
  it('once over, only the next crumb', () => assert.deepEqual(thenOptions(true, never), [[1, 'nextCrumb']]));
  it('else a swap, Run at once or Run while it plays, those seen least weighing 6', () => {
    const seen = (word) => (word === 'runWhilePlaying' ? 0 : 1);
    assert.deepEqual(weights(thenOptions(false, seen)), { swap: 1, run: 1, runPlaying: 6 }, 'Run while it plays was never seen');
  });
});

describe('the acts', () => {
  const at = { speed: '3×', firstPause: false, holdMs: 1000 };
  it('of each move', () => {
    assert.deepEqual(actsOf('pause', { ...at, firstPause: true }), [{ type: 'button', name: 'play' }, { type: 'hold', ms: 1200, playing: false }], 'the first pause is held 1.2s');
    assert.deepEqual(actsOf('pause', at), [{ type: 'button', name: 'play' }], 'later pauses are not');
    assert.deepEqual(actsOf('nextTwice', at), [NEXT, NEXT]);
    assert.deepEqual(actsOf('backAfterNext', at), [NEXT, BACK]);
    assert.deepEqual(actsOf('earlier', at), [{ type: 'rail', at: 'earlier' }]);
    assert.deepEqual(actsOf('play', at), [{ type: 'hold', ms: 1000, playing: true }]);
    assert.deepEqual(actsOf('speed', { ...at, holdMs: 800 }), [{ type: 'menu' }, { type: 'choose', speed: '3×' }, { type: 'hold', ms: 1500, playing: true }], 'plays 1.5s after');
    assert.deepEqual(actsOf('toEnd', at), [{ type: 'button', name: 'end' }]);
  });
  it('of each ending', () => {
    assert.deepEqual(endingActs('gameSkip', null), [{ type: 'gameSkip' }]);
    assert.deepEqual(endingActs('dragEnd', null), [{ type: 'drag', to: 'pastEnd' }]);
    assert.deepEqual(endingActs('nearNext', null), [{ type: 'rail', at: 'nearEnd' }, { type: 'untilEnd', by: 'next' }]);
    assert.deepEqual(endingActs('nearPlay', '2×'), [{ type: 'menu' }, { type: 'choose', speed: '2×' }, { type: 'rail', at: 'nearEnd' }, { type: 'untilEnd', by: 'play' }], 'faster first');
    assert.deepEqual(endingActs('toolbarEnd', '2×'), [{ type: 'button', name: 'end' }], 'Skip to the end needs no speed');
  });
  it('after a replay', () => {
    assert.deepEqual(thenActs('runPlaying'), [{ type: 'hold', ms: 300, playing: true }, { type: 'run' }], 'it plays first');
    assert.deepEqual(thenActs('nextCrumb'), [{ type: 'nextCrumb' }]);
  });
  it('of each segment', () => {
    assert.deepEqual(segmentActs({ kind: 'before', k: 0 }, { swap: true, moves: 3, rest: false }), [{ type: 'swap' }, { type: 'run' }]);
    assert.deepEqual(segmentActs({ kind: 'before', k: 1 }, { swap: false, moves: 3, rest: true }), [{ type: 'run' }]);
    assert.deepEqual(segmentActs({ kind: 'try', k: 0 }, { swap: true, moves: 2, rest: true }), [HOLD, { type: 'move' }, { type: 'move' }, { type: 'end' }], 'plays a while first');
    assert.deepEqual(segmentActs({ kind: 'replay', k: 0 }, { swap: true, moves: 1, rest: true }), [{ type: 'hold', ms: 2000, playing: false }, { type: 'move' }, { type: 'then' }], 'rests first');
    assert.deepEqual(segmentActs({ kind: 'replay', k: 1 }, { swap: true, moves: 1, rest: false }), [{ type: 'move' }, { type: 'then' }]);
  });
});

describe('pendingChoice', () => {
  const CHOOSE = deepFreeze({ type: 'choose', speed: '2×' });
  const HOLDS = deepFreeze({ type: 'hold', ms: 1500, playing: true });
  it('is the speed still to be chosen from an open list when a try ends', () => {
    assert.deepEqual(pendingChoice([CHOOSE, HOLDS], true), [CHOOSE], 'only the choice, not the playing after it');
  });
  it('is nothing with the list closed, or when no speed comes next', () => {
    assert.deepEqual(pendingChoice([CHOOSE, HOLDS], false), []);
    assert.deepEqual(pendingChoice([HOLDS, CHOOSE], true), []);
    assert.deepEqual(pendingChoice([], true), []);
  });
});
