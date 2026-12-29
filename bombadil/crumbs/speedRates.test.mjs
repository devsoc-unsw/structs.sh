// speedRates.ts: a speed is real (3a.5). While a run plays, samples of the
// slider come in; a stretch of unbroken playing at one speed (700ms or more to
// be kept) gives its rate, slider per second divided by the speed. Within one
// run one rate must fit every stretch, give or take 0.1 of the slider and
// 100ms. A pause or a jump (`broken`), another speed or another run breaks a
// stretch; another run also forgets the rates. How a stretch is cut into rates
// is the module's own business, so the rates are checked by their values and
// the difference. Samples are made below at steady rates written out by hand;
// inputs are frozen. secondsToEnd says how long the run has left from the pace
// of the stretch under way, or null when that stretch is too short (under
// 200ms) or moved too little (under 0.3 of the slider) to give a pace.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';

const { NO_RATES, ratesDifference, ratesTransition, secondsToEnd } = await import('./speedRates.ts');

const BROKEN = { type: 'broken' };
/**
 * Samples every 100ms from `from` to `to` ms (both in), with the slider moving
 * at `perUnit` times the speed per second from `slider`, and the page's frame
 * clock at `clock` times the real one.
 */
function stretch(run, speed, perUnit, from, to, slider = 0, clock = 1) {
  const samples = [];
  for (let at = from; at <= to; at += 100) {
    const clocks = { at, frame: 5000 + (at - from) * clock };
    samples.push({ type: 'playing', run, speed, ...clocks, before: clocks, slider: slider + (perUnit * speed * (at - from)) / 1000 });
  }
  return samples;
}
const feed = (...events) => events.flat().reduce((state, event) => ratesTransition(deepFreeze(state), deepFreeze(event)), NO_RATES);
const near = (got, want) => Math.abs(got - want) <= want / 100;
/** The rates are there, and each is `want` (1% either way). */
function expectRates(state, want, why) {
  assert.ok(state.perUnit.length > 0, `${why}: some rate should be measured; got ${show(state)}`);
  assert.ok(state.perUnit.every((rate) => near(rate, want)), `${why}: every rate should be ${want}; got ${show(state.perUnit)}`);
}
const expectNone = (state, why) => assert.equal(ratesDifference(deepFreeze(state)), null, `${why}: no difference; it said ${show(ratesDifference(state))}`);
function expectDiff(state, wrong) {
  const got = ratesDifference(deepFreeze(state));
  assert.equal(typeof got, 'string', `${wrong}: a difference; got ${show(got)} for ${show(state.perUnit)}`);
  assert.ok(got.length > 0, `the difference for "${wrong}" should say something`);
}

describe('NO_RATES', () => {
  it('has no samples and no rates, and no difference', () => {
    assert.equal(NO_RATES.stretch, null, 'no stretch yet');
    assert.deepEqual(NO_RATES.perUnit, [], 'no rates yet');
    expectNone(NO_RATES, 'nothing was measured');
  });
  it('broken changes nothing when there is no stretch', () => {
    assert.equal(ratesTransition(NO_RATES, BROKEN), NO_RATES, 'there is nothing to break');
    const once = feed(stretch('r1', 1, 10, 0, 1000), BROKEN);
    assert.equal(ratesTransition(deepFreeze(once), BROKEN), once, 'a stretch broken twice changes nothing the second time');
  });
});

describe('ratesTransition: the rate of a stretch', () => {
  for (const speed of [0.25, 0.5, 1, 2, 5]) {
    it(`is slider per second over the speed at ${speed}×`, () => {
      expectRates(feed(stretch('r1', speed, 10, 0, 2000), BROKEN), 10, `${speed}× moving ${10 * speed} per second`);
    });
  }
  it('counts a stretch of exactly 700ms', () => {
    expectRates(feed(stretch('r1', 1, 10, 0, 700), BROKEN), 10, 'a stretch of 700ms is long enough');
  });
  it('does not count a stretch shorter than 700ms', () => {
    assert.deepEqual(feed(stretch('r1', 1, 10, 0, 600), BROKEN).perUnit, [], 'a stretch of 600ms is too short');
  });
  it('keeps the run it is measuring', () => {
    assert.equal(feed(stretch('r7', 1, 10, 0, 300)).run, 'r7', 'the samples are of run r7');
  });
});

describe('ratesTransition: what breaks a stretch', () => {
  it('a pause: two short stretches far apart are not one long one', () => {
    const state = feed(stretch('r1', 1, 10, 0, 400), BROKEN, stretch('r1', 1, 10, 9000, 9400, 4), BROKEN, stretch('r1', 1, 10, 10000, 11000, 8), BROKEN);
    expectRates(state, 10, 'only the last stretch is long enough');
    expectNone(state, 'the one rate agrees with itself');
  });
  it('another speed: a short stretch at one speed does not join a long one at another', () => {
    expectRates(feed(stretch('r1', 1, 10, 0, 600), stretch('r1', 5, 10, 700, 1700, 6), BROKEN), 10, '1× then 5×, both 10 per unit');
    expectRates(feed(stretch('r1', 5, 10, 0, 600), stretch('r1', 0.25, 10, 700, 1700, 30), BROKEN), 10, '5× then 0.25×, both 10 per unit');
  });
  it('another run: its samples start a new stretch and forget the old rates', () => {
    const state = feed(stretch('r1', 1, 10, 0, 1000), stretch('r2', 1, 30, 1100, 2100), BROKEN);
    assert.equal(state.run, 'r2', 'the rates are of the new run');
    expectRates(state, 30, 'only r2\'s stretch counts');
    expectNone(state, 'rates of different runs are never compared');
  });
  it('another run part way through a stretch does not join the two', () => {
    expectRates(feed(stretch('r1', 1, 10, 0, 500), stretch('r2', 1, 10, 600, 1600, 0), BROKEN), 10, 'r2 starts again at slider 0');
  });
});

describe('ratesTransition: passed across the actions that only play', () => {
  const KNOWN = [...stretch('r1', 1, 10, 0, 2000), BROKEN];
  const at = (ms, slider, speed = 1, frame = ms) => ({ at: ms, frame, slider, speed, before: { at: ms, frame } });
  const passed = (from, to, speed = 1, run = 'r1') => ({ type: 'passed', run, from, to, speed });
  const differs = (...events) => ratesDifference(feed(KNOWN, ...events)) !== null;
  it('no faster than the run plays is no difference, also after a stall', () => {
    assert.equal(differs(passed(at(3000, 20), at(3040, 20.4))), false, '0.4 in 40ms at 10 a second');
    assert.equal(differs(passed(at(3000, 20), at(3400, 24))), false, '4 in 400ms');
    assert.equal(differs(passed(at(3000, 20), at(3040, 20))), false, 'standing still says nothing');
    assert.equal(differs(passed(at(3000, 20), at(3040, 22, 5), 5)), false, '2 in 40ms at 5×');
  });
  it('a jump is a difference', () => {
    assert.equal(differs(passed(at(3000, 20), at(3040, 25))), true, '5 on');
    assert.equal(differs(passed(at(3000, 20), at(3040, 35, 5), 5)), true, '15 on at 5×');
  });
  it('found out later too, once the pace of the run is known', () => {
    assert.notEqual(ratesDifference(feed(passed(at(0, 0), at(40, 5)), stretch('r1', 1, 10, 100, 2100, 5), BROKEN)), null);
  });
  it('leaves the stretches alone and forgets another run', () => {
    const state = feed(KNOWN, passed(at(3000, 20), at(3040, 35), 1, 'r2'));
    assert.deepEqual([state.run, state.perUnit, ratesDifference(state)], ['r2', [], null]);
  });
});

describe('ratesDifference', () => {
  const two = (speedA, perUnitA, speedB, perUnitB) =>
    feed(stretch('r1', speedA, perUnitA, 0, 1000), BROKEN, stretch('r1', speedB, perUnitB, 2000, 3000, 20), BROKEN);
  const RIGHT = [
    ['1× and 4× at the same rate per unit', two(1, 10, 4, 10)],
    ['0.25× and 5× at the same rate per unit', two(0.25, 10, 5, 10)],
    ['rates 1.15 times apart: 100ms either way over a second', two(1, 10, 2, 11.5)],
    ['rates 1.15 times apart the other way', two(1, 11.5, 3, 10)],
    ['a slow run, off by a tenth of the slider', two(0.25, 0.4, 5, 0.6)],
  ];
  for (const [why, state] of RIGHT) it(`no difference: ${why}`, () => expectNone(state, why));
  const WRONG = [
    ['a rate 2.5 times off', two(1, 10, 2, 25)],
    ['a rate 2.5 times off the other way', two(2, 25, 1, 10)],
    ['a speed that does nothing: 4× plays as fast as 1×', two(1, 10, 4, 2.5)],
    ['a rate 1.4 times off', two(1, 10, 1, 14)],
    ['a speed that is the one below it: 5× plays as 4×', feed(stretch('r1', 1, 10, 0, 2000), BROKEN, stretch('r1', 5, 8, 3000, 5000, 20), BROKEN)],
    ['1.5× plays as 1×', two(1, 10, 1.5, 10 / 1.5)],
    ['a jump ahead of 15 in one stretch', feed(stretch('r1', 1, 5, 0, 1000), BROKEN, stretch('r1', 1, 5, 2000, 2500, 5), stretch('r1', 1, 5, 2600, 3000, 23), BROKEN)],
  ];
  for (const [wrong, state] of WRONG) it(`a difference: ${wrong}`, () => expectDiff(state, wrong));
  it('a short stretch says little, but a jump in it counts', () => {
    const long = stretch('r1', 1, 10, 0, 1000);
    expectNone(feed(long, BROKEN, stretch('r1', 1, 14, 2000, 2300, 20), BROKEN), '14 over 300ms may be 10');
    expectNone(feed(long, BROKEN, stretch('r1', 1, 0, 2000, 2100, 20), BROKEN), 'nothing need show within 100ms');
    expectDiff(feed(long, BROKEN, stretch('r1', 1, 10, 2000, 2200, 20), stretch('r1', 1, 10, 2300, 2400, 38), BROKEN), '15 ahead within 400ms');
    expectDiff(feed(long, BROKEN, stretch('r1', 1, 25, 2000, 2700, 20), BROKEN), '2.5 times off over 700ms');
  });
  it('a stretch broken by a pause keeps the rates already measured', () => {
    expectDiff(feed(stretch('r1', 1, 10, 0, 1000), BROKEN, stretch('r1', 1, 25, 1000, 2000, 10), BROKEN), '10 then 25 in one run');
  });
  it('three stretches must share one rate, though each two next to each other might', () => {
    const at = (perUnit, from) => [...stretch('r1', 1, perUnit, from, from + 2000, 10), BROKEN];
    expectNone(feed(at(10, 0), at(11, 3000)), '10 and 11 may be one rate');
    expectNone(feed(at(11, 3000), at(12.1, 6000)), 'and 11 and 12.1');
    expectDiff(feed(at(10, 0), at(11, 3000), at(12.1, 6000)), 'but not 10 and 12.1');
  });
  it('a stretch at the pace of a frame clock twice as fast as the real one is no difference, at any other pace it is', () => {
    const normal = [...stretch('r1', 1, 10, 0, 1000), BROKEN];
    expectNone(feed(normal, stretch('r1', 1, 20, 2000, 3000, 20, 2), BROKEN), 'two stages play by the frame clock');
    expectNone(feed(normal, stretch('r1', 1, 10, 2000, 3000, 20, 2), BROKEN), 'one stage plays by the real one');
    expectDiff(feed(normal, stretch('r1', 1, 30, 2000, 3000, 20, 2), BROKEN), 'faster than both');
    expectDiff(feed(normal, stretch('r1', 1, 5, 2000, 3000, 20, 2), BROKEN), 'slower than both');
  });
  it('a frame clock that stands still says only that it was no faster than the real clock allows', () => {
    expectNone(feed(stretch('r1', 1, 10, 0, 1000), BROKEN, stretch('r1', 1, 10, 2000, 3000, 20, 0), BROKEN), 'the real rate fits');
    expectDiff(feed(stretch('r1', 1, 10, 0, 1000), BROKEN, stretch('r1', 1, 20, 2000, 3000, 20, 0), BROKEN), 'twice of it does not');
  });
  it('a place shown may date from any moment since the page was looked at before', () => {
    const known = [...stretch('r1', 1, 10, 0, 2000), BROKEN];
    const look = (at, slider, before) => ({ type: 'playing', run: 'r1', speed: 1, at, frame: at, slider, before: { at: before, frame: before } });
    expectNone(feed(known, look(3000, 20, 2980), look(3980, 29.8, 3960), look(4400, 29.9, 3980), BROKEN), 'the old place after a stall of 420ms');
    expectDiff(feed(known, look(3000, 20, 2980), look(3980, 29.8, 3960), look(4400, 29.9, 4380), BROKEN), 'the same place with no stall');
    expectNone(feed(known, look(3000, 20, 2600), look(3030, 24, 3000), BROKEN), 'the first place dates from before a stall');
    expectDiff(feed(known, look(3000, 20, 2980), look(3030, 24, 3000), BROKEN), 'the same move with no stall');
  });
  it('0.1 is shown from just past the start and 99.9 to just short of the end, so there the slider may stand for longer', () => {
    // As in a run of 278 steps: 0.52 a second at 1×, so at 0.25× it takes 1.15s to get from 0 to 0.15.
    const known = [...stretch('r1', 2, 0.52, 0, 9000, 20), BROKEN];
    const still = (slider) => feed(known, stretch('r1', 0.25, 0, 10000, 11100, slider), BROKEN);
    expectNone(still(0.1), '0.1 for 1.1s at 0.25×, from 0 to 0.15');
    expectNone(still(99.9), '99.9 for 1.1s at 0.25×, from 99.85 to 100');
    expectDiff(still(0.2), '0.2 for 1.1s at 0.25×, which is 0.15 to 0.25');
    expectDiff(still(99.8), '99.8 for 1.1s at 0.25×, which is 99.75 to 99.85');
    expectDiff(feed(known, stretch('r1', 0.25, 0, 10000, 12000, 0.1), BROKEN), '0.1 for 2s at 0.25×');
  });
  it('rates 2.5 times apart in different runs are no difference', () => {
    expectNone(feed(stretch('r1', 1, 10, 0, 1000), BROKEN, stretch('r2', 1, 25, 2000, 3000), BROKEN), 'each run agrees with itself');
  });
});

describe('secondsToEnd: how long the run has left, from the stretch under way', () => {
  const look = (at, slider, speed = 1) => ({ type: 'playing', run: 'r1', speed, at, frame: at, slider, before: { at, frame: at } });
  const toEnd = (state) => secondsToEnd(deepFreeze(state));
  const expectNull = (state, why) => {
    const got = toEnd(state);
    assert.equal(got, null, `secondsToEnd with ${why}: null; got ${show(got)} for stretch ${show(state.stretch)}`);
  };
  const expectSeconds = (state, want, why) => {
    const got = toEnd(state);
    assert.ok(typeof got === 'number' && Math.abs(got - want) < 1e-6, `secondsToEnd with ${why}: ${want}s; got ${show(got)} for stretch ${show(state.stretch)}`);
  };
  it('is null with no stretch under way', () => {
    expectNull(NO_RATES, 'nothing measured');
    expectNull(feed(stretch('r1', 1, 10, 0, 1000), BROKEN), 'the stretch broken');
  });
  it('is what is left over the pace of the stretch: slider per second, not per unit of speed', () => {
    expectSeconds(feed(stretch('r1', 1, 10, 0, 1000, 20)), 7, '20 to 30 in 1s: 70 left at 10 a second');
    expectSeconds(feed(stretch('r1', 2, 5, 0, 1000, 20)), 7, '2× at 5 per unit: still 10 a second');
    expectSeconds(feed(stretch('r1', 0.25, 4, 0, 2000, 90)), 8, '0.25× at 4 per unit: 90 to 92 in 2s, 8 left at 1 a second');
    expectSeconds(feed(stretch('r1', 1, 10, 0, 100, 50), stretch('r1', 1, 10, 200, 1000, 52)), 4, 'from its first sample (50 at 0ms) to its last (60 at 1000ms): 40 left at 10 a second');
  });
  it('is null when the samples span less than 200ms, and counts 200ms', () => {
    expectNull(feed(look(0, 20), look(199, 25)), '5 moved in 199ms');
    expectNull(feed(look(0, 20)), 'a single sample');
    expectSeconds(feed(look(0, 20), look(200, 25)), 3, '5 moved in 200ms: 25 a second, 75 left');
  });
  it('is null when the slider moved less than 0.3, and counts 0.3 though floating point makes it just under', () => {
    expectNull(feed(look(0, 99.8, 0.25), look(400, 99.9, 0.25)), 'a 0.25× run started at 99.8: 0.1 in 400ms');
    expectNull(feed(look(0, 40), look(1000, 40.2)), '0.2 in 1s');
    expectNull(feed(look(0, 40), look(1000, 40)), 'standing still');
    expectNull(feed(look(0, 40), look(1000, 39)), 'moving back');
    expectSeconds(feed(look(0, 99.5), look(300, 99.8)), 0.2, '99.5 to 99.8 (0.3, as 99.8 - 99.5 is just under) in 300ms: 1 a second, 0.2 left');
    expectSeconds(feed(look(0, 10), look(1000, 10.3)), (100 - 10.3) / 0.3, '10 to 10.3 in 1s');
  });
  it('is of the stretch under way only, not of the rates already kept', () => {
    expectSeconds(feed(stretch('r1', 1, 10, 0, 1000), BROKEN, look(2000, 50), look(3000, 55)), 9, 'the new stretch: 5 a second, 45 left');
    expectNull(feed(stretch('r1', 1, 10, 0, 1000), BROKEN, look(2000, 50)), 'the new stretch has one sample');
    expectNull(feed(stretch('r1', 1, 10, 0, 1000, 10), look(1100, 30, 2)), 'another speed started a new stretch of one sample');
  });
});
