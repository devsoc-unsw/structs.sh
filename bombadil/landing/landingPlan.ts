// Pure coverage planner and guided-goal reachability checks for the landing (/) and 404 (/*) spec.
// Zero Bombadil imports so Node can load and unit-test this module directly.
import {
  LANDING_DESTINATIONS,
  NOT_FOUND_PATHS,
  type LandingRoute,
} from './landingChecks.ts';

export type NotFoundRecoveryVia = 'home' | 'structures' | 'brand';
export type HeroCtaKind = 'structures' | 'debugger' | 'crumbs';

export type LandingCoverage = {
  visitedDestinations: string[];
  visitedNotFound: string[];
  testedUnknownVisualiser: boolean;
  toggledOnLanding: boolean;
  toggledOnNotFound: boolean;
  reloadedAfterToggle: boolean;
  persistedAcrossRoute: boolean;
  testedNotFoundRecoveries: NotFoundRecoveryVia[];
  testedLandscape: boolean;
  testedPortraitReturn: boolean;
  testedHeroCtas: HeroCtaKind[];
  testedCrumbsReselect: boolean;
};

export const INITIAL_COVERAGE: LandingCoverage = {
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

export type CoverageContext = {
  route: LandingRoute;
  viewport: { width: number; height: number };
  isPhoneRun: boolean;
  themeChosen: boolean;
  selectedTileKey: string | null;
};

export type CoverageGoal =
  | { kind: 'returnToLanding' }
  | { kind: 'toggleThemeOnLanding' }
  | { kind: 'toggleThemeOnNotFound' }
  | { kind: 'reloadForTheme' }
  | { kind: 'recoverFromNotFound'; via: NotFoundRecoveryVia }
  | { kind: 'switchViewport'; target: 'landscape' | 'phone' }
  | { kind: 'selectTile'; key: string }
  | { kind: 'pickDestination'; key: string; path: string }
  | { kind: 'heroCta'; which: HeroCtaKind }
  | { kind: 'visitNotFound'; path: string; fullLoad: boolean }
  | { kind: 'visitUnknownVisualiser' };

const RECOVERY_WAYS: readonly NotFoundRecoveryVia[] = ['home', 'structures', 'brand'];
const HERO_CTAS: readonly HeroCtaKind[] = ['structures', 'debugger', 'crumbs'];

export function nextCoverageGoal(
  coverage: LandingCoverage,
  context: CoverageContext,
): CoverageGoal | null {
  const { route } = context;
  switch (route.kind) {
    case 'visualiser':
    case 'crumbs':
    case 'debugger':
      return { kind: 'returnToLanding' };
    case 'visualiserUnknown':
      return null;
    case 'notFound': {
      if (!coverage.toggledOnNotFound) return { kind: 'toggleThemeOnNotFound' };
      if (!coverage.reloadedAfterToggle && context.themeChosen) return { kind: 'reloadForTheme' };
      const via = RECOVERY_WAYS.find((way) => !coverage.testedNotFoundRecoveries.includes(way));
      if (via) return { kind: 'recoverFromNotFound', via };
      return { kind: 'returnToLanding' };
    }
    case 'landing': {
      if (!coverage.toggledOnLanding) return { kind: 'toggleThemeOnLanding' };
      if (coverage.toggledOnLanding && !coverage.reloadedAfterToggle && context.themeChosen) {
        return { kind: 'reloadForTheme' };
      }
      if (context.isPhoneRun && !coverage.testedLandscape && coverage.visitedDestinations.length >= 2) {
        return { kind: 'switchViewport', target: 'landscape' };
      }
      if (
        context.isPhoneRun &&
        coverage.testedLandscape &&
        !coverage.testedPortraitReturn &&
        coverage.visitedNotFound.length >= 2
      ) {
        return { kind: 'switchViewport', target: 'phone' };
      }
      const nextDest = LANDING_DESTINATIONS.find(
        (dest) => !coverage.visitedDestinations.includes(dest.key),
      );
      if (nextDest) {
        if (
          nextDest.key === 'crumbs' &&
          !coverage.testedCrumbsReselect &&
          context.selectedTileKey === 'crumbs'
        ) {
          return { kind: 'selectTile', key: 'linked-lists' };
        }
        return { kind: 'pickDestination', key: nextDest.key, path: nextDest.path };
      }
      const nextHero = HERO_CTAS.find((which) => !coverage.testedHeroCtas.includes(which));
      if (nextHero) return { kind: 'heroCta', which: nextHero };
      const nextNotFoundIdx = NOT_FOUND_PATHS.findIndex(
        (path) => !coverage.visitedNotFound.includes(path),
      );
      if (nextNotFoundIdx !== -1) {
        return {
          kind: 'visitNotFound',
          path: NOT_FOUND_PATHS[nextNotFoundIdx],
          fullLoad: nextNotFoundIdx % 2 === 1,
        };
      }
      if (!coverage.testedUnknownVisualiser) return { kind: 'visitUnknownVisualiser' };
      if (context.isPhoneRun && !coverage.testedLandscape) {
        return { kind: 'switchViewport', target: 'landscape' };
      }
      if (context.isPhoneRun && coverage.testedLandscape && !coverage.testedPortraitReturn) {
        return { kind: 'switchViewport', target: 'phone' };
      }
      return null;
    }
    default:
      return route satisfies never;
  }
}

export function goalTargetDifference(
  goal: CoverageGoal | null,
  spot: { target: unknown | null; docY: number | null } | null,
): string | null {
  if (goal === null) return null;
  switch (goal.kind) {
    case 'reloadForTheme':
    case 'switchViewport':
    case 'visitNotFound':
    case 'visitUnknownVisualiser':
    case 'returnToLanding':
      return null;
    case 'toggleThemeOnLanding':
    case 'toggleThemeOnNotFound':
    case 'recoverFromNotFound':
    case 'selectTile':
    case 'pickDestination':
    case 'heroCta':
      return spot !== null && spot.target !== null
        ? null
        : `guided goal "${goal.kind}" control is not clickable (covered, hidden, or pointer-events disabled)`;
    default:
      return goal satisfies never;
  }
}

export type GoalSpotMap<S> = {
  brand: S;
  themeToggle: S;
  heroStructures: S;
  heroDebugger: S;
  heroCrumbs: S;
  tiles: Record<string, S>;
  detailAction: S;
  notFoundHome: S;
  notFoundStructures: S;
};

export function spotForGoal<S>(
  goal: CoverageGoal | null,
  spots: GoalSpotMap<S>,
  selectedTileKey: string | null,
): S | null {
  if (goal === null) return null;
  switch (goal.kind) {
    case 'toggleThemeOnLanding':
    case 'toggleThemeOnNotFound':
      return spots.themeToggle;
    case 'recoverFromNotFound':
      switch (goal.via) {
        case 'home':
          return spots.notFoundHome;
        case 'structures':
          return spots.notFoundStructures;
        case 'brand':
          return spots.brand;
        default:
          return goal.via satisfies never;
      }
    case 'selectTile':
      return spots.tiles[goal.key] ?? null;
    case 'pickDestination':
      return selectedTileKey !== goal.key ? (spots.tiles[goal.key] ?? null) : spots.detailAction;
    case 'heroCta':
      switch (goal.which) {
        case 'structures':
          return spots.heroStructures;
        case 'debugger':
          return spots.heroDebugger;
        case 'crumbs':
          return spots.heroCrumbs;
        default:
          return goal.which satisfies never;
      }
    case 'reloadForTheme':
    case 'switchViewport':
    case 'visitNotFound':
    case 'visitUnknownVisualiser':
    case 'returnToLanding':
      return null;
    default:
      return goal satisfies never;
  }
}

export function goalSubjectKey(goal: CoverageGoal | null, selectedTileKey: string | null): string {
  if (goal === null) return 'none';
  switch (goal.kind) {
    case 'recoverFromNotFound':
      return `recover:${goal.via}`;
    case 'switchViewport':
      return `viewport:${goal.target}`;
    case 'selectTile':
      return `selectTile:${goal.key}`;
    case 'pickDestination':
      return selectedTileKey !== goal.key ? `pickTile:${goal.key}` : `pickDetail:${goal.key}`;
    case 'heroCta':
      return `hero:${goal.which}`;
    case 'visitNotFound':
      return `notFound:${goal.path}`;
    case 'returnToLanding':
    case 'toggleThemeOnLanding':
    case 'toggleThemeOnNotFound':
    case 'reloadForTheme':
    case 'visitUnknownVisualiser':
      return goal.kind;
    default:
      return goal satisfies never;
  }
}
