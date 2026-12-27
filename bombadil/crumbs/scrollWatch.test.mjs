// scrollWatch.ts (3a.8a): where the page is scrolled to on a phone. The watch
// is still at y, asked (a wheel turn on the gutter was sent and the page has
// not moved that way yet) or moving (it came to y at `since`). Two places are
// the same when at most 0.5px apart. An arrival is still at once; a wheel turn
// with room asks from every status, without room it changes nothing; a place
// seen moves, settles after SETTLED_MS at the same place, or (asked) waits for
// a move that way, down being a larger y. Wanted states are worked out by hand
// from the contract. Inputs are frozen; an event that changes nothing returns
// the same object.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';
import { transitionChecks } from './playbackTestKit.mjs';

const { SETTLED_MS, STILL, scrollTransition } = await import('./scrollWatch.ts');
const { same, after } = transitionChecks('scrollTransition', scrollTransition);

const still = (y) => ({ status: 'still', y });
const asked = (y, way) => ({ status: 'asked', y, way });
const moving = (y, since) => ({ status: 'moving', y, since });
const arrived = (y) => ({ type: 'arrived', y });
const wheeled = (way, room = true) => ({ type: 'wheeled', way, room });
const seen = (y, now) => ({ type: 'seen', y, now });

describe('the constants', () => {
  it('SETTLED_MS is 100 and STILL rests at the top', () => {
    assert.equal(SETTLED_MS, 100, `SETTLED_MS should be 100; got ${show(SETTLED_MS)}`);
    assert.deepEqual(STILL, still(0), `STILL should be ${show(still(0))}; got ${show(STILL)}`);
  });
  it('STILL itself comes back for an arrival at 0 or a place 0 seen', () => {
    for (const event of [arrived(0), seen(0, 5), seen(0.5, 5), wheeled('up', false), wheeled('down', false)]) {
      const got = scrollTransition(STILL, deepFreeze(event));
      assert.equal(got, STILL, `scrollTransition(STILL, ${show(event)}) should be STILL itself because nothing changes; got ${show(got)}`);
    }
  });
});

describe('scrollTransition: every status with every event', () => {
  // `since` is 1000 for the moving state; every seen place is compared with 200.
  const STATES = {
    still0: still(0), still200: still(200), askedDown: asked(200, 'down'), askedUp: asked(200, 'up'), moving: moving(200, 1000),
  };
  const EVENTS = {
    arrived0: arrived(0), arrived200: arrived(200), arrivedNear: arrived(200.25), arrivedFrac: arrived(435.5),
    wheelDown: wheeled('down'), wheelUp: wheeled('up'), wheelDownNoRoom: wheeled('down', false), wheelUpNoRoom: wheeled('up', false),
    seen200Early: seen(200, 1050), seenHalfBelow: seen(200.5, 1099), seen200Settled: seen(200, 1100), seenHalfAbove: seen(199.5, 5000),
    seenJustBelow: seen(200.75, 1050), seenJustAbove: seen(199.25, 1050), seenFarUp: seen(0, 1050), seenFarDown: seen(435.5, 1050),
  };
  // Every status: an arrival is still there (the same object only when still at exactly that y); a wheel turn with room asks from the state's y.
  const arrivals = (y, way) => ({
    arrived0: still(0), arrived200: still(200), arrivedNear: still(200.25), arrivedFrac: still(435.5),
    wheelDown: asked(y, 'down'), wheelUp: asked(y, 'up'), ...(way ? { [way === 'down' ? 'wheelDown' : 'wheelUp']: undefined } : {}),
  });
  /** The changes; every pair not listed is the same object. */
  const CHANGES = {
    still0: {
      ...arrivals(0), arrived0: undefined,
      seen200Early: moving(200, 1050), seenHalfBelow: moving(200.5, 1099), seen200Settled: moving(200, 1100), seenHalfAbove: moving(199.5, 5000),
      seenJustBelow: moving(200.75, 1050), seenJustAbove: moving(199.25, 1050), seenFarDown: moving(435.5, 1050),
    },
    still200: { ...arrivals(200), arrived200: undefined, seenJustBelow: moving(200.75, 1050), seenJustAbove: moving(199.25, 1050), seenFarUp: moving(0, 1050), seenFarDown: moving(435.5, 1050) },
    askedDown: {
      ...arrivals(200, 'down'),
      seenJustBelow: moving(200.75, 1050), seenFarDown: moving(435.5, 1050), seenJustAbove: asked(199.25, 'down'), seenFarUp: asked(0, 'down'),
    },
    askedUp: {
      ...arrivals(200, 'up'),
      seenJustAbove: moving(199.25, 1050), seenFarUp: moving(0, 1050), seenJustBelow: asked(200.75, 'up'), seenFarDown: asked(435.5, 'up'),
    },
    moving: {
      ...arrivals(200),
      seen200Settled: still(200), seenHalfAbove: still(200),
      seenJustBelow: moving(200.75, 1050), seenJustAbove: moving(199.25, 1050), seenFarUp: moving(0, 1050), seenFarDown: moving(435.5, 1050),
    },
  };
  for (const [name, state] of Object.entries(STATES)) {
    it(`in ${name} ${show(state)}`, () => {
      for (const [eventName, event] of Object.entries(EVENTS)) {
        const wanted = CHANGES[name][eventName];
        if (wanted === undefined) same(state, event, `${eventName} changes nothing in ${name}`);
        else after(state, [event], wanted, `${eventName} in ${name} is in the contract`);
      }
    });
  }
});

describe('scrollTransition: the edges', () => {
  it('0.5px is the same place, a little more is another', () => {
    same(still(100), seen(100.5, 7), '100.5 is at most 0.5px from 100');
    same(still(100), seen(99.5, 7), '99.5 is at most 0.5px from 100');
    after(still(100), [seen(100.5625, 7)], moving(100.5625, 7), '0.5625px is another place');
    after(still(100), [seen(99.4375, 7)], moving(99.4375, 7), '0.5625px up is another place');
    same(asked(100, 'down'), seen(100.5, 7), 'half a px down is no move down yet');
    after(asked(100, 'down'), [seen(100.5625, 7)], moving(100.5625, 7), 'a little more is a move down');
    same(asked(100, 'up'), seen(99.5, 7), 'half a px up is no move up yet');
    after(asked(100, 'up'), [seen(99.4375, 7)], moving(99.4375, 7), 'a little more is a move up');
  });
  it('an arrival is the same object only at exactly the y it rests at', () => {
    same(still(106), arrived(106), 'still at exactly 106');
    after(still(106), [arrived(106.25)], still(106.25), 'not exactly 106: still at the new y');
    after(still(106), [arrived(105.75)], still(105.75), 'not exactly 106: still at the new y');
  });
  it('it settles at SETTLED_MS exactly, not a moment before', () => {
    same(moving(300, 1000), seen(300, 1000 + SETTLED_MS - 1), '99ms at the same place is not settled');
    same(moving(300, 1000), seen(300, 1099.5), '99.5ms is not settled');
    after(moving(300, 1000), [seen(300, 1000 + SETTLED_MS)], still(300), 'exactly SETTLED_MS at the same place');
    after(moving(300, 1000), [seen(300.5, 1100)], still(300), 'still at the state\'s y, not the y seen');
    after(moving(300, 1000), [seen(299.5, 9000)], still(300), 'long after, still at the state\'s y');
  });
  it('the top (y 0) and the bottom of the page (max 506, a fractional max 435.5)', () => {
    after(still(0), [wheeled('down')], asked(0, 'down'), 'a wheel turn down at the top with room');
    same(still(0), wheeled('up', false), 'no room up at the top');
    same(still(506), wheeled('down', false), 'no room down at the bottom');
    after(still(506), [wheeled('up')], asked(506, 'up'), 'room up at the bottom');
    after(asked(0, 'down'), [seen(435.5, 3)], moving(435.5, 3), 'it went down to a fractional bottom');
    same(still(435.5), seen(435, 4), '435 is at most 0.5px from 435.5');
  });
  it('moving on is moving there since now; the same place keeps its since', () => {
    after(moving(200, 1000), [seen(260, 1040)], moving(260, 1040), 'it moved on');
    same(moving(200, 1000), seen(200.5, 1040), 'the same place 40ms on: nothing changes');
  });
});

describe('scrollTransition: whole walks', () => {
  it('a wheel turn down on the gutter until the page is still', () => {
    let state = after(STILL, [arrived(0)], still(0), 'a document arrived at the top');
    state = after(state, [wheeled('down')], asked(0, 'down'), 'a wheel turn down with room');
    same(state, seen(0, 10), 'it has not moved yet');
    same(state, seen(0.5, 20), 'half a px is no move');
    state = after(state, [seen(100, 30)], moving(100, 30), 'it moved down');
    same(state, seen(100.25, 80), 'no further after 50ms');
    same(state, seen(100, 129), 'not yet settled after 99ms');
    state = after(state, [seen(100, 130)], still(100), 'settled after 100ms at the same place');
    same(state, seen(100, 9999), 'and it rests');
  });
  it('a wheel turn up that is seen to go down first stays asked, at each new y', () => {
    let state = after(still(300), [wheeled('up')], asked(300, 'up'), 'a wheel turn up');
    state = after(state, [seen(320, 5)], asked(320, 'up'), 'it went down: still asked up, at 320');
    state = after(state, [seen(250, 10)], moving(250, 10), 'then up past 320: moving');
    after(state, [seen(250, 110)], still(250), 'and still at 250');
  });
  it('Run\'s smooth scroll, seen in steps, with no wheel turn', () => {
    // Insertion on a phone: the page scrolls down to 435.5 over about 0.35s.
    const steps = [[2000, 0], [2016, 12.5], [2100, 140], [2200, 330.75], [2300, 430], [2350, 435.5]];
    let state = still(0);
    same(state, seen(0, 2000), 'Run was clicked; not moved yet');
    for (const [now, y] of steps.slice(1)) state = after(state, [seen(y, now)], moving(y, now), `seen at ${y} at ${now}ms`);
    same(state, seen(435.5, 2449), 'not settled 99ms after the last move');
    after(state, [seen(435.5, 2450)], still(435.5), 'settled 100ms after it');
  });
  it('a wheel turn while the page moves, and an arrival part way', () => {
    let state = after(moving(120, 50), [wheeled('up')], asked(120, 'up'), 'a wheel turn asks from every status');
    state = after(state, [seen(60, 70)], moving(60, 70), 'up it went');
    state = after(state, [arrived(0)], still(0), 'a new path arrived at the top');
    same(state, wheeled('down', false), 'a short page has no room');
  });
});
