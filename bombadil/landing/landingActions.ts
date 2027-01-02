// Guided Bombadil action generator for the landing (/) and 404 NotFound (/*) spec.
// Completes every coverage goal via nextCoverageGoal, then explores with weighted random actions.
import type { ActionGenerator } from '@antithesishq/bombadil';
import {
  actions,
  registerCustomAction,
  type ActionTemplate,
} from '@antithesishq/bombadil/browser';
import {
  LANDING_DESTINATIONS,
  LANDING_VIEWPORTS,
  NOT_FOUND_PATHS,
  UNKNOWN_VISUALISER_REDIRECT_PATH,
} from './landingChecks.ts';
import type { ScrollMetrics, Spot } from './landingDom.ts';
import { landingCell, type LandingModel } from './landingExtractor.ts';
import type { CoverageGoal } from './landingWatch.ts';

/** SPA navigation mirroring React Router's history state. */
export const visitPath = registerCustomAction(
  'visitPath',
  async (_doc: Document, win: Window, path: string) => {
    const page = win as Window & typeof globalThis;
    const prev = page.history.state as { idx?: unknown } | null;
    const idx = typeof prev?.idx === 'number' ? prev.idx + 1 : 1;
    const key = Math.random().toString(36).slice(2, 10);
    page.history.pushState({ usr: null, key, idx }, '', path);
    page.dispatchEvent(new page.PopStateEvent('popstate'));
  },
);

/** Full browser load to exercise SPA fallback and theme persistence across cold loads. */
export const loadPath = registerCustomAction(
  'loadPath',
  async (_doc: Document, win: Window, path: string) => {
    win.location.assign(path);
  },
);

function scrollToward(docY: number, scroll: ScrollMetrics): ActionTemplate {
  const origin = { x: 8, y: Math.max(8, Math.round(scroll.height / 2)) };
  const middle = Math.min(scroll.max, Math.max(0, docY - scroll.height / 2));
  const distance = Math.max(1, Math.round(Math.abs(middle - scroll.y)));
  return docY - scroll.y < 0
    ? { ScrollUp: { origin, distance } }
    : { ScrollDown: { origin, distance } };
}

function clickOrScroll(spot: Spot, scroll: ScrollMetrics): ActionTemplate {
  if (spot.target !== null) return { Click: spot.target };
  if (
    spot.docY !== null &&
    scroll.max > 0 &&
    (spot.docY < scroll.y || spot.docY >= scroll.y + scroll.height)
  ) {
    return scrollToward(spot.docY, scroll);
  }
  return 'Wait';
}

function returnToLandingAction(model: LandingModel): ActionTemplate {
  if (model.spots.destinationHome.target !== null) {
    return { Click: model.spots.destinationHome.target };
  }
  return visitPath('/');
}

function actionForGoal(goal: CoverageGoal, model: LandingModel): ActionTemplate {
  const { spots, scroll } = model;
  switch (goal.kind) {
    case 'returnToLanding':
      return returnToLandingAction(model);
    case 'toggleThemeOnLanding':
    case 'toggleThemeOnNotFound':
      return clickOrScroll(spots.themeToggle, scroll);
    case 'reloadForTheme':
      return 'Reload';
    case 'recoverFromNotFound': {
      switch (goal.via) {
        case 'home':
          return clickOrScroll(spots.notFoundHome, scroll);
        case 'structures':
          return clickOrScroll(spots.notFoundStructures, scroll);
        case 'brand':
          return clickOrScroll(spots.brand, scroll);
        default:
          return goal.via satisfies never;
      }
    }
    case 'switchViewport':
      return { SetViewport: LANDING_VIEWPORTS[goal.target] };
    case 'selectTile': {
      const tileSpot = spots.tiles[goal.key];
      return tileSpot ? clickOrScroll(tileSpot, scroll) : 'Wait';
    }
    case 'pickDestination': {
      if (model.selectedTileKey !== goal.key) {
        const tileSpot = spots.tiles[goal.key];
        return tileSpot ? clickOrScroll(tileSpot, scroll) : 'Wait';
      }
      return clickOrScroll(spots.detailAction, scroll);
    }
    case 'heroCta': {
      switch (goal.which) {
        case 'structures':
          return clickOrScroll(spots.heroStructures, scroll);
        case 'debugger':
          return clickOrScroll(spots.heroDebugger, scroll);
        case 'crumbs':
          return clickOrScroll(spots.heroCrumbs, scroll);
        default:
          return goal.which satisfies never;
      }
    }
    case 'visitNotFound':
      return goal.fullLoad ? loadPath(goal.path) : visitPath(goal.path);
    case 'visitUnknownVisualiser':
      return visitPath(UNKNOWN_VISUALISER_REDIRECT_PATH);
    default:
      return goal satisfies never;
  }
}

function pickRandom<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function pickWeighted<T>(entries: readonly [number, T][]): T {
  const total = entries.reduce((sum, [weight]) => sum + weight, 0);
  let cursor = Math.random() * total;
  for (const [weight, value] of entries) {
    cursor -= weight;
    if (cursor <= 0) return value;
  }
  return entries[entries.length - 1][1];
}

function exploreRandomly(model: LandingModel): ActionTemplate {
  const { route, spots, scroll } = model;
  switch (route.kind) {
    case 'visualiser':
    case 'crumbs':
    case 'debugger':
      return returnToLandingAction(model);
    case 'visualiserUnknown':
      return 'Wait';
    case 'notFound': {
      const choice = pickWeighted([
        [3, 'home'],
        [3, 'structures'],
        [2, 'brand'],
        [2, 'theme'],
        [1, 'reload'],
      ] as const);
      if (choice === 'home') return clickOrScroll(spots.notFoundHome, scroll);
      if (choice === 'structures') return clickOrScroll(spots.notFoundStructures, scroll);
      if (choice === 'brand') return clickOrScroll(spots.brand, scroll);
      if (choice === 'theme') return clickOrScroll(spots.themeToggle, scroll);
      return 'Reload';
    }
    case 'landing': {
      type ExploreKind = 'tile' | 'detail' | 'theme' | 'notFound' | 'unknownVis' | 'reload' | 'resize';
      const choices: [number, ExploreKind][] = [
        [6, 'tile'],
        [4, 'detail'],
        [3, 'theme'],
        [3, 'notFound'],
        [1, 'unknownVis'],
        [1, 'reload'],
      ];
      if (model.isPhoneRun) choices.push([2, 'resize']);
      const choice = pickWeighted(choices);
      switch (choice) {
        case 'tile': {
          const dest = pickRandom(LANDING_DESTINATIONS);
          const spot = spots.tiles[dest.key];
          return spot ? clickOrScroll(spot, scroll) : 'Wait';
        }
        case 'detail':
          return clickOrScroll(spots.detailAction, scroll);
        case 'theme':
          return clickOrScroll(spots.themeToggle, scroll);
        case 'notFound': {
          const path = pickRandom(NOT_FOUND_PATHS);
          return Math.random() < 0.35 ? loadPath(path) : visitPath(path);
        }
        case 'unknownVis':
          return visitPath(UNKNOWN_VISUALISER_REDIRECT_PATH);
        case 'reload':
          return 'Reload';
        case 'resize': {
          const isLandscape = model.viewport.width === LANDING_VIEWPORTS.landscape.width;
          return { SetViewport: isLandscape ? LANDING_VIEWPORTS.phone : LANDING_VIEWPORTS.landscape };
        }
        default:
          return choice satisfies never;
      }
    }
    default:
      return route satisfies never;
  }
}

/** Avoids spinning forever if a property is genuinely failing so Bombadil can detect violations cleanly. */
const MAX_WAIT_MS = 5000;
let waitingSince: number | null = null;

export const landingActions: ActionGenerator<ActionTemplate> = actions(() => {
  const model = landingCell.current;
  if (model.waiting) {
    const now = Date.now();
    if (waitingSince === null) waitingSince = now;
    if (now - waitingSince < MAX_WAIT_MS) return ['Wait'];
  }
  waitingSince = null;

  const goal = model.activeGoal;
  return [goal ? actionForGoal(goal, model) : exploreRandomly(model)];
});
