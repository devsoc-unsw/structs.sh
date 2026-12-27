// playMoves.ts: which move the playback spec's generator makes on the toolbar
// (3a.5). A move is owed until the run made it from where the toolbar is
// (playing, paused, the end) with as many stages, and in this part of the game
// (a try, a replay, once over); what is owed weighs most, and so does getting
// to where a move is still owed. New speeds come first until four were chosen,
// and weigh more until all eleven were. Options are written out by hand;
// inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze } from './crumbsTestKit.mjs';

const { REPLAY_MOVES, TRY_MOVES, belowFirst, goesAway, leastStages, moveOptions, pairWord, speedOptions, useOf, useWords } = await import('./playMoves.ts');
const { SPEEDS } = await import('./speedChoice.ts');

const never = () => 0;
const always = () => 1;
/** Everything was seen but these words. */
const allBut = (...words) => (word) => (words.includes(word) ? 0 : 1);
const AT = { from: 'playing', stages: 'one', phase: 'replay', exact: true, farFromEnd: true, slowNext: false, backAtEnd: true, kept: true, below: false };
const at = (changes = {}) => deepFreeze({ ...AT, ...changes });
const weights = (options) => Object.fromEntries(options.map(([weight, value]) => [value, weight]));
const offered = (changes, seen = never) => weights(moveOptions(seen, at(changes)));

describe('the words of a use of the toolbar', () => {
  it('Play is Pause while playing and Replay at the end; the rest keep their names', () => {
    assert.equal(useOf('play', 'playing'), 'pause');
    assert.equal(useOf('play', 'paused'), 'play');
    assert.equal(useOf('play', 'complete'), 'replay');
    assert.equal(useOf('back', 'complete'), 'back');
  });
  it('tell where it was made from with which stages, and the part of the game', () => {
    assert.deepEqual(useWords('back', 'playing', 'two', 'try', true), ['two:back:playing', 'back@try']);
    assert.deepEqual(useWords('play', 'complete', 'one', 'over', true), ['one:replay:complete', 'replay@over']);
    assert.deepEqual(useWords('back', 'paused', 'one', 'try', true), ['one:back:paused', 'back@try']);
    assert.deepEqual(useWords('back', 'paused', 'one', 'try', false), ['one:back:middle', 'back@try'], 'Previous from the middle of a step goes to its start');
    assert.deepEqual(useWords('next', 'paused', 'one', 'try', false), ['one:next:paused', 'next@try'], 'only Previous cares');
  });
});

describe('moveOptions: what can be made', () => {
  it('Pause only while playing far from the end, Play only when not', () => {
    assert.ok('pause' in offered({}) && !('play' in offered({})), 'playing');
    assert.ok(!('pause' in offered({ farFromEnd: false })), 'near the end');
    for (const from of ['paused', 'complete']) assert.ok(!('pause' in offered({ from })) && 'play' in offered({ from }), from);
  });
  it('no Next with one stage at a slow speed', () => {
    const slow = offered({ slowNext: true });
    for (const move of ['next', 'nextTwice', 'backAfterNext']) assert.ok(!(move in slow), move);
    assert.ok('back' in slow && 'click' in slow, 'the rest stays');
  });
  it('at the end no pair with Next, and Previous only where it may be used', () => {
    const end = offered({ from: 'complete' });
    assert.ok(!('nextTwice' in end) && !('backAfterNext' in end) && 'next' in end, 'Next alone does nothing there');
    assert.ok('back' in end && !('back' in offered({ from: 'complete', backAtEnd: false })), 'not on bubble');
    assert.ok('back' in offered({ from: 'paused', backAtEnd: false }), 'only the end matters');
  });
  it('Skip to the end not in a try, and back to an earlier place only when one was kept', () => {
    assert.ok(!('toEnd' in offered({ phase: 'try' })) && 'toEnd' in offered({ phase: 'replay' }) && 'toEnd' in offered({ phase: 'over' }));
    assert.ok('earlier' in offered({}) && !('earlier' in offered({ kept: false })));
  });
});

describe('moveOptions: weights', () => {
  it('all weigh 1 once everything was done, speeds too', () => {
    for (const from of ['playing', 'paused', 'complete']) assert.deepEqual([...new Set(Object.values(offered({ from }, always)))], [1], from);
  });
  it('8 more for each word owed: from here with these stages, and in this part of the game', () => {
    assert.equal(offered({}, allBut('one:back:playing')).back, 9, 'never from playing with one stage');
    assert.equal(offered({}, allBut('back@replay')).back, 9, 'never in a replay');
    assert.equal(offered({}, allBut('one:back:playing', 'back@replay')).back, 17, 'neither');
    assert.equal(offered({}, allBut('two:back:playing', 'back@over', 'one:back:paused')).back, 1, 'owed elsewhere');
    assert.equal(offered({ from: 'paused', exact: false }, allBut('one:back:middle')).back, 9, 'from the middle of a step');
    assert.equal(offered({ from: 'paused' }, allBut('one:back:middle')).back, 1, 'owed from the middle only');
    assert.equal(offered({}, allBut('one:thumbDrag:playing')).drag, 9, 'a drag by the thumb');
    for (const pair of ['nextTwice', 'backAfterNext']) assert.equal(offered({}, allBut(pairWord(pair, 'one')))[pair], 9, `${pair} has a word of its own`);
    assert.equal(offered({}, allBut('seenAgain:slides')).earlier, 9, 'and so has an earlier place');
  });
  it('Play weighs 8 more while a move from playing is owed', () => {
    assert.equal(offered({ from: 'paused' }, allBut('one:back:playing')).play, 9);
    assert.equal(offered({ from: 'paused' }, allBut('one:pause:playing')).play, 9, 'Pause too');
    assert.equal(offered({ from: 'paused' }, allBut('two:back:playing')).play, 1, 'not for the other stages');
  });
  it('Skip to the end weighs 8 more while a move from the end is owed', () => {
    assert.equal(offered({}, allBut('one:start:complete')).toEnd, 9);
    assert.equal(offered({ backAtEnd: false }, allBut('one:back:complete')).toEnd, 1, 'one that may not be made is not owed');
    assert.equal(offered({ from: 'complete' }, allBut('one:start:complete')).toEnd, 1, 'already there');
  });
  it('a new speed weighs 30 until four were chosen, then 12 until all were', () => {
    const first = (n) => allBut(...SPEEDS.slice(n).map((speed) => `speed:${speed}`));
    assert.equal(offered({}, first(3)).speed, 30, 'three');
    assert.equal(offered({}, first(4)).speed, 12, 'four');
    assert.equal(offered({}, first(10)).speed, 12, 'ten');
    assert.equal(offered({}, first(11)).speed, 1, 'all');
  });
});

describe('speedOptions', () => {
  it('until two far speeds were measured, only speeds 2 times away from now', () => {
    assert.deepEqual(Object.keys(weights(speedOptions('1×', never, false))), ['0.25×', '0.5×', '2×', '3×', '4×', '5×'], 'from 1×');
    assert.deepEqual(Object.keys(weights(speedOptions('2×', never, false))), ['0.25×', '0.5×', '0.75×', '1×', '4×', '5×'], 'from 2×, 1× is half');
  });
  it('then any other speed, never the one now', () => {
    const others = Object.keys(weights(speedOptions('1×', never, true)));
    assert.equal(others.length, 10, 'ten others');
    assert.ok(!others.includes('1×'), 'not 1× again');
  });
  it('not below `atLeast`', () => {
    assert.deepEqual(Object.keys(weights(speedOptions('0.5×', never, true, 1))), ['1×', '1.25×', '1.5×', '1.75×', '2×', '3×', '4×', '5×'], 'at least 1×');
  });
  it('those chosen least weigh 6', () => {
    const chosen = (speed) => (speed === '4×' ? 0 : 1);
    assert.deepEqual(weights(speedOptions('1×', chosen, false)), { '0.25×': 1, '0.5×': 1, '2×': 1, '3×': 1, '4×': 6, '5×': 1 }, '4× was never chosen');
  });
});

describe('leastStages', () => {
  const REPLIES = deepFreeze(['a', 'b', 'c', 'd']);
  const stagesOf = (reply) => (reply === 'd' ? 'two' : 'one');
  const games = (counts) => (word) => counts[word.replace('reply:', '')] ?? 0;
  it('is any reply at first and when both were played as often', () => {
    assert.deepEqual(leastStages(REPLIES, stagesOf, never), ['a', 'b', 'c', 'd']);
    assert.deepEqual(leastStages(REPLIES, stagesOf, games({ b: 1, d: 1 })), ['a', 'b', 'c', 'd']);
  });
  it('else those with the stages played least', () => {
    assert.deepEqual(leastStages(REPLIES, stagesOf, games({ a: 1 })), ['d'], 'one stage was played');
    assert.deepEqual(leastStages(REPLIES, stagesOf, games({ a: 1, d: 2 })), ['a', 'b', 'c'], 'two stages were played more');
  });
});

describe('on a phone, a toolbar below the window at the top of the page (3a.8c)', () => {
  const REACHED = { next: 'reached:toolbar', pause: 'reached:toolbar', drag: 'reached:slider', click: 'reached:slider', speed: 'reached:speed' };
  it('is gone away from before a move until its control was scrolled to, then now and then', () => {
    for (const [move, word] of Object.entries(REACHED)) {
      assert.equal(goesAway(move, true, allBut(word), 0.99), true, `${move}: ${word} is owed`);
      assert.equal(goesAway(move, true, always, 0.99), false, `${move}: ${word} was seen`);
      assert.equal(goesAway(move, true, always, 0.1), true, `${move}: again, now and then`);
    }
  });
  it('is never gone away from where it stays on screen', () => {
    for (const move of Object.keys(REACHED)) assert.equal(goesAway(move, false, never, 0), false, move);
  });
  it('makes the moves of a control not scrolled to yet weigh more, and no other', () => {
    const seen = allBut('reached:slider');
    const [plain, below] = [offered({ kept: false }, seen), offered({ kept: false, below: true }, seen)];
    for (const move of Object.keys(plain)) assert.equal(below[move] > plain[move], move === 'click' || move === 'drag', move);
  });
  it('comes with upset, chosen alone on a phone while it was not played and may be', () => {
    const two = deepFreeze(['insertion', 'upset']);
    assert.deepEqual(belowFirst(two, true, never), ['upset']);
    assert.deepEqual(belowFirst(two, true, always), two, 'it was played');
    assert.deepEqual(belowFirst(two, false, never), two, 'on the desktop');
    assert.deepEqual(belowFirst(['avl', 'bubble'], true, never), ['avl', 'bubble'], 'the turn of one stage');
  });
});

describe('the number of moves', () => {
  it('is 3 to 8 in a try and 3 to 6 in a replay, fewer weighing no less', () => {
    for (const [options, top] of [[TRY_MOVES, 8], [REPLAY_MOVES, 6]]) {
      assert.deepEqual(options.map(([, n]) => n), Array.from({ length: top - 2 }, (_, i) => i + 3));
      assert.ok(options.every(([weight], i) => i === 0 || weight <= options[i - 1][0]), 'fewer weigh no less');
    }
  });
});
