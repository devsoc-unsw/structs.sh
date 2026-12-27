import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  PLAIN_BAR_INK,
  STAGE_VIEWPORT_TOLERANCE_PX,
  areActiveSortingItemsInStage,
  isAffectedByMissingSortStepBounds,
  isBoxInsideStage,
  isHighlightedFill,
} from './sortingViewportChecks.ts';

/** JSON for messages, with NaN/Infinity spelled out instead of collapsing to null. */
const finite = (_key, x) => (typeof x === 'number' && !Number.isFinite(x) ? String(x) : x);
const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value, finite));

/** Runs one table row: calls `fn(...args)` and asserts the result, naming inputs, rule and actual. */
const expectResult = (name, fn, args, expected, why) => {
  const actual = fn(...args);
  assert.equal(
    actual,
    expected,
    `${name}(${args.map(show).join(', ')}) should be ${show(expected)} because ${why}; got ${show(actual)}`,
  );
};

// ---------- Fixtures ----------

/** A phone-sized (390px wide) sorting stage in page coordinates. */
const STAGE = { left: 12, top: 70, right: 378, bottom: 430 };
const INSIDE = { left: 40, top: 120, right: 80, bottom: 400 };
const box = (overrides) => ({ ...INSIDE, ...overrides });
const item = (kind, overrides) => ({ kind, box: box(overrides) });

const themeState = (pageTheme, isSwitching = false) => ({
  pageTheme,
  rootTheme: pageTheme,
  toggleState: pageTheme === 'dark' ? 'pressed' : 'unpressed',
  isSwitching,
});
const LIGHT = themeState('light');
const DARK = themeState('dark');

const ready = (activeItems) => ({ kind: 'ready', stage: STAGE, activeItems });
const KINDS = ['bar', 'label', 'pointer'];
const allInside = KINDS.map((kind, i) => item(kind, { left: 40 + i * 60, right: 80 + i * 60 }));

// ---------- Constants ----------

describe('sorting viewport constants', () => {
  it('pins the tolerance and plain bar ink colours', () => {
    const cases = [
      ['STAGE_VIEWPORT_TOLERANCE_PX', STAGE_VIEWPORT_TOLERANCE_PX, 2],
      ['PLAIN_BAR_INK.light', PLAIN_BAR_INK?.light, 'rgb(35, 34, 94)'],
      ['PLAIN_BAR_INK.dark', PLAIN_BAR_INK?.dark, 'rgb(236, 238, 255)'],
    ];
    for (const [name, actual, expected] of cases) {
      assert.equal(actual, expected, `${name} should be ${show(expected)} to match the visualiser's plain bar ink / sub-pixel rounding; got ${show(actual)}`);
    }
  });
});

// ---------- isHighlightedFill ----------

describe('isHighlightedFill', () => {
  const blanks = [null, undefined, '', '   ', 'none', 'NONE', 'transparent', 'rgba(0, 0, 0, 0)', 'rgba(0,0,0,0)'];
  for (const theme of ['light', 'dark']) {
    for (const fill of blanks) {
      it(`is false for unpainted fill ${show(fill)} in ${theme}`, () => {
        expectResult('isHighlightedFill', isHighlightedFill, [fill, theme], false, 'an unpainted fill is not a highlight');
      });
    }
  }

  const plain = [
    ['light', ['rgb(35, 34, 94)', 'rgb(35,34,94)', '  RGB(35, 34, 94)  ']],
    ['dark', ['rgb(236, 238, 255)', 'rgb(236,238,255)']],
  ];
  for (const [theme, fills] of plain) {
    for (const fill of fills) {
      it(`is false for plain ${theme} ink ${show(fill)}`, () => {
        expectResult('isHighlightedFill', isHighlightedFill, [fill, theme], false, `it is the ${theme} theme's plain bar ink, ignoring spacing and case`);
      });
    }
  }

  const active = [
    ['light', ['rgb(43, 101, 166)', 'rgb(148, 102, 41)', 'rgb(18, 122, 156)', 'rgb(197, 58, 58)']],
    ['dark', ['rgb(91, 141, 184)', 'rgb(221, 187, 138)', 'rgb(143, 193, 222)', 'rgb(255, 122, 122)']],
  ];
  for (const [theme, fills] of active) {
    for (const fill of fills) {
      it(`is true for ${theme} highlight ${fill}`, () => {
        expectResult('isHighlightedFill', isHighlightedFill, [fill, theme], true, 'accent, compare, pointer and danger colours mark an active item');
      });
    }
  }

  it('is true for the other theme’s plain ink', () => {
    expectResult('isHighlightedFill', isHighlightedFill, ['rgb(236, 238, 255)', 'light'], true, 'dark plain ink is not light plain ink');
    expectResult('isHighlightedFill', isHighlightedFill, ['rgb(35, 34, 94)', 'dark'], true, 'light plain ink is not dark plain ink');
  });
});

// ---------- isBoxInsideStage ----------

describe('isBoxInsideStage', () => {
  const accepted = [
    [box(), 'the box is strictly inside the stage'],
    [{ ...STAGE }, 'a box flush with all four stage edges is inside'],
    [{ left: 10, top: 68, right: 380, bottom: 432 }, 'a 2px overhang on every side is within the default tolerance'],
    [box({ top: 400, bottom: 400 }), 'a zero-height bar (value 0) inside the stage is in view'],
  ];
  for (const [b, why] of accepted) {
    it(`accepts ${show(b)}`, () => expectResult('isBoxInsideStage', isBoxInsideStage, [b, STAGE], true, why));
  }

  it('honours a custom tolerancePx of 0', () => {
    expectResult('isBoxInsideStage', isBoxInsideStage, [box({ left: 12 }), STAGE, 0], true, 'flush is inside with zero tolerance');
    expectResult('isBoxInsideStage', isBoxInsideStage, [box({ left: 11 }), STAGE, 0], false, 'a 1px overhang exceeds zero tolerance');
  });

  const overhangs = [
    ['left', { left: 9.5 }], ['left', { left: 2 }],
    ['right', { right: 380.5 }], ['right', { right: 388 }],
    ['top', { top: 67.5 }], ['top', { top: 60 }],
    ['bottom', { bottom: 432.5 }], ['bottom', { bottom: 440 }],
  ];
  for (const [side, overrides] of overhangs) {
    it(`rejects overhang past ${side} ${show(overrides)}`, () => {
      expectResult('isBoxInsideStage', isBoxInsideStage, [box(overrides), STAGE], false, `the box crosses the stage's ${side} edge by more than 2px`);
    });
  }

  const malformed = [
    [box({ left: 90, right: 80 }), STAGE, 'right < left is an inverted box'],
    [box({ top: 410, bottom: 400 }), STAGE, 'bottom < top is an inverted box'],
    [box(), { ...STAGE, right: STAGE.left }, 'a zero-width stage cannot contain anything'],
    [box(), { ...STAGE, right: 0 }, 'a negative-width stage cannot contain anything'],
    [box(), { ...STAGE, bottom: STAGE.top }, 'a zero-height stage cannot contain anything'],
    [box(), { ...STAGE, bottom: 0 }, 'a negative-height stage cannot contain anything'],
  ];
  for (const [b, stage, why] of malformed) {
    it(`rejects ${why}`, () => expectResult('isBoxInsideStage', isBoxInsideStage, [b, stage], false, why));
  }

  for (const value of [NaN, Infinity, -Infinity]) {
    for (const key of ['left', 'top', 'right', 'bottom']) {
      it(`rejects non-finite ${key}=${value} in box and stage`, () => {
        const why = 'non-finite geometry cannot be in view';
        expectResult('isBoxInsideStage', isBoxInsideStage, [box({ [key]: value }), STAGE], false, why);
        expectResult('isBoxInsideStage', isBoxInsideStage, [box(), { ...STAGE, [key]: value }], false, why);
      });
    }
  }
});

// ---------- areActiveSortingItemsInStage ----------

describe('areActiveSortingItemsInStage', () => {
  const check = (snapshot, theme, expected, why) =>
    expectResult('areActiveSortingItemsInStage', areActiveSortingItemsInStage, [snapshot, theme], expected, why);
  const outside = ready([...allInside, item('bar', { right: 420 })]);

  it('accepts absent, unfitted and transitioning stages', () => {
    check({ kind: 'absent' }, LIGHT, true, 'there is no sorting stage to check');
    check({ kind: 'unfitted' }, LIGHT, true, 'the stage has not been laid out yet');
    check({ kind: 'transitioning' }, LIGHT, true, 'the stage camera is mid smooth-fit transition');
  });

  it('skips the check while the theme is switching, absent or unknown', () => {
    check(outside, themeState('light', true), true, 'fills are mid-transition while switching');
    check(outside, themeState('absent'), true, 'without a page theme, highlights cannot be classified');
    check(outside, themeState('unknown'), true, 'with an unknown page theme, highlights cannot be classified');
  });

  it('accepts a ready stage with no active items', () => {
    check(ready([]), LIGHT, true, 'a settled stage has nothing highlighted');
  });

  for (const theme of [LIGHT, DARK]) {
    it(`accepts active bar, label and pointer all inside in ${theme.pageTheme}`, () => {
      check(ready(allInside), theme, true, 'every active item is inside the stage');
    });
  }

  const escapes = { left: { left: 2 }, right: { right: 420 }, top: { top: 40 }, bottom: { bottom: 470 } };
  for (const kind of KINDS) {
    for (const [side, overrides] of Object.entries(escapes)) {
      it(`rejects an active ${kind} past the ${side} edge`, () => {
        const snapshot = ready([...allInside, item(kind, overrides)]);
        check(snapshot, LIGHT, false, `an active ${kind} leaving the stage's ${side} edge is out of view`);
        check(snapshot, DARK, false, `an active ${kind} leaving the stage's ${side} edge is out of view`);
      });
    }
  }
});

// ---------- isAffectedByMissingSortStepBounds (B2 gate) ----------

describe('isAffectedByMissingSortStepBounds', () => {
  const panel = (narrationState, narrationTitle) => ({
    kind: 'present',
    hasCode: true,
    lineCount: 8,
    activeLines: [1],
    narrationState,
    narrationTitle,
    narrationHasDoneBody: narrationState === 'done',
  });
  const check = (input, expected, why) =>
    expectResult('isAffectedByMissingSortStepBounds', isAffectedByMissingSortStepBounds, [input], expected, why);

  it('flags playing and paused merge sort and quick sort', () => {
    for (const state of ['playing', 'paused']) {
      for (const title of ['Merge sort', '  MERGE   SORT ', 'Quick sort', 'quick sort']) {
        check(panel(state, title), true, `${title} while ${state} lacks stepBounds (B2)`);
      }
    }
  });

  it('keeps bubble, insertion, selection, idle, done and absent states strict', () => {
    check({ kind: 'absent' }, false, 'no code panel is mounted');
    for (const title of ['Bubble sort', 'Insertion sort', 'Selection sort', 'Add values 10', '']) {
      check(panel('playing', title), false, `${title || 'blank'} stays within the row`);
      check(panel('paused', title), false, `${title || 'blank'} stays within the row`);
    }
    for (const title of ['Merge sort', 'Quick sort']) {
      check(panel('idle', title), false, 'idle narration is not mid-step');
      check(panel('done', title), false, 'completed sorts have settled and hidden pointers');
    }
  });
});
