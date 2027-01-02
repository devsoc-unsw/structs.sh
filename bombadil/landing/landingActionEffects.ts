// Action-to-watch/coverage state transition helpers for landingExtractor.ts.
// Persists cross-reload state in sessionStorage and registers no extractor.
import type { Action } from '@antithesishq/bombadil/browser';
import { clickLabel, clickPointOf, customActionOf, fingerprintOf } from '../shared/actionOf.ts';
import {
  LANDING_DESTINATIONS,
  parseLandingRoute,
  type LandingRoute,
  type RectBox,
} from './landingChecks.ts';
import {
  INITIAL_COVERAGE,
  INITIAL_PICKER_WATCH,
  INITIAL_RESIZE_WATCH,
  INITIAL_ROUTE_WATCH,
  INITIAL_THEME_WATCH,
  pickerWatchTransition,
  resizeWatchTransition,
  routeWatchTransition,
  themeWatchTransition,
  type HeroCtaKind,
  type LandingCoverage,
  type NotFoundRecoveryVia,
  type PickerWatch,
  type ResizeWatch,
  type RouteWatch,
  type ThemeWatch,
} from './landingWatch.ts';

const STORAGE_KEY = 'bombadil-landing-state-v1';

export type PendingNavSource = 'pickerDetail' | 'other' | null;

export type PersistedState = {
  isPhoneRun: boolean | null;
  themeWatch: ThemeWatch;
  pickerWatch: PickerWatch;
  pickerSeq: number;
  routeWatch: RouteWatch;
  resizeWatch: ResizeWatch;
  pendingNavSource: PendingNavSource;
  coverage: LandingCoverage;
  prevRouteKind: LandingRoute['kind'] | null;
  prevPathname: string | null;
  prevHash: string | null;
  prevHeroCrumbsBox: RectBox | null;
  prevDetailActionBox: RectBox | null;
  prevBrandBox: RectBox | null;
  themeEventSeq: number;
  routeEventSeq: number;
  resizeEpoch: number;
};

const DEFAULT_PERSISTED: PersistedState = {
  isPhoneRun: null,
  themeWatch: INITIAL_THEME_WATCH,
  pickerWatch: INITIAL_PICKER_WATCH,
  pickerSeq: 0,
  routeWatch: INITIAL_ROUTE_WATCH,
  resizeWatch: INITIAL_RESIZE_WATCH,
  pendingNavSource: null,
  coverage: INITIAL_COVERAGE,
  prevRouteKind: null,
  prevPathname: null,
  prevHash: null,
  prevHeroCrumbsBox: null,
  prevDetailActionBox: null,
  prevBrandBox: null,
  themeEventSeq: 0,
  routeEventSeq: 0,
  resizeEpoch: 0,
};

export const addUnique = <T>(list: T[], item: T): T[] => (list.includes(item) ? list : [...list, item]);

function pointInBox(point: { x: number; y: number } | null, box: RectBox | null): boolean {
  if (!point || !box) return false;
  return point.x >= box.left && point.x <= box.right && point.y >= box.top && point.y <= box.bottom;
}

export function loadPersisted(win: Window): PersistedState {
  try {
    const raw = win.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PERSISTED, coverage: { ...INITIAL_COVERAGE } };
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    return {
      ...DEFAULT_PERSISTED,
      ...parsed,
      coverage: { ...INITIAL_COVERAGE, ...parsed.coverage },
    };
  } catch {
    return { ...DEFAULT_PERSISTED, coverage: { ...INITIAL_COVERAGE } };
  }
}

export function savePersisted(win: Window, data: PersistedState): void {
  try {
    win.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage errors if quota/privacy blocks sessionStorage.
  }
}

function recordNav(
  persisted: PersistedState,
  expectedPath: string,
  source: 'pickerDetail' | 'other',
  expectedHash?: string | null,
): void {
  persisted.pickerWatch = pickerWatchTransition(persisted.pickerWatch, {
    type: 'clearedByNavigation',
  });
  persisted.pendingNavSource = source;
  persisted.routeWatch = routeWatchTransition(persisted.routeWatch, {
    type: 'navigated',
    expectedPath,
    expectedHash: expectedHash ?? null,
  });
  persisted.routeEventSeq += 1;
}

function markHero(persisted: PersistedState, which: HeroCtaKind): void {
  persisted.coverage = {
    ...persisted.coverage,
    testedHeroCtas: addUnique(persisted.coverage.testedHeroCtas, which),
  };
}

function markRecovery(persisted: PersistedState, via: NotFoundRecoveryVia): void {
  persisted.coverage = {
    ...persisted.coverage,
    testedNotFoundRecoveries: addUnique(persisted.coverage.testedNotFoundRecoveries, via),
  };
}

export function applyLandingAction(persisted: PersistedState, action: Action | null): void {
  if (!action) return;
  if (action === 'Reload') {
    if (persisted.themeWatch.status === 'known' && persisted.themeWatch.chosen) {
      persisted.coverage = { ...persisted.coverage, reloadedAfterToggle: true };
    }
    persisted.themeEventSeq += 1;
    if (persisted.prevPathname !== null) {
      recordNav(persisted, persisted.prevPathname, 'other', persisted.prevHash || null);
    } else {
      persisted.pickerWatch = pickerWatchTransition(persisted.pickerWatch, {
        type: 'clearedByNavigation',
      });
      persisted.pendingNavSource = 'other';
    }
    return;
  }
  if (typeof action === 'object' && 'SetViewport' in action) {
    const { width, height } = action.SetViewport;
    persisted.resizeWatch = resizeWatchTransition(persisted.resizeWatch, {
      type: 'requested',
      width,
      height,
    });
    persisted.resizeEpoch += 1;
    return;
  }
  const custom = customActionOf(action);
  if (custom && (custom.name === 'visitPath' || custom.name === 'loadPath')) {
    const targetPath = typeof custom.args[0] === 'string' ? custom.args[0] : '/';
    const parsed = parseLandingRoute(targetPath);
    if (parsed.kind === 'visualiserUnknown') {
      persisted.coverage = { ...persisted.coverage, testedUnknownVisualiser: true };
      recordNav(persisted, '/', 'other');
    } else {
      recordNav(persisted, targetPath, 'other');
    }
    return;
  }
  const label = clickLabel(action);
  const fp = fingerprintOf(action);
  const point = clickPointOf(action);
  if (label === null || !fp) return;
  const role = typeof fp.role === 'string' ? fp.role : null;
  const href = typeof fp.href === 'string' ? fp.href : null;
  if (label === 'Dark mode') {
    persisted.themeWatch = themeWatchTransition(persisted.themeWatch, { type: 'toggled' });
    persisted.themeEventSeq += 1;
    if (persisted.prevRouteKind === 'landing') {
      persisted.coverage = { ...persisted.coverage, toggledOnLanding: true };
    } else if (persisted.prevRouteKind === 'notFound') {
      persisted.coverage = { ...persisted.coverage, toggledOnNotFound: true };
    }
    return;
  }
  if (persisted.prevRouteKind === 'landing' && role === 'radio') {
    const dest = LANDING_DESTINATIONS.find((item) => item.name === label);
    if (dest) {
      persisted.pickerWatch = pickerWatchTransition(persisted.pickerWatch, {
        type: 'clickedTile',
        key: dest.key,
        name: dest.name,
      });
      persisted.pickerSeq += 1;
    }
    return;
  }
  if (persisted.prevRouteKind === 'landing') {
    const fromPickerDetail = pointInBox(point, persisted.prevDetailActionBox);
    if (label === 'Pick a structure' && href === '#structures') {
      markHero(persisted, 'structures');
      recordNav(persisted, '/', 'other', '#structures');
    } else if (label === 'Open the debugger') {
      markHero(persisted, 'debugger');
      recordNav(persisted, '/debugger', 'other');
    } else if (label === 'Play today’s crumb') {
      if (fromPickerDetail) {
        recordNav(persisted, '/crumbs', 'pickerDetail');
      } else {
        if (pointInBox(point, persisted.prevHeroCrumbsBox)) markHero(persisted, 'crumbs');
        recordNav(persisted, '/crumbs', 'other');
      }
    } else if (href && href.startsWith('/')) {
      recordNav(persisted, href, fromPickerDetail ? 'pickerDetail' : 'other');
    }
  } else if (persisted.prevRouteKind === 'notFound') {
    if (label === 'Go to the home page') {
      markRecovery(persisted, 'home');
      recordNav(persisted, '/', 'other');
    } else if (label === 'Pick a structure') {
      markRecovery(persisted, 'structures');
      recordNav(persisted, '/', 'other', '#structures');
    } else if (href === '/' || pointInBox(point, persisted.prevBrandBox)) {
      markRecovery(persisted, 'brand');
      recordNav(persisted, '/', 'other');
    }
  } else if (href && href.startsWith('/')) {
    recordNav(persisted, href, 'other');
  }
}
