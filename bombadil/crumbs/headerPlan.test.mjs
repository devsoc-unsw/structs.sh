// headerPlan.ts: when the header spec's generator turns aside to the theme
// toggle or About (3a.6). An aside is owed until the run made it in this
// moment of the game (before a run, a slot picked, playing, a Next step with
// one stage under way, paused, complete, replaying, once over), the theme also
// with as many stages: `theme:<moment>:<stages>`, `about:<moment>`,
// `hover:<moment>`, and where the stages rest one compared switch,
// `compared:<moment>:<stages>`. Each option weighs 1, and 8 more while its word is owed;
// with nothing owed, turning aside at all is about one chance in four. During
// a Next step only the theme may be switched. momentOf tells the moment from
// plain facts, and asideTransition keeps asides 0.5s apart, the second of two
// theme clicks right after the first, and a click held for the stages to rest.
// Inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';

const { asideDue, asideOptions, asideTransition, momentOf } = await import('./headerPlan.ts');

const MOMENTS = ['before', 'picked', 'playing', 'next', 'paused', 'complete', 'replaying', 'over'];
/** Each moment with the stages it can have: a Next step under way is one stage's. */
const AT = MOMENTS.flatMap((moment) => (moment === 'next' ? [[moment, 'one']] : [[moment, 'one'], [moment, 'two']]));
const ASIDE_MOMENTS = MOMENTS.filter((moment) => moment !== 'next');

const always = () => 1;
/** Everything was seen but these words. */
const allBut = (...words) => (word) => (words.includes(word) ? 0 : 1);
const optionsOf = (seen, moment, stages) => asideOptions(seen, deepFreeze(moment), deepFreeze(stages));
/** The weights of the options that turn aside, and of nothing. */
function weighed(seen, moment, stages) {
  const options = optionsOf(seen, moment, stages);
  const asides = options.filter(([, value]) => value !== null).map(([weight]) => weight);
  const nothing = options.filter(([, value]) => value === null).map(([weight]) => weight);
  return { options, asides, nothing };
}
const heaviest = (weights) => Math.max(...weights);

describe('asideOptions: the options', () => {
  for (const [moment, stages] of AT) {
    it(`${moment} with ${stages} stage(s): whole-number weights, some asides and one option of nothing`, () => {
      for (const seen of [always, () => 0]) {
        const { options, asides, nothing } = weighed(seen, moment, stages);
        assert.ok(options.every(([weight]) => Number.isInteger(weight) && weight >= 0), `asideOptions(${moment}, ${stages}) weights should be whole numbers; got ${show(options)}`);
        assert.ok(asides.length > 0 && asides.every((weight) => weight > 0), `asideOptions(${moment}, ${stages}) should offer an aside; got ${show(options)}`);
        assert.equal(nothing.length, 1, `asideOptions(${moment}, ${stages}) should offer null once; got ${show(options)}`);
      }
    });
  }
});

describe('asideOptions: with nothing owed', () => {
  for (const [moment, stages] of AT) {
    it(`${moment} with ${stages} stage(s): each aside weighs 1, and about one chance in four turns aside`, () => {
      const { options, asides, nothing } = weighed(always, moment, stages);
      assert.deepEqual([...new Set(asides)], [1], `asideOptions(everything seen, ${moment}, ${stages}) should weigh every aside 1; got ${show(options)}`);
      const share = asides.length / (asides.length + nothing[0]);
      assert.ok(share >= 0.2 && share <= 0.3, `asideOptions(everything seen, ${moment}, ${stages}) should turn aside about one time in four; it does ${share.toFixed(3)} (${show(options)})`);
    });
  }
});

describe('asideOptions: what is owed weighs 8 more', () => {
  for (const moment of ASIDE_MOMENTS) {
    for (const stages of ['one', 'two']) {
      for (const word of [`theme:${moment}:${stages}`, `about:${moment}`, `hover:${moment}`]) {
        it(`${word} owed in ${moment} with ${stages} stage(s)`, () => {
          const { options, asides } = weighed(allBut(word), moment, stages);
          assert.equal(heaviest(asides), 9, `asideOptions(all seen but ${word}, ${moment}, ${stages}) should weigh the aside that owes it 1 + 8; got ${show(options)}`);
        });
      }
    }
  }
  it('during a Next step, the theme', () => {
    const { options, asides } = weighed(allBut('theme:next:one'), 'next', 'one');
    assert.equal(heaviest(asides), 9, `asideOptions(all seen but theme:next:one, next, one) should weigh the theme 9; got ${show(options)}`);
  });
});

describe('asideOptions: one switch compared where the stages rest', () => {
  const RESTING = ['before', 'picked', 'paused', 'complete', 'over'];
  for (const moment of MOMENTS) {
    it(`compared:${moment}:one is ${RESTING.includes(moment) ? '' : 'not '}owed in ${moment}`, () => {
      const want = RESTING.includes(moment) ? [9, 1] : [1];
      assert.deepEqual([...new Set(weighed(allBut(`compared:${moment}:one`), moment, 'one').asides)], want);
    });
  }
  it('not by two clicks at once, and not where the stages draw nothing', () => {
    const { options } = weighed(allBut('compared:before:one'), 'before', 'one');
    assert.deepEqual(options.filter(([weight]) => weight === 9).map(([, aside]) => aside), ['theme']);
    assert.ok(asideOptions(allBut('compared:before:one'), 'before', 'one', false).every(([weight, aside]) => aside === null || weight === 1));
  });
});

describe('asideOptions: what is owed elsewhere weighs nothing more', () => {
  it('the theme with the other stages, or in another moment; About and hover in another moment', () => {
    const elsewhere = allBut('theme:paused:two', 'theme:playing:one', 'about:playing', 'hover:complete', 'about:before', 'hover:over');
    const { options, asides } = weighed(elsewhere, 'paused', 'one');
    assert.deepEqual([...new Set(asides)], [1], `asideOptions(owed only elsewhere, paused, one) should weigh every aside 1; got ${show(options)}`);
  });
  it('during a Next step only the theme: About and hover are never offered there', () => {
    const { options, asides } = weighed(allBut('about:next', 'hover:next'), 'next', 'one');
    assert.deepEqual([...new Set(asides)], [1], `asideOptions(all seen but about:next and hover:next, next, one) should offer neither; got ${show(options)}`);
  });
});

describe('momentOf', () => {
  const facts = (watch, playback, more = {}) => deepFreeze({ watch, playback, picked: false, landing: null, stages: 'one', ...more });
  const NEXT = { landing: 'Next step' };
  const ROWS = [
    ['before', facts('ready', 'idle')],
    ['picked', facts('ready', 'idle', { picked: true })],
    ['picked', facts('ready', 'complete', { picked: true })],
    ['playing', facts('running', 'playing')],
    ['next', facts('running', 'landing', NEXT)],
    [null, facts('running', 'landing', { ...NEXT, stages: 'two' })],
    [null, facts('running', 'landing', { landing: 'Previous step' })],
    ['paused', facts('running', 'paused')],
    ['paused', facts('ready', 'paused')],
    ['complete', facts('ready', 'complete')],
    ['replaying', facts('ready', 'playing')],
    ['over', facts('over', 'paused')],
    ['over', facts('over', 'complete')],
    [null, facts('over', 'playing')],
    [null, facts('over', 'idle')],
    [null, facts('away', 'idle')],
    [null, facts('loading', 'playing')],
    [null, facts('ready', 'idle', { stages: null })],
  ];
  for (const [want, given] of ROWS) {
    it(`${show(given)} is ${want}`, () => assert.equal(momentOf(given), want));
  }
});

describe('asideTransition', () => {
  const IDLE = deepFreeze({ status: 'idle', notBefore: 0 });
  const HOLDING = deepFreeze({ status: 'holding', aside: 'theme', until: 2500 });
  const SECOND = deepFreeze({ status: 'second' });
  it('after an aside the next comes 0.5s later at the soonest', () => {
    for (const aside of ['theme', 'about', 'hover']) {
      const got = asideTransition(IDLE, { type: 'took', aside, now: 1000 });
      assert.deepEqual([asideDue(got, 1499), asideDue(got, 1500)], [false, true], `after ${aside}: got ${show(got)}`);
    }
  });
  it('two theme clicks: the second is owed, and only after it the 0.5s start', () => {
    const owed = asideTransition(IDLE, { type: 'took', aside: 'themeTwice', now: 1000 });
    assert.deepEqual(owed, SECOND);
    assert.equal(asideDue(owed, 9000), false, 'no other aside while the second click is owed');
    const done = asideTransition(owed, { type: 'tookSecond', now: 1100 });
    assert.deepEqual([asideDue(done, 1599), asideDue(done, 1600)], [false, true], `got ${show(done)}`);
  });
  it('a held click is kept 1.5s, and no other aside comes meanwhile', () => {
    assert.deepEqual(asideTransition(IDLE, { type: 'held', aside: 'theme', now: 1000 }), HOLDING);
    assert.equal(asideDue(HOLDING, 9000), false);
    assert.deepEqual(asideTransition(HOLDING, { type: 'took', aside: 'theme', now: 1300 }), { status: 'idle', notBefore: 1800 });
  });
  it('what cannot be done any more is dropped', () => {
    for (const state of [HOLDING, SECOND]) assert.deepEqual(asideTransition(state, { type: 'broke', now: 2000 }), { status: 'idle', notBefore: 2500 });
  });
  it('events that change nothing give back the same state', () => {
    assert.equal(asideTransition(IDLE, { type: 'broke', now: 2000 }), IDLE);
    assert.equal(asideTransition(IDLE, { type: 'tookSecond', now: 2000 }), IDLE);
    assert.equal(asideTransition(HOLDING, { type: 'held', aside: 'themeTwice', now: 2000 }), HOLDING);
  });
});
