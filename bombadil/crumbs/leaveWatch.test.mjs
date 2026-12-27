// leaveWatch.ts (3a.7d): where a way out by key must lead from /crumbs. The
// watch is staying, or leaving by Go back or home to a place (a path and
// history.state.idx, null when it is not there), by going back or by a new
// entry. Measured: Go back with idx 0 (a fresh tab) adds an entry (idx 1);
// with idx above 0 it goes one entry back (idx - 1); home always adds one
// (idx + 1); both lead to `/`. A null idx stays null. A new press counts from
// leaving too. Seeing the page at the place (the idx not checked when the
// wanted one is null) is staying again; anything else seen keeps the same
// object; `moved` is staying. leaveDifference is null while staying or at
// the place, else words that name the way and both places; leaveWord is
// `left:goBack:back`, `left:goBack:push` or `left:home`. Every wanted value is
// written out by hand from the contract. Inputs are frozen; an event that
// changes nothing returns the same object.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';
import { transitionChecks } from './playbackTestKit.mjs';
import { names } from './keyTestKit.mjs';
import { MOVED, STAYING, leaving, place, pressedOn, seenAt } from './headerKeyTestKit.mjs';

const leaveWatch = await import('./leaveWatch.ts');
const { leaveDifference, leaveTransition, leaveWord } = leaveWatch;
const { same, after, run } = transitionChecks('leaveTransition', leaveTransition);

const CRUMBS = '/crumbs';
const HOME = '/';

describe('STAYING', () => {
  it('is staying', () => {
    assert.deepEqual(leaveWatch.STAYING, STAYING, `STAYING should be ${show(STAYING)}; got ${show(leaveWatch.STAYING)}`);
  });
});

describe('leaveTransition: pressed, from staying', () => {
  /** [way, idx on /crumbs, the watch after, why] */
  const TABLE = [
    ['goBack', 0, leaving('goBack', place(HOME, 1), 'push'), 'Go back in a fresh tab adds an entry for /'],
    ['goBack', null, leaving('goBack', place(HOME, null), 'push'), 'with no idx Go back adds an entry, and the idx stays unknown'],
    ['goBack', 1, leaving('goBack', place(HOME, 0), 'back'), 'with idx 1 Go back goes one entry back'],
    ['goBack', 5, leaving('goBack', place(HOME, 4), 'back'), 'with idx 5 Go back goes one entry back'],
    ['home', 0, leaving('home', place(HOME, 1), 'push'), 'home always adds an entry'],
    ['home', 1, leaving('home', place(HOME, 2), 'push'), 'home adds an entry even when Go back would go back'],
    ['home', 7, leaving('home', place(HOME, 8), 'push'), 'home adds an entry'],
    ['home', null, leaving('home', place(HOME, null), 'push'), 'with no idx home adds an entry, and the idx stays unknown'],
  ];
  for (const [way, idx, wanted, why] of TABLE) {
    it(`${way} with idx ${idx}`, () => after(STAYING, [pressedOn(way, place(CRUMBS, idx))], wanted, why));
  }
});

describe('leaveTransition: pressed, from leaving (the new press counts)', () => {
  const WAS = [
    leaving('goBack', place(HOME, 1), 'push'),
    leaving('goBack', place(HOME, 0), 'back'),
    leaving('home', place(HOME, null), 'push'),
  ];
  for (const was of WAS) {
    it(`from ${was.by} ${was.how} to idx ${was.to.idx}`, () => {
      after(was, [pressedOn('home', place(CRUMBS, 2))], leaving('home', place(HOME, 3), 'push'), 'home pressed at idx 2 leads to idx 3');
      after(was, [pressedOn('goBack', place(CRUMBS, 2))], leaving('goBack', place(HOME, 1), 'back'), 'Go back pressed at idx 2 goes back to idx 1');
      after(was, [pressedOn('goBack', place(CRUMBS, 0))], leaving('goBack', place(HOME, 1), 'push'), 'Go back pressed at idx 0 adds an entry');
    });
  }
});

describe('leaveTransition: seen and moved', () => {
  const TO_1 = leaving('goBack', place(HOME, 1), 'push');
  const TO_0 = leaving('goBack', place(HOME, 0), 'back');
  const HOME_3 = leaving('home', place(HOME, 3), 'push');
  const TO_NULL = leaving('home', place(HOME, null), 'push');
  /** [state, event, the state after, or null for the same object, why] */
  const TABLE = [
    [STAYING, seenAt(place(CRUMBS, 0)), null, 'staying sees what it sees'],
    [STAYING, seenAt(place(HOME, 1)), null, 'staying, even on /'],
    [STAYING, MOVED, null, 'staying already'],
    [TO_1, seenAt(place(HOME, 1)), STAYING, 'the page is at the place: arrived'],
    [TO_1, seenAt(place(CRUMBS, 0)), null, 'still on /crumbs: not there yet'],
    [TO_1, seenAt(place(HOME, 2)), null, 'on / but at another entry'],
    [TO_1, seenAt(place(HOME, 0)), null, 'on / but one entry back, where a push was wanted'],
    [TO_1, seenAt(place(HOME, null)), null, 'on / but no idx where 1 was wanted'],
    [TO_1, seenAt(place('/crumbs/', 1)), null, 'another path with the right idx'],
    [TO_1, MOVED, STAYING, 'something else happened'],
    [TO_0, seenAt(place(HOME, 0)), STAYING, 'one entry back on /'],
    [TO_0, seenAt(place(HOME, 2)), null, 'a push where a back was wanted'],
    [TO_0, MOVED, STAYING, 'something else happened'],
    [HOME_3, seenAt(place(HOME, 3)), STAYING, 'home arrived'],
    [HOME_3, seenAt(place(CRUMBS, 2)), null, 'still on /crumbs'],
    [TO_NULL, seenAt(place(HOME, null)), STAYING, 'on / with no idx, none wanted'],
    [TO_NULL, seenAt(place(HOME, 4)), STAYING, 'on /: the idx is not checked when the wanted one is null'],
    [TO_NULL, seenAt(place(CRUMBS, null)), null, 'still on /crumbs'],
    [TO_NULL, MOVED, STAYING, 'something else happened'],
  ];
  for (const [state, event, wanted, why] of TABLE) {
    const name = `${state.status}${state.to ? ` to ${state.to.path} ${state.to.idx}` : ''}, ${event.type}${event.at ? ` ${event.at.path} ${event.at.idx}` : ''}`;
    it(name, () => (wanted === null ? same(state, event, why) : after(state, [event], wanted, why)));
  }
});

describe('leaveDifference', () => {
  const differenceOf = (watch, at) => leaveDifference(deepFreeze(structuredClone(watch)), deepFreeze(structuredClone(at)));
  it('null while staying, wherever the page is', () => {
    for (const at of [place(CRUMBS, 0), place(HOME, 1), place(CRUMBS, null), place('/elsewhere', 9)]) {
      const got = differenceOf(STAYING, at);
      assert.equal(got, null, `leaveDifference(staying, ${show(at)}) should be null; got ${show(got)}`);
    }
  });
  const RIGHT = [
    ['Go back, pushed', leaving('goBack', place(HOME, 1), 'push'), place(HOME, 1)],
    ['Go back, back', leaving('goBack', place(HOME, 0), 'back'), place(HOME, 0)],
    ['home', leaving('home', place(HOME, 4), 'push'), place(HOME, 4)],
    ['no idx wanted, none seen', leaving('home', place(HOME, null), 'push'), place(HOME, null)],
    ['no idx wanted, one seen', leaving('goBack', place(HOME, null), 'push'), place(HOME, 3)],
  ];
  for (const [why, watch, at] of RIGHT) {
    it(`null: ${why}`, () => {
      const got = differenceOf(watch, at);
      assert.equal(got, null, `leaveDifference(${show(watch)}, ${show(at)}) should be null because the page is at the place; got ${show(got)}`);
    });
  }
  /** One test per way the page can be wrong: [why, watch, seen]. */
  const WRONG = [
    ['Go back did nothing: still on /crumbs', leaving('goBack', place(HOME, 1), 'push'), place(CRUMBS, 0)],
    ['Go back went back where it should add an entry', leaving('goBack', place(HOME, 1), 'push'), place(HOME, 0)],
    ['Go back added an entry where it should go back', leaving('goBack', place(HOME, 2), 'back'), place(HOME, 4)],
    ['Go back went two entries back', leaving('goBack', place(HOME, 2), 'back'), place(HOME, 1)],
    ['home went back where it should add an entry', leaving('home', place(HOME, 5), 'push'), place(HOME, 3)],
    ['home did nothing', leaving('home', place(HOME, 5), 'push'), place(CRUMBS, 4)],
    ['home led somewhere else', leaving('home', place(HOME, 5), 'push'), place('/learn', 5)],
    ['the idx is gone where one was wanted', leaving('home', place(HOME, 5), 'push'), place(HOME, null)],
    ['no idx wanted, but the wrong path', leaving('goBack', place(HOME, null), 'push'), place(CRUMBS, null)],
  ];
  for (const [why, watch, at] of WRONG) {
    it(`wrong: ${why}`, () => {
      const got = differenceOf(watch, at);
      const call = `leaveDifference(${show(watch)}, ${show(at)})`;
      assert.equal(typeof got, 'string', `${call} should name a difference (${why}); got ${show(got)}`);
      assert.ok(names(got, watch.by), `${call} should name the way, ${watch.by}; got ${show(got)}`);
      for (const part of [watch.to.path, at.path, watch.to.idx, at.idx].filter((p) => p !== null)) {
        assert.ok(got.includes(String(part)), `${call} should name the path and idx wanted and seen (${show(part)} missing); got ${show(got)}`);
      }
    });
  }
});

describe('leaveWord', () => {
  const TABLE = [
    [leaving('goBack', place(HOME, 0), 'back'), 'left:goBack:back'],
    [leaving('goBack', place(HOME, 1), 'push'), 'left:goBack:push'],
    [leaving('goBack', place(HOME, null), 'push'), 'left:goBack:push'],
    [leaving('home', place(HOME, 3), 'push'), 'left:home'],
    [leaving('home', place(HOME, null), 'push'), 'left:home'],
  ];
  for (const [watch, wanted] of TABLE) {
    it(wanted, () => {
      const got = leaveWord(deepFreeze(structuredClone(watch)));
      assert.equal(got, wanted, `leaveWord(${show(watch)}) should be ${show(wanted)}; got ${show(got)}`);
    });
  }
});

describe('walks: a way out pressed, then the page as it comes', () => {
  it('Go back in a fresh tab: not there yet, then / at idx 1, then back by Back and Go back again goes back', () => {
    const steps = [
      [pressedOn('goBack', place(CRUMBS, 0)), leaving('goBack', place(HOME, 1), 'push')],
      [seenAt(place(CRUMBS, 0)), leaving('goBack', place(HOME, 1), 'push')],
      [seenAt(place(HOME, 1)), STAYING],
      [seenAt(place(CRUMBS, 0)), STAYING],
      [seenAt(place(CRUMBS, 2)), STAYING],
      [pressedOn('goBack', place(CRUMBS, 2)), leaving('goBack', place(HOME, 1), 'back')],
      [seenAt(place(HOME, 1)), STAYING],
    ];
    let state = STAYING;
    for (const [event, wanted] of steps) {
      const before = state;
      state = run(before, event);
      assert.deepEqual(state, wanted, `leaveTransition(${show(before)}, ${show(event)}) should be ${show(wanted)}; got ${show(state)}`);
    }
  });
  it('home pressed, then a new document before arriving: staying, and nothing is owed', () => {
    const state = run(STAYING, pressedOn('home', place(CRUMBS, 1)), MOVED);
    assert.deepEqual(state, STAYING, `home then moved should be staying; got ${show(state)}`);
    const got = leaveDifference(deepFreeze(state), deepFreeze(place(CRUMBS, 1)));
    assert.equal(got, null, `leaveDifference after moved should be null; got ${show(got)}`);
  });
  it('a difference while the page has not come yet, none once it has', () => {
    const state = run(STAYING, pressedOn('home', place(CRUMBS, 1)));
    const early = leaveDifference(deepFreeze(state), deepFreeze(place(CRUMBS, 1)));
    assert.equal(typeof early, 'string', `leaving home, still on /crumbs: leaveDifference should name a difference; got ${show(early)}`);
    const late = leaveDifference(deepFreeze(state), deepFreeze(place(HOME, 2)));
    assert.equal(late, null, `leaving home, now / at idx 2: leaveDifference should be null; got ${show(late)}`);
  });
});
