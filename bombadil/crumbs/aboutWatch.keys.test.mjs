// aboutWatch.ts by keyboard (3a.7d): the About tooltip opened by key. A Tab
// onto the button opens a closed one by key and keeps an open one as it is; a
// Tab off and Escape close an open one (however it opened) and keep a closed
// one; Enter or Space (`keyed`) closes an open one and opens a closed one by
// key. Away keeps every key event; from hovering (never reached by keys) they
// only must give some AboutWatch. The present events on an open-by-key watch:
// a press on About or elsewhere closes it, an arrival closes it, leaving is
// away, `rested` and `seenOpen` keep it. aboutDifference names `key` when one
// opened by key is not shown. Wanted states are written out by hand from the
// contract. Inputs are frozen; an event that changes nothing returns the same
// object.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';
import { transitionChecks } from './playbackTestKit.mjs';
import {
  A_AWAY, BY_CLICK, BY_HOVER, BY_KEY, CLOSED, ESCAPED, HOVERING, KEYED, KEY_EVENTS, OPEN_WATCHES, TABBED_OFF, TABBED_ON, aboutName, isAboutWatch,
} from './headerKeyTestKit.mjs';

const { aboutDifference, aboutTransition } = await import('./aboutWatch.ts');
const { same, after, run } = transitionChecks('aboutTransition', aboutTransition);

const ARRIVED = { type: 'arrived' };
const LEFT = { type: 'left' };
const ON_ABOUT = { type: 'pressed', on: 'about' };
const ELSEWHERE = { type: 'pressed', on: 'elsewhere' };
const RESTED = { type: 'rested' };
const SEEN_OPEN = { type: 'seenOpen' };

const eventName = (event) => `${event.type}${event.on ? ` ${event.on}` : ''}`;

/** [state, event, the state after, or null for the same object, why] */
const TABLE = [
  ...KEY_EVENTS.map((event) => [A_AWAY, event, null, 'there is no About button away from /crumbs']),
  [CLOSED, TABBED_ON, BY_KEY, 'a Tab onto the button opens its tooltip at once'],
  [CLOSED, TABBED_OFF, null, 'a Tab off a closed one keeps it closed'],
  [CLOSED, KEYED, BY_KEY, 'Enter or Space opens a closed one'],
  [CLOSED, ESCAPED, null, 'Escape does nothing when it is closed'],
  ...OPEN_WATCHES.flatMap((open) => [
    [open, TABBED_ON, null, `a Tab onto it keeps one open by ${open.by} as it is`],
    [open, TABBED_OFF, CLOSED, `a Tab off closes one open by ${open.by}`],
    [open, KEYED, CLOSED, `Enter or Space closes one open by ${open.by}`],
    [open, ESCAPED, CLOSED, `Escape closes one open by ${open.by}`],
  ]),
  // The present events on one open by key, as on the others.
  [BY_KEY, ARRIVED, CLOSED, 'an arrival closes it'],
  [BY_KEY, LEFT, A_AWAY, 'it left /crumbs'],
  [BY_KEY, ON_ABOUT, CLOSED, 'a mouse press on About closes one open by key'],
  [BY_KEY, ELSEWHERE, CLOSED, 'a press elsewhere closes it'],
  [BY_KEY, RESTED, null, 'the pointer resting on the button keeps it open by key'],
  [BY_KEY, SEEN_OPEN, null, 'it is open already'],
];

describe('aboutTransition: every status with every key event, and open by key with every event', () => {
  for (const [state, event, wanted, why] of TABLE) {
    it(`${aboutName(state)}, ${eventName(event)}`, () => (wanted === null ? same(state, event, why) : after(state, [event], wanted, why)));
  }
});

describe('aboutTransition: hovering with a key event (this step never comes there)', () => {
  for (const event of KEY_EVENTS) {
    it(`hovering, ${event.type}: some AboutWatch, no throw`, () => {
      let got;
      assert.doesNotThrow(() => { got = run(HOVERING, event); }, `aboutTransition(hovering, ${show(event)}) should not throw`);
      assert.ok(isAboutWatch(got), `aboutTransition(hovering, ${show(event)}) should be an AboutWatch; got ${show(got)}`);
    });
  }
});

describe('aboutTransition: the older open watches keep how they opened', () => {
  it('a click still opens it by click, and hover by hover', () => {
    after(CLOSED, [ON_ABOUT], BY_CLICK, 'a mouse press on a closed one opens it by click');
    after(CLOSED, [RESTED, SEEN_OPEN], BY_HOVER, 'the pointer at rest opens it by hover');
  });
});

describe('aboutTransition: walks by keys', () => {
  /** The watch after each event, from `start`. */
  const walk = (start, events) => {
    const got = [];
    events.reduce((state, event) => {
      const next = run(state, event);
      got.push(next);
      return next;
    }, start);
    return got;
  };
  const expectWalk = (start, events, wanted, why) => {
    const got = walk(start, events);
    assert.deepEqual(got, wanted, `${aboutName(start)}, then ${show(events.map(eventName))}: should go ${show(wanted)} because ${why}; got ${show(got)}`);
  };

  it('Tab on opens it; Enter closes, Space opens, Escape closes, Escape again nothing, Tab off nothing', () => {
    expectWalk(CLOSED, [TABBED_ON, KEYED, KEYED, ESCAPED, ESCAPED, TABBED_OFF],
      [BY_KEY, CLOSED, BY_KEY, CLOSED, CLOSED, CLOSED], 'each key toggles or closes as measured');
  });
  it('Tab on, then Tab off while open closes it', () => {
    expectWalk(CLOSED, [TABBED_ON, TABBED_OFF], [BY_KEY, CLOSED], 'a Tab off closes it');
  });
  it('opened by a click, a Tab onto it keeps it by click, then Enter closes it', () => {
    expectWalk(CLOSED, [ON_ABOUT, TABBED_ON, KEYED], [BY_CLICK, BY_CLICK, CLOSED], 'Enter closes an open one however it was opened');
  });
  it('opened by hover, Space closes it and Space again opens it by key', () => {
    expectWalk(CLOSED, [RESTED, SEEN_OPEN, KEYED, KEYED], [HOVERING, BY_HOVER, CLOSED, BY_KEY], 'the second press opens a closed one by key');
  });
  it('opened by key, a mouse press on it closes it, and a second press opens it by click', () => {
    expectWalk(CLOSED, [TABBED_ON, ON_ABOUT, ON_ABOUT], [BY_KEY, CLOSED, BY_CLICK], 'a press closes one open by key; a closed one opens by click');
  });
  it('open by key, leaving and coming back is closed', () => {
    expectWalk(CLOSED, [KEYED, LEFT, KEYED, TABBED_ON, ARRIVED], [BY_KEY, A_AWAY, A_AWAY, A_AWAY, CLOSED], 'away ignores keys; an arrival is closed');
  });
});

// aboutDifference ------------------------------------------------------------------

const WINDOW = { width: 1280, height: 800 };
const BUTTON = { left: 730, top: 18, right: 754, bottom: 42 };
const TIP = { left: 582, top: 55, right: 902, bottom: 162 };
const P1 = 'Coding Riddles Using/Manipulating Basic Structures';
const P2 = 'A new algorithm puzzle every day. Tweak the input and aim for the best score.';
/** The tooltip open as measured at 1280x800. */
const OPEN = { button: true, open: true, paragraphs: [P1, P2], bold: 'CRUMBS', described: true, box: TIP, buttonBox: BUTTON, window: WINDOW };
/** The tooltip closed: no box. */
const SHUT = { button: true, open: false, paragraphs: [], bold: '', described: true, box: null, buttonBox: BUTTON, window: WINDOW };

const differenceOf = (watch, seen) => aboutDifference(deepFreeze(structuredClone(watch)), deepFreeze(structuredClone(seen)));

describe('aboutDifference: open by key', () => {
  it('shown as measured: null', () => {
    const got = differenceOf(BY_KEY, OPEN);
    assert.equal(got, null, `aboutDifference(open by key, the measured open tooltip) should be null; got ${show(got)}`);
  });
  it('not shown: a difference that names key', () => {
    const got = differenceOf(BY_KEY, SHUT);
    assert.equal(typeof got, 'string', `aboutDifference(open by key, closed) should name a difference; got ${show(got)}`);
    assert.match(got, /key/, `aboutDifference(open by key, closed) should name how it opened (key); got ${show(got)}`);
  });
  const WRONG = [
    ['no About button', { ...OPEN, button: false }],
    ['nothing seen of the header', null],
    ['the paragraphs swapped', { ...OPEN, paragraphs: [P2, P1] }],
    ['a bold letter missing', { ...OPEN, bold: 'CRUMB' }],
    ['the button not described by it', { ...OPEN, described: false }],
    ['open with no box', { ...OPEN, box: null }],
    ['past the bottom of the window', { ...OPEN, box: { ...TIP, top: 700, bottom: 805 } }],
  ];
  for (const [why, seen] of WRONG) {
    it(`wrong: ${why}`, () => {
      const got = differenceOf(BY_KEY, seen);
      assert.ok(typeof got === 'string' && got.length > 0, `aboutDifference(open by key, ${show(seen)}) should name a difference: ${why}; got ${show(got)}`);
    });
  }
  it('a closed watch after keys closed it, with the tooltip still shown: a difference', () => {
    const watch = run(BY_KEY, ESCAPED);
    const got = differenceOf(watch, OPEN);
    assert.ok(typeof got === 'string' && got.length > 0, `Escape on open by key gave ${show(watch)}; the tooltip still shown should be a difference; got ${show(got)}`);
  });
});
