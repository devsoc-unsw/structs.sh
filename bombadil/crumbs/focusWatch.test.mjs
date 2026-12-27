// focusWatch.ts (3a.7a): what must be focused on /crumbs. stopsOf gives the
// page's Tab stops in the measured order: Go back, home, About, the theme,
// each free slot while ready, each drawing, the toolbar, the slider with a run
// on the stages, Speed, Run while ready or Skip while running, Share once
// over, the help summary. The watch is away, nowhere (the next Tab goes to the
// first stop after `from`), wrapped (past the last stop) or on a stop (byKey:
// its ring must show). focusDifference says how the page differs. The orders
// are written out by hand from the fixtures' free slots; a drawing's number is
// left open by the contract, so it is only checked to be a distinct
// `drawing:<n>`. The words of a difference are not pinned, only that they name
// both sides. Inputs are frozen; an event that changes nothing returns the
// same object.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';
import { transitionChecks } from './playbackTestKit.mjs';
import {
  AFTER_Q, ARRIVED, F_AWAY, LEFT, OVER_Q, READY_Q, RUNNING_Q, WRAPPED, clickedOn, names, nowhere, on, seenStop, sent, shape, stopsNow, tabbed,
} from './keyTestKit.mjs';

const { focusDifference, focusTransition, isFocusSeen, stopsOf, tabAcrossEnd } = await import('./focusWatch.ts');
const { same, after } = transitionChecks('focusTransition', focusTransition);

const HEADER = ['goBack', 'home', 'about', 'theme'];
const slots = (free) => free.map((i) => `slot:${i}`);
const drawings = (n) => Array.from({ length: n }, () => 'drawing');
/** stopsOf on frozen facts, its drawings checked to be distinct `drawing:<n>` and then named 'drawing'. */
function stopsShape(facts) {
  const stops = stopsOf(deepFreeze(facts));
  const drawn = stops.filter((stop) => stop.startsWith('drawing'));
  assert.ok(drawn.every((stop) => /^drawing:\d+$/.test(stop)), `stopsOf(${show(facts)}): each drawing is drawing:<n>; got ${show(drawn)}`);
  assert.equal(new Set(drawn).size, drawn.length, `stopsOf(${show(facts)}): the drawings' stops are distinct; got ${show(drawn)}`);
  return shape(stops);
}
const order = (facts, expected, why) =>
  assert.deepEqual(stopsShape(facts), expected, `stopsOf(${show(facts)}) should be ${show(expected)} because ${why}; got ${show(stopsShape(facts))}`);

describe('stopsOf: the measured Tab orders', () => {
  const tail = (...rest) => ['toolbar', ...rest, 'help'];
  it('quicksort, one drawing: free slots 0, 2, 3, 5, 7 while ready', () => {
    const free = [0, 2, 3, 5, 7];
    order({ game: 'ready', free, drawings: 1, loaded: false }, [...HEADER, ...slots(free), 'drawing', ...tail('speed', 'run')], 'ready with no run on the stages: no slider');
    order({ game: 'ready', free, drawings: 1, loaded: true }, [...HEADER, ...slots(free), 'drawing', ...tail('slider', 'speed', 'run')], 'ready after a try with no swap since: the slider');
    order({ game: 'running', free, drawings: 1, loaded: true }, [...HEADER, 'drawing', ...tail('slider', 'speed', 'skip')], 'all slots are disabled while running; Skip in place of Run');
    order({ game: 'over', free, drawings: 1, loaded: true }, [...HEADER, 'drawing', ...tail('slider', 'speed', 'share')], 'all slots are disabled once over; Share, no Run or Skip');
  });
  it('avl, one drawing: free slots 1, 2, 3, 4, 6, 7 (0 and 5 locked)', () => {
    const free = [1, 2, 3, 4, 6, 7];
    order({ game: 'ready', free, drawings: 1, loaded: false }, [...HEADER, ...slots(free), 'drawing', ...tail('speed', 'run')], 'locked slots are never stops');
    order({ game: 'running', free, drawings: 1, loaded: true }, [...HEADER, 'drawing', ...tail('slider', 'speed', 'skip')], 'running');
  });
  it('upset, two drawings: free slots 2, 3, 4, 6, 7, 8, 10, 13', () => {
    const free = [2, 3, 4, 6, 7, 8, 10, 13];
    order({ game: 'ready', free, drawings: 2, loaded: false }, [...HEADER, ...slots(free), ...drawings(2), ...tail('speed', 'run')], 'two drawings, each a stop');
    order({ game: 'ready', free, drawings: 2, loaded: true }, [...HEADER, ...slots(free), ...drawings(2), ...tail('slider', 'speed', 'run')], 'the slider after a try');
    order({ game: 'running', free, drawings: 2, loaded: true }, [...HEADER, ...drawings(2), ...tail('slider', 'speed', 'skip')], 'running');
    order({ game: 'over', free, drawings: 2, loaded: true }, [...HEADER, ...drawings(2), ...tail('slider', 'speed', 'share')], 'over');
  });
  it('the slots come in the order given, and none with nothing free', () => {
    order({ game: 'ready', free: [], drawings: 1, loaded: false }, [...HEADER, 'drawing', ...tail('speed', 'run')], 'no free slot, no slot stop');
    order({ game: 'ready', free: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], drawings: 1, loaded: false }, [...HEADER, ...slots([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), 'drawing', ...tail('speed', 'run')], 'forced-order locks nothing');
  });
  it('the toolbar is one stop also with no run on the stages', () => {
    const stops = stopsOf(deepFreeze({ game: 'ready', free: [0, 2], drawings: 1, loaded: false }));
    assert.equal(stops.filter((stop) => stop === 'toolbar').length, 1, `one toolbar stop; got ${show(stops)}`);
  });
});

describe('focusTransition: every status with every event', () => {
  const STATES = {
    away: F_AWAY, nowhereNull: nowhere(null), nowhereSkip: nowhere('skip'), nowhereSlot3: nowhere('slot:3'),
    wrapped: WRAPPED, onRunKey: on('run', true), onRunMouse: on('run', false), onHelp: on('help', true),
  };
  const EVENTS = {
    arrived: ARRIVED, left: LEFT, tabReady: tabbed(READY_Q), tabRunning: tabbed(RUNNING_Q), tabOver: tabbed(OVER_Q), tabNone: tabbed([]),
    clicked: clickedOn('slot:2'), sentKey: sent('skip', true), sentMouse: sent('skip', false),
    stopsReady: stopsNow(READY_Q), stopsRunning: stopsNow(RUNNING_Q), seenGoBack: seenStop('goBack'), seenNull: seenStop(null), seenRun: seenStop('run'),
  };
  /** The changes; every pair not listed is the same object. */
  const CHANGES = {
    away: { arrived: nowhere(null) },
    nowhereNull: { tabReady: on('goBack', true), tabRunning: on('goBack', true), tabOver: on('goBack', true) },
    nowhereSkip: { tabReady: on('help', true), tabRunning: on('help', true), tabOver: on('share', true) },
    nowhereSlot3: { tabReady: on('slot:5', true), tabRunning: on('drawing:0', true), tabOver: on('drawing:0', true) },
    wrapped: { tabReady: on('goBack', true), tabRunning: on('goBack', true), tabOver: on('goBack', true), seenGoBack: on('goBack', true) },
    onRunKey: { tabReady: on('help', true), tabRunning: on('skip', true), tabOver: on('share', true), stopsRunning: nowhere('run') },
    onRunMouse: { tabReady: on('help', true), tabRunning: on('skip', true), tabOver: on('share', true), stopsRunning: nowhere('run') },
    onHelp: { tabReady: WRAPPED, tabRunning: WRAPPED, tabOver: WRAPPED },
  };
  // Off away: left goes away, a click or a send goes on its stop, and an arrival starts again (already so in nowhere from null).
  for (const name of Object.keys(STATES).filter((key) => key !== 'away')) {
    Object.assign(CHANGES[name], { left: F_AWAY, clicked: on('slot:2', false), sentKey: on('skip', true), sentMouse: on('skip', false) });
    if (name !== 'nowhereNull') CHANGES[name].arrived = nowhere(null);
  }
  for (const [name, state] of Object.entries(STATES)) {
    it(`in ${name}`, () => {
      for (const [eventName, event] of Object.entries(EVENTS)) {
        const expected = CHANGES[name][eventName];
        if (expected === undefined) same(state, event, `${eventName} changes nothing in ${name}`);
        else after(state, [event], expected, `${eventName} in ${name} is in the contract`);
      }
    });
  }
});

describe('focusTransition: the same object when nothing changes', () => {
  it('a click or a send to where the focus already is, as it is', () => {
    same(on('slot:2', false), clickedOn('slot:2'), 'already on slot 2 by the mouse');
    same(on('skip', true), sent('skip', true), 'already on Skip by a key');
    same(on('skip', false), sent('skip', false), 'already on Skip by the mouse');
  });
  it('but a key or a click changes how it got there', () => {
    after(on('skip', true), [sent('skip', false)], on('skip', false), 'Run by mouse sends focus to Skip with no ring needed');
    after(on('slot:2', true), [clickedOn('slot:2')], on('slot:2', false), 'a click needs no ring');
  });
  it('stops that still hold the focused stop, or with nothing focused', () => {
    same(on('slot:7', true), stopsNow(READY_Q), 'slot 7 is still a stop');
    same(nowhere('skip'), stopsNow(OVER_Q), 'nothing is focused');
    same(WRAPPED, stopsNow([]), 'nothing is focused');
  });
});

describe('focusTransition: Tab walks', () => {
  it('a round of quicksort ready from an arrival: every stop in order, then past the last, then Go back', () => {
    let state = after(F_AWAY, [ARRIVED], nowhere(null), 'nothing is focused on arrival');
    for (const stop of READY_Q) state = after(state, [tabbed(READY_Q)], on(stop, true), `the Tab after ${show(state)}`);
    state = after(state, [tabbed(READY_Q)], WRAPPED, 'after the summary nothing is focused');
    after(state, [tabbed(READY_Q)], on('goBack', true), 'the next Tab goes to Go back');
    after(state, [seenStop('goBack')], on('goBack', true), 'or the Tab after the summary went to Go back at once');
  });
  it('a stop missing from the list now is passed by its fixed place', () => {
    after(nowhere('run'), [tabbed(OVER_Q)], on('share', true), 'Run lies before Share');
    after(nowhere('share'), [tabbed(READY_Q)], on('help', true), 'Share lies before the summary');
    after(nowhere('slot:1'), [tabbed(READY_Q)], on('slot:2', true), 'a locked slot 1 lies between slot 0 and slot 2');
    after(nowhere('slider'), [tabbed(READY_Q)], on('speed', true), 'the slider lies before Speed');
    after(nowhere('toolbar'), [tabbed(['goBack', 'home', 'help'])], on('help', true), 'only the summary is after the toolbar');
    after(nowhere('help'), [tabbed(READY_Q)], WRAPPED, 'nothing comes after the summary');
  });
  it('Skip gone after a try leaves nothing focused; the next Tab goes to the summary, or to Share once over', () => {
    let state = after(on('run', true), [sent('skip', true)], on('skip', true), 'Run sends focus to Skip');
    same(state, stopsNow(RUNNING_Q), 'Skip is a stop while running');
    state = after(state, [stopsNow(AFTER_Q)], nowhere('skip'), 'the try ended: Skip is gone (B57)');
    after(state, [tabbed(AFTER_Q)], on('help', true), 'no Share before the third try');
    const third = after(on('skip', true), [stopsNow(OVER_Q)], nowhere('skip'), 'the third try ended');
    const share = after(third, [tabbed(OVER_Q)], on('share', true), 'Share comes after Skip');
    const help = after(share, [tabbed(OVER_Q)], on('help', true), 'then the summary');
    const past = after(help, [tabbed(OVER_Q)], WRAPPED, 'then past the last stop');
    after(past, [tabbed(OVER_Q)], on('goBack', true), 'then Go back');
  });
  it('a slot focused by a key while ready is gone once Run is pressed by the mouse', () => {
    let state = after(on('slot:3', true), [clickedOn('run')], on('run', false), 'a click on Run focuses it');
    state = after(state, [sent('skip', false)], on('skip', false), 'Run by mouse sends focus to Skip');
    same(state, stopsNow(RUNNING_Q), 'Skip is there');
  });
  it('a slot focused when the slots go is gone', () => {
    after(on('slot:3', true), [stopsNow(RUNNING_Q)], nowhere('slot:3'), 'slots are disabled while running');
  });
});

describe('focusDifference', () => {
  const seenAs = (stop, ring = true, label = '') => ({ stop, label, ring });
  const none = (watch, seen, why) => {
    const got = focusDifference(deepFreeze(watch), deepFreeze(seen));
    assert.equal(got, null, `focusDifference(${show(watch)}, ${show(seen)}) should be null because ${why}; got ${show(got)}`);
  };
  /** A difference that names what must be focused and what is. */
  const differs = (watch, seen, why, ...named) => {
    const got = focusDifference(deepFreeze(watch), deepFreeze(seen));
    assert.equal(typeof got, 'string', `focusDifference(${show(watch)}, ${show(seen)}) should be words because ${why}; got ${show(got)}`);
    assert.ok(got.length > 0, `focusDifference(${show(watch)}, ${show(seen)}): the words are not empty`);
    for (const name of named) assert.ok(names(got, name), `focusDifference(${show(watch)}, ${show(seen)}) should name ${show(name)}; got ${show(got)}`);
    return got;
  };
  it('away: nothing to check', () => {
    for (const seen of [seenAs(null), seenAs('run'), seenAs('other', false, 'Monday')]) none(F_AWAY, seen, 'off /crumbs');
  });
  it('as it should be', () => {
    none(nowhere(null), seenAs(null, false), 'nothing focused, as on arrival');
    none(nowhere('skip'), seenAs(null, false), 'nothing focused after Skip went');
    none(WRAPPED, seenAs(null, false), 'past the last stop nothing is focused');
    none(WRAPPED, seenAs('goBack', true), 'or Go back already');
    none(on('run', true), seenAs('run', true), 'Run with its ring');
    none(on('slot:3', false), seenAs('slot:3', false), 'a clicked slot needs no ring');
    none(on('slot:3', false), seenAs('slot:3', true), 'a ring after a click is not wrong');
  });
  it('wrong: another stop is focused', () => {
    differs(on('skip', true), seenAs('run', true), 'Skip must be focused', 'skip', 'run');
    differs(on('slot:5', true), seenAs('slot:3', true), 'the number moved to slot 5', 'slot:5', 'slot:3');
  });
  it('wrong: something that is no stop is focused', () => {
    const words = differs(on('speed', true), seenAs('other', true, 'Speed 2×'), 'Speed itself must be focused, not its list', 'speed');
    assert.ok(words.includes('Speed 2×'), `the words name what is focused by its label; got ${show(words)}`);
    const body = differs(nowhere(null), seenAs('other', false, 'Today’s crumb'), 'nothing may be focused');
    assert.ok(body.includes('Today’s crumb'), `the words name what is focused by its label; got ${show(body)}`);
  });
  it('wrong: nothing is focused where a stop must be', () => {
    differs(on('skip', true), seenAs(null, false), 'Run sent focus to Skip', 'skip');
  });
  it('wrong: a stop is focused where nothing must be', () => {
    differs(nowhere('skip'), seenAs('help', true), 'Skip went and left nothing focused', 'help');
    differs(nowhere(null), seenAs('goBack', true), 'nothing is focused on arrival', 'goBack');
  });
  it('wrong: past the last stop something but Go back is focused', () => {
    differs(WRAPPED, seenAs('home', true), 'after the summary only Go back may be focused', 'home');
    differs(WRAPPED, seenAs('help', true), 'the summary was left', 'help');
  });
  it('wrong: a key brought the focus there but no ring shows', () => {
    differs(on('run', true), seenAs('run', false), 'Tab brought focus to Run', 'run');
    differs(on('slider', true), seenAs('slider', false), 'the thumb needs its ring', 'slider');
  });
});

describe('tabAcrossEnd: a Tab in the state a run ended by itself', () => {
  const seen = (stop, ring = true) => ({ stop, label: '', ring });
  const across = (state, now, stop) => tabAcrossEnd(deepFreeze(state), deepFreeze(RUNNING_Q), deepFreeze(now), deepFreeze(seen(stop)));
  it('takes either order: the Tab before the end, or after it', () => {
    assert.deepEqual(across(on('theme', true), AFTER_Q, 'drawing:0'), on('drawing:0', true), 'the Tab first: the slots were still disabled');
    assert.deepEqual(across(on('theme', true), AFTER_Q, 'slot:0'), on('slot:0', true), 'the end first: the slots are stops again');
    assert.deepEqual(across(on('speed', true), AFTER_Q, null), nowhere('skip'), 'the Tab first: on Skip, which then goes away');
    assert.deepEqual(across(on('speed', true), AFTER_Q, 'run'), on('run', true), 'the end first: Run is enabled again');
    assert.deepEqual(across(on('speed', true), OVER_Q, 'share'), on('share', true), 'the end of the last try first: Share');
    assert.deepEqual(across(on('skip', true), AFTER_Q, 'help'), on('help', true), 'the same either way');
  });
  it('takes the moment between too: Skip disabled already, Run, the slots and Share not enabled yet', () => {
    assert.deepEqual(across(on('speed', true), AFTER_Q, 'help'), on('help', true), 'from Speed over both buttons');
    assert.deepEqual(across(on('speed', true), OVER_Q, 'help'), on('help', true), 'and before Share is there');
  });
  it('is the Tab before the end when the page shows none of them', () => {
    for (const stop of ['toolbar', 'goBack', null, 'other']) {
      assert.deepEqual(across(on('theme', true), AFTER_Q, stop), on('drawing:0', true), `${stop} is no place a Tab from the theme may lead to`);
    }
  });
  it('goes by where the focus is, not its ring, which may come a moment later', () => {
    const late = tabAcrossEnd(deepFreeze(on('speed', true)), RUNNING_Q, AFTER_Q, seen('run', false));
    assert.deepEqual(late, on('run', true), 'Run, though its ring is not there yet');
    assert.equal(focusDifference(late, seen('run')), null, 'right once the ring is there');
    assert.notEqual(focusDifference(late, seen('run', false)), null, 'wrong while it is not');
  });
});

describe('isFocusSeen: whether a key would land on the stop it is meant for', () => {
  it('is so only on a stop the page shows focused', () => {
    assert.equal(isFocusSeen(on('help', true), 'help'), true);
    assert.equal(isFocusSeen(on('help', false), 'help'), true, 'however it got there');
    assert.equal(isFocusSeen(on('help', true), 'share'), false, 'Enter would press Share');
    assert.equal(isFocusSeen(on('run', true), 'other'), false);
    assert.equal(isFocusSeen(on('run', true), null), false);
    for (const watch of [F_AWAY, WRAPPED, nowhere('skip')]) assert.equal(isFocusSeen(watch, null), false, `${show(watch)} is on no stop`);
  });
});
