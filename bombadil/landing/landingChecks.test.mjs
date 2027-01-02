import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  LANDING_COLOURS,
  LANDING_DESTINATIONS,
  LANDING_VIEWPORTS,
  MIN_TAP_HEIGHT_PX,
  MIN_TOGGLE_SIZE_PX,
  MOBILE_HEADER_BREAKPOINT_PX,
  NOT_FOUND_PATHS,
  UNKNOWN_VISUALISER_REDIRECT_PATH,
  destinationLoadedDifference,
  isClippedHorizontally,
  landingStructureDifference,
  landingThemeDifference,
  notFoundStructureDifference,
  parseLandingRoute,
  rectsOverlap,
} from './landingChecks.ts';

const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value));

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

// ---------- Fixtures ----------

const box = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height, width, height });
const control = (label, href, b, overrides) => ({ label, href, box: b, disabled: false, visible: true, ...overrides });
const route = (kind, extra) => ({ kind, ...extra });

// Every landing control fits inside a 390px phone so one layout serves all viewports.
const brand = control('structs.sh', '/', box(8, 8, 92, 40));
const themeToggle = control('Switch to dark theme', null, box(344, 8, 40, 40));
const navLinks = [
  control('Crumbs', '/crumbs', box(104, 8, 56, 40)),
  control('Debugger', '/debugger', box(164, 8, 66, 40)),
  control('GitHub', 'https://github.com/devsoc-unsw/structs.sh', box(234, 8, 56, 40)),
  control('Visualiser', '#structures', box(294, 8, 46, 40)),
];
const phoneNavLinks = navLinks.filter((link) => link.label !== 'Visualiser');
const heroActions = [
  control('Pick a structure', '#structures', box(10, 200, 200, 44)),
  control('Open the debugger', '/debugger', box(10, 250, 200, 44)),
  control('Play today’s crumb', '/crumbs', box(10, 300, 200, 44)),
];
const tileBox = (i) => box(10 + (i % 3) * 120, 600 + Math.floor(i / 3) * 60, 110, 50);
const tilesFor = (checkedKey) =>
  LANDING_DESTINATIONS.map((d, i) => ({ name: d.name, checked: d.key === checkedKey, box: tileBox(i) }));
const destination = (key) => LANDING_DESTINATIONS.find((d) => d.key === key);
const sponsor = (overrides) => ({ alt: 'DevSoc', complete: true, naturalWidth: 200, box: box(10, 1000, 200, 80), ...overrides });

const landing = (checkedKey = 'crumbs', overrides = {}) => {
  const dest = destination(checkedKey);
  return {
    title: 'structs.sh',
    h1Text: 'structs.sh',
    viewportWidth: 1280,
    brand,
    themeToggle,
    navLinks,
    heroActions,
    heroArtBox: box(10, 360, 300, 200),
    heroArtLabel: "DevSoc's <dev/> logo",
    tiles: tilesFor(checkedKey),
    detailHeading: dest.heading,
    detailDescription: `About ${dest.name}.`,
    detailAction: control(dest.action, dest.path, box(10, 800, 200, 44)),
    detailActive: true,
    aboutHeadingCount: 2,
    featureCount: 3,
    sponsorImages: [sponsor()],
    footerText: '© 2026 DevSoc UNSW',
    footerLinkCount: 2,
    ...overrides,
  };
};
const replaceAt = (list, index, patch) => list.map((item, i) => (i === index ? { ...item, ...patch } : item));

// ---------- Constants ----------

describe('landing constants', () => {
  it('LANDING_DESTINATIONS lists the nine destinations in picker order', () => {
    const open = (key, name, path) => ({ key, name, heading: name, path, action: `Open ${name}` });
    const expected = [
      { key: 'crumbs', name: 'Crumbs', heading: 'Structs CRUMBS', path: '/crumbs', action: 'Play today’s crumb' },
      open('linked-lists', 'Linked Lists', '/visualiser/linked-lists'),
      open('binary-search-trees', 'Binary Search Trees', '/visualiser/binary-search-trees'),
      open('avl-trees', 'AVL Trees', '/visualiser/avl-trees'),
      open('sorting-algorithms', 'Sorting Algorithms', '/visualiser/sorting-algorithms'),
      open('hash-tables', 'Hash Tables', '/visualiser/hash-tables'),
      open('heaps', 'Heaps', '/visualiser/heaps'),
      open('graphs', 'Graphs', '/visualiser/graphs'),
      open('debugger', 'Debugger', '/debugger'),
    ];
    assert.deepEqual([...LANDING_DESTINATIONS], expected, `LANDING_DESTINATIONS should be ${show(expected)}; got ${show(LANDING_DESTINATIONS)}`);
    assert.ok(LANDING_DESTINATIONS[0].action.includes('\u2019'), `crumbs action should use U+2019 in "today’s"; got ${show(LANDING_DESTINATIONS[0].action)}`);
  });

  it('NOT_FOUND_PATHS holds five distinct unknown paths including a long unbroken segment', () => {
    const required = ['/does-not-exist', '/not/a/real/route', '/visualiser', '/crumbs/extra'];
    assert.equal(NOT_FOUND_PATHS.length, 5, `NOT_FOUND_PATHS should have 5 entries; got ${show(NOT_FOUND_PATHS)}`);
    assert.equal(new Set(NOT_FOUND_PATHS).size, 5, `NOT_FOUND_PATHS entries should be distinct; got ${show(NOT_FOUND_PATHS)}`);
    for (const path of required) {
      assert.ok(NOT_FOUND_PATHS.includes(path), `NOT_FOUND_PATHS should include ${show(path)}; got ${show(NOT_FOUND_PATHS)}`);
    }
    const unbrokenLong = NOT_FOUND_PATHS.find((p) => /^\/[A-Za-z0-9]{60,}$/.test(p));
    assert.ok(
      unbrokenLong !== undefined,
      `NOT_FOUND_PATHS should include a genuinely unbroken >=60-char single segment matching /^\\/[A-Za-z0-9]{60,}$/ (no hyphens, spaces, underscores, or inner slashes); got ${show(NOT_FOUND_PATHS)}`,
    );
    for (const path of NOT_FOUND_PATHS) {
      const parsed = parseLandingRoute(path);
      assert.deepEqual(parsed, { kind: 'notFound', pathname: path }, `NOT_FOUND_PATHS entry ${show(path)} should parse as notFound; got ${show(parsed)}`);
    }
  });

  it('UNKNOWN_VISUALISER_REDIRECT_PATH is an unknown visualiser slug', () => {
    assert.equal(
      UNKNOWN_VISUALISER_REDIRECT_PATH,
      '/visualiser/unknown-structure',
      `UNKNOWN_VISUALISER_REDIRECT_PATH should be "/visualiser/unknown-structure"; got ${show(UNKNOWN_VISUALISER_REDIRECT_PATH)}`,
    );
    const parsed = parseLandingRoute(UNKNOWN_VISUALISER_REDIRECT_PATH);
    const expected = { kind: 'visualiserUnknown', slug: 'unknown-structure' };
    assert.deepEqual(parsed, expected, `parseLandingRoute(${show(UNKNOWN_VISUALISER_REDIRECT_PATH)}) should be ${show(expected)}; got ${show(parsed)}`);
  });

  it('viewports, colours and size thresholds match the landing design', () => {
    const viewports = { desktop: { width: 1280, height: 800 }, phone: { width: 390, height: 844 }, landscape: { width: 844, height: 390 } };
    assert.deepEqual(LANDING_VIEWPORTS, viewports, `LANDING_VIEWPORTS should be ${show(viewports)}; got ${show(LANDING_VIEWPORTS)}`);
    const colours = {
      light: { landingBg: 'rgb(237, 241, 250)', notFoundBg: 'rgb(227, 233, 247)', text: 'rgb(31, 29, 92)' },
      dark: { landingBg: 'rgb(16, 14, 43)', notFoundBg: 'rgb(16, 14, 43)', text: 'rgb(238, 240, 255)' },
    };
    assert.deepEqual(LANDING_COLOURS, colours, `LANDING_COLOURS should be ${show(colours)}; got ${show(LANDING_COLOURS)}`);
    const sizes = { MIN_TAP_HEIGHT_PX, MIN_TOGGLE_SIZE_PX, MOBILE_HEADER_BREAKPOINT_PX };
    const expectedSizes = { MIN_TAP_HEIGHT_PX: 40, MIN_TOGGLE_SIZE_PX: 36, MOBILE_HEADER_BREAKPOINT_PX: 700 };
    assert.deepEqual(sizes, expectedSizes, `size thresholds should be ${show(expectedSizes)}; got ${show(sizes)}`);
  });
});

// ---------- parseLandingRoute ----------

describe('parseLandingRoute', () => {
  const vis = (topic) => ({ kind: 'visualiser', topic });
  const notFound = (pathname) => ({ kind: 'notFound', pathname });
  const rows = [
    ['/', { kind: 'landing' }, 'the root is the landing page'],
    ['/crumbs', { kind: 'crumbs' }, 'crumbs has its own route'],
    ['/crumbs/', { kind: 'crumbs' }, 'a trailing slash on crumbs is the same route'],
    ['/debugger', { kind: 'debugger' }, 'the debugger has its own route'],
    ['/debugger/', { kind: 'debugger' }, 'a trailing slash on the debugger is the same route'],
    ...LANDING_DESTINATIONS.filter((d) => d.path.startsWith('/visualiser/')).map((d) => [d.path, vis(d.key), `${d.key} is a known topic`]),
    ['/visualiser/heaps/', vis('heaps'), 'a trailing slash after the topic is ignored'],
    ['/visualiser/graphs/abc123', vis('graphs'), 'a shared data segment keeps the topic'],
    ['/visualiser/Linked-Lists', vis('linked-lists'), 'topic slugs match case-insensitively and normalise to lowercase'],
    ['/visualiser/AVL-TREES/5,3,8', vis('avl-trees'), 'uppercase topic with data normalises to lowercase'],
    ['/visualiser/unknown-structure', { kind: 'visualiserUnknown', slug: 'unknown-structure' }, 'unknown topics redirect'],
    ['/visualiser/Mystery/data', { kind: 'visualiserUnknown', slug: 'Mystery' }, 'unknown topics keep the raw slug'],
    ['/visualiser', notFound('/visualiser'), 'the visualiser index has no page'],
    ['/visualiser/', notFound('/visualiser/'), 'an empty topic is not a topic'],
    ['/does-not-exist', notFound('/does-not-exist'), 'unknown top-level path'],
    ['/crumbs/extra', notFound('/crumbs/extra'), 'crumbs has no sub-routes'],
    ['/debugger/extra', notFound('/debugger/extra'), 'the debugger has no sub-routes'],
    ['/not/a/real/route', notFound('/not/a/real/route'), 'deep unknown paths are not found'],
  ];
  for (const [pathname, expected, why] of rows) {
    it(`${show(pathname)} -> ${expected.kind}: ${why}`, () => {
      const actual = parseLandingRoute(pathname);
      assert.deepEqual(actual, expected, `parseLandingRoute(${show(pathname)}) should be ${show(expected)} because ${why}; got ${show(actual)}`);
    });
  }
});

// ---------- rectsOverlap / isClippedHorizontally ----------

describe('rectsOverlap', () => {
  const a = box(0, 0, 100, 50);
  const rows = [
    [a, box(50, 25, 100, 50), undefined, true, 'boxes sharing a 50x25 area overlap'],
    [a, box(100, 0, 100, 50), undefined, false, 'boxes touching edge-to-edge do not overlap'],
    [a, box(99, 0, 100, 50), undefined, false, 'a 1px overlap is within the default tolerance'],
    [a, box(98.5, 0, 100, 50), undefined, true, 'a 1.5px overlap exceeds the default tolerance'],
    [a, box(0, 49, 100, 50), undefined, false, 'a 1px vertical overlap is within tolerance'],
    [a, box(50, 60, 100, 50), undefined, false, 'horizontal overlap without vertical overlap is not overlap'],
    [a, box(200, 10, 100, 20), undefined, false, 'vertical overlap without horizontal overlap is not overlap'],
    [a, box(10, 10, 0, 20), undefined, false, 'a zero-width box never overlaps'],
    [box(10, 10, 20, 0), a, undefined, false, 'a zero-height box never overlaps'],
    [a, box(10, 10, 20, -5), undefined, false, 'a negative-height box never overlaps'],
    [a, box(95, 0, 100, 50), 5, false, 'a 5px overlap is within a 5px tolerance'],
    [a, box(99.5, 0, 100, 50), 0, true, 'a 0.5px overlap exceeds a zero tolerance'],
    [a, box(10, 10, 20, 20), undefined, true, 'a box fully inside another overlaps'],
  ];
  for (const [first, second, tolerance, expected, why] of rows) {
    it(`${why}`, () => {
      const args = tolerance === undefined ? [first, second] : [first, second, tolerance];
      for (const ordered of [args, [second, first, ...args.slice(2)]]) {
        const actual = rectsOverlap(...ordered);
        assert.equal(actual, expected, `rectsOverlap(${ordered.map(show).join(', ')}) should be ${expected} because ${why}; got ${show(actual)}`);
      }
    });
  }
});

describe('isClippedHorizontally', () => {
  const rows = [
    [box(0, 0, 390, 40), 390, undefined, false, 'a box exactly filling the viewport is not clipped'],
    [null, 390, undefined, true, 'a missing box counts as clipped'],
    [box(10, 0, 0, 40), 390, undefined, true, 'a zero-width box counts as clipped'],
    [box(10, 0, 40, 0), 390, undefined, true, 'a zero-height box counts as clipped'],
    [box(-1, 0, 40, 40), 390, undefined, false, '1px off the left edge is within tolerance'],
    [box(-1.5, 0, 40, 40), 390, undefined, true, '1.5px off the left edge is clipped'],
    [box(351, 0, 40, 40), 390, undefined, false, '1px past the right edge is within tolerance'],
    [box(351.5, 0, 40, 40), 390, undefined, true, '1.5px past the right edge is clipped'],
    [box(350.5, 0, 40, 40), 390, 0, true, '0.5px past the right edge is clipped with zero tolerance'],
    [box(-4, 0, 40, 40), 390, 5, false, '4px off the left is within a 5px tolerance'],
  ];
  for (const [b, width, tolerance, expected, why] of rows) {
    it(why, () => {
      const args = tolerance === undefined ? [b, width] : [b, width, tolerance];
      const actual = isClippedHorizontally(...args);
      assert.equal(actual, expected, `isClippedHorizontally(${args.map(show).join(', ')}) should be ${expected} because ${why}; got ${show(actual)}`);
    });
  }
});

// ---------- landingThemeDifference ----------

describe('landingThemeDifference', () => {
  const looks = (pageTheme, kind = 'landing') => ({
    pageTheme,
    togglePressed: pageTheme === 'dark' ? 'true' : 'false',
    toggleIcon: pageTheme === 'dark' ? 'moon' : 'sun',
    savedTheme: null,
    isSwitching: false,
    pageBg: LANDING_COLOURS[pageTheme][kind === 'notFound' ? 'notFoundBg' : 'landingBg'],
    pageColor: LANDING_COLOURS[pageTheme].text,
  });
  const unknown = { status: 'unknown' };
  const known = (theme, chosen = false) => ({ status: 'known', theme, chosen });
  const home = route('landing');
  const lost = route('notFound', { pathname: '/does-not-exist' });
  const vis = route('visualiser', { topic: 'heaps' });
  const crumbs = route('crumbs');
  const dbg = route('debugger');
  const light = looks('light');
  const dark = looks('dark');

  const rows = [
    [home, light, unknown, true, 'light landing with matching toggle and colours'],
    [home, dark, unknown, true, 'dark landing with matching toggle and colours'],
    [home, light, known('light'), true, 'unchosen light theme need not be saved'],
    [home, { ...light, savedTheme: 'light' }, known('light'), true, 'an unchosen theme may still be saved'],
    [home, { ...dark, savedTheme: 'dark' }, known('dark', true), true, 'a chosen dark theme is saved'],
    [home, { ...light, pageTheme: null }, unknown, false, 'the landing page must declare a theme'],
    [home, { ...light, pageTheme: 'auto' }, unknown, false, 'only light or dark are valid themes'],
    [home, dark, known('light'), false, 'the page theme changed without a toggle'],
    [home, { ...light, savedTheme: 'light' }, known('dark', true), false, 'reload lost the chosen dark theme'],
    [home, { ...light, togglePressed: 'true' }, unknown, false, 'a pressed toggle means dark, but the page is light'],
    [home, { ...dark, togglePressed: 'false' }, unknown, false, 'an unpressed toggle means light, but the page is dark'],
    [home, { ...dark, togglePressed: null }, unknown, false, 'the toggle must expose aria-pressed'],
    [home, { ...light, toggleIcon: 'moon' }, unknown, false, 'the moon icon is for dark'],
    [home, { ...dark, toggleIcon: 'sun' }, unknown, false, 'the sun icon is for light'],
    [home, { ...light, toggleIcon: 'unknown' }, unknown, false, 'an unrecognised icon cannot match the theme'],
    [home, { ...light, toggleIcon: 'absent' }, unknown, false, 'the toggle icon is missing'],
    [home, dark, known('dark', true), false, 'a chosen theme must be saved'],
    [home, { ...light, savedTheme: 'dark' }, known('light'), false, 'a saved theme must match the expected one'],
    [home, { ...light, isSwitching: true }, unknown, false, 'a theme switch must settle'],
    [home, { ...light, pageBg: LANDING_COLOURS.light.notFoundBg }, unknown, false, 'landing must use the landing background'],
    [home, { ...light, pageBg: LANDING_COLOURS.dark.landingBg }, unknown, false, 'light landing must not paint the dark background'],
    [home, { ...dark, pageColor: LANDING_COLOURS.light.text }, unknown, false, 'dark landing must use dark-theme text'],
    [lost, looks('light', 'notFound'), unknown, true, 'light 404 uses the 404 background'],
    [lost, looks('dark', 'notFound'), known('dark'), true, 'dark 404 uses the 404 background'],
    [lost, light, unknown, false, 'light 404 must not use the landing background'],
    [lost, { ...looks('light', 'notFound'), pageColor: 'rgb(0, 0, 0)' }, unknown, false, '404 text must match the theme'],
    [lost, { ...looks('light', 'notFound'), toggleIcon: 'moon' }, unknown, false, '404 toggle icon must match the theme'],
    [lost, looks('light', 'notFound'), known('dark', true), false, 'the 404 page lost the chosen dark theme'],
    [vis, { ...dark, savedTheme: 'dark', pageBg: 'rgb(1, 2, 3)' }, known('dark', true), true, 'visualisers keep the chosen theme; colours are not checked'],
    [vis, { ...light, pageTheme: null, toggleIcon: 'absent' }, unknown, true, 'a visualiser still loading has no theme yet'],
    [vis, dark, known('light'), true, 'an unchosen theme does not bind other routes'],
    [vis, { ...dark, isSwitching: true }, unknown, false, 'a visualiser theme switch must settle'],
    [vis, { ...light, savedTheme: 'dark' }, known('dark', true), false, 'the visualiser page dropped the chosen theme'],
    [vis, { ...dark, savedTheme: null }, known('dark', true), false, 'the chosen theme must stay saved on visualisers'],
    [vis, { ...light, pageTheme: 'sepia' }, unknown, false, 'visualisers may only use light or dark'],
    [crumbs, { ...light, savedTheme: 'light' }, known('light', true), true, 'crumbs keeps a chosen light theme'],
    [crumbs, { ...dark, savedTheme: 'light' }, known('light', true), false, 'crumbs dropped the chosen light theme'],
    [crumbs, { ...light, savedTheme: null }, known('light', true), false, 'crumbs must keep the chosen theme saved'],
    [crumbs, { ...light, isSwitching: true }, unknown, false, 'a crumbs theme switch must settle'],
    [dbg, { ...light, pageTheme: null, savedTheme: 'dark' }, known('dark', true), true, 'the debugger only needs the saved choice kept'],
    [dbg, { ...dark, savedTheme: 'light' }, known('dark', true), false, 'the debugger overwrote the chosen theme'],
    [dbg, { ...light, pageTheme: 'sepia' }, unknown, true, 'the debugger page theme is not checked'],
    [route('visualiserUnknown', { slug: 'x' }), { ...light, pageTheme: 'sepia', isSwitching: true }, known('dark', true), true, 'redirecting pages are not checked'],
  ];
  for (const [r, theme, expected, pass, why] of rows) {
    it(`${r.kind}: ${why}`, () => {
      expectDifference('landingThemeDifference', landingThemeDifference(r, theme, expected), pass, [r, theme, expected], why);
    });
  }
});

// ---------- landingStructureDifference ----------

describe('landingStructureDifference', () => {
  const check = (snap, pass, why) => () =>
    expectDifference('landingStructureDifference', landingStructureDifference(snap), pass, [snap], why);

  for (const dest of LANDING_DESTINATIONS) {
    it(`passes with ${dest.key} selected and its detail card shown`, check(landing(dest.key), true, `${dest.key} tile and card agree`));
  }
  const accepted = [
    [landing('crumbs', { viewportWidth: 390, navLinks: phoneNavLinks }), 'phones hide the Visualiser nav link'],
    [landing('crumbs', { viewportWidth: MOBILE_HEADER_BREAKPOINT_PX, navLinks: phoneNavLinks }), 'at exactly the breakpoint the Visualiser link may be hidden'],
    [landing('crumbs', { viewportWidth: 390, navLinks: replaceAt(navLinks, 3, { visible: false, box: box(500, 8, 46, 40) }) }), 'an invisible off-screen nav link is ignored'],
    [landing('crumbs', { tiles: tilesFor('crumbs').map((t, i) => ({ ...t, box: box(10 + (i % 3) * 110, t.box.top, 110, 50) })) }), 'touching tiles do not overlap'],
    [landing('crumbs', { sponsorImages: [sponsor(), sponsor({ alt: 'Other', box: box(220, 1000, 150, 80) })] }), 'several loaded sponsors'],
    [landing('crumbs', { aboutHeadingCount: 4, featureCount: 6, footerLinkCount: 1 }), 'extra about content is fine'],
  ];
  for (const [snap, why] of accepted) it(`passes: ${why}`, check(snap, true, why));

  const clipped = box(370, 8, 40, 40);
  const nav = (i, patch) => ({ navLinks: replaceAt(navLinks, i, patch) });
  const hero = (i, patch) => ({ heroActions: replaceAt(heroActions, i, patch) });
  const detail = (patch) => ({ detailAction: { ...landing().detailAction, ...patch } });
  const rejected = [
    [{ title: 'Structs' }, 'the document title must be structs.sh'],
    [{ h1Text: 'Welcome' }, 'the h1 must read structs.sh'],
    [{ brand: null }, 'the brand link is missing'],
    [{ brand: { ...brand, href: '/home' } }, 'the brand must link to /'],
    [{ brand: { ...brand, visible: false } }, 'the brand must be visible'],
    [{ brand: { ...brand, box: box(-20, 8, 92, 40) } }, 'the brand is clipped off the left edge'],
    [{ themeToggle: null }, 'the theme toggle is missing'],
    [{ themeToggle: { ...themeToggle, visible: false } }, 'the theme toggle must be visible'],
    [{ themeToggle: { ...themeToggle, disabled: true } }, 'the theme toggle must be enabled'],
    [{ viewportWidth: 390, navLinks: phoneNavLinks, themeToggle: { ...themeToggle, box: clipped } }, 'the toggle is clipped past a 390px viewport'],
    [{ themeToggle: { ...themeToggle, box: box(344, 8, 35, 40) } }, `the toggle is narrower than ${MIN_TOGGLE_SIZE_PX}px`],
    [{ themeToggle: { ...themeToggle, box: box(344, 8, 40, 35) } }, `the toggle is shorter than ${MIN_TOGGLE_SIZE_PX}px`],
    [{ themeToggle: { ...themeToggle, box: box(60, 8, 40, 40) } }, 'the toggle overlaps the brand'],
    [{ navLinks: navLinks.filter((l) => l.label !== 'Crumbs') }, 'the Crumbs nav link is missing'],
    [nav(0, { href: '/crumb' }), 'the Crumbs nav link must go to /crumbs'],
    [{ navLinks: navLinks.filter((l) => l.label !== 'Debugger') }, 'the Debugger nav link is missing'],
    [nav(1, { href: '/visualiser' }), 'the Debugger nav link must go to /debugger'],
    [{ navLinks: navLinks.filter((l) => l.label !== 'GitHub') }, 'the GitHub nav link is missing'],
    [nav(2, { href: 'https://gitlab.com/devsoc-unsw/structs.sh' }), 'GitHub must link to github.com'],
    [{ navLinks: phoneNavLinks }, 'desktop headers must show the Visualiser link'],
    [{ viewportWidth: MOBILE_HEADER_BREAKPOINT_PX + 1, navLinks: phoneNavLinks }, 'just above the breakpoint the Visualiser link is required'],
    [nav(3, { href: '/visualiser' }), 'the Visualiser nav link must jump to #structures'],
    [{ viewportWidth: 390, navLinks: replaceAt(phoneNavLinks, 2, { box: box(395, 8, 56, 40) }) }, 'a visible nav link is clipped'],
    [nav(1, { box: box(150, 8, 66, 40) }), 'two nav links overlap'],
    [nav(0, { box: box(80, 8, 56, 40) }), 'a nav link overlaps the brand'],
    [nav(3, { box: box(294, 8, 70, 40) }), 'a nav link overlaps the theme toggle'],
    [{ heroActions: heroActions.slice(1) }, 'the Pick a structure CTA is missing'],
    [hero(0, { href: '/visualiser' }), 'Pick a structure must jump to #structures'],
    [hero(1, { href: '/crumbs' }), 'Open the debugger must go to /debugger'],
    [hero(2, { label: "Play today's crumb" }), 'the crumbs CTA label must use U+2019, not an ASCII apostrophe'],
    [hero(2, { visible: false }), 'every hero CTA must be visible'],
    [hero(1, { disabled: true }), 'every hero CTA must be enabled'],
    [{ viewportWidth: 390, navLinks: phoneNavLinks, ...hero(0, { box: box(300, 200, 200, 44) }) }, 'a hero CTA is clipped on a phone'],
    [hero(2, { box: box(10, 300, 200, MIN_TAP_HEIGHT_PX - 1) }), `a hero CTA is shorter than ${MIN_TAP_HEIGHT_PX}px`],
    [{ heroArtLabel: 'Decorative art' }, 'the hero art must be labelled as the DevSoc logo'],
    [{ heroArtBox: null }, 'the hero art is missing'],
    [{ viewportWidth: 390, navLinks: phoneNavLinks, heroArtBox: box(100, 360, 300, 200) }, 'the hero art is clipped on a phone'],
    [{ tiles: tilesFor('crumbs').slice(0, 8) }, 'all nine tiles must render'],
    [{ tiles: [tilesFor('crumbs')[1], tilesFor('crumbs')[0], ...tilesFor('crumbs').slice(2)] }, 'tiles must follow LANDING_DESTINATIONS order'],
    [{ tiles: tilesFor('none') }, 'exactly one tile must be checked, not zero'],
    [{ tiles: replaceAt(tilesFor('crumbs'), 4, { checked: true }) }, 'exactly one tile must be checked, not two'],
    [{ viewportWidth: 390, navLinks: phoneNavLinks, tiles: replaceAt(tilesFor('crumbs'), 2, { box: box(290, 600, 110, 50) }) }, 'a tile is clipped on a phone'],
    [{ tiles: replaceAt(tilesFor('crumbs'), 1, { box: box(60, 600, 110, 50) }) }, 'two tiles overlap'],
    [{ detailActive: false }, 'the detail card must be active'],
    [{ tiles: tilesFor('avl-trees') }, 'the detail card shows Crumbs while AVL Trees is selected'],
    [{ detailHeading: 'Binary Search Trees' }, 'the detail heading must match the selected tile'],
    [{ detailDescription: '   ' }, 'the detail description must not be blank'],
    [{ detailAction: null }, 'the detail action is missing'],
    [detail({ visible: false }), 'the detail action must be visible'],
    [detail({ disabled: true }), 'the detail action must be enabled'],
    [detail({ label: 'Open Crumbs' }), 'the detail action label must match the destination'],
    [detail({ href: '/crumbs/today' }), 'the detail action must link to the destination path'],
    [{ viewportWidth: 390, navLinks: phoneNavLinks, ...detail({ box: box(250, 800, 200, 44) }) }, 'the detail action is clipped on a phone'],
    [detail({ box: box(10, 800, 200, 30) }), `the detail action is shorter than ${MIN_TAP_HEIGHT_PX}px`],
    [{ aboutHeadingCount: 1 }, 'the about section needs at least two headings'],
    [{ featureCount: 2 }, 'the about section needs at least three features'],
    [{ sponsorImages: [] }, 'at least one sponsor must render'],
    [{ sponsorImages: [sponsor(), sponsor({ complete: false })] }, 'a sponsor image never finished loading'],
    [{ sponsorImages: [sponsor({ naturalWidth: 0 })] }, 'a sponsor image is broken (naturalWidth 0)'],
    [{ viewportWidth: 390, navLinks: phoneNavLinks, sponsorImages: [sponsor({ box: box(250, 1000, 200, 80) })] }, 'a sponsor image is clipped on a phone'],
    [{ footerText: '© 2026 structs.sh' }, 'the footer must credit DevSoc UNSW'],
    [{ footerLinkCount: 0 }, 'the footer needs at least one link'],
  ];
  for (const [patch, why] of rejected) it(`fails: ${why}`, check(landing('crumbs', patch), false, why));
});

// ---------- notFoundStructureDifference ----------

describe('notFoundStructureDifference', () => {
  const longPath = `/${'a'.repeat(80)}`;
  const notFound = (overrides = {}) => ({
    title: 'Page not found | structs.sh',
    h1Text: '404',
    displayedPath: '/does-not-exist',
    viewportWidth: 390,
    brand,
    themeToggle,
    homeAction: control('Go to the home page', '/', box(10, 400, 180, 44)),
    structuresAction: control('Pick a structure', '/#structures', box(200, 400, 180, 44)),
    arrayBars: ['34', '58', '22', '76', '?'],
    arrayBox: box(10, 200, 300, 120),
    ...overrides,
  });
  const check = (snap, path, pass, why) => () =>
    expectDifference('notFoundStructureDifference', notFoundStructureDifference(snap, path), pass, [snap, path], why);
  const action = (key, patch) => ({ [key]: { ...notFound()[key], ...patch } });

  it('passes: a complete 404 page on a phone', check(notFound(), '/does-not-exist', true, 'every control is present and fits'));
  it('passes: a long unbroken path is shown verbatim', check(notFound({ displayedPath: longPath }), longPath, true, 'long paths wrap'));
  it('passes: on desktop', check(notFound({ viewportWidth: 1280 }), '/does-not-exist', true, 'wider viewports fit too'));

  const rejected = [
    [{ title: 'structs.sh' }, 'the title must say the page was not found'],
    [{ h1Text: 'Not found' }, 'the h1 must read 404'],
    [{ displayedPath: '/does-not-exist/' }, 'the displayed path must equal the requested path'],
    [{ displayedPath: '' }, 'the displayed path must not be empty'],
    [{ brand: null }, 'the brand link is missing'],
    [{ brand: { ...brand, href: '/404' } }, 'the brand must link to /'],
    [{ brand: { ...brand, visible: false } }, 'the brand must be visible'],
    [{ brand: { ...brand, box: box(-30, 8, 92, 40) } }, 'the brand is clipped'],
    [{ themeToggle: null }, 'the theme toggle is missing'],
    [{ themeToggle: { ...themeToggle, visible: false } }, 'the toggle must be visible'],
    [{ themeToggle: { ...themeToggle, disabled: true } }, 'the toggle must be enabled'],
    [{ themeToggle: { ...themeToggle, box: box(370, 8, 40, 40) } }, 'the toggle is clipped'],
    [{ themeToggle: { ...themeToggle, box: box(344, 8, 30, 30) } }, `the toggle is smaller than ${MIN_TOGGLE_SIZE_PX}px`],
    [{ themeToggle: { ...themeToggle, box: box(70, 8, 40, 40) } }, 'the toggle overlaps the brand'],
    [{ homeAction: null }, 'the home action is missing'],
    [action('homeAction', { visible: false }), 'the home action must be visible'],
    [action('homeAction', { disabled: true }), 'the home action must be enabled'],
    [action('homeAction', { label: 'Home' }), 'the home action label must be "Go to the home page"'],
    [action('homeAction', { href: '/#structures' }), 'the home action must link to /'],
    [action('homeAction', { box: box(-10, 400, 180, 44) }), 'the home action is clipped'],
    [action('homeAction', { box: box(10, 400, 180, 39) }), `the home action is shorter than ${MIN_TAP_HEIGHT_PX}px`],
    [{ structuresAction: null }, 'the structures action is missing'],
    [action('structuresAction', { visible: false }), 'the structures action must be visible'],
    [action('structuresAction', { disabled: true }), 'the structures action must be enabled'],
    [action('structuresAction', { label: 'Open the visualiser' }), 'the structures label must be "Pick a structure"'],
    [action('structuresAction', { href: '#structures' }), 'from a 404, structures must link to /#structures'],
    [action('structuresAction', { box: box(250, 400, 180, 44) }), 'the structures action is clipped'],
    [action('structuresAction', { box: box(200, 400, 180, 30) }), `the structures action is shorter than ${MIN_TAP_HEIGHT_PX}px`],
    [action('structuresAction', { box: box(100, 420, 180, 44) }), 'the two recovery actions overlap'],
    [{ arrayBars: ['34', '58', '22', '76'] }, 'the array art must show five bars'],
    [{ arrayBars: ['34', '58', '22', '76', '404'] }, 'the last bar must be "?"'],
    [{ arrayBox: box(200, 200, 300, 120) }, 'the array art is clipped'],
    [{ arrayBox: null }, 'the array art is missing'],
  ];
  for (const [patch, why] of rejected) it(`fails: ${why}`, check(notFound(patch), '/does-not-exist', false, why));
  it('fails: a long path that was truncated', check(notFound({ displayedPath: longPath.slice(0, 40) }), longPath, false, 'a long path must not be cut short'));
});

// ---------- destinationLoadedDifference ----------

describe('destinationLoadedDifference', () => {
  const loaded = { h1Text: 'Heaps', hasVisualiserNav: true, hasVisualiserStage: true, hasCrumbsContent: true, hasDebuggerRoot: true, bodyNonEmpty: true };
  const empty = { h1Text: '', hasVisualiserNav: false, hasVisualiserStage: false, hasCrumbsContent: false, hasDebuggerRoot: false, bodyNonEmpty: false };
  const vis = route('visualiser', { topic: 'heaps' });
  const rows = [
    [vis, loaded, true, 'the visualiser rendered its nav and stage'],
    [vis, { ...loaded, h1Text: '404' }, false, 'a visualiser route rendered the 404 page'],
    [vis, { ...loaded, hasVisualiserNav: false }, false, 'the visualiser nav is missing'],
    [vis, { ...loaded, hasVisualiserStage: false }, false, 'the visualiser stage is missing'],
    [route('crumbs'), { ...empty, hasCrumbsContent: true }, true, 'crumbs rendered its content'],
    [route('crumbs'), { ...loaded, h1Text: '404' }, false, 'crumbs rendered the 404 page'],
    [route('crumbs'), { ...loaded, hasCrumbsContent: false }, false, 'crumbs content is missing'],
    [route('debugger'), { ...empty, hasDebuggerRoot: true, bodyNonEmpty: true }, true, 'the debugger mounted with content'],
    [route('debugger'), { ...loaded, h1Text: '404' }, false, 'the debugger rendered the 404 page'],
    [route('debugger'), { ...loaded, hasDebuggerRoot: false }, false, 'the debugger root is missing'],
    [route('debugger'), { ...loaded, bodyNonEmpty: false }, false, 'the debugger body is empty'],
    [route('landing'), empty, true, 'the landing page is not a destination'],
    [route('notFound', { pathname: '/x' }), { ...empty, h1Text: '404' }, true, 'the 404 page is not a destination'],
    [route('visualiserUnknown', { slug: 'x' }), empty, true, 'an unknown visualiser is still redirecting'],
  ];
  for (const [r, snap, pass, why] of rows) {
    it(`${r.kind}: ${why}`, () => {
      expectDifference('destinationLoadedDifference', destinationLoadedDifference(r, snap), pass, [r, snap], why);
    });
  }
});
