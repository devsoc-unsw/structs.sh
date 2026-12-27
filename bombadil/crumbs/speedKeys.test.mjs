// speedKeys.ts (3a.7b): the Speed menu by keys. Closed with the speed chosen,
// or open with the speed chosen and the option lit (focused). A new page is
// closed at 1×. Opened at the speed chosen, the first or the last; in the open
// list Up and Down go round the ends, PageUp and PageDown go ten and stop at
// the ends, first and last jump; a digit, open or closed, goes to the next
// speed after the lit (or chosen) one, round the end, whose label starts with
// it; chose takes the lit speed and closes, dropped closes and keeps the speed.
// speedKeyDifference compares the watch with the menu; its words are not
// pinned, only that there are some. Every pair of a state and an event is
// written out by hand from the eleven labels; inputs are frozen and a state
// that would be equal is the same object.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { show } from './crumbsTestKit.mjs';
import { transitionChecks } from './playbackTestKit.mjs';
import {
  CHOSE, DROPPED, LABELS, S_ARRIVED, closed, expectDiffers, expectMatch, movedBy, open, opened, seenMenu, typed,
} from './toolKeyTestKit.mjs';

const { SPEED_CLOSED, speedKeyDifference, speedKeyTransition } = await import('./speedKeys.ts');
const { same, after } = transitionChecks('speedKeyTransition', speedKeyTransition);

describe('SPEED_CLOSED', () => {
  it('is closed at 1×, as on arrival', () => {
    assert.deepEqual(SPEED_CLOSED, closed('1×'), `SPEED_CLOSED should be closed at 1×; got ${show(SPEED_CLOSED)}`);
  });
});

describe('speedKeyTransition: every status with every event', () => {
  const STATES = {
    closed1: closed('1×'), closed5: closed('5×'), closedQuarter: closed('0.25×'),
    open1at1: open('1×', '1×'), open1atFirst: open('1×', '0.25×'), open2atLast: open('2×', '5×'), openHalfAt1_5: open('0.5×', '1.5×'),
  };
  const EVENTS = {
    arrived: S_ARRIVED, atChosen: opened('chosen'), atFirst: opened('first'), atLast: opened('last'),
    up: movedBy('up'), down: movedBy('down'), pageUp: movedBy('pageUp'), pageDown: movedBy('pageDown'), first: movedBy('first'), last: movedBy('last'),
    d0: typed(0), d1: typed(1), d2: typed(2), d5: typed(5), d9: typed(9), chose: CHOSE, dropped: DROPPED,
  };
  /** The changes, by hand; every pair not listed is the same object. */
  const CHANGES = {
    closed1: {
      atChosen: open('1×', '1×'), atFirst: open('1×', '0.25×'), atLast: open('1×', '5×'),
      d0: closed('0.25×'), d1: closed('1.25×'), d2: closed('2×'), d5: closed('5×'),
    },
    closed5: {
      arrived: closed('1×'), atChosen: open('5×', '5×'), atFirst: open('5×', '0.25×'), atLast: open('5×', '5×'),
      d0: closed('0.25×'), d1: closed('1×'), d2: closed('2×'),
    },
    closedQuarter: {
      arrived: closed('1×'), atChosen: open('0.25×', '0.25×'), atFirst: open('0.25×', '0.25×'), atLast: open('0.25×', '5×'),
      d0: closed('0.5×'), d1: closed('1×'), d2: closed('2×'), d5: closed('5×'),
    },
    open1at1: {
      arrived: closed('1×'), up: open('1×', '0.75×'), down: open('1×', '1.25×'), pageUp: open('1×', '0.25×'), pageDown: open('1×', '5×'),
      first: open('1×', '0.25×'), last: open('1×', '5×'),
      d0: open('1×', '0.25×'), d1: open('1×', '1.25×'), d2: open('1×', '2×'), d5: open('1×', '5×'), chose: closed('1×'), dropped: closed('1×'),
    },
    open1atFirst: {
      arrived: closed('1×'), up: open('1×', '5×'), down: open('1×', '0.5×'), pageDown: open('1×', '5×'), last: open('1×', '5×'),
      d0: open('1×', '0.5×'), d1: open('1×', '1×'), d2: open('1×', '2×'), d5: open('1×', '5×'), chose: closed('0.25×'), dropped: closed('1×'),
    },
    open2atLast: {
      arrived: closed('1×'), up: open('2×', '4×'), down: open('2×', '0.25×'), pageUp: open('2×', '0.25×'), first: open('2×', '0.25×'),
      d0: open('2×', '0.25×'), d1: open('2×', '1×'), d2: open('2×', '2×'), chose: closed('5×'), dropped: closed('2×'),
    },
    openHalfAt1_5: {
      arrived: closed('1×'), up: open('0.5×', '1.25×'), down: open('0.5×', '1.75×'), pageUp: open('0.5×', '0.25×'), pageDown: open('0.5×', '5×'),
      first: open('0.5×', '0.25×'), last: open('0.5×', '5×'),
      d0: open('0.5×', '0.25×'), d1: open('0.5×', '1.75×'), d2: open('0.5×', '2×'), d5: open('0.5×', '5×'), chose: closed('1.5×'), dropped: closed('0.5×'),
    },
  };
  for (const [name, state] of Object.entries(STATES)) {
    it(`in ${name}`, () => {
      for (const [eventName, event] of Object.entries(EVENTS)) {
        const wanted = CHANGES[name][eventName];
        if (wanted === undefined) same(state, event, `${eventName} changes nothing in ${name}`);
        else after(state, [event], wanted, `${eventName} in ${name} is in the contract`);
      }
    });
  }
});

describe('speedKeyTransition: going round both ends', () => {
  it('Down from the first lights each speed in turn and goes round to the first; Up the other way', () => {
    let state = after(closed('1×'), [opened('first')], open('1×', '0.25×'), 'Home on the closed menu');
    for (const lit of [...LABELS.slice(1), LABELS[0]]) state = after(state, [movedBy('down')], open('1×', lit), `Down lights ${lit}`);
    for (const lit of [...LABELS].reverse()) state = after(state, [movedBy('up')], open('1×', lit), `Up lights ${lit}`);
  });
  it('PageDown and PageUp go ten and stop at the ends, never round', () => {
    after(open('1×', '0.25×'), [movedBy('pageDown')], open('1×', '5×'), 'ten on from the first is the last');
    after(open('1×', '0.5×'), [movedBy('pageDown')], open('1×', '5×'), 'ten on from the second stops at the last');
    after(open('1×', '5×'), [movedBy('pageUp')], open('1×', '0.25×'), 'ten back from the last is the first');
    after(open('1×', '4×'), [movedBy('pageUp')], open('1×', '0.25×'), 'ten back from 4×, the tenth speed, stops at the first');
    same(open('1×', '5×'), movedBy('pageDown'), 'already on the last');
    same(open('1×', '0.25×'), movedBy('pageUp'), 'already on the first');
  });
});

describe('speedKeyTransition: digits', () => {
  /** [speed chosen, digit, the speed it chooses, or null: nothing changes] */
  const CLOSED_TYPED = [
    ['1×', 1, '1.25×'], ['1.25×', 1, '1.5×'], ['1.5×', 1, '1.75×'], ['1.75×', 1, '1×'], ['0.5×', 1, '1×'], ['3×', 1, '1×'],
    ['1×', 0, '0.25×'], ['0.25×', 0, '0.5×'], ['0.5×', 0, '0.75×'], ['0.75×', 0, '0.25×'], ['5×', 0, '0.25×'],
    ['1×', 2, '2×'], ['1×', 3, '3×'], ['1×', 4, '4×'], ['0.25×', 5, '5×'],
    ['2×', 2, null], ['3×', 3, null], ['4×', 4, null], ['5×', 5, null],
    ...[6, 7, 8, 9].map((digit) => ['1×', digit, null]),
  ];
  it('closed: chooses at once, without opening, the next speed whose label starts with the digit', () => {
    for (const [speed, digit, to] of CLOSED_TYPED) {
      if (to === null) same(closed(speed), typed(digit), `no other speed after ${speed} starts with ${digit}`);
      else after(closed(speed), [typed(digit)], closed(to), `${digit} after ${speed}, round the end`);
    }
  });
  it('open: lights the next one after the lit one, the speed chosen kept', () => {
    for (const [lit, digit, to] of CLOSED_TYPED) {
      if (to === null) same(open('3×', lit), typed(digit), `no other speed after the lit ${lit} starts with ${digit}`);
      else after(open('3×', lit), [typed(digit)], open('3×', to), `${digit} after the lit ${lit}`);
    }
  });
  it('one round of 1 and of 0 from 1×, as measured', () => {
    let state = closed('1×');
    for (const to of ['1.25×', '1.5×', '1.75×', '1×']) state = after(state, [typed(1)], closed(to), `1 goes on to ${to}`);
    for (const to of ['0.25×', '0.5×', '0.75×', '0.25×']) state = after(state, [typed(0)], closed(to), `0 goes on to ${to}`);
  });
});

describe('speedKeyTransition: the measured walk', () => {
  it('open, light, choose; type; open at the ends; escape and tab keep the speed; a new page', () => {
    let state = after(closed('1×'), [opened('chosen')], open('1×', '1×'), 'Enter opens with 1× lit');
    for (const lit of ['1.25×', '1.5×', '1.75×', '2×']) state = after(state, [movedBy('down')], open('1×', lit), `Down to ${lit}`);
    state = after(state, [CHOSE], closed('2×'), 'Enter chooses 2× and closes');
    state = after(state, [typed(3)], closed('3×'), '3 chooses 3× without opening');
    state = after(state, [opened('last')], open('3×', '5×'), 'End opens with the last lit');
    state = after(state, [movedBy('down')], open('3×', '0.25×'), 'Down goes round to the first');
    state = after(state, [DROPPED], closed('3×'), 'Escape keeps 3×');
    state = after(state, [opened('first'), movedBy('last')], open('3×', '5×'), 'Home, then End');
    state = after(state, [DROPPED], closed('3×'), 'Tab closes and keeps 3×');
    same(state, CHOSE, 'Enter on the closed menu is an opening, not a choice');
    same(state, DROPPED, 'nothing to close');
    for (const by of ['up', 'down', 'pageUp', 'pageDown', 'first', 'last']) same(state, movedBy(by), `${by} on the closed menu is not a move`);
    same(open('3×', '1×'), opened('chosen'), 'already open');
    after(state, [S_ARRIVED], closed('1×'), 'a new page is 1× again');
    same(closed('1×'), S_ARRIVED, 'already as on arrival');
  });
});

describe('speedKeyDifference', () => {
  const NAME = 'speedKeyDifference';
  it('as it should be', () => {
    const right = [
      [closed('1×'), seenMenu('1×', false), 'closed at 1×'],
      [closed('2×'), seenMenu('2×', false, { options: LABELS, lit: '2×', ring: true, chosen: ['2×'] }), 'closed: only the label and open matter'],
      [closed('0.25×'), seenMenu('0.25×', false, { chosen: ['5×'], lit: '1×' }), 'closed: only the label and open matter'],
      [open('1×', '1×'), seenMenu('1×', true, { lit: '1×', ring: true, chosen: ['1×'] }), 'open at the speed chosen'],
      [open('2×', '0.25×'), seenMenu('2×', true, { lit: '0.25×', ring: true, chosen: ['2×'] }), 'the first lit, 2× still chosen'],
    ];
    for (const [watch, seen, why] of right) expectMatch(NAME, speedKeyDifference, watch, seen, why);
  });
  it('one way each a page can be wrong', () => {
    const OPEN = open('2×', '3×');
    const page = (more) => seenMenu('2×', true, { lit: '3×', ring: true, chosen: ['2×'], ...more });
    const wrong = [
      [closed('1×'), null, 'no Speed menu'],
      [OPEN, null, 'no Speed menu'],
      [closed('1×'), seenMenu('2×', false), 'the label is not the speed chosen'],
      [closed('1×'), seenMenu('1×', true, { lit: '1×', ring: true, chosen: ['1×'] }), 'the list is open though closed'],
      [OPEN, seenMenu('2×', false), 'the list is closed though open'],
      [OPEN, page({ label: '3×' }), 'the label shows the lit speed, not the chosen one'],
      [OPEN, page({ options: LABELS.slice(1) }), 'a speed is missing'],
      [OPEN, page({ options: [...LABELS].reverse() }), 'the speeds are out of order'],
      [OPEN, page({ lit: null, ring: false }), 'no option has the focus'],
      [OPEN, page({ lit: '4×' }), 'another option is lit'],
      [OPEN, page({ ring: false }), 'the lit option shows no ring'],
      [OPEN, page({ chosen: [] }), 'none is marked selected'],
      [OPEN, page({ chosen: ['3×'] }), 'the lit one is marked selected, not the chosen one'],
      [OPEN, page({ chosen: ['2×', '3×'] }), 'two are marked selected'],
    ];
    for (const [watch, seen, why] of wrong) expectDiffers(NAME, speedKeyDifference, watch, seen, why);
  });
});
