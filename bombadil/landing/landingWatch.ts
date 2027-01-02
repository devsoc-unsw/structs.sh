// Pure watch state machines for the landing (/) and 404 (/*) Bombadil spec.
// Zero Bombadil imports so Node can load and unit-test this module directly.
import {
  LANDING_DESTINATIONS,
  type LandingRoute,
  type Theme,
} from './landingChecks.ts';

export * from './landingPlan.ts';

export type ThemeWatch =
  | { status: 'unknown' }
  | { status: 'known'; theme: Theme; chosen: boolean };

export type ThemeWatchEvent =
  | { type: 'seen'; theme: string | null }
  | { type: 'toggled' };

export const INITIAL_THEME_WATCH: ThemeWatch = { status: 'unknown' };

const isTheme = (value: string | null): value is Theme => value === 'light' || value === 'dark';
const flipTheme = (theme: Theme): Theme => (theme === 'light' ? 'dark' : 'light');

export function themeWatchTransition(state: ThemeWatch, event: ThemeWatchEvent): ThemeWatch {
  switch (event.type) {
    case 'seen':
      return state.status === 'unknown' && isTheme(event.theme)
        ? { status: 'known', theme: event.theme, chosen: false }
        : state;
    case 'toggled':
      return state.status === 'known'
        ? { status: 'known', theme: flipTheme(state.theme), chosen: true }
        : state;
    default:
      return event satisfies never;
  }
}

export type PickerWatch =
  | { status: 'idle' }
  | { status: 'expectTile'; key: string; name: string }
  | { status: 'settled'; key: string; name: string };

export type PickerWatchEvent =
  | { type: 'clickedTile'; key: string; name: string }
  | { type: 'settled'; selectedName: string | null }
  | { type: 'clearedByNavigation' };

export const INITIAL_PICKER_WATCH: PickerWatch = { status: 'idle' };

export function pickerWatchTransition(state: PickerWatch, event: PickerWatchEvent): PickerWatch {
  switch (event.type) {
    case 'clickedTile':
      return { status: 'expectTile', key: event.key, name: event.name };
    case 'settled':
      return state.status === 'expectTile' && event.selectedName === state.name
        ? { status: 'settled', key: state.key, name: state.name }
        : state;
    case 'clearedByNavigation':
      return state.status === 'idle' ? state : INITIAL_PICKER_WATCH;
    default:
      return event satisfies never;
  }
}

export function pickerWatchDifference(
  watch: PickerWatch,
  selectedName: string | null,
  detailHeading: string,
  detailActionHref: string | null,
  routeKind: LandingRoute['kind'] = 'landing',
): string | null {
  switch (watch.status) {
    case 'idle':
      return null;
    case 'expectTile':
    case 'settled': {
      if (routeKind !== 'landing') {
        return watch.status === 'expectTile'
          ? `clicked tile "${watch.name}" but unexpectedly navigated away from "/" to ${routeKind}`
          : `settled tile "${watch.name}" unexpectedly navigated away from "/" to ${routeKind}`;
      }
      const dest = LANDING_DESTINATIONS.find((item) => item.key === watch.key);
      if (!dest) return `unknown destination key "${watch.key}"`;
      if (selectedName !== watch.name) {
        return `selected tile is ${String(selectedName)}, expected "${watch.name}"`;
      }
      if (detailHeading !== dest.heading) {
        return `detail heading is "${detailHeading}", expected "${dest.heading}"`;
      }
      if (detailActionHref !== dest.path) {
        return `detail action href is ${String(detailActionHref)}, expected "${dest.path}"`;
      }
      return null;
    }
    default:
      return watch satisfies never;
  }
}

export type RouteWatch =
  | { status: 'idle' }
  | { status: 'expecting'; expectedPath: string; expectedHash: string | null };

export type RouteWatchEvent =
  | { type: 'navigated'; expectedPath: string; expectedHash?: string | null }
  | { type: 'arrived'; pathname: string; hash: string; ready?: boolean }
  | { type: 'reset' };

export const INITIAL_ROUTE_WATCH: RouteWatch = { status: 'idle' };

const normPath = (path: string): string =>
  path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;

export function routeWatchDifference(
  watch: RouteWatch,
  actualPathname: string,
  actualHash: string,
): string | null {
  switch (watch.status) {
    case 'idle':
      return null;
    case 'expecting': {
      const expected = normPath(watch.expectedPath);
      const actual = normPath(actualPathname);
      if (actual !== expected) {
        return `expected path "${expected}", saw "${actual}"`;
      }
      if (watch.expectedHash !== null && actualHash !== watch.expectedHash) {
        return `expected hash "${watch.expectedHash}", saw "${actualHash}"`;
      }
      return null;
    }
    default:
      return watch satisfies never;
  }
}

export function routeWatchTransition(state: RouteWatch, event: RouteWatchEvent): RouteWatch {
  switch (event.type) {
    case 'navigated':
      return {
        status: 'expecting',
        expectedPath: event.expectedPath,
        expectedHash: event.expectedHash ?? null,
      };
    case 'arrived':
      return state.status === 'expecting' &&
        event.ready !== false &&
        routeWatchDifference(state, event.pathname, event.hash) === null
        ? INITIAL_ROUTE_WATCH
        : state;
    case 'reset':
      return state.status === 'idle' ? state : INITIAL_ROUTE_WATCH;
    default:
      return event satisfies never;
  }
}

export type ResizeWatch =
  | { status: 'idle' }
  | { status: 'expecting'; width: number; height: number };

export type ResizeWatchEvent =
  | { type: 'requested'; width: number; height: number }
  | { type: 'observed'; width: number; height: number }
  | { type: 'reset' };

export const INITIAL_RESIZE_WATCH: ResizeWatch = { status: 'idle' };

export function resizeWatchTransition(state: ResizeWatch, event: ResizeWatchEvent): ResizeWatch {
  switch (event.type) {
    case 'requested':
      return { status: 'expecting', width: event.width, height: event.height };
    case 'observed':
      return state.status === 'expecting' &&
        event.width === state.width &&
        event.height === state.height
        ? INITIAL_RESIZE_WATCH
        : state;
    case 'reset':
      return state.status === 'idle' ? state : INITIAL_RESIZE_WATCH;
    default:
      return event satisfies never;
  }
}

export function resizeWatchDifference(
  watch: ResizeWatch,
  viewport: { width: number; height: number },
): string | null {
  switch (watch.status) {
    case 'idle':
      return null;
    case 'expecting':
      return viewport.width === watch.width && viewport.height === watch.height
        ? null
        : `expected viewport ${watch.width}x${watch.height}, observed ${viewport.width}x${viewport.height}`;
    default:
      return watch satisfies never;
  }
}
