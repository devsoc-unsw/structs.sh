import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyLandingAction,
  loadPersisted,
  savePersisted,
} from './landingActionEffects.ts';
import { isControlVisible } from './landingVisibility.ts';
import { LANDING_VIEWPORTS } from './landingChecks.ts';
import {
  INITIAL_COVERAGE,
  INITIAL_PICKER_WATCH,
  INITIAL_RESIZE_WATCH,
  INITIAL_ROUTE_WATCH,
  INITIAL_THEME_WATCH,
  routeWatchDifference,
} from './landingWatch.ts';

const box = (left, top, width, height) => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
  width,
  height,
});

const freshState = (overrides = {}) => ({
  isPhoneRun: false,
  themeWatch: { status: 'known', theme: 'light', chosen: false },
  pickerWatch: INITIAL_PICKER_WATCH,
  routeWatch: INITIAL_ROUTE_WATCH,
  resizeWatch: INITIAL_RESIZE_WATCH,
  coverage: { ...INITIAL_COVERAGE },
  prevRouteKind: 'landing',
  prevPathname: '/',
  prevHash: '',
  prevHeroCrumbsBox: box(400, 320, 180, 52),
  prevDetailActionBox: box(520, 640, 180, 44),
  prevBrandBox: box(24, 16, 120, 36),
  pendingNavSource: null,
  themeEventSeq: 0,
  pickerSeq: 0,
  routeEventSeq: 0,
  resizeEpoch: 0,
  ...overrides,
});

const clickAction = (fingerprint, point = { x: 100, y: 100 }) => ({
  Click: { fingerprint, point },
});

describe('applyLandingAction: runtime-shaped fingerprints and custom arguments', () => {
  it('decodes Bombadil 0.8.1 snake_case accessible_name for Dark mode on landing and 404', () => {
    const onLanding = freshState({ prevRouteKind: 'landing' });
    applyLandingAction(onLanding, clickAction({ role: 'button', accessible_name: 'Dark mode', text_content: '' }));
    assert.deepEqual(
      onLanding.themeWatch,
      { status: 'known', theme: 'dark', chosen: true },
      'snake_case accessible_name "Dark mode" should flip themeWatch to chosen dark',
    );
    assert.equal(onLanding.coverage.toggledOnLanding, true, 'toggling on landing should set toggledOnLanding');
    assert.equal(onLanding.themeEventSeq, 1, 'themeEventSeq should increment on toggle');

    const onNotFound = freshState({ prevRouteKind: 'notFound', themeWatch: { status: 'known', theme: 'dark', chosen: true } });
    applyLandingAction(onNotFound, clickAction({ role: 'button', accessible_name: 'Dark mode' }));
    assert.deepEqual(
      onNotFound.themeWatch,
      { status: 'known', theme: 'light', chosen: true },
      'Dark mode click on 404 should flip themeWatch back to light',
    );
    assert.equal(onNotFound.coverage.toggledOnNotFound, true, 'toggling on 404 should set toggledOnNotFound');
  });

  it('decodes snake_case text_content on radio tile clicks without clearing pickerWatch', () => {
    const state = freshState();
    applyLandingAction(state, clickAction({ role: 'radio', text_content: '  Heaps  ' }));
    assert.deepEqual(
      state.pickerWatch,
      { status: 'expectTile', key: 'heaps', name: 'Heaps' },
      'snake_case text_content on radio tile should set pickerWatch to expect Heaps',
    );
    assert.equal(state.pickerSeq, 1, 'pickerSeq should increment on radio click');
    assert.deepEqual(state.routeWatch, INITIAL_ROUTE_WATCH, 'radio click must not arm routeWatch');
  });

  it('decodes custom action runtime arguments array for visitPath, loadPath, and unknown visualiser redirect', () => {
    const state = freshState({ pickerWatch: { status: 'settled', key: 'heaps', name: 'Heaps' } });
    applyLandingAction(state, { Custom: { name: 'visitPath', arguments: ['/does-not-exist'] } });
    assert.deepEqual(
      state.routeWatch,
      { status: 'expecting', expectedPath: '/does-not-exist', expectedHash: null },
      'visitPath with runtime arguments should expect the target 404 path',
    );
    assert.deepEqual(state.pickerWatch, INITIAL_PICKER_WATCH, 'visitPath should clear settled pickerWatch');
    assert.equal(state.pendingNavSource, 'other', 'visitPath should set pendingNavSource to other');

    applyLandingAction(state, { Custom: { name: 'loadPath', arguments: ['/visualiser/unknown-structure'] } });
    assert.deepEqual(
      state.routeWatch,
      { status: 'expecting', expectedPath: '/', expectedHash: null },
      'unknown visualiser path should expect redirect to /',
    );
    assert.equal(state.coverage.testedUnknownVisualiser, true, 'unknown visualiser visit should mark testedUnknownVisualiser');
  });
});

describe('applyLandingAction: same-label Crumbs hero vs picker detail clicks', () => {
  it('distinguishes hero "Play today’s crumb" from StructurePicker detail CTA by bounding box', () => {
    const heroClick = freshState({ pickerWatch: { status: 'settled', key: 'crumbs', name: 'Crumbs' } });
    applyLandingAction(
      heroClick,
      clickAction({ role: 'link', text_content: 'Play today’s crumb', href: '/crumbs' }, { x: 450, y: 340 }),
    );
    assert.deepEqual(heroClick.coverage.testedHeroCtas, ['crumbs'], 'click inside prevHeroCrumbsBox should credit hero crumbs CTA');
    assert.equal(heroClick.pendingNavSource, 'other', 'hero Crumbs click must not set pendingNavSource to pickerDetail');
    assert.deepEqual(heroClick.routeWatch, { status: 'expecting', expectedPath: '/crumbs', expectedHash: null });
    assert.deepEqual(heroClick.pickerWatch, INITIAL_PICKER_WATCH, 'link navigation should clear pickerWatch');

    const detailClick = freshState({ pickerWatch: { status: 'settled', key: 'crumbs', name: 'Crumbs' } });
    applyLandingAction(
      detailClick,
      clickAction({ role: 'link', text_content: 'Play today’s crumb', href: '/crumbs' }, { x: 560, y: 660 }),
    );
    assert.deepEqual(detailClick.coverage.testedHeroCtas, [], 'click inside prevDetailActionBox must not credit hero crumbs CTA');
    assert.equal(detailClick.pendingNavSource, 'pickerDetail', 'click inside prevDetailActionBox should set pendingNavSource to pickerDetail');
    assert.deepEqual(detailClick.routeWatch, { status: 'expecting', expectedPath: '/crumbs', expectedHash: null });
  });

  it('tracks hero Pick a structure, hero Debugger, picker detail visualiser link, and 404 recoveries', () => {
    const state = freshState();
    applyLandingAction(state, clickAction({ role: 'link', text_content: 'Pick a structure', href: '#structures' }));
    assert.deepEqual(state.coverage.testedHeroCtas, ['structures']);
    assert.deepEqual(state.routeWatch, { status: 'expecting', expectedPath: '/', expectedHash: '#structures' });

    applyLandingAction(state, clickAction({ role: 'link', text_content: 'Open the debugger', href: '/debugger' }));
    assert.deepEqual(state.coverage.testedHeroCtas, ['structures', 'debugger']);
    assert.equal(state.pendingNavSource, 'other');

    applyLandingAction(
      state,
      clickAction({ role: 'link', text_content: 'Open AVL Trees', href: '/visualiser/avl-trees' }, { x: 560, y: 660 }),
    );
    assert.equal(state.pendingNavSource, 'pickerDetail', 'detail CTA click for a visualiser should mark pickerDetail');
    assert.deepEqual(state.routeWatch, { status: 'expecting', expectedPath: '/visualiser/avl-trees', expectedHash: null });

    const notFound = freshState({ prevRouteKind: 'notFound' });
    applyLandingAction(notFound, clickAction({ role: 'link', text_content: 'Go to the home page', href: '/' }));
    applyLandingAction(notFound, clickAction({ role: 'link', text_content: 'Pick a structure', href: '/#structures' }));
    applyLandingAction(notFound, clickAction({ role: 'link', text_content: 'structs.sh', href: '/' }, { x: 40, y: 30 }));
    assert.deepEqual(
      notFound.coverage.testedNotFoundRecoveries,
      ['home', 'structures', 'brand'],
      'all three 404 recovery links should be recorded distinctly',
    );
  });
});

describe('applyLandingAction: reload and resize sequencing', () => {
  it('records reloadedAfterToggle only when theme was chosen and clears pickerWatch', () => {
    const unchosen = freshState({ pickerWatch: { status: 'expectTile', key: 'avl-trees', name: 'AVL Trees' } });
    applyLandingAction(unchosen, 'Reload');
    assert.equal(unchosen.coverage.reloadedAfterToggle, false, 'reload before user toggle must not credit reloadedAfterToggle');
    assert.deepEqual(unchosen.pickerWatch, INITIAL_PICKER_WATCH, 'reload should clear pickerWatch');
    assert.equal(unchosen.themeEventSeq, 1, 'reload should increment themeEventSeq');

    const chosen = freshState({ themeWatch: { status: 'known', theme: 'dark', chosen: true } });
    applyLandingAction(chosen, 'Reload');
    assert.equal(chosen.coverage.reloadedAfterToggle, true, 'reload after chosen theme should credit reloadedAfterToggle');
  });

  it('arms routeWatch with pre-reload pathname/hash so wrong-route arrival after reloading a 404 fails', () => {
    const onNotFound = freshState({ prevRouteKind: 'notFound', prevPathname: '/does-not-exist', prevHash: '' });
    applyLandingAction(onNotFound, 'Reload');
    assert.deepEqual(
      onNotFound.routeWatch,
      { status: 'expecting', expectedPath: '/does-not-exist', expectedHash: null },
      'reloading /does-not-exist should arm routeWatch expecting /does-not-exist',
    );
    assert.equal(onNotFound.routeEventSeq, 1, 'reloading should advance routeEventSeq');
    assert.ok(
      typeof routeWatchDifference(onNotFound.routeWatch, '/', '') === 'string',
      'wrong-route arrival at / after reloading /does-not-exist must fail routeWatchDifference',
    );

    const withHash = freshState({ prevRouteKind: 'landing', prevPathname: '/', prevHash: '#structures' });
    applyLandingAction(withHash, 'Reload');
    assert.deepEqual(
      withHash.routeWatch,
      { status: 'expecting', expectedPath: '/', expectedHash: '#structures' },
      'reloading /#structures should preserve the expected hash',
    );
    assert.equal(routeWatchDifference(withHash.routeWatch, '/', '#structures'), null);
  });

  it('arms resizeWatch on SetViewport without prematurely crediting landscape coverage', () => {
    const state = freshState({ isPhoneRun: true });
    applyLandingAction(state, { SetViewport: LANDING_VIEWPORTS.landscape });
    assert.deepEqual(
      state.resizeWatch,
      { status: 'expecting', width: 844, height: 390 },
      'SetViewport should arm resizeWatch for the requested dimensions',
    );
    assert.equal(state.resizeEpoch, 1, 'resizeEpoch should increment');
    assert.equal(state.coverage.testedLandscape, false, 'SetViewport must not credit testedLandscape before observing viewport');
  });
});

describe('loadPersisted / savePersisted', () => {
  it('round-trips state and falls back cleanly on missing or corrupt sessionStorage', () => {
    const store = new Map();
    const fakeWin = {
      sessionStorage: {
        getItem: (key) => store.get(key) ?? null,
        setItem: (key, value) => store.set(key, value),
      },
    };
    assert.deepEqual(loadPersisted(fakeWin).themeWatch, INITIAL_THEME_WATCH, 'empty storage should return default state');
    const saved = freshState({ resizeEpoch: 3 });
    savePersisted(fakeWin, saved);
    assert.equal(loadPersisted(fakeWin).resizeEpoch, 3, 'saved persisted state should round-trip');

    store.set('bombadil-landing-state-v1', '{not-json');
    assert.deepEqual(loadPersisted(fakeWin).coverage, INITIAL_COVERAGE, 'corrupt storage should fall back to defaults');
  });
});

describe('isControlVisible: ancestor opacity regression (invisible detail wrapper)', () => {
  const makeNode = (style, rect, parentElement = null) => ({
    style,
    parentElement,
    getBoundingClientRect: () => rect,
  });
  const fakeWin = { getComputedStyle: (el) => el.style };

  it('returns false when the link has opacity 1 and a nonzero box inside an opacity 0 detail wrapper', () => {
    const root = makeNode({ display: 'block', visibility: 'visible', opacity: '1' }, box(0, 0, 1280, 800));
    const detailWrapper = makeNode({ display: 'grid', visibility: 'visible', opacity: '0' }, box(100, 500, 800, 200), root);
    const detailLink = makeNode({ display: 'inline-flex', visibility: 'visible', opacity: '1' }, box(520, 640, 180, 44), detailWrapper);
    assert.equal(
      isControlVisible(detailLink, root, fakeWin),
      false,
      'an opacity: 1 link inside an opacity: 0 detail wrapper must not be treated as visible',
    );
  });

  it('returns true when element and all ancestors up to root are opaque with a nonzero box', () => {
    const root = makeNode({ display: 'block', visibility: 'visible', opacity: '1' }, box(0, 0, 1280, 800));
    const detailWrapper = makeNode({ display: 'grid', visibility: 'visible', opacity: '1' }, box(100, 500, 800, 200), root);
    const detailLink = makeNode({ display: 'inline-flex', visibility: 'visible', opacity: '1' }, box(520, 640, 180, 44), detailWrapper);
    assert.equal(
      isControlVisible(detailLink, root, fakeWin),
      true,
      'an opaque link inside an opaque detail wrapper with a nonzero box should be visible',
    );
  });
});
