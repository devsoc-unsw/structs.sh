import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  hasThemeSynced,
  isShortcutsDialogConsistent,
  isStructureNavConsistent,
  isThemeConsistent,
  isZoomControlsConsistent,
  parseCameraTransform,
} from './chromeChecks.ts';

const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value));

/**
 * Runs one table row: calls `fn(...args)` and asserts the boolean verdict,
 * naming the inputs, the rule being checked, and the actual result.
 */
const expectVerdict = (name, fn, args, expected, why) => {
  const actual = fn(...args);
  assert.equal(
    actual,
    expected,
    `${name}(${args.map(show).join(', ')}) should be ${expected} because ${why}; got ${show(actual)}`,
  );
};

// ---------- Fixtures (JSON-safe snapshots of the chrome) ----------

const absent = { kind: 'absent' };

const theme = (overrides) => ({
  pageTheme: 'light',
  rootTheme: 'light',
  toggleState: 'unpressed',
  isSwitching: false,
  ...overrides,
});
const darkTheme = (overrides) => theme({ pageTheme: 'dark', rootTheme: 'dark', toggleState: 'pressed', ...overrides });

const zoom = (overrides) => ({
  kind: 'present',
  buttonCount: 3,
  hasZoomIn: true,
  hasFit: true,
  hasZoomOut: true,
  anyDisabled: false,
  ...overrides,
});

const openDialog = (overrides) => ({
  kind: 'open',
  title: 'Keyboard shortcuts',
  itemCount: 6,
  hasCloseButton: true,
  closeDisabled: false,
  ...overrides,
});

const ALL_TOPICS = ['linked-lists', 'binary-search-trees', 'avl-trees', 'hash-tables', 'sorting-algorithms'];
const nav = (visibleSlugs, activeSlugs, hasMoreButton) => ({ kind: 'present', visibleSlugs, activeSlugs, hasMoreButton });
const route = (topic, dataSegment = null) => ({ kind: 'visualiser', topic, dataSegment });

// ---------- parseCameraTransform ----------

describe('parseCameraTransform', () => {
  const check = (input, expected, why) => () => {
    const actual = parseCameraTransform(input);
    assert.deepEqual(
      actual,
      expected,
      `parseCameraTransform(${show(input)}) should be ${show(expected)} because ${why}; got ${show(actual)}`,
    );
  };
  const parsed = (x, y, scale) => ({ kind: 'parsed', x, y, scale });

  const valid = [
    ['translate(10px, 20px) scale(1)', parsed(10, 20, 1), 'plain integers with px units parse'],
    ['translate(-12.5px, -0.25px) scale(0.5)', parsed(-12.5, -0.25, 0.5), 'signed decimals parse'],
    [
      'translate(1.5e-7px, -2.5e2px) scale(0.75)',
      parsed(1.5e-7, -250, 0.75),
      'browsers serialise tiny/large offsets in scientific notation',
    ],
    ['translate(1.2e-14px, 0px) scale(1)', parsed(1.2e-14, 0, 1), 'float-noise offsets like 1.2e-14 parse'],
    ['translate(1e+21px, 0px) scale(1)', parsed(1e21, 0, 1), 'positive exponents like 1e+21 parse'],
    ['translate(0, 0) scale(1)', parsed(0, 0, 1), 'zero may omit the px unit'],
    ['  translate( 3px ,4px )   scale( 2 ) ', parsed(3, 4, 2), 'arbitrary whitespace is allowed'],
  ];
  for (const [input, expected, why] of valid) it(`parses ${show(input)}: ${why}`, check(input, expected, why));

  for (const input of ['', null, undefined, '   ']) {
    it(`returns none for ${show(input)}`, check(input, { kind: 'none' }, 'an empty transform means no camera yet'));
  }

  const invalid = [
    ['translate(NaNpx, 0px) scale(1)', 'NaN is not a finite number'],
    ['translate(10px, 20px) scale(Infinity)', 'Infinity is not a finite scale'],
    ['rotate(45deg)', 'the camera never rotates'],
    ['scale(1)', 'the translate part is required'],
    ['translate(10px, 20px)', 'the scale part is required'],
    ['matrix(1, 0, 0, 1, 0, 0)', 'a matrix() transform is not the camera format'],
  ];
  for (const [input, why] of invalid) {
    it(`rejects ${show(input)} as invalid: ${why}`, check(input, { kind: 'invalid', raw: input }, why));
  }
});

// ---------- isThemeConsistent ----------

describe('isThemeConsistent', () => {
  const check = (t, expected, why) => () => expectVerdict('isThemeConsistent', isThemeConsistent, [t], expected, why);

  const accepted = [
    [theme({ pageTheme: 'absent', rootTheme: 'unknown', toggleState: 'invalid' }), 'an unmounted page has no theme'],
    [theme({}), 'light page, light root and an unpressed toggle agree'],
    [darkTheme({}), 'dark page, dark root and a pressed toggle agree'],
    [theme({ rootTheme: 'absent' }), 'the first frame renders before useEffect sets data-structs-theme'],
    [darkTheme({ rootTheme: 'light', isSwitching: true }), 'mid-switch the root lags until useEffect syncs it'],
    [darkTheme({ isSwitching: true }), 'mid-switch after root syncs is still consistent until the flag clears'],
    [darkTheme({ toggleState: 'absent' }), 'on narrow viewports the ThemeToggle lives in the More menu'],
  ];
  for (const [t, why] of accepted) it(`accepts: ${why}`, check(t, true, why));

  const rejected = [
    [theme({ pageTheme: 'unknown' }), 'the page theme must be light or dark'],
    [theme({ rootTheme: 'unknown' }), 'the root data-structs-theme must be light, dark or absent'],
    [theme({ toggleState: 'invalid' }), 'aria-pressed on the toggle must be true or false'],
    [darkTheme({ toggleState: 'unpressed' }), 'a dark page needs a pressed toggle'],
    [theme({ toggleState: 'pressed' }), 'a light page needs an unpressed toggle'],
    [darkTheme({ rootTheme: 'light' }), 'outside a switch the root theme must match the dark page'],
    [theme({ rootTheme: 'dark' }), 'outside a switch the root theme must match the light page'],
  ];
  for (const [t, why] of rejected) it(`rejects: ${why}`, check(t, false, why));
});

// ---------- hasThemeSynced ----------

describe('hasThemeSynced', () => {
  const check = (t, expected, why) => () => expectVerdict('hasThemeSynced', hasThemeSynced, [t], expected, why);

  const cases = [
    [theme({ pageTheme: 'absent', rootTheme: 'absent' }), true, 'an unmounted page has nothing to sync'],
    [theme({}), true, 'light page and light root with no switch in flight are synced'],
    [darkTheme({}), true, 'dark page and dark root with no switch in flight are synced'],
    [darkTheme({ isSwitching: true }), false, 'a switch is still in flight even though themes match'],
    [theme({ rootTheme: 'absent' }), false, 'the root theme has not been written yet'],
    [theme({ rootTheme: 'dark' }), false, 'the root theme still differs from the page theme'],
    [theme({ pageTheme: 'unknown', rootTheme: 'unknown' }), false, 'an unknown page theme never counts as synced'],
  ];
  for (const [t, expected, why] of cases) it(`${expected ? 'synced' : 'not synced'}: ${why}`, check(t, expected, why));
});

// ---------- isZoomControlsConsistent ----------

describe('isZoomControlsConsistent', () => {
  const check = (z, transform, expected, why) => () =>
    expectVerdict('isZoomControlsConsistent', isZoomControlsConsistent, [z, transform], expected, why);

  const accepted = [
    [absent, '', 'no zoom controls and no camera transform yet'],
    [absent, 'translate(0px, 0px) scale(1)', 'a valid camera without zoom controls is still fine'],
    [zoom({}), '', 'the camera may not be fitted yet'],
    [zoom({}), 'translate(10px, -20px) scale(0.05)', '0.05 is the minimum fit scale'],
    [zoom({}), 'translate(0px, 0px) scale(1.25)', 'a scale between 0.05 and 3 is in range'],
    [zoom({}), 'translate(-50px, 30px) scale(3)', '3 is the maximum camera scale'],
  ];
  for (const [z, transform, why] of accepted) it(`accepts: ${why}`, check(z, transform, true, why));

  const okTransform = 'translate(0px, 0px) scale(1)';
  const badControls = [
    [{ buttonCount: 2 }, 'there must be exactly 3 zoom buttons'],
    [{ buttonCount: 4 }, 'there must be exactly 3 zoom buttons'],
    [{ hasZoomIn: false }, 'the zoom-in button must exist'],
    [{ hasFit: false }, 'the fit button must exist'],
    [{ hasZoomOut: false }, 'the zoom-out button must exist'],
    [{ anyDisabled: true }, 'zoom buttons are never disabled'],
  ];
  for (const [override, why] of badControls) {
    it(`rejects ${show(override)}: ${why}`, check(zoom(override), okTransform, false, why));
  }

  const badTransforms = [
    ['translate(NaNpx, 0px) scale(1)', 'a NaN offset is not a valid camera'],
    ['rotate(10deg)', 'a non-camera transform is invalid'],
    ['translate(0px, 0px) scale(0.04)', 'scale is below the 0.05 minimum'],
    ['translate(0px, 0px) scale(0)', 'a zero scale is below the 0.05 minimum'],
    ['translate(0px, 0px) scale(-1)', 'a negative scale is below the 0.05 minimum'],
    ['translate(0px, 0px) scale(3.01)', 'scale is above the 3 maximum'],
  ];
  for (const [z, label] of [
    [absent, 'absent'],
    [zoom({}), 'present'],
  ]) {
    for (const [transform, why] of badTransforms) {
      it(`rejects ${show(transform)} with ${label} controls: ${why}`, check(z, transform, false, why));
    }
  }
});

// ---------- isShortcutsDialogConsistent ----------

describe('isShortcutsDialogConsistent', () => {
  const check = (d, expected, why) => () =>
    expectVerdict('isShortcutsDialogConsistent', isShortcutsDialogConsistent, [d], expected, why);

  const accepted = [
    [{ kind: 'closed' }, 'a closed dialog has nothing to check'],
    [openDialog({}), 'an open dialog has a title, shortcuts and an enabled close button'],
    [openDialog({ title: 'Shortcuts', itemCount: 1 }), 'any non-empty title and at least one item is enough'],
  ];
  for (const [d, why] of accepted) it(`accepts: ${why}`, check(d, true, why));

  const rejected = [
    [{ title: '' }, 'an open dialog needs a visible title'],
    [{ title: '   ' }, 'a whitespace-only title is not a visible title'],
    [{ itemCount: 0 }, 'an open dialog must list at least one shortcut'],
    [{ hasCloseButton: false }, 'an open dialog must have a close button'],
    [{ closeDisabled: true }, 'the close button must be enabled'],
  ];
  for (const [override, why] of rejected) it(`rejects ${show(override)}: ${why}`, check(openDialog(override), false, why));
});

// ---------- isStructureNavConsistent ----------

describe('isStructureNavConsistent', () => {
  const check = (r, n, expected, why) => () =>
    expectVerdict('isStructureNavConsistent', isStructureNavConsistent, [r, n], expected, why);

  const partial = nav(['linked-lists', 'avl-trees'], ['avl-trees'], true);
  const accepted = [
    [{ kind: 'other', pathname: '/' }, nav([], [], false), 'routes outside /visualiser/<topic> are not checked'],
    [{ kind: 'other', pathname: '/about' }, nav(['avl-trees'], [], false), 'other routes ignore mismatched navs'],
    [route('linked-lists'), absent, 'without a StructureNav there is nothing to check'],
    [route('linked-lists'), nav(ALL_TOPICS, ['linked-lists'], false), 'desktop shows all 5 topics, one current'],
    [route('avl-trees'), partial, 'a partial bar overflows into the More button'],
    [route('avl-trees', '0102'), partial, 'a share-link data segment does not change the current topic'],
    [route('hash-tables'), nav([], [], true), 'a fully collapsed bar keeps every topic in the More menu'],
  ];
  for (const [r, n, why] of accepted) it(`accepts: ${why}`, check(r, n, true, why));

  const onLinkedLists = route('linked-lists');
  const rejected = [
    [nav([], [], false), 'with no visible topics and no More button there is no way to switch topics'],
    [nav(['linked-lists', 'linked-lists'], ['linked-lists'], false), 'each visible slug must appear once'],
    [nav(ALL_TOPICS, ['linked-lists', 'avl-trees'], false), 'only one topic may be aria-current="page"'],
    [nav(ALL_TOPICS, [], false), 'with visible topics one must be marked current'],
    [nav(ALL_TOPICS, ['avl-trees'], false), 'the current marker must be on the route topic'],
    [
      nav(['binary-search-trees', 'avl-trees'], ['linked-lists'], true),
      'the active slug must be one of the visible slugs',
    ],
  ];
  for (const [n, why] of rejected) it(`rejects: ${why}`, check(onLinkedLists, n, false, why));
});
