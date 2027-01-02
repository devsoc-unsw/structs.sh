import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { LANDING_DESTINATIONS, NOT_FOUND_PATHS } from './landingChecks.ts';
import {
  INITIAL_COVERAGE,
  INITIAL_PICKER_WATCH,
  INITIAL_RESIZE_WATCH,
  INITIAL_ROUTE_WATCH,
  INITIAL_THEME_WATCH,
  goalTargetDifference,
  nextCoverageGoal,
  pickerWatchDifference,
  pickerWatchTransition,
  resizeWatchDifference,
  resizeWatchTransition,
  routeWatchDifference,
  routeWatchTransition,
  themeWatchTransition,
} from './landingWatch.ts';

const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value));

const deepFreeze = (value) => {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
};

/**
 * Runs a pure transition on a deep-frozen copy of `state` (so any mutation throws),
 * asserts the next state, and asserts the input was left untouched.
 */
const expectTransition = (name, fn, state, event, expected, why) => {
  const before = structuredClone(state);
  const frozen = deepFreeze(structuredClone(state));
  const call = `${name}(${show(state)}, ${show(event)})`;
  let actual;
  assert.doesNotThrow(() => {
    actual = fn(frozen, deepFreeze(structuredClone(event)));
  }, `${call} must not mutate its inputs (they are frozen)`);
  assert.deepEqual(actual, expected, `${call} should be ${show(expected)} because ${why}; got ${show(actual)}`);
  assert.deepEqual(frozen, before, `${call} must leave the input state unchanged`);
};

/** Asserts a `*Difference` verdict: `null` when `pass`, otherwise a non-empty diagnostic string. */
const expectDifference = (name, actual, pass, args, why) => {
  const call = `${name}(${args.map(show).join(', ')})`;
  if (pass) {
    assert.equal(actual, null, `${call} should pass (null) because ${why}; got ${show(actual)}`);
  } else {
    assert.equal(typeof actual, 'string', `${call} should fail with a diagnostic because ${why}; got ${show(actual)}`);
    assert.ok(actual.trim().length > 0, `${call} should explain its failure (${why}); got an empty string`);
  }
};

// ---------- theme watch ----------

describe('themeWatchTransition', () => {
  const unknown = { status: 'unknown' };
  const known = (theme, chosen) => ({ status: 'known', theme, chosen });

  it('starts unknown', () => {
    assert.deepEqual(INITIAL_THEME_WATCH, unknown, `INITIAL_THEME_WATCH should be ${show(unknown)}; got ${show(INITIAL_THEME_WATCH)}`);
  });

  const rows = [
    [unknown, { type: 'seen', theme: 'light' }, known('light', false), 'the first light page fixes the theme, unchosen'],
    [unknown, { type: 'seen', theme: 'dark' }, known('dark', false), 'the first dark page fixes the theme, unchosen'],
    [unknown, { type: 'seen', theme: null }, unknown, 'a page without a theme tells us nothing'],
    [unknown, { type: 'seen', theme: 'sepia' }, unknown, 'an invalid theme tells us nothing'],
    [known('light', false), { type: 'seen', theme: 'dark' }, known('light', false), 'once known, later sightings do not overwrite the expectation'],
    [known('dark', true), { type: 'seen', theme: 'light' }, known('dark', true), 'a chosen theme is never replaced by a sighting'],
    [known('light', false), { type: 'toggled' }, known('dark', true), 'toggling light flips to a chosen dark theme'],
    [known('dark', false), { type: 'toggled' }, known('light', true), 'toggling dark flips to a chosen light theme'],
    [known('dark', true), { type: 'toggled' }, known('light', true), 'toggling again flips back and stays chosen'],
    [unknown, { type: 'toggled' }, unknown, 'a toggle before any theme was seen cannot be tracked'],
  ];
  for (const [state, event, expected, why] of rows) {
    it(why, () => expectTransition('themeWatchTransition', themeWatchTransition, state, event, expected, why));
  }
});

// ---------- picker watch ----------

describe('pickerWatchTransition', () => {
  const idle = { status: 'idle' };
  const expectTile = (key, name) => ({ status: 'expectTile', key, name });
  const settledTile = (key, name) => ({ status: 'settled', key, name });

  it('starts idle', () => {
    assert.deepEqual(INITIAL_PICKER_WATCH, idle, `INITIAL_PICKER_WATCH should be ${show(idle)}; got ${show(INITIAL_PICKER_WATCH)}`);
  });

  const heaps = expectTile('heaps', 'Heaps');
  const heapsSettled = settledTile('heaps', 'Heaps');
  const rows = [
    [idle, { type: 'clickedTile', key: 'heaps', name: 'Heaps' }, heaps, 'clicking a tile expects it to become selected'],
    [heaps, { type: 'clickedTile', key: 'graphs', name: 'Graphs' }, expectTile('graphs', 'Graphs'), 'a newer click replaces the pending one'],
    [heapsSettled, { type: 'clickedTile', key: 'graphs', name: 'Graphs' }, expectTile('graphs', 'Graphs'), 'clicking another tile replaces a settled guard'],
    [heaps, { type: 'settled', selectedName: 'Heaps' }, heapsSettled, 'the expected tile transitions to a settled guard until navigation'],
    [heapsSettled, { type: 'settled', selectedName: 'Heaps' }, heapsSettled, 'staying settled is idempotent'],
    [heaps, { type: 'settled', selectedName: 'Graphs' }, heaps, 'a different selection keeps waiting'],
    [heaps, { type: 'settled', selectedName: null }, heaps, 'no selection keeps waiting'],
    [idle, { type: 'settled', selectedName: 'Heaps' }, idle, 'settling while idle is inactive'],
    [heaps, { type: 'clearedByNavigation' }, idle, 'intentional navigation clears the pending tile expectation'],
    [heapsSettled, { type: 'clearedByNavigation' }, idle, 'intentional navigation clears the settled picker guard'],
    [idle, { type: 'clearedByNavigation' }, idle, 'clearing by navigation while idle stays idle'],
  ];
  for (const [state, event, expected, why] of rows) {
    it(why, () => expectTransition('pickerWatchTransition', pickerWatchTransition, state, event, expected, why));
  }
});

describe('pickerWatchDifference', () => {
  const check = (watch, selected, heading, href, pass, why, routeKind) => () => {
    const args = routeKind === undefined ? [watch, selected, heading, href] : [watch, selected, heading, href, routeKind];
    expectDifference('pickerWatchDifference', pickerWatchDifference(...args), pass, args, why);
  };
  const expectTile = (d) => ({ status: 'expectTile', key: d.key, name: d.name });
  const settledTile = (d) => ({ status: 'settled', key: d.key, name: d.name });

  it('passes while idle whatever is shown', check({ status: 'idle' }, null, 'Nonsense', '/nowhere', true, 'nothing is expected'));
  for (const kind of ['visualiser', 'crumbs', 'notFound']) {
    it(`passes while idle on ${kind}`, check({ status: 'idle' }, null, '', null, true, `idle watch ignores route ${kind}`, kind));
  }
  for (const d of LANDING_DESTINATIONS) {
    it(`passes when ${d.key} is selected with its card`, check(expectTile(d), d.name, d.heading, d.path, true, `${d.key} tile and card agree`));
    it(`passes while settled on ${d.key}`, check(settledTile(d), d.name, d.heading, d.path, true, `settled ${d.key} tile and card agree`, 'landing'));
  }
  const avl = LANDING_DESTINATIONS.find((d) => d.key === 'avl-trees');
  const bst = LANDING_DESTINATIONS.find((d) => d.key === 'binary-search-trees');
  const crumbs = LANDING_DESTINATIONS.find((d) => d.key === 'crumbs');
  it('passes with explicit landing routeKind', check(expectTile(avl), avl.name, avl.heading, avl.path, true, 'explicit landing matches default', 'landing'));
  const rows = [
    [expectTile(avl), bst.name, avl.heading, avl.path, 'the click selected a different tile'],
    [expectTile(avl), null, avl.heading, avl.path, 'the click selected nothing'],
    [expectTile(avl), avl.name, bst.heading, avl.path, 'the card heading is for another structure'],
    [expectTile(avl), avl.name, avl.heading, bst.path, 'the card action links to another structure'],
    [expectTile(avl), avl.name, avl.heading, null, 'the card action has no link'],
    [expectTile(crumbs), crumbs.name, crumbs.name, crumbs.path, 'the crumbs card heading must be "Structs CRUMBS", not the tile name'],
    [settledTile(avl), bst.name, bst.heading, bst.path, 'a settled tile unexpectedly changed selection'],
  ];
  for (const [watch, selected, heading, href, why] of rows) it(`fails: ${why}`, check(watch, selected, heading, href, false, why));
  for (const kind of ['visualiser', 'crumbs', 'notFound']) {
    for (const [label, watch] of [
      ['expecting a tile', expectTile(avl)],
      ['settled on a tile', settledTile(avl)],
    ]) {
      it(`fails on unexpected navigation to ${kind} while ${label}`, () => {
        const actual = pickerWatchDifference(watch, avl.name, avl.heading, avl.path, kind);
        expectDifference(
          'pickerWatchDifference',
          actual,
          false,
          [watch, avl.name, avl.heading, avl.path, kind],
          `tile click unexpectedly navigated away from / to ${kind} while ${label}`,
        );
        assert.match(
          actual,
          /navigat/i,
          `pickerWatchDifference on route ${show(kind)} (${label}) should report unexpected navigation away from /; got ${show(actual)}`,
        );
      });
    }
  }
});

// ---------- route watch ----------

describe('routeWatchTransition', () => {
  const idle = { status: 'idle' };
  const expecting = (expectedPath, expectedHash = null) => ({ status: 'expecting', expectedPath, expectedHash });

  it('starts idle', () => {
    assert.deepEqual(INITIAL_ROUTE_WATCH, idle, `INITIAL_ROUTE_WATCH should be ${show(idle)}; got ${show(INITIAL_ROUTE_WATCH)}`);
  });

  const rows = [
    [idle, { type: 'navigated', expectedPath: '/', expectedHash: '#structures' }, expecting('/', '#structures'), 'a hash link expects path and hash'],
    [idle, { type: 'navigated', expectedPath: '/crumbs' }, expecting('/crumbs'), 'a missing expectedHash becomes null'],
    [idle, { type: 'navigated', expectedPath: '/crumbs', expectedHash: undefined }, expecting('/crumbs'), 'an undefined expectedHash becomes null'],
    [expecting('/crumbs'), { type: 'navigated', expectedPath: '/debugger' }, expecting('/debugger'), 'a newer navigation replaces the pending one'],
    [expecting('/crumbs'), { type: 'arrived', pathname: '/crumbs', hash: '' }, idle, 'arriving at the expected path settles'],
    [expecting('/crumbs'), { type: 'arrived', pathname: '/crumbs', hash: '', ready: false }, expecting('/crumbs'), 'arriving at the URL before destination content renders keeps expecting'],
    [expecting('/crumbs'), { type: 'arrived', pathname: '/crumbs', hash: '', ready: true }, idle, 'arriving with destination content ready settles'],
    [expecting('/crumbs'), { type: 'arrived', pathname: '/crumbs/', hash: '' }, idle, 'a trailing slash still matches'],
    [expecting('/crumbs'), { type: 'arrived', pathname: '/crumbs', hash: '#x' }, idle, 'without an expected hash any hash matches'],
    [expecting('/', '#structures'), { type: 'arrived', pathname: '/', hash: '#structures' }, idle, 'path and hash both match'],
    [expecting('/', '#structures'), { type: 'arrived', pathname: '/', hash: '' }, expecting('/', '#structures'), 'the hash has not arrived yet'],
    [expecting('/crumbs'), { type: 'arrived', pathname: '/', hash: '' }, expecting('/crumbs'), 'still on the old page keeps waiting'],
    [idle, { type: 'arrived', pathname: '/crumbs', hash: '' }, idle, 'arriving while idle is inactive'],
  ];
  for (const [state, event, expected, why] of rows) {
    it(why, () => expectTransition('routeWatchTransition', routeWatchTransition, state, event, expected, why));
  }
});

describe('routeWatchDifference', () => {
  const expecting = (expectedPath, expectedHash = null) => ({ status: 'expecting', expectedPath, expectedHash });
  const rows = [
    [{ status: 'idle' }, '/anything', '#x', true, 'nothing is expected while idle'],
    [expecting('/crumbs'), '/crumbs', '', true, 'the exact path matches'],
    [expecting('/crumbs'), '/crumbs/', '', true, 'a trailing slash on the actual path is ignored'],
    [expecting('/crumbs/'), '/crumbs', '', true, 'a trailing slash on the expected path is ignored'],
    [expecting('/'), '/', '', true, 'the root path stays "/"'],
    [expecting('/visualiser/heaps'), '/visualiser/heaps', '#ignored', true, 'a null expected hash ignores the hash'],
    [expecting('/', '#structures'), '/', '#structures', true, 'path and hash match'],
    [expecting('/crumbs'), '/debugger', '', false, 'a different path does not match'],
    [expecting('/crumbs'), '/crumbs/extra', '', false, 'a deeper path does not match'],
    [expecting('/'), '/crumbs', '', false, 'the root must not match every path'],
    [expecting('/', '#structures'), '/', '', false, 'the expected hash is missing'],
    [expecting('/', '#structures'), '/', '#about', false, 'a different hash does not match'],
    [expecting('/', '#structures'), '/debugger', '#structures', false, 'the right hash on the wrong path does not match'],
  ];
  for (const [watch, pathname, hash, pass, why] of rows) {
    it(`${pass ? 'passes' : 'fails'}: ${why}`, () => {
      expectDifference('routeWatchDifference', routeWatchDifference(watch, pathname, hash), pass, [watch, pathname, hash], why);
    });
  }
});

// ---------- resize watch ----------

describe('resizeWatchTransition', () => {
  const idle = { status: 'idle' };
  const expecting = (width, height) => ({ status: 'expecting', width, height });

  it('starts idle', () => {
    assert.deepEqual(INITIAL_RESIZE_WATCH, idle, `INITIAL_RESIZE_WATCH should be ${show(idle)}; got ${show(INITIAL_RESIZE_WATCH)}`);
  });

  const rows = [
    [idle, { type: 'requested', width: 844, height: 390 }, expecting(844, 390), 'requesting landscape expects 844x390'],
    [expecting(844, 390), { type: 'requested', width: 390, height: 844 }, expecting(390, 844), 'a newer resize request replaces the pending one'],
    [expecting(844, 390), { type: 'observed', width: 844, height: 390 }, idle, 'observing the requested dimensions settles to idle'],
    [expecting(844, 390), { type: 'observed', width: 390, height: 844 }, expecting(844, 390), 'remaining at portrait keeps expecting landscape'],
    [expecting(844, 390), { type: 'observed', width: 844, height: 844 }, expecting(844, 390), 'matching width alone keeps expecting'],
    [expecting(844, 390), { type: 'observed', width: 390, height: 390 }, expecting(844, 390), 'matching height alone keeps expecting'],
    [idle, { type: 'observed', width: 844, height: 390 }, idle, 'observing dimensions while idle stays idle'],
    [expecting(844, 390), { type: 'reset' }, idle, 'reset clears a pending resize'],
    [idle, { type: 'reset' }, idle, 'reset while idle stays idle'],
  ];
  for (const [state, event, expected, why] of rows) {
    it(why, () => expectTransition('resizeWatchTransition', resizeWatchTransition, state, event, expected, why));
  }
});

describe('resizeWatchDifference', () => {
  const expecting = (width, height) => ({ status: 'expecting', width, height });
  it('passes while idle whatever the viewport is', () => {
    const actual = resizeWatchDifference(INITIAL_RESIZE_WATCH, { width: 390, height: 844 });
    expectDifference('resizeWatchDifference', actual, true, [INITIAL_RESIZE_WATCH, { width: 390, height: 844 }], 'nothing is expected while idle');
  });
  it('passes when viewport matches requested dimensions', () => {
    const watch = expecting(844, 390);
    const vp = { width: 844, height: 390 };
    expectDifference('resizeWatchDifference', resizeWatchDifference(watch, vp), true, [watch, vp], 'viewport matches expected dimensions');
  });
  const mismatches = [
    [expecting(844, 390), { width: 390, height: 844 }, 'portrait viewport did not rotate to landscape'],
    [expecting(844, 390), { width: 1280, height: 800 }, 'desktop viewport differs on both axes'],
    [expecting(844, 390), { width: 844, height: 800 }, 'height differs from requested height'],
    [expecting(844, 390), { width: 390, height: 390 }, 'width differs from requested width'],
  ];
  for (const [watch, vp, why] of mismatches) {
    it(`fails: ${why}`, () => {
      const actual = resizeWatchDifference(watch, vp);
      expectDifference('resizeWatchDifference', actual, false, [watch, vp], why);
      for (const dim of [watch.width, watch.height, vp.width, vp.height]) {
        assert.ok(actual.includes(String(dim)), `resizeWatchDifference(${show(watch)}, ${show(vp)}) should mention ${dim}; got ${show(actual)}`);
      }
    });
  }
});

// ---------- goal target check ----------

describe('goalTargetDifference', () => {
  const nonClickGoals = [
    null,
    { kind: 'reloadForTheme' },
    { kind: 'switchViewport', target: 'landscape' },
    { kind: 'switchViewport', target: 'phone' },
    { kind: 'visitNotFound', path: '/does-not-exist', fullLoad: false },
    { kind: 'visitUnknownVisualiser' },
    { kind: 'returnToLanding' },
  ];
  for (const goal of nonClickGoals) {
    const label = goal === null ? 'null' : goal.kind;
    it(`passes for non-click goal ${label} without a clickable target`, () => {
      for (const spot of [null, { target: null, docY: null }, { target: null, docY: 200 }]) {
        expectDifference('goalTargetDifference', goalTargetDifference(goal, spot), true, [goal, spot], `${label} does not require clicking a control`);
      }
    });
  }

  const clickGoals = [
    { kind: 'toggleThemeOnLanding' },
    { kind: 'toggleThemeOnNotFound' },
    { kind: 'recoverFromNotFound', via: 'home' },
    { kind: 'selectTile', key: 'linked-lists' },
    { kind: 'pickDestination', key: 'heaps', path: '/visualiser/heaps' },
    { kind: 'heroCta', which: 'structures' },
  ];
  for (const goal of clickGoals) {
    it(`passes for click goal ${goal.kind} when target is present`, () => {
      const spot = { target: { x: 100, y: 200 }, docY: 200 };
      expectDifference('goalTargetDifference', goalTargetDifference(goal, spot), true, [goal, spot], `${goal.kind} has a clickable target`);
    });
    it(`fails for click goal ${goal.kind} when spot or target is missing`, () => {
      for (const [spot, why] of [
        [null, 'control spot is null'],
        [{ target: null, docY: null }, 'control target is null'],
        [{ target: null, docY: 420 }, 'control has finite docY but null target (e.g. pointer-events: none or covered)'],
      ]) {
        expectDifference('goalTargetDifference', goalTargetDifference(goal, spot), false, [goal, spot], `${goal.kind}: ${why}`);
      }
    });
  }
});

// ---------- coverage planner ----------

describe('nextCoverageGoal', () => {
  const ALL_KEYS = LANDING_DESTINATIONS.map((d) => d.key);
  const ALL_CTAS = ['structures', 'debugger', 'crumbs'];
  const ALL_RECOVERIES = ['home', 'structures', 'brand'];
  const desktop = { width: 1280, height: 800 };
  const phone = { width: 390, height: 844 };
  const landing = { kind: 'landing' };
  const lost = { kind: 'notFound', pathname: '/does-not-exist' };

  const cov = (overrides) => ({ ...INITIAL_COVERAGE, ...overrides });
  const ctx = (route, overrides) => ({ route, viewport: desktop, isPhoneRun: false, themeChosen: false, selectedTileKey: 'crumbs', ...overrides });
  // Coverage after the theme work, reload, and initial Crumbs re-selection are done.
  const themed = (overrides) => cov({
    toggledOnLanding: true,
    toggledOnNotFound: true,
    reloadedAfterToggle: true,
    testedCrumbsReselect: true,
    ...overrides,
  });
  const allPicked = (overrides) => themed({ visitedDestinations: ALL_KEYS, ...overrides });
  const allCtas = (overrides) => allPicked({ testedHeroCtas: ALL_CTAS, ...overrides });
  const allLost = (overrides) => allCtas({ visitedNotFound: [...NOT_FOUND_PATHS], ...overrides });
  const pick = (key) => ({ kind: 'pickDestination', key, path: LANDING_DESTINATIONS.find((d) => d.key === key).path });

  const check = (coverage, context, expected, why) => () => {
    const frozen = deepFreeze(structuredClone(coverage));
    const actual = nextCoverageGoal(frozen, deepFreeze(structuredClone(context)));
    assert.deepEqual(actual, expected, `nextCoverageGoal(${show(coverage)}, ${show(context)}) should be ${show(expected)} because ${why}; got ${show(actual)}`);
    assert.deepEqual(frozen, coverage, `nextCoverageGoal must not mutate coverage ${show(coverage)}`);
  };

  it('INITIAL_COVERAGE starts with nothing covered', () => {
    const expected = {
      visitedDestinations: [],
      visitedNotFound: [],
      testedUnknownVisualiser: false,
      toggledOnLanding: false,
      toggledOnNotFound: false,
      reloadedAfterToggle: false,
      persistedAcrossRoute: false,
      testedNotFoundRecoveries: [],
      testedLandscape: false,
      testedPortraitReturn: false,
      testedHeroCtas: [],
      testedCrumbsReselect: false,
    };
    assert.deepEqual(INITIAL_COVERAGE, expected, `INITIAL_COVERAGE should be ${show(expected)}; got ${show(INITIAL_COVERAGE)}`);
  });

  describe('away from the landing page', () => {
    for (const route of [{ kind: 'visualiser', topic: 'heaps' }, { kind: 'crumbs' }, { kind: 'debugger' }]) {
      it(`${route.kind} returns to landing`, check(INITIAL_COVERAGE, ctx(route), { kind: 'returnToLanding' }, 'destinations are checked on arrival, then the run goes home'));
    }
    it('an unknown visualiser waits for its redirect', check(INITIAL_COVERAGE, ctx({ kind: 'visualiserUnknown', slug: 'x' }), null, 'the app redirects by itself'));
  });

  describe('on the 404 page', () => {
    const recover = (via) => ({ kind: 'recoverFromNotFound', via });
    const lostThemed = (overrides) => cov({ toggledOnNotFound: true, ...overrides });
    const rows = [
      [INITIAL_COVERAGE, {}, { kind: 'toggleThemeOnNotFound' }, 'the 404 theme toggle comes first'],
      [cov({ toggledOnLanding: true }), { themeChosen: true }, { kind: 'toggleThemeOnNotFound' }, 'the 404 toggle outranks reload even when a theme was already chosen on landing'],
      [lostThemed(), { themeChosen: true }, { kind: 'reloadForTheme' }, 'a chosen theme must survive a reload'],
      [lostThemed(), { themeChosen: false }, recover('home'), 'no chosen theme means no reload check'],
      [lostThemed({ reloadedAfterToggle: true }), { themeChosen: true }, recover('home'), 'the reload was already checked'],
      [lostThemed({ reloadedAfterToggle: true, testedNotFoundRecoveries: ['home'] }), {}, recover('structures'), 'structures is the next recovery'],
      [lostThemed({ reloadedAfterToggle: true, testedNotFoundRecoveries: ['brand'] }), {}, recover('home'), 'recoveries run in home, structures, brand order'],
      [lostThemed({ reloadedAfterToggle: true, testedNotFoundRecoveries: ['home', 'structures'] }), {}, recover('brand'), 'brand is the last recovery'],
      [lostThemed({ reloadedAfterToggle: true, testedNotFoundRecoveries: ALL_RECOVERIES }), {}, { kind: 'returnToLanding' }, 'every recovery was tested'],
    ];
    for (const [coverage, extra, expected, why] of rows) it(why, check(coverage, ctx(lost, extra), expected, why));
  });

  describe('on the landing page', () => {
    const phoneRun = (extra) => ({ isPhoneRun: true, viewport: phone, ...extra });
    const landscape = { kind: 'switchViewport', target: 'landscape' };
    const portrait = { kind: 'switchViewport', target: 'phone' };
    const rows = [
      [INITIAL_COVERAGE, {}, { kind: 'toggleThemeOnLanding' }, 'the landing theme toggle comes first'],
      [cov({ toggledOnNotFound: true }), { themeChosen: true }, { kind: 'toggleThemeOnLanding' }, 'the landing toggle outranks reload even when a theme was already chosen on 404'],
      [cov({ toggledOnLanding: true }), { themeChosen: true }, { kind: 'reloadForTheme' }, 'a chosen theme must survive a reload'],
      [cov({ toggledOnLanding: true }), { themeChosen: false }, { kind: 'selectTile', key: 'linked-lists' }, 'no chosen theme skips reload and moves off the default Crumbs tile first'],
      [themed({ testedCrumbsReselect: false }), { selectedTileKey: 'crumbs' }, { kind: 'selectTile', key: 'linked-lists' }, 'before reselecting Crumbs, move selection away from Crumbs to Linked Lists'],
      [themed({ testedCrumbsReselect: false }), { selectedTileKey: 'linked-lists' }, pick('crumbs'), 'once off Crumbs, pickDestination explicitly clicks the Crumbs radio tile'],
      [themed({ testedCrumbsReselect: true }), { selectedTileKey: 'crumbs' }, pick('crumbs'), 'once Crumbs was reselected, pickDestination opens Crumbs without looping back to selectTile'],
      [themed(), { themeChosen: true }, pick('crumbs'), 'the reload was already checked'],
      [themed({ visitedDestinations: ['crumbs'] }), {}, pick('linked-lists'), 'destinations are picked in order'],
      [themed({ visitedDestinations: ['linked-lists', 'heaps'] }), {}, pick('crumbs'), 'the first unvisited destination wins, whatever order the rest were visited'],
      [themed({ visitedDestinations: ALL_KEYS.slice(0, 8) }), {}, pick('debugger'), 'the debugger is the last destination'],
      [themed({ visitedDestinations: ['crumbs', 'linked-lists'] }), {}, pick('binary-search-trees'), 'desktop runs never switch viewport'],
      [themed({ visitedDestinations: ['crumbs', 'linked-lists'] }), { isPhoneRun: false, viewport: phone }, pick('binary-search-trees'), 'a phone-sized viewport is not a phone run'],
      [themed({ visitedDestinations: ['crumbs'] }), phoneRun(), pick('linked-lists'), 'a phone run waits for two destinations before rotating'],
      [themed({ visitedDestinations: ['crumbs', 'linked-lists'] }), phoneRun(), landscape, 'a phone run rotates to landscape after two destinations'],
      [cov({ toggledOnLanding: true, visitedDestinations: ['crumbs', 'linked-lists'] }), phoneRun({ themeChosen: true }), { kind: 'reloadForTheme' }, 'the reload check outranks rotating'],
      [themed({ visitedDestinations: ['crumbs', 'linked-lists'], testedLandscape: true, visitedNotFound: [NOT_FOUND_PATHS[0]] }), phoneRun({ viewport: { width: 844, height: 390 } }), pick('binary-search-trees'), 'landscape waits for two 404 visits before returning to portrait'],
      [themed({ visitedDestinations: ['crumbs', 'linked-lists'], testedLandscape: true, visitedNotFound: NOT_FOUND_PATHS.slice(0, 2) }), phoneRun({ viewport: { width: 844, height: 390 } }), portrait, 'after two 404 visits in landscape the run returns to portrait'],
      [themed({ visitedDestinations: ['crumbs', 'linked-lists'], testedLandscape: true, testedPortraitReturn: true, visitedNotFound: NOT_FOUND_PATHS.slice(0, 2) }), phoneRun(), pick('binary-search-trees'), 'once both rotations are done, picking resumes'],
      [allPicked(), {}, { kind: 'heroCta', which: 'structures' }, 'hero CTAs follow the destinations'],
      [allPicked({ testedHeroCtas: ['structures'] }), {}, { kind: 'heroCta', which: 'debugger' }, 'the debugger CTA is second'],
      [allPicked({ testedHeroCtas: ['crumbs'] }), {}, { kind: 'heroCta', which: 'structures' }, 'CTAs run in structures, debugger, crumbs order'],
      [allPicked({ testedHeroCtas: ['structures', 'debugger'] }), {}, { kind: 'heroCta', which: 'crumbs' }, 'the crumbs CTA is last'],
      [allLost({ testedUnknownVisualiser: false }), {}, { kind: 'visitUnknownVisualiser' }, 'the unknown visualiser redirect follows the 404 paths'],
      [allLost({ testedUnknownVisualiser: true }), {}, null, 'every desktop goal is covered'],
      [allLost({ testedUnknownVisualiser: true, testedLandscape: false }), phoneRun(), landscape, 'a phone run still switches to landscape before finishing'],
      [allLost({ testedUnknownVisualiser: true, testedLandscape: true, testedPortraitReturn: false }), phoneRun(), portrait, 'a phone run still returns to portrait before finishing'],
      [allLost({ testedUnknownVisualiser: true, testedLandscape: true, testedPortraitReturn: true }), phoneRun(), null, 'every phone goal is covered'],
    ];
    for (const [coverage, extra, expected, why] of rows) it(why, check(coverage, ctx(landing, extra), expected, why));

    for (const [i, path] of NOT_FOUND_PATHS.entries()) {
      const expected = { kind: 'visitNotFound', path, fullLoad: i % 2 === 1 };
      it(
        `404 path ${i} is visited next with fullLoad ${i % 2 === 1}`,
        check(allCtas({ visitedNotFound: NOT_FOUND_PATHS.slice(0, i) }), ctx(landing), expected, 'odd-indexed 404 paths load the page fresh; even ones navigate in-app'),
      );
    }
    it(
      'skips 404 paths already visited out of order',
      check(allCtas({ visitedNotFound: [NOT_FOUND_PATHS[1], NOT_FOUND_PATHS[0], NOT_FOUND_PATHS[3]] }), ctx(landing), { kind: 'visitNotFound', path: NOT_FOUND_PATHS[2], fullLoad: false }, 'the first unvisited 404 path wins'),
    );
  });
});
