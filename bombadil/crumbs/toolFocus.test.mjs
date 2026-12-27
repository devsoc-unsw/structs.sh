// toolFocus.ts (3a.7b): which toolbar button is the Tab stop, and whether its
// tooltip shows its name. Outside (the focus is elsewhere) or inside (the stop
// has the focus, named: its name shows; never for Play). A new page is outside
// on `start`; Tab onto the toolbar shows the stop's name; Left and Right move
// round the ends, Home and End to the first and last button, and the button
// moved to stays the stop after the focus leaves; Enter, Space and Escape hide
// the name until the focus moves to another button or comes back.
// followFocus follows the focus watch on and off the 'toolbar' stop.
// toolFocusDifference compares the watch with the page; its words are not
// pinned, only that there are some. Every pair of a state and an event is
// written out by hand; inputs are frozen and an event that changes nothing
// returns the same object.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';
import { transitionChecks } from './playbackTestKit.mjs';
import { F_AWAY, WRAPPED, nowhere, on } from './keyTestKit.mjs';
import {
  BUTTON_ORDER, ENTERED, MOVES, NAME_OF, OUT_START, PRESSED, T_ARRIVED, T_LEFT, expectDiffers, expectMatch, inside, movedWay, outside, seenTools,
} from './toolKeyTestKit.mjs';

const { OUTSIDE, followFocus, toolFocusDifference, toolFocusTransition } = await import('./toolFocus.ts');
const { same, after } = transitionChecks('toolFocusTransition', toolFocusTransition);
const WAYS = ['left', 'right', 'home', 'end'];

describe('OUTSIDE', () => {
  it('is outside with `start` the stop, as on arrival', () => {
    assert.deepEqual(OUTSIDE, OUT_START, `OUTSIDE should be ${show(OUT_START)}; got ${show(OUTSIDE)}`);
  });
});

describe('toolFocusTransition: every status with every event', () => {
  const STATES = {
    outStart: outside('start'), outPlay: outside('play'), outEnd: outside('end'),
    inStartNamed: inside('start', true), inStartQuiet: inside('start', false), inPlay: inside('play', false),
    inBackNamed: inside('back', true), inNextNamed: inside('next', true), inEndQuiet: inside('end', false),
  };
  const EVENTS = {
    arrived: T_ARRIVED, entered: ENTERED, left: T_LEFT, pressed: PRESSED,
    moveLeft: movedWay('left'), moveRight: movedWay('right'), moveHome: movedWay('home'), moveEnd: movedWay('end'),
  };
  /** The changes, by hand; every pair not listed is the same object. */
  const CHANGES = {
    outStart: { entered: inside('start', true) },
    outPlay: { arrived: OUT_START, entered: inside('play', false) },
    outEnd: { arrived: OUT_START, entered: inside('end', true) },
    inStartNamed: { arrived: OUT_START, left: outside('start'), pressed: inside('start', false), moveLeft: inside('end', true), moveRight: inside('back', true), moveEnd: inside('end', true) },
    inStartQuiet: { arrived: OUT_START, left: outside('start'), moveLeft: inside('end', true), moveRight: inside('back', true), moveEnd: inside('end', true) },
    inPlay: { arrived: OUT_START, left: outside('play'), moveLeft: inside('back', true), moveRight: inside('next', true), moveHome: inside('start', true), moveEnd: inside('end', true) },
    inBackNamed: { arrived: OUT_START, left: outside('back'), pressed: inside('back', false), moveLeft: inside('start', true), moveRight: inside('play', false), moveHome: inside('start', true), moveEnd: inside('end', true) },
    inNextNamed: { arrived: OUT_START, left: outside('next'), pressed: inside('next', false), moveLeft: inside('play', false), moveRight: inside('end', true), moveHome: inside('start', true), moveEnd: inside('end', true) },
    inEndQuiet: { arrived: OUT_START, left: outside('end'), moveLeft: inside('next', true), moveRight: inside('start', true), moveHome: inside('start', true) },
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

describe('toolFocusTransition: moves', () => {
  it('every way from every button, inside and named or not: round both ends, Play never named', () => {
    for (const from of BUTTON_ORDER) {
      for (const named of [true, false]) {
        if (from === 'play' && named) continue;
        for (const way of WAYS) {
          const to = MOVES[from][way];
          if (to === from) same(inside(from, named), movedWay(way), `${way} on ${from} moves nothing`);
          else after(inside(from, named), [movedWay(way)], inside(to, to !== 'play'), `${way} from ${from} goes to ${to}`);
        }
      }
    }
  });
  it('five Rights go once round, and five Lefts back again', () => {
    let state = after(OUT_START, [ENTERED], inside('start', true), 'Tab onto the toolbar on arrival lands on start');
    for (const to of ['back', 'play', 'next', 'end', 'start']) state = after(state, [movedWay('right')], inside(to, to !== 'play'), `Right goes on to ${to}`);
    for (const to of ['end', 'next', 'play', 'back', 'start']) state = after(state, [movedWay('left')], inside(to, to !== 'play'), `Left goes back to ${to}`);
  });
  it('a move while outside does nothing: the keys go elsewhere', () => {
    for (const from of BUTTON_ORDER) for (const way of WAYS) same(outside(from), movedWay(way), `the focus is not on the toolbar (stop ${from})`);
  });
});

describe('toolFocusTransition: the measured walk', () => {
  it('Tab on, move, press, leave, come back, a new page', () => {
    let state = after(outside('next'), [T_ARRIVED], OUT_START, 'a new page starts on start');
    state = after(state, [ENTERED], inside('start', true), 'Tab onto the toolbar: start, with its name');
    state = after(state, [movedWay('end')], inside('end', true), 'End: Skip to the end, named');
    state = after(state, [PRESSED], inside('end', false), 'Enter hides the name; the focus stays');
    same(state, PRESSED, 'pressed again at once: still hidden');
    same(state, movedWay('end'), 'End on end moves nothing and leaves the name hidden');
    state = after(state, [movedWay('left')], inside('next', true), 'Left to Next step shows its name');
    state = after(state, [movedWay('left')], inside('play', false), 'Left to Play: Play has no tooltip');
    same(state, PRESSED, 'Enter on Play: nothing to hide');
    state = after(state, [movedWay('left')], inside('back', true), 'Left to Previous step, named');
    state = after(state, [T_LEFT], outside('back'), 'Tab away: back stays the stop');
    same(state, PRESSED, 'a press elsewhere is not on the toolbar');
    state = after(state, [ENTERED], inside('back', true), 'Tab back lands on back, its name shown again');
    state = after(state, [PRESSED, T_LEFT, ENTERED], inside('back', true), 'hidden by Escape, then shown again on coming back');
    after(state, [T_ARRIVED], OUT_START, 'a reload starts on start again');
  });
  it('arrival keeps the very object when already outside on start', () => {
    same(OUT_START, T_ARRIVED, 'already as on arrival');
  });
});

describe('followFocus', () => {
  const NOT_TOOLBAR = [F_AWAY, nowhere(null), nowhere('toolbar'), WRAPPED, on('slider', true), on('speed', true), on('skip', true), on('goBack', true), on('drawing:0', true)];
  const follow = (state, focus) => followFocus(deepFreeze(structuredClone(state)), deepFreeze(focus));
  it('the focus came onto the toolbar: entered, on the stop', () => {
    for (const stop of BUTTON_ORDER) {
      const got = follow(outside(stop), on('toolbar', true));
      const wanted = inside(stop, stop !== 'play');
      assert.deepEqual(got, wanted, `followFocus(${show(outside(stop))}, on toolbar) should be ${show(wanted)}; got ${show(got)}`);
    }
  });
  it('the focus left the toolbar: left, the stop kept', () => {
    for (const focus of NOT_TOOLBAR) {
      for (const state of [inside('next', true), inside('play', false), inside('start', false)]) {
        const got = follow(state, focus);
        assert.deepEqual(got, outside(state.stop), `followFocus(${show(state)}, ${show(focus)}) should be ${show(outside(state.stop))}; got ${show(got)}`);
      }
    }
  });
  it('the same object when the focus stayed on or off the toolbar', () => {
    const cases = [
      [inside('next', false), on('toolbar', true), 'still on the toolbar: the name stays hidden'],
      [inside('end', true), on('toolbar', true), 'still on the toolbar'],
      ...NOT_TOOLBAR.map((focus) => [outside('back'), focus, `still off the toolbar: ${show(focus)}`]),
    ];
    for (const [state, focus, why] of cases) {
      const frozen = deepFreeze(structuredClone(state));
      const got = followFocus(frozen, deepFreeze(focus));
      assert.equal(got, frozen, `followFocus(${show(state)}, ${show(focus)}) should be the same object because ${why}; got ${show(got)}`);
    }
  });
});

describe('toolFocusDifference', () => {
  const NAME = 'toolFocusDifference';
  it('as it should be', () => {
    const right = [
      [outside('start'), seenTools(['start'], null), 'on arrival: start is the stop, nothing focused'],
      [outside('next'), seenTools(['next'], null), 'next stays the stop after the focus left'],
      [inside('start', true), seenTools(['start'], 'start', [NAME_OF.start]), 'focused by Tab, its name shown'],
      [inside('back', false), seenTools(['back'], 'back'), 'its name hidden by Enter'],
      [inside('play', false), seenTools(['play'], 'play'), 'Play has no tooltip'],
      [inside('next', true), seenTools(['next'], 'next', [NAME_OF.next]), 'Next step named'],
      [inside('end', true), seenTools(['end'], 'end', [NAME_OF.end]), 'Skip to the end named'],
    ];
    for (const [watch, seen, why] of right) expectMatch(NAME, toolFocusDifference, watch, seen, why);
  });
  it('one way each a page can be wrong', () => {
    const wrong = [
      [outside('start'), null, 'no toolbar on the page'],
      [inside('start', true), null, 'no toolbar on the page'],
      [outside('start'), seenTools([], null), 'no button is a Tab stop'],
      [outside('start'), seenTools(['start', 'back'], null), 'two buttons are Tab stops'],
      [outside('next'), seenTools(['start'], null), 'the stop went back to start when the focus left'],
      [inside('back', true), seenTools(['start'], 'back', [NAME_OF.back]), 'the focused button is not the Tab stop'],
      [inside('back', true), seenTools(['back'], null, [NAME_OF.back]), 'nothing focused though Tab brought the focus there'],
      [inside('back', true), seenTools(['back'], 'start', [NAME_OF.back]), 'another button has the focus'],
      [outside('back'), seenTools(['back'], 'back'), 'a button is focused though the focus left'],
      [inside('back', true), seenTools(['back'], 'back'), 'its name does not show'],
      [inside('back', false), seenTools(['back'], 'back', [NAME_OF.back]), 'its name shows though Enter hid it'],
      [inside('back', true), seenTools(['back'], 'back', [NAME_OF.start]), 'another button’s name shows'],
      [inside('back', true), seenTools(['back'], 'back', [NAME_OF.back, NAME_OF.next]), 'two tooltips show'],
      [outside('back'), seenTools(['back'], null, [NAME_OF.back]), 'a name shows with the focus elsewhere'],
      [inside('play', false), seenTools(['play'], 'play', ['Play']), 'Play shows a tooltip'],
    ];
    for (const [watch, seen, why] of wrong) expectDiffers(NAME, toolFocusDifference, watch, seen, why);
  });
});
