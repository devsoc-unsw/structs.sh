// themeWatch.ts: the theme of /crumbs and / as the player sets it (3a.6). The
// watch is unknown until the page shows `light` or `dark`, then known; only a
// click on the toggle turns it over, and that click is saved (`chosen`).
// themeDifference says how the page differs from the watch: data-theme,
// aria-pressed, the saved theme, still switching, the colours of the page, the
// h1, each stage and the About tooltip, and stale colours, in that order and in
// words that name both sides. staleColours finds the fills and strokes that are
// only the other theme's. Colours are written out by hand from the contract;
// the words are not pinned beyond the values they must name. Inputs are frozen,
// and an event that changes nothing must return the same object.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';
import { ACCENT, BLACK, CLEAR, COMPARE, DANGER, INK, MID, NODE, NONE, PAGE, POINTER, rgb } from './headerTestKit.mjs';
import { transitionChecks } from './playbackTestKit.mjs';

const { staleColours, themeDifference, themeTransition } = await import('./themeWatch.ts');
const { same, after } = transitionChecks('themeTransition', themeTransition);

const UNKNOWN = { status: 'unknown' };
const known = (theme, chosen = false) => ({ status: 'known', theme, chosen });
const SEEN = (theme) => ({ type: 'seen', theme });
const CLICKED = { type: 'clicked' };
const KNOWN = [known('light'), known('dark'), known('light', true), known('dark', true)];

/** The page as it shows `theme` everywhere, one stage, About closed, nothing saved. */
const shown = (theme, more = {}) => ({
  page: theme, pressed: theme === 'dark' ? 'true' : 'false', icon: theme === 'dark' ? 'moon' : 'sun', saved: null, switching: false,
  background: PAGE[theme].background, text: PAGE[theme].text, heading: PAGE[theme].text,
  stages: [PAGE[theme].stage], tip: null, tipText: [], tipBold: [], stale: [], ...more,
});
/** About open as `theme` shows it. */
const open = (theme) => ({ tip: PAGE[theme].tip, tipText: [PAGE[theme].tipText], tipBold: [PAGE[theme].text] });

const differenceOf = (watch, seen) => themeDifference(deepFreeze(structuredClone(watch)), deepFreeze(structuredClone(seen)));
const expectNull = (watch, seen, why) => {
  const got = differenceOf(watch, seen);
  assert.equal(got, null, `themeDifference(${show(watch)}, ${show(seen)}) should be null because ${why}; it said ${show(got)}`);
};
/** A difference that names every one of `names` (both sides, or the stale colour). */
const expectDiff = (watch, seen, wrong, names = []) => {
  const got = differenceOf(watch, seen);
  assert.equal(typeof got, 'string', `themeDifference(${show(watch)}, ${show(seen)}) should name a difference: ${wrong}; got ${show(got)}`);
  assert.ok(got.length > 0, `the difference for "${wrong}" should say something`);
  for (const name of names) assert.ok(got.includes(name), `the difference for "${wrong}" should name ${show(name)}; it said ${show(got)}`);
  return got;
};

describe('themeTransition: unknown', () => {
  it('seen light or dark knows that theme, not chosen', () => {
    after(UNKNOWN, [SEEN('light')], known('light'), 'the page shows light and nobody clicked yet');
    after(UNKNOWN, [SEEN('dark')], known('dark'), 'the page shows dark and nobody clicked yet');
  });
  it('seen any other text or none stays unknown, the same object', () => {
    for (const theme of [null, '', 'Light', 'DARK', 'system', 'light ', 'auto']) same(UNKNOWN, SEEN(theme), `${show(theme)} is no theme`);
  });
  it('clicked stays unknown, the same object', () => {
    same(UNKNOWN, CLICKED, 'a click on a theme nobody saw tells nothing');
  });
});

describe('themeTransition: known', () => {
  for (const state of KNOWN) {
    const name = `${state.theme}${state.chosen ? ', chosen' : ''}`;
    it(`${name}: seen never changes it, the same object`, () => {
      for (const theme of ['light', 'dark', null, '', 'sepia']) same(state, SEEN(theme), `the page must follow the watch, never the other way (${show(theme)})`);
    });
  }
  it('clicked turns it over and marks it chosen', () => {
    after(known('light'), [CLICKED], known('dark', true), 'a click from the system light saves dark');
    after(known('dark'), [CLICKED], known('light', true), 'a click from the system dark saves light');
    after(known('light', true), [CLICKED], known('dark', true), 'a click after a click saves dark');
    after(known('dark', true), [CLICKED], known('light', true), 'a click after a click saves light');
  });
  it('two clicks at once are back where it was, still chosen', () => {
    after(known('light'), [CLICKED, CLICKED], known('light', true), 'light, dark, light; the last one was saved');
  });
  it('the unknown watch takes the first theme seen, and then only clicks', () => {
    after(UNKNOWN, [SEEN(null), SEEN('dark'), SEEN('light'), CLICKED, SEEN('dark')], known('light', true), 'dark was seen first, then one click');
  });
});

describe('themeDifference: the right page', () => {
  const RIGHT = [
    ['unknown while the page shows no theme yet', UNKNOWN, { page: null, pressed: null, icon: null, saved: null, switching: false, background: CLEAR, text: BLACK, heading: null, stages: [], tip: null, tipText: [], tipBold: [], stale: [] }],
    ['unknown while the page shows no theme yet, whatever else it shows', UNKNOWN, { ...shown('light'), page: null, switching: true, stale: [INK.dark] }],
    ['the system light, nothing saved', known('light'), shown('light')],
    ['the system dark, nothing saved', known('dark'), shown('dark')],
    ['not chosen, the same theme saved', known('dark'), shown('dark', { saved: 'dark' })],
    ['chosen light, saved', known('light', true), shown('light', { saved: 'light' })],
    ['chosen dark, saved', known('dark', true), shown('dark', { saved: 'dark' })],
    ['two stages, both redrawn', known('dark', true), shown('dark', { saved: 'dark', stages: [PAGE.dark.stage, PAGE.dark.stage] })],
    ['no stage and no heading, as on /', known('dark', true), shown('dark', { saved: 'dark', stages: [], heading: null })],
    ['About open in light', known('light'), shown('light', open('light'))],
    ['About open in dark', known('dark', true), shown('dark', { saved: 'dark', ...open('dark') })],
  ];
  for (const [why, watch, seen] of RIGHT) it(why, () => expectNull(watch, seen, why));
});

describe('themeDifference: on /, whose light background is its own', () => {
  const HOME_LIGHT = 'rgb(237, 241, 250)';
  const homeOf = (theme, more = {}) => deepFreeze(shown(theme, { stages: [], ...more }));
  it('light and dark as measured', () => {
    assert.equal(themeDifference(known('light'), homeOf('light', { background: HOME_LIGHT }), true), null);
    assert.equal(themeDifference(known('dark'), homeOf('dark'), true), null);
  });
  it('each page has its own light background', () => {
    assert.match(themeDifference(known('light'), homeOf('light'), true) ?? '', /237, 241, 250/);
    assert.match(themeDifference(known('light'), homeOf('light', { background: HOME_LIGHT })) ?? '', /227, 233, 247/);
  });
});

describe('themeDifference: one test per way the page can be wrong', () => {
  const D = known('dark', true);
  const RIGHT_D = shown('dark', { saved: 'dark' });
  const WRONG = [
    ['data-theme is the other theme', D, { ...RIGHT_D, page: 'light' }, ['dark', 'light']],
    ['data-theme is gone while the theme is known', known('light'), { ...shown('light'), page: null }, ['light']],
    ['data-theme is some other text', known('light'), { ...shown('light'), page: 'sepia' }, ['light', 'sepia']],
    ['the toggle is not pressed in dark', D, { ...RIGHT_D, pressed: 'false' }, ['true', 'false']],
    ['the toggle is pressed in light', known('light'), { ...shown('light'), pressed: 'true' }, ['true', 'false']],
    ['a click saved nothing', D, { ...RIGHT_D, saved: null }, ['dark']],
    ['a click saved the other theme', D, { ...RIGHT_D, saved: 'light' }, ['dark', 'light']],
    ['before a click, another theme is saved than the one shown', known('light'), shown('light', { saved: 'dark' }), ['light', 'dark']],
    ['still switching', D, { ...RIGHT_D, switching: true }, []],
    ['the page background is the other theme\'s', D, { ...RIGHT_D, background: PAGE.light.background }, [PAGE.dark.background, PAGE.light.background]],
    ['the text is the other theme\'s', D, { ...RIGHT_D, text: PAGE.light.text }, [PAGE.dark.text, PAGE.light.text]],
    ['the heading is the other theme\'s', D, { ...RIGHT_D, heading: PAGE.light.text }, [PAGE.dark.text, PAGE.light.text]],
    ['the only stage was not redrawn', D, { ...RIGHT_D, stages: [PAGE.light.stage] }, [PAGE.dark.stage, PAGE.light.stage]],
    ['the second of two stages was not redrawn', D, { ...RIGHT_D, stages: [PAGE.dark.stage, PAGE.light.stage] }, [PAGE.dark.stage, PAGE.light.stage]],
    ['the open tooltip is the other theme\'s', D, { ...RIGHT_D, tip: PAGE.light.tip }, [PAGE.dark.tip, PAGE.light.tip]],
    ['the toggle still shows the sun in dark', D, { ...RIGHT_D, icon: 'sun' }, ['sun', 'moon']],
    ['the toggle shows no icon', known('light'), shown('light', { icon: null }), ['sun']],
    ['the open tooltip\'s text has its background\'s colour', D, { ...RIGHT_D, ...open('dark'), tipText: [PAGE.dark.tip] }, [PAGE.dark.tipText, PAGE.dark.tip]],
    ['one paragraph is the other theme\'s', D, { ...RIGHT_D, ...open('dark'), tipText: [PAGE.dark.tipText, PAGE.light.tipText] }, [PAGE.dark.tipText, PAGE.light.tipText]],
    ['the bold letters are the other theme\'s', known('light'), shown('light', { ...open('light'), tipBold: [PAGE.dark.text] }), [PAGE.light.text, PAGE.dark.text]],
    ['the open tooltip is the other theme\'s, in light', known('light'), shown('light', { tip: PAGE.dark.tip }), [PAGE.light.tip, PAGE.dark.tip]],
    ['a shape keeps a stale colour', D, { ...RIGHT_D, stale: [INK.light] }, [INK.light]],
    ['shapes keep two stale colours', D, { ...RIGHT_D, stale: [POINTER.light, DANGER.light] }, [POINTER.light]],
  ];
  for (const [why, watch, seen, names] of WRONG) it(why, () => expectDiff(watch, seen, why, names));
});

describe('themeDifference: the first difference comes first', () => {
  const D = known('dark', true);
  const RIGHT_D = shown('dark', { saved: 'dark' });
  /** One thing wrong for each check, in the contract's order. */
  const ORDER = [
    ['data-theme', { page: 'light' }],
    ['aria-pressed', { pressed: 'false' }],
    ['saved', { saved: 'light' }],
    ['switching', { switching: true }],
    ['background', { background: PAGE.light.background }],
    ['text', { text: PAGE.light.text }],
    ['heading', { heading: PAGE.light.text }],
    ['stages', { stages: [PAGE.dark.stage, PAGE.light.stage] }],
    ['tooltip', { tip: PAGE.light.tip }],
    ['stale', { stale: [INK.light] }],
  ];
  it('with two things wrong it says what it says for the earlier alone', () => {
    for (let i = 0; i < ORDER.length; i += 1) {
      for (let j = i + 1; j < ORDER.length; j += 1) {
        const [first, change] = ORDER[i];
        const [second, later] = ORDER[j];
        const alone = expectDiff(D, { ...RIGHT_D, ...change }, first);
        const both = differenceOf(D, { ...RIGHT_D, ...change, ...later });
        assert.equal(both, alone, `with ${first} and ${second} wrong, themeDifference should give the ${first} difference ${show(alone)}; got ${show(both)}`);
      }
    }
  });
});

describe('staleColours', () => {
  const stale = (theme, colours) => staleColours(deepFreeze(theme), deepFreeze(colours));
  /** Sorted, as the order is left open. */
  const expectStale = (theme, colours, expected, why) => {
    const got = stale(theme, colours);
    assert.deepEqual([...got].sort(), [...expected].sort(), `staleColours(${show(theme)}, ${show(colours)}) should be ${show(expected)} because ${why}; got ${show(got)}`);
  };
  const LIGHT = [INK, ACCENT, NODE, POINTER, DANGER, COMPARE].map((pair) => pair.light);
  const DARK = [INK, ACCENT, NODE, POINTER, DANGER, COMPARE].map((pair) => pair.dark);
  it('is empty with no colours, and with only this theme\'s', () => {
    expectStale('dark', [], [], 'there is nothing to look at');
    expectStale('dark', DARK, [], 'every one is dark\'s');
    expectStale('light', LIGHT, [], 'every one is light\'s');
  });
  it('none, transparent and black stay in both themes, so are never stale', () => {
    for (const theme of ['light', 'dark']) expectStale(theme, [NONE, CLEAR, BLACK], [], `they are no theme's alone (${theme})`);
  });
  it('a colour on its way in the middle of a step is in no column, so is not stale', () => {
    expectStale('dark', [MID.light, MID.dark], [], 'a stage under way');
  });
  it('gives each of the other theme\'s colours', () => {
    for (const [i, colour] of LIGHT.entries()) expectStale('dark', [DARK[i], colour, NONE], [colour], 'it is light\'s and the theme is dark');
    for (const [i, colour] of DARK.entries()) expectStale('light', [LIGHT[i], colour, BLACK], [colour], 'it is dark\'s and the theme is light');
  });
  it('white is light\'s node fill, stale in dark', () => {
    expectStale('dark', [rgb(255, 255, 255)], [rgb(255, 255, 255)], 'dark draws nodes in 27, 27, 66');
  });
  it('names a stale colour once, however often it is drawn', () => {
    expectStale('dark', [INK.light, INK.dark, INK.light, ACCENT.light, INK.light], [INK.light, ACCENT.light], 'ink and accent are left from light');
  });
});
