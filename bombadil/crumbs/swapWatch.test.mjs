// swapWatch.ts: the numbers of today's crumb as the player swaps them (3a.2).
// The watch is away, loading, free (nothing picked) or picked (one slot
// picked). A click on a free slot picks it, on the picked slot unpicks it, and
// on another free slot swaps the two values and says so; a locked slot does
// nothing. Expected states are written out by hand or come from a small model
// below, never from the code under test. Every input is deep-frozen, so a
// function that mutates one throws.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ARRAY_NAMES, LOCKED_OF, NOT_ARRAY_NAMES, START_OF, deepFreeze, expectCall, expectSame, seededRandom, show,
} from './crumbsTestKit.mjs';

const { AWAY, swapTransition, arrayCrumbOf, lockedSlots } = await import('./swapWatch.ts');
const { REPLIES } = await import('./crumbReplies.ts');

// States and events ---------------------------------------------------------------
const AWAY_STATE = { status: 'away' };
const LOADING = { status: 'loading' };
const free = (reply, values, announced = '') => ({ status: 'free', reply, values, announced });
const picked = (reply, values, slot, announced = '') => ({ status: 'picked', reply, values, announced, slot });
const LEFT = { type: 'left' };
const ARRIVED = { type: 'arrived' };
const shown = (reply) => ({ type: 'shown', reply });
const clicked = (value) => ({ type: 'clicked', value });

const next = (state, event, expected, why) => expectCall('swapTransition', swapTransition, [state, event], expected, why);
const same = (state, event, why) => expectSame('swapTransition', swapTransition, [state, event], why);
const throwsOn = (state, event, why) =>
  assert.throws(() => swapTransition(deepFreeze(state), deepFreeze(event)), Error, `swapTransition(${show(state)}, ${show(event)}) should throw: ${why}`);

const Q = START_OF.quicksort; // [8, 1, 6, 3, 2, 7, 4, 5], slots 1, 4 and 6 (values 1, 2, 4) locked
const swapped = (values, i, j) => values.map((v, k) => (k === i ? values[j] : k === j ? values[i] : v));
const said = (a, b) => `Swapped ${a} and ${b}`;

describe('AWAY', () => {
  it('is away and nothing else', () => assert.deepEqual(AWAY, AWAY_STATE, 'the watch starts off /crumbs'));
});

describe('swapTransition: every event in every status', () => {
  const STATES = {
    away: AWAY_STATE,
    loading: LOADING,
    free: free('quicksort', Q, said(3, 7)),
    picked: picked('quicksort', Q, 0, said(3, 7)),
  };
  const EVENTS = { left: LEFT, arrived: ARRIVED, shown: shown('bubble'), clickedOther: clicked(6), clickedEight: clicked(8), clickedLocked: clicked(1) };
  const TABLE = {
    away: { arrived: LOADING },
    loading: { left: AWAY_STATE, shown: free('bubble', START_OF.bubble) },
    free: { left: AWAY_STATE, arrived: LOADING, clickedOther: picked('quicksort', Q, 2, said(3, 7)), clickedEight: picked('quicksort', Q, 0, said(3, 7)) },
    picked: { left: AWAY_STATE, arrived: LOADING, clickedOther: free('quicksort', swapped(Q, 0, 2), said(8, 6)), clickedEight: free('quicksort', Q, said(3, 7)) },
  };
  for (const [status, state] of Object.entries(STATES)) {
    it(`in ${status}`, () => {
      for (const [name, event] of Object.entries(EVENTS)) {
        const expected = TABLE[status][name];
        if (expected === undefined) same(state, event, `${name} changes nothing in ${status}`);
        else next(state, event, expected, `${name} in ${status} is in the contract`);
      }
    });
  }
});

describe('swapTransition: arriving, leaving and showing', () => {
  it('arrived starts loading from any state, as a reload arrives without leaving', () => {
    for (const state of [AWAY_STATE, free('avl', START_OF.avl), picked('upset', START_OF.upset, 2, said(13, 6))]) {
      next(state, ARRIVED, LOADING, `arriving forgets ${show(state)}: the page starts again from the crumb's own arrangement`);
    }
    same(LOADING, ARRIVED, 'already loading, so nothing changes');
  });
  it('left goes away from any state but away', () => {
    for (const state of [LOADING, free('insertion', START_OF.insertion, said(5, 3)), picked('forced-order', START_OF['forced-order'], 9)]) {
      next(state, LEFT, AWAY_STATE, `leaving forgets ${show(state)}`);
    }
    same(AWAY_STATE, LEFT, 'already away');
  });
  it('shown gives each array reply its own values, nothing picked and nothing said', () => {
    for (const name of ARRAY_NAMES) next(LOADING, shown(name), free(name, START_OF[name]), `${name}'s crumb starts from its own arrangement`);
  });
  it('shown counts a slow- name as its plain one', () => {
    for (const name of ARRAY_NAMES) {
      const state = swapTransition(deepFreeze(LOADING), deepFreeze(shown(`slow-${name}`)));
      assert.equal(state.status, 'free', `slow-${name} shows ${name}'s crumb, so nothing is picked yet`);
      assert.deepEqual(state.values, START_OF[name], `slow-${name} has ${name}'s values`);
      assert.equal(state.announced, '', `slow-${name}: nothing was swapped yet`);
    }
  });
  it('shown changes nothing unless loading', () => {
    for (const state of [AWAY_STATE, free('quicksort', swapped(Q, 0, 2), said(8, 6)), picked('bubble', START_OF.bubble, 0)]) {
      same(state, shown('avl'), `the crumb is shown once per arrival; ${state.status} already knows it or is off /crumbs`);
    }
  });
  it('shown throws for a reply that serves no array crumb', () => {
    for (const name of NOT_ARRAY_NAMES) throwsOn(LOADING, shown(name), `${show(name)} serves no array crumb: the page and the spec no longer agree`);
  });
});

describe('swapTransition: clicks', () => {
  it('a click on a free slot picks it and keeps what was said', () => {
    for (const [slot, value] of [[0, 8], [2, 6], [3, 3], [5, 7], [7, 5]]) {
      next(free('quicksort', Q, said(6, 8)), clicked(value), picked('quicksort', Q, slot, said(6, 8)), `value ${value} is in free slot ${slot}`);
    }
  });
  it('a second click on the picked slot unpicks it, values and words unchanged', () => {
    for (const [slot, value] of [[0, 8], [7, 5]]) {
      next(picked('quicksort', Q, slot, said(2, 4)), clicked(value), free('quicksort', Q, said(2, 4)), `slot ${slot} was picked, so clicking it again unpicks it`);
    }
  });
  it('a click on another free slot swaps the two values and says so, picked value first', () => {
    const cases = [
      [0, 2, 'near, rightwards'], [2, 0, 'near, leftwards'], [0, 7, 'far, rightwards'], [7, 0, 'far, leftwards'],
      [3, 5, 'over a locked slot'], [5, 3, 'back over it'], [2, 3, 'neighbours'],
    ];
    for (const [from, to, why] of cases) {
      next(picked('quicksort', Q, from, said(1, 1)), clicked(Q[to]), free('quicksort', swapped(Q, from, to), said(Q[from], Q[to])),
        `slot ${from} (${Q[from]}) was picked and slot ${to} (${Q[to]}) clicked: ${why}`);
    }
  });
  it('a swap of a new arrangement uses the values as they now are', () => {
    const now = [7, 1, 3, 8, 2, 6, 4, 5];
    next(picked('undated', now, 3, said(6, 3)), clicked(7), free('undated', [8, 1, 3, 7, 2, 6, 4, 5], said(8, 7)), 'slot 3 now holds 8 and slot 0 holds 7');
  });
  it('a click on a locked slot changes nothing, picked or not', () => {
    for (const name of ARRAY_NAMES) {
      const values = START_OF[name];
      const freeSlot = values.findIndex((_, i) => !LOCKED_OF[name].includes(i));
      for (const slot of LOCKED_OF[name]) {
        same(free(name, values, said(0, 0)), clicked(values[slot]), `${name}: slot ${slot} (${values[slot]}) is locked`);
        same(picked(name, values, freeSlot, said(0, 0)), clicked(values[slot]), `${name}: slot ${slot} is locked, so slot ${freeSlot} stays picked`);
      }
    }
  });
  it('every free slot of every crumb can be picked, and swapped with every other', () => {
    for (const name of ARRAY_NAMES) {
      const values = START_OF[name];
      const freeSlots = values.map((_, i) => i).filter((i) => !LOCKED_OF[name].includes(i));
      for (const a of freeSlots) {
        next(free(name, values), clicked(values[a]), picked(name, values, a), `${name}: slot ${a} is free`);
        for (const b of freeSlots.filter((s) => s !== a)) {
          next(picked(name, values, a), clicked(values[b]), free(name, swapped(values, a, b), said(values[a], values[b])), `${name}: swap slots ${a} and ${b}`);
        }
      }
    }
  });
  it('a click changes nothing while away or loading', () => {
    for (const state of [AWAY_STATE, LOADING]) same(state, clicked(8), `there are no slots while ${state.status}`);
  });
  it('a click on a value no slot holds throws', () => {
    for (const value of [0, 9, -1, 1.5, 80]) {
      throwsOn(free('quicksort', Q), clicked(value), `no slot holds ${value}: the page and the spec no longer agree`);
      throwsOn(picked('quicksort', Q, 0), clicked(value), `no slot holds ${value}, even with a slot picked`);
    }
  });
});

describe('arrayCrumbOf and lockedSlots', () => {
  it('give each array reply its crumb and its locked slots, slow- names too', () => {
    for (const name of ARRAY_NAMES) {
      for (const asked of [name, `slow-${name}`]) {
        expectCall('arrayCrumbOf', arrayCrumbOf, [asked], REPLIES[name].view.crumb, `${asked} serves ${name}'s crumb`);
        const locked = lockedSlots(asked);
        assert.deepEqual([...locked].sort((a, b) => a - b), LOCKED_OF[name], `${asked} locks slots ${show(LOCKED_OF[name])}; got ${show(locked)}`);
      }
      assert.deepEqual(arrayCrumbOf(name).values, START_OF[name], `${name}'s values are the fixture's`);
    }
  });
  it('arrayCrumbOf throws for any other name', () => {
    for (const name of NOT_ARRAY_NAMES) assert.throws(() => arrayCrumbOf(name), Error, `${show(name)} serves no array crumb`);
  });
});

describe('swapTransition: a random walk against a model', () => {
  /** The contract as a small model, with the locked slots from LOCKED_OF. */
  const model = (state, event) => {
    switch (event.type) {
      case 'left': return state.status === 'away' ? state : AWAY_STATE;
      case 'arrived': return state.status === 'loading' ? state : LOADING;
      case 'shown': return state.status === 'loading' ? free(event.reply, START_OF[event.reply]) : state;
      default: {
        if (state.status !== 'free' && state.status !== 'picked') return state;
        const slot = state.values.indexOf(event.value);
        if (LOCKED_OF[state.reply].includes(slot)) return state;
        if (state.status === 'free') return picked(state.reply, state.values, slot, state.announced);
        if (state.slot === slot) return free(state.reply, state.values, state.announced);
        return free(state.reply, swapped(state.values, state.slot, slot), said(state.values[state.slot], event.value));
      }
    }
  };
  const random = seededRandom(20261223);
  const pick = (list) => list[Math.floor(random() * list.length)];
  /** Mostly clicks on a value the slots hold; now and then leaving, arriving or a crumb shown. */
  const eventFor = (state) => {
    const roll = random();
    if (roll < 0.04) return LEFT;
    if (roll < 0.08) return ARRIVED;
    if (roll < 0.14 || state.status === 'away' || state.status === 'loading') {
      if (state.status === 'away') return ARRIVED;
      return roll < 0.5 || state.status !== 'loading' ? shown(pick(ARRAY_NAMES)) : clicked(8);
    }
    return clicked(pick(state.values));
  };
  it('matches the model for 3000 events, and returns the same object when nothing changes', () => {
    let state = AWAY;
    let swaps = 0;
    for (let step = 0; step < 3000; step += 1) {
      const event = deepFreeze(eventFor(state));
      const expected = model(state, event);
      const actual = swapTransition(state, event);
      const where = `step ${step}: ${show(event)} from ${show(state)}`;
      if (expected === state) assert.equal(actual, state, `${where} changes nothing, so the same object; got ${show(actual)}`);
      else assert.deepEqual(actual, expected, where);
      if (expected.status === 'free' && state.status === 'picked' && expected.announced !== state.announced) swaps += 1;
      if (actual.values) assert.deepEqual([...actual.values].sort((a, b) => a - b), [...START_OF[actual.reply]].sort((a, b) => a - b), `${where}: swapping keeps the same values`);
      state = deepFreeze(actual);
    }
    assert.ok(swaps > 100, `the walk should swap often; it swapped ${swaps} times`);
  });
});
