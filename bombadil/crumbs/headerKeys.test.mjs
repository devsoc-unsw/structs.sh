// headerKeys.ts (3a.7d): what a key does on the /crumbs header and Share, by
// the focus, the stops and About's watch of the state before. Tab goes where
// focusTransition sends it: onto About it is `tabbedOn` ('about:tabOn'), off
// About it is `tabbedOff` ('about:tabOff' only when About was open), any other
// Tab is null. Enter and Space: Go back leaves, home leaves by Enter and is
// dead by Space, About is `keyed` (opens or closes), the theme toggles, Share
// shares. Escape closes an open About and is dead on the five stops else; the
// arrows are dead on all five. Any other key, any other stop, and any key but
// Tab with no stop focused are null. The words' order is not pinned. Every
// wanted effect is written out by hand from the contract. The last part walks
// a quicksort page by keys through focusWatch.ts, aboutWatch.ts and
// leaveWatch.ts as the measured client does. Inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';
import { F_AWAY, OVER_Q, READY_Q, RUNNING_Q, WRAPPED, nowhere, on, tabbed } from './keyTestKit.mjs';
import {
  BY_CLICK, BY_HOVER, BY_KEY, CLOSED, ESCAPED, HEADER_STOPS, HOVERING, KEY, KEYED, NOTHING, ON_CRUMBS, OTHER_KEYS, STAYING, TABBED_OFF, TABBED_ON,
  aboutName, effect, expectEffectIs, isOpen, leaving, only, place, pressedOn, seenAt,
} from './headerKeyTestKit.mjs';

const { headerKeyEffectOf } = await import('./headerKeys.ts');
const { aboutTransition } = await import('./aboutWatch.ts');
const { focusTransition } = await import('./focusWatch.ts');
const { leaveTransition } = await import('./leaveWatch.ts');

/** headerKeyEffectOf on frozen inputs is `wanted`, the words' order aside. */
function expectEffect(code, focus, stops, about, wanted, why) {
  const frozen = [focus, stops, about].map((value) => deepFreeze(structuredClone(value)));
  const got = headerKeyEffectOf(code, ...frozen);
  expectEffectIs(got, wanted, `headerKeyEffectOf(${code}, ${show(focus)}, ${show(stops)}, ${show(about)})`, why);
}
/** Quicksort's stops with this stop on them: Share only once over. */
const stopsFor = (stop) => (stop === 'share' ? OVER_Q : READY_Q);
const PRESSES = [['enter', KEY.enter], ['space', KEY.space]];

describe('Enter and Space on the header and Share', () => {
  /** The effect of `key` on `stop` with About's watch `about`. */
  const wantedOf = (stop, key, about) => {
    switch (stop) {
      case 'goBack': return effect({ leave: 'goBack', words: [`key:goBack:${key}`] });
      case 'home': return key === 'enter' ? effect({ leave: 'home', words: ['key:home:enter'] }) : only('dead:home:space');
      case 'about': return effect({ about: KEYED, words: [`key:about:${key}`, isOpen(about) ? 'about:closes' : 'about:opens'] });
      case 'theme': return effect({ toggled: true, words: [`key:theme:${key}`] });
      case 'share': return effect({ share: true, words: [`key:share:${key}`] });
      default: throw new Error(stop);
    }
  };
  for (const stop of HEADER_STOPS) {
    it(stop, () => {
      for (const about of ON_CRUMBS) {
        for (const byKey of [true, false]) {
          for (const [key, code] of PRESSES) {
            expectEffect(code, on(stop, byKey), stopsFor(stop), about, wantedOf(stop, key, about),
              `${key} on ${stop} (focused ${byKey ? 'by a key' : 'by a click'}, About ${aboutName(about)}) does what a click does`);
          }
        }
      }
    });
  }
});

describe('Escape and the arrows on the header and Share', () => {
  for (const stop of HEADER_STOPS) {
    it(stop, () => {
      for (const about of ON_CRUMBS) {
        const focus = on(stop, true);
        const escape = stop === 'about' && isOpen(about) ? effect({ about: ESCAPED, words: ['about:escape'] }) : only(`dead:${stop}:escape`);
        expectEffect(KEY.escape, focus, stopsFor(stop), about, escape,
          stop === 'about' ? `Escape on About ${aboutName(about)} ${isOpen(about) ? 'closes it' : 'does nothing'}` : `Escape does nothing on ${stop}`);
        for (const [name, code] of [['left', KEY.left], ['right', KEY.right]]) {
          expectEffect(code, focus, stopsFor(stop), about, only(`dead:${stop}:arrow`), `${name} does nothing on ${stop}, About ${aboutName(about)}`);
        }
      }
    });
  }
});

describe('keys that are no matter of the header or Share', () => {
  it('any other key on the five stops', () => {
    for (const stop of HEADER_STOPS) {
      for (const about of [CLOSED, BY_KEY]) {
        for (const [name, code] of Object.entries(OTHER_KEYS)) expectEffect(code, on(stop, true), stopsFor(stop), about, null, `${name} on ${stop} is none of theirs`);
      }
    }
  });
  it('the header keys on every other stop', () => {
    const OTHERS = [['slot:0', READY_Q], ['slot:7', READY_Q], ['drawing:0', READY_Q], ['toolbar', OVER_Q], ['slider', OVER_Q], ['speed', READY_Q], ['run', READY_Q], ['skip', RUNNING_Q], ['help', OVER_Q]];
    for (const [stop, stops] of OTHERS) {
      for (const about of [CLOSED, BY_KEY]) {
        for (const name of ['enter', 'space', 'escape', 'left', 'right']) expectEffect(KEY[name], on(stop, true), stops, about, null, `${name} on ${stop} is no matter of the header`);
      }
    }
  });
  it('with no stop focused only Tab matters', () => {
    const NONE = [['nothing focused at arrival', nowhere(null)], ['nothing focused after Skip went', nowhere('skip')], ['nothing focused after About', nowhere('about')], ['past the last stop', WRAPPED], ['away', F_AWAY]];
    for (const [why, focus] of NONE) {
      for (const about of [CLOSED, BY_KEY]) {
        for (const name of ['enter', 'space', 'escape', 'left', 'right']) expectEffect(KEY[name], focus, OVER_Q, about, null, `${name} with ${why}`);
      }
    }
  });
});

describe('Tab onto and off About', () => {
  const ON = effect({ about: TABBED_ON, words: ['about:tabOn'] });
  const offWith = (about) => effect({ about: TABBED_OFF, words: isOpen(about) ? ['about:tabOff'] : [] });
  /** [why, focus, stops, the effect by About's watch (or one for all)] */
  const TABLE = [
    ['from home onto About, slots on the page', on('home', true), READY_Q, () => ON],
    ['from home onto About, no slots (running)', on('home', true), RUNNING_Q, () => ON],
    ['from home, focused by a click, onto About (over)', on('home', false), OVER_Q, () => ON],
    ['from nothing focused after home onto About', nowhere('home'), READY_Q, () => ON],
    ['off About to the theme, slots on the page', on('about', true), READY_Q, offWith],
    ['off About to the theme, no slots (over)', on('about', true), OVER_Q, offWith],
    ['off About focused by a click', on('about', false), RUNNING_Q, offWith],
    ['off About to nowhere: About the last stop', on('about', true), ['goBack', 'home', 'about'], offWith],
    ['from Go back to home', on('goBack', true), READY_Q, () => null],
    ['from the theme to the first slot', on('theme', true), READY_Q, () => null],
    ['from the theme to the drawing (no slots)', on('theme', true), RUNNING_Q, () => null],
    ['from Share to the help', on('share', true), OVER_Q, () => null],
    ['from the help past the last stop', on('help', true), OVER_Q, () => null],
    ['from past the last stop to Go back', WRAPPED, READY_Q, () => null],
    ['from nothing focused at arrival to Go back', nowhere(null), READY_Q, () => null],
    ['from nothing focused after About to the theme', nowhere('about'), OVER_Q, () => null],
    ['from nothing focused after Skip to the help', nowhere('skip'), OVER_Q, () => null],
    ['away from /crumbs', F_AWAY, READY_Q, () => null],
  ];
  for (const [why, focus, stops, wantedBy] of TABLE) {
    it(why, () => {
      for (const about of ON_CRUMBS) expectEffect(KEY.tab, focus, stops, about, wantedBy(about), `${why}, About ${aboutName(about)}`);
    });
  }
  it('after a wrap: Go back, home, then About', () => {
    let focus = deepFreeze(on('help', true));
    const got = [];
    for (let i = 0; i < 4; i += 1) {
      got.push(headerKeyEffectOf(KEY.tab, focus, deepFreeze([...READY_Q]), deepFreeze({ ...CLOSED })));
      focus = deepFreeze(focusTransition(focus, deepFreeze(tabbed(READY_Q))));
    }
    assert.deepEqual(focus, on('about', true), `four Tabs from the help should come to About; got ${show(focus)}`);
    assert.deepEqual(got, [null, null, null, ON], `four Tabs from the help (wrap, Go back, home, About): got ${show(got)}`);
  });
});

describe('walks by keys: the effects carried into the watches as the client does', () => {
  /** A page whose focus, About and leaving follow each key's effect, from the state before. */
  const page = (stops, idx = 0) => {
    let focus = deepFreeze(nowhere(null));
    let about = deepFreeze({ ...CLOSED });
    let leave = deepFreeze({ ...STAYING });
    const toggles = [];
    const shares = [];
    const press = (code) => {
      const got = headerKeyEffectOf(code, focus, deepFreeze([...stops]), about);
      if (got !== null && got.about !== null) about = deepFreeze(aboutTransition(about, deepFreeze(got.about)));
      if (got !== null && got.leave !== null) leave = deepFreeze(leaveTransition(leave, deepFreeze(pressedOn(got.leave, place('/crumbs', idx)))));
      if (got !== null && got.toggled) toggles.push(code);
      if (got !== null && got.share) shares.push(code);
      if (code === KEY.tab) focus = deepFreeze(focusTransition(focus, deepFreeze(tabbed(stops))));
      return got;
    };
    const tabTo = (stop) => {
      for (let i = 0; i < 30 && !(focus.status === 'on' && focus.stop === stop); i += 1) press(KEY.tab);
      assert.deepEqual(focus, on(stop, true), `Tabs should come to ${stop}; got ${show(focus)}`);
    };
    return { press, tabTo, about: () => about, leave: () => leave, focus: () => focus, toggles, shares };
  };
  const expectAbout = (p, wanted, why) => assert.deepEqual(p.about(), wanted, `About should be ${aboutName(wanted)} after ${why}; got ${show(p.about())}`);

  it('About: Tab on opens, Enter closes, Space opens, an arrow nothing, Escape closes, Escape again dead, Tab off closed says nothing', () => {
    const p = page(READY_Q);
    p.tabTo('home');
    expectEffectIs(p.press(KEY.tab), effect({ about: TABBED_ON, words: ['about:tabOn'] }), 'Tab from home', 'a Tab onto About opens it');
    expectAbout(p, BY_KEY, 'a Tab onto it');
    expectEffectIs(p.press(KEY.enter), effect({ about: KEYED, words: ['key:about:enter', 'about:closes'] }), 'Enter on open About', 'Enter closes it');
    expectAbout(p, CLOSED, 'Enter');
    expectEffectIs(p.press(KEY.space), effect({ about: KEYED, words: ['key:about:space', 'about:opens'] }), 'Space on closed About', 'Space opens it');
    expectAbout(p, BY_KEY, 'Space');
    expectEffectIs(p.press(KEY.right), only('dead:about:arrow'), 'Right on open About', 'the arrows do nothing');
    expectAbout(p, BY_KEY, 'an arrow');
    expectEffectIs(p.press(KEY.escape), effect({ about: ESCAPED, words: ['about:escape'] }), 'Escape on open About', 'Escape closes it');
    expectAbout(p, CLOSED, 'Escape');
    expectEffectIs(p.press(KEY.escape), only('dead:about:escape'), 'Escape on closed About', 'Escape does nothing when closed');
    expectEffectIs(p.press(KEY.tab), effect({ about: TABBED_OFF, words: [] }), 'Tab off closed About', 'a Tab off a closed one says nothing');
    expectAbout(p, CLOSED, 'a Tab off');
    assert.deepEqual(p.focus(), on('theme', true), `a Tab off About should come to the theme; got ${show(p.focus())}`);
  });

  it('About open by a click, then keys: Enter closes it; a Tab off an open one closes it', () => {
    const p = page(OVER_Q);
    p.tabTo('home');
    p.press(KEY.tab);
    expectAbout(p, BY_KEY, 'a Tab onto it');
    // A click on it now closes it, a second opens it by click (aboutWatch.ts).
    const clicked = aboutTransition(aboutTransition(BY_KEY, { type: 'pressed', on: 'about' }), { type: 'pressed', on: 'about' });
    assert.deepEqual(clicked, BY_CLICK, `two clicks on About open by key: got ${show(clicked)}`);
    const focus = on('about', false);
    expectEffect(KEY.enter, focus, OVER_Q, BY_CLICK, effect({ about: KEYED, words: ['key:about:enter', 'about:closes'] }), 'Enter closes one opened by a click');
    expectEffect(KEY.tab, focus, OVER_Q, BY_CLICK, effect({ about: TABBED_OFF, words: ['about:tabOff'] }), 'a Tab off closes one opened by a click');
    expectEffect(KEY.tab, on('home', true), OVER_Q, BY_HOVER, effect({ about: TABBED_ON, words: ['about:tabOn'] }), 'a Tab onto one open by hover');
    assert.deepEqual(aboutTransition(BY_HOVER, TABBED_ON), BY_HOVER, 'a Tab onto one open by hover keeps it so');
    expectEffect(KEY.space, on('about', true), OVER_Q, HOVERING, effect({ about: KEYED, words: ['key:about:space', 'about:opens'] }), 'hovering is not open: Space opens');
  });

  it('the theme twice by Enter and Space, a dead arrow between; Share each press asks again', () => {
    const p = page(OVER_Q);
    p.tabTo('theme');
    expectEffectIs(p.press(KEY.enter), effect({ toggled: true, words: ['key:theme:enter'] }), 'Enter on the theme', 'it switches');
    expectEffectIs(p.press(KEY.left), only('dead:theme:arrow'), 'Left on the theme', 'arrows do nothing');
    expectEffectIs(p.press(KEY.space), effect({ toggled: true, words: ['key:theme:space'] }), 'Space on the theme', 'it switches back');
    assert.deepEqual(p.toggles, [KEY.enter, KEY.space], `two toggles; got ${show(p.toggles)}`);
    p.tabTo('share');
    for (const code of [KEY.enter, KEY.enter, KEY.space]) p.press(code);
    expectEffectIs(p.press(KEY.escape), only('dead:share:escape'), 'Escape on Share', 'Escape does nothing there; the note stays');
    assert.deepEqual(p.shares, [KEY.enter, KEY.enter, KEY.space], `each press on Share asks again; got ${show(p.shares)}`);
    assert.deepEqual(p.leave(), STAYING, `no way out was pressed; got ${show(p.leave())}`);
  });

  it('Go back in a fresh tab adds an entry; at idx 2 it goes back; home always adds one', () => {
    const fresh = page(READY_Q, 0);
    fresh.tabTo('goBack');
    expectEffectIs(fresh.press(KEY.escape), only('dead:goBack:escape'), 'Escape on Go back', 'it does nothing');
    expectEffectIs(fresh.press(KEY.space), effect({ leave: 'goBack', words: ['key:goBack:space'] }), 'Space on Go back', 'it leaves');
    assert.deepEqual(fresh.leave(), leaving('goBack', place('/', 1), 'push'), `Go back at idx 0: got ${show(fresh.leave())}`);
    const later = page(RUNNING_Q, 2);
    later.tabTo('goBack');
    later.press(KEY.enter);
    assert.deepEqual(later.leave(), leaving('goBack', place('/', 1), 'back'), `Go back at idx 2: got ${show(later.leave())}`);
    later.tabTo('home');
    expectEffectIs(later.press(KEY.space), only('dead:home:space'), 'Space on home', 'it does nothing');
    assert.deepEqual(later.leave(), leaving('goBack', place('/', 1), 'back'), `a dead Space on home keeps the leaving as it was; got ${show(later.leave())}`);
    later.press(KEY.enter);
    assert.deepEqual(later.leave(), leaving('home', place('/', 3), 'push'), `home at idx 2: got ${show(later.leave())}`);
    const arrived = leaveTransition(deepFreeze(later.leave()), deepFreeze(seenAt(place('/', 3))));
    assert.deepEqual(arrived, STAYING, `on / at idx 3 after home: got ${show(arrived)}`);
  });

  it('a key that changes nothing on the header has no other effect than its words', () => {
    for (const [code, stop] of [[KEY.space, 'home'], [KEY.left, 'goBack'], [KEY.right, 'share'], [KEY.escape, 'theme']]) {
      const got = headerKeyEffectOf(code, deepFreeze(on(stop, true)), deepFreeze([...stopsFor(stop)]), deepFreeze({ ...BY_KEY }));
      assert.deepEqual({ ...got, words: [] }, NOTHING, `${code} on ${stop} should change nothing but its words; got ${show(got)}`);
    }
  });
});
