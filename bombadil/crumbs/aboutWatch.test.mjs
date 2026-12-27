// aboutWatch.ts: the About button and its tooltip in the header of /crumbs
// (3a.6). The watch is away (not on /crumbs), closed, hovering (the pointer came
// to rest on the button, the tooltip is due) or open, by a click or by hover.
// A press on About opens it or, open by a click, closes it; a press anywhere
// else closes it; an arrival closes it; leaving is away. aboutDifference says
// how the page differs: no button, closed but shown, due or open but not shown,
// and open with the wrong paragraphs, bold letters, description or place. The
// texts and boxes are written out by hand from the contract (measured at
// 1280x800); the words of a difference are not pinned. Inputs are frozen, and
// an event that changes nothing must return the same object.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';
import { transitionChecks } from './playbackTestKit.mjs';

const { aboutDifference, aboutTransition } = await import('./aboutWatch.ts');
const { same, after, run } = transitionChecks('aboutTransition', aboutTransition);

const AWAY = { status: 'away' };
const CLOSED = { status: 'closed' };
const HOVERING = { status: 'hovering' };
const BY_CLICK = { status: 'open', by: 'click' };
const BY_HOVER = { status: 'open', by: 'hover' };

const ARRIVED = { type: 'arrived' };
const LEFT = { type: 'left' };
const ON_ABOUT = { type: 'pressed', on: 'about' };
const ELSEWHERE = { type: 'pressed', on: 'elsewhere' };
const RESTED = { type: 'rested' };
const SEEN_OPEN = { type: 'seenOpen' };

/** [state, event, the state after, or null for the same object, why] */
const TABLE = [
  [AWAY, ARRIVED, CLOSED, 'arriving on /crumbs shows the tooltip closed'],
  [AWAY, LEFT, null, 'it is away already'],
  [AWAY, ON_ABOUT, null, 'there is no About button away from /crumbs'],
  [AWAY, ELSEWHERE, null, 'away ignores presses'],
  [AWAY, RESTED, null, 'away ignores the pointer'],
  [AWAY, SEEN_OPEN, null, 'away ignores what is seen'],
  [CLOSED, ARRIVED, null, 'closed after an arrival is closed'],
  [CLOSED, LEFT, AWAY, 'it left /crumbs'],
  [CLOSED, ON_ABOUT, BY_CLICK, 'a click opens it'],
  [CLOSED, ELSEWHERE, null, 'a press elsewhere keeps it closed'],
  [CLOSED, RESTED, HOVERING, 'the pointer at rest on the button opens it after about 140ms'],
  [CLOSED, SEEN_OPEN, null, 'open while closed is a difference, not a new state'],
  [HOVERING, ARRIVED, CLOSED, 'an arrival closes it, the pointer still on the button'],
  [HOVERING, LEFT, AWAY, 'it left /crumbs'],
  [HOVERING, ON_ABOUT, BY_CLICK, 'a click while it is due keeps it open'],
  [HOVERING, ELSEWHERE, CLOSED, 'a press elsewhere closes it at once'],
  [HOVERING, RESTED, null, 'it is due already'],
  [HOVERING, SEEN_OPEN, BY_HOVER, 'it opened by hover'],
  [BY_CLICK, ARRIVED, CLOSED, 'an arrival closes it'],
  [BY_CLICK, LEFT, AWAY, 'it left /crumbs'],
  [BY_CLICK, ON_ABOUT, CLOSED, 'a second click closes it'],
  [BY_CLICK, ELSEWHERE, CLOSED, 'a press elsewhere closes it at once'],
  [BY_CLICK, SEEN_OPEN, null, 'it is open already'],
  [BY_HOVER, ARRIVED, CLOSED, 'an arrival closes it, the pointer still on the button'],
  [BY_HOVER, LEFT, AWAY, 'it left /crumbs'],
  [BY_HOVER, ON_ABOUT, BY_CLICK, 'a click once it opened by hover keeps it open'],
  [BY_HOVER, ELSEWHERE, CLOSED, 'a press elsewhere closes it at once'],
  [BY_HOVER, SEEN_OPEN, null, 'it is open already'],
];

describe('aboutTransition: every status with every event', () => {
  for (const [state, event, expected, why] of TABLE) {
    const name = `${state.status}${state.by ? ` by ${state.by}` : ''}, ${event.type}${event.on ? ` ${event.on}` : ''}`;
    it(name, () => (expected === null ? same(state, event, why) : after(state, [event], expected, why)));
  }
  it('a drag onto the button while it is open presses elsewhere first, then rests there', () => {
    after(BY_CLICK, [ELSEWHERE, RESTED], HOVERING, 'the press closed it and the pointer came to rest on the button');
    after(BY_HOVER, [ELSEWHERE, RESTED], HOVERING, 'the same open by hover');
  });
});

describe('aboutTransition: as the player uses it', () => {
  it('hover opens it, a click keeps it open, the next click closes it', () => {
    const steps = [RESTED, SEEN_OPEN, ON_ABOUT, ON_ABOUT];
    const got = [];
    steps.reduce((state, event) => {
      const next = run(state, event);
      got.push(next);
      return next;
    }, CLOSED);
    assert.deepEqual(got, [HOVERING, BY_HOVER, BY_CLICK, CLOSED], `closed, then ${show(steps)}: got ${show(got)}`);
  });
  it('it stays open whatever is only seen', () => {
    after(CLOSED, [ON_ABOUT, SEEN_OPEN, SEEN_OPEN], BY_CLICK, 'nothing but a press, an arrival or leaving closes it');
  });
  it('leaving and coming back is closed', () => {
    after(BY_CLICK, [LEFT, ON_ABOUT, ARRIVED], CLOSED, 'the tooltip is closed after an arrival');
  });
});

// aboutDifference ------------------------------------------------------------------

const P1 = 'Coding Riddles Using/Manipulating Basic Structures';
const P2 = 'A new algorithm puzzle every day. Tweak the input and aim for the best score.';
const WINDOW = { width: 1280, height: 800 };
const BUTTON = { left: 730, top: 18, right: 754, bottom: 42 };
const TIP = { left: 582, top: 55, right: 902, bottom: 162 };
/** The tooltip open as measured at 1280x800. */
const OPEN = { button: true, open: true, paragraphs: [P1, P2], bold: 'CRUMBS', described: true, box: TIP, buttonBox: BUTTON, window: WINDOW };
/** The tooltip closed: display none, so no box. */
const SHUT = { button: true, open: false, paragraphs: [], bold: '', described: true, box: null, buttonBox: BUTTON, window: WINDOW };
const tipAt = (change) => ({ ...OPEN, box: { ...TIP, ...change } });

const differenceOf = (watch, seen) => aboutDifference(deepFreeze(structuredClone(watch)), deepFreeze(structuredClone(seen)));
const expectNull = (watch, seen, why) => {
  const got = differenceOf(watch, seen);
  assert.equal(got, null, `aboutDifference(${show(watch)}, ${show(seen)}) should be null because ${why}; it said ${show(got)}`);
};
const expectDiff = (watch, seen, wrong) => {
  const got = differenceOf(watch, seen);
  assert.equal(typeof got, 'string', `aboutDifference(${show(watch)}, ${show(seen)}) should name a difference: ${wrong}; got ${show(got)}`);
  assert.ok(got.length > 0, `the difference for "${wrong}" should say something`);
};

describe('aboutDifference: the right page', () => {
  const RIGHT = [
    ['away, whatever is seen', AWAY, null],
    ['away, with no button', AWAY, { ...SHUT, button: false }],
    ['away, open', AWAY, OPEN],
    ['closed and not shown', CLOSED, SHUT],
    ['due by hover and shown already', HOVERING, OPEN],
    ['open by a click, as measured', BY_CLICK, OPEN],
    ['open by hover, as measured', BY_HOVER, OPEN],
    ['open, its top 0.5px into the button', BY_CLICK, tipAt({ top: BUTTON.bottom - 0.5 })],
    ['open, its top right at the button', BY_CLICK, tipAt({ top: BUTTON.bottom })],
    ['open, 0.5px past the right of the window', BY_CLICK, tipAt({ left: 960.5, right: 1280.5 })],
    ['open, 0.5px past the left of the window', BY_CLICK, tipAt({ left: -0.5, right: 319.5 })],
    ['open at the very bottom of the window', BY_CLICK, tipAt({ top: 600, bottom: 800 })],
  ];
  for (const [why, watch, seen] of RIGHT) it(why, () => expectNull(watch, seen, why));
});

describe('aboutDifference: one test per way the page can be wrong', () => {
  const WRONG = [
    ['no About button while closed', CLOSED, { ...SHUT, button: false }],
    ['no About button while open', BY_CLICK, { ...OPEN, button: false }],
    ['nothing seen of the header while closed', CLOSED, null],
    ['nothing seen of the header while open', BY_HOVER, null],
    ['closed but shown', CLOSED, OPEN],
    ['due by hover but not shown', HOVERING, SHUT],
    ['open by a click but not shown', BY_CLICK, SHUT],
    ['open by hover but not shown', BY_HOVER, SHUT],
    ['the first paragraph changed', BY_CLICK, { ...OPEN, paragraphs: ['Coding Riddles Using Basic Structures', P2] }],
    ['the second paragraph changed', BY_CLICK, { ...OPEN, paragraphs: [P1, 'A new algorithm puzzle every day.'] }],
    ['the second paragraph missing', BY_CLICK, { ...OPEN, paragraphs: [P1] }],
    ['no paragraphs', BY_HOVER, { ...OPEN, paragraphs: [] }],
    ['a third paragraph', BY_CLICK, { ...OPEN, paragraphs: [P1, P2, P2] }],
    ['the paragraphs swapped', BY_CLICK, { ...OPEN, paragraphs: [P2, P1] }],
    ['a bold letter missing', BY_CLICK, { ...OPEN, bold: 'CRUMB' }],
    ['no bold letters', BY_HOVER, { ...OPEN, bold: '' }],
    ['the bold letters in small letters', BY_CLICK, { ...OPEN, bold: 'crumbs' }],
    ['the button is not described by it', BY_CLICK, { ...OPEN, described: false }],
    ['open with no box', BY_CLICK, { ...OPEN, box: null }],
    ['over the button', BY_CLICK, tipAt({ top: BUTTON.bottom - 3 })],
    ['above the button', BY_CLICK, tipAt({ top: 0, bottom: 10 })],
    ['past the right of the window', BY_CLICK, tipAt({ left: 965, right: 1285 })],
    ['past the left of the window', BY_CLICK, tipAt({ left: -4, right: 316 })],
    ['past the bottom of the window', BY_HOVER, tipAt({ top: 700, bottom: 805 })],
  ];
  for (const [why, watch, seen] of WRONG) it(why, () => expectDiff(watch, seen, why));
});

describe('aboutDifference: scrolled phone page (3a.8d)', () => {
  const PHONE = { width: 390, height: 844 };
  const PHONE_BTN_TOP = { left: 255, top: 24, right: 273, bottom: 42 };
  const PHONE_TIP_TOP = { left: 52, top: 52, right: 372, bottom: 158 };
  const PHONE_BTN_SCROLLED = { left: 255, top: -176, right: 273, bottom: -158 };
  const PHONE_TIP_SCROLLED = { left: 52, top: -148, right: 372, bottom: -42 };
  const phoneOpen = (more) => ({ ...OPEN, window: PHONE, buttonBox: PHONE_BTN_SCROLLED, box: PHONE_TIP_SCROLLED, scrollY: 200, ...more });

  it('accepts an open tooltip anchored below its button at the top of a phone and once scrolled above the window', () => {
    expectNull(BY_CLICK, phoneOpen({ buttonBox: PHONE_BTN_TOP, box: PHONE_TIP_TOP, scrollY: 0 }), 'open at top of 390x844 phone');
    expectNull(BY_CLICK, phoneOpen({}), 'scrolled 200px down, tooltip stayed 10px below its button');
    expectNull(BY_HOVER, phoneOpen({ buttonBox: { left: 255, top: -476, right: 273, bottom: -458 }, box: { left: 52, top: -448, right: 372, bottom: -342 }, scrollY: 500 }), 'scrolled 500px down');
  });

  it('still rejects horizontal overflow, placement above its button, or jumping past the document top or window bottom', () => {
    expectDiff(BY_CLICK, phoneOpen({ box: { ...PHONE_TIP_SCROLLED, left: -4, right: 316 } }), 'past left of phone window while scrolled');
    expectDiff(BY_CLICK, phoneOpen({ box: { ...PHONE_TIP_SCROLLED, left: 75, right: 395 } }), 'past right of phone window while scrolled');
    expectDiff(BY_CLICK, phoneOpen({ box: { ...PHONE_TIP_SCROLLED, top: -190, bottom: -84 } }), 'above its scrolled button');
    expectDiff(BY_CLICK, phoneOpen({ box: { ...PHONE_TIP_SCROLLED, top: -210, bottom: -104 } }), 'past the top of the document while scrolled');
    expectDiff(BY_CLICK, phoneOpen({ box: { ...PHONE_TIP_SCROLLED, top: -10, bottom: 96 } }), 'detached tooltip stuck near viewport top while scrolled');
    expectDiff(BY_CLICK, phoneOpen({ box: { left: 52, top: 750, right: 372, bottom: 856 } }), 'past the bottom of the phone window');
    expectDiff(BY_CLICK, phoneOpen({ buttonBox: PHONE_BTN_TOP, box: { left: 52, top: -10, right: 372, bottom: 96 }, scrollY: 200 }), 'above window when button is still on screen');
  });
});
