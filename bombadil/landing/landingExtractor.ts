// Bombadil state extractor for the landing (/) and 404 NotFound (/*) spec.
import { extract, type State } from '@antithesishq/bombadil/browser';
import {
  addUnique,
  applyLandingAction,
  loadPersisted,
  savePersisted,
} from './landingActionEffects.ts';
import {
  destinationLoadedDifference,
  LANDING_DESTINATIONS,
  LANDING_VIEWPORTS,
  landingStructureDifference,
  landingThemeDifference,
  NOT_FOUND_PATHS,
  notFoundStructureDifference,
  parseLandingRoute,
  type LandingRoute,
} from './landingChecks.ts';
import {
  readDestinationSnapshot,
  readHorizontalOverflow,
  readLandingSnapshot,
  readNotFoundSnapshot,
  readScroll,
  readSpots,
  readThemeSnapshot,
  type LandingSpots,
  type ScrollMetrics,
} from './landingDom.ts';
import {
  goalSubjectKey,
  goalTargetDifference,
  nextCoverageGoal,
  pickerWatchDifference,
  pickerWatchTransition,
  resizeWatchDifference,
  resizeWatchTransition,
  routeWatchDifference,
  routeWatchTransition,
  spotForGoal,
  themeWatchTransition,
  type CoverageGoal,
  type LandingCoverage,
  type PickerWatch,
  type RouteWatch,
  type ThemeWatch,
} from './landingWatch.ts';

export type LandingModel = {
  arrival: string;
  pathname: string;
  hash: string;
  route: LandingRoute;
  viewport: { width: number; height: number };
  isPhoneRun: boolean;
  scroll: ScrollMetrics;
  scrolling: boolean;
  horizontalOverflow: boolean;
  selectedTileKey: string | null;
  themeWatch: ThemeWatch;
  pickerWatch: PickerWatch;
  routeWatch: RouteWatch;
  coverage: LandingCoverage;
  activeGoal: CoverageGoal | null;
  landingStructureDiff: string | null;
  notFoundStructureDiff: string | null;
  themeDiff: string | null;
  pickerDiff: string | null;
  routeDiff: string | null;
  resizeDiff: string | null;
  destinationDiff: string | null;
  goalReachDiff: string | null;
  structureSubject: string;
  themeSubject: string;
  pickerSubject: string;
  routeSubject: string;
  goalSubject: string;
  resizeEpoch: number;
  spots: LandingSpots;
  waiting: boolean;
};

function createLandingReader(): (state: State) => LandingModel {
  let prevScrollY: number | null = null;

  return (state: State): LandingModel => {
    const doc = state.document;
    const win = state.window;
    const persisted = loadPersisted(win);
    const viewport = { width: win.innerWidth, height: win.innerHeight };
    if (persisted.isPhoneRun === null) persisted.isPhoneRun = viewport.width <= 500;
    applyLandingAction(persisted, state.lastAction);

    const pathname = win.location.pathname;
    const hash = win.location.hash;
    const route = parseLandingRoute(pathname);
    const scroll = readScroll(doc, win);
    const scrolling = prevScrollY !== null && Math.abs(scroll.y - prevScrollY) > 2;
    prevScrollY = scroll.y;

    const themeSnap = readThemeSnapshot(doc, win);
    persisted.themeWatch = themeWatchTransition(persisted.themeWatch, {
      type: 'seen',
      theme: themeSnap.pageTheme,
    });
    if (
      persisted.themeWatch.status === 'known' &&
      persisted.themeWatch.chosen &&
      persisted.prevRouteKind !== null &&
      persisted.prevRouteKind !== route.kind
    ) {
      persisted.coverage = { ...persisted.coverage, persistedAcrossRoute: true };
    }

    const landingSnap = route.kind === 'landing' ? readLandingSnapshot(doc, win) : null;
    const notFoundSnap = route.kind === 'notFound' ? readNotFoundSnapshot(doc, win) : null;
    const destSnap =
      route.kind === 'visualiser' || route.kind === 'crumbs' || route.kind === 'debugger'
        ? readDestinationSnapshot(doc)
        : null;

    const checkedTile = landingSnap?.tiles.find((tile) => tile.checked) ?? null;
    const selectedDest = checkedTile
      ? LANDING_DESTINATIONS.find((dest) => dest.name === checkedTile.name) ?? null
      : null;

    const pickerDiff = pickerWatchDifference(
      persisted.pickerWatch,
      checkedTile?.name ?? null,
      landingSnap?.detailHeading ?? '',
      landingSnap?.detailAction?.href ?? null,
      route.kind,
    );
    if (route.kind === 'landing' && pickerDiff === null) {
      if (
        persisted.pickerWatch.status === 'expectTile' &&
        persisted.pickerWatch.key === 'crumbs'
      ) {
        persisted.coverage = { ...persisted.coverage, testedCrumbsReselect: true };
      }
      persisted.pickerWatch = pickerWatchTransition(persisted.pickerWatch, {
        type: 'settled',
        selectedName: checkedTile?.name ?? null,
      });
    }

    const destinationDiff = destSnap ? destinationLoadedDifference(route, destSnap) : null;
    const routeDiff = routeWatchDifference(persisted.routeWatch, pathname, hash);
    if (routeDiff === null) {
      persisted.routeWatch = routeWatchTransition(persisted.routeWatch, {
        type: 'arrived',
        pathname,
        hash,
        ready: destinationDiff === null,
      });
    }

    const resizeDiff = resizeWatchDifference(persisted.resizeWatch, viewport);
    if (persisted.resizeWatch.status === 'expecting' && resizeDiff === null) {
      if (persisted.isPhoneRun) {
        if (
          viewport.width === LANDING_VIEWPORTS.landscape.width &&
          viewport.height === LANDING_VIEWPORTS.landscape.height
        ) {
          persisted.coverage = { ...persisted.coverage, testedLandscape: true };
        } else if (
          persisted.coverage.testedLandscape &&
          viewport.width === LANDING_VIEWPORTS.phone.width &&
          viewport.height === LANDING_VIEWPORTS.phone.height
        ) {
          persisted.coverage = { ...persisted.coverage, testedPortraitReturn: true };
        }
      }
      persisted.resizeWatch = resizeWatchTransition(persisted.resizeWatch, {
        type: 'observed',
        width: viewport.width,
        height: viewport.height,
      });
    }

    const landingStructureDiff = landingSnap ? landingStructureDifference(landingSnap) : null;
    const notFoundStructureDiff = notFoundSnap
      ? notFoundStructureDifference(notFoundSnap, pathname)
      : null;
    const themeDiff = landingThemeDifference(route, themeSnap, persisted.themeWatch);

    if (route.kind === 'notFound' && NOT_FOUND_PATHS.includes(pathname)) {
      persisted.coverage = {
        ...persisted.coverage,
        visitedNotFound: addUnique(persisted.coverage.visitedNotFound, pathname),
      };
    } else if (destinationDiff === null && persisted.pendingNavSource === 'pickerDetail') {
      const destKey =
        route.kind === 'visualiser'
          ? route.topic
          : route.kind === 'crumbs' || route.kind === 'debugger'
            ? route.kind
            : null;
      if (destKey !== null) {
        persisted.coverage = {
          ...persisted.coverage,
          visitedDestinations: addUnique(persisted.coverage.visitedDestinations, destKey),
        };
        persisted.pendingNavSource = null;
      }
    }

    persisted.prevRouteKind = route.kind;
    persisted.prevPathname = pathname;
    persisted.prevHash = hash;
    persisted.prevHeroCrumbsBox =
      landingSnap?.heroActions.find((item) => item.href === '/crumbs')?.box ?? null;
    persisted.prevDetailActionBox = landingSnap?.detailAction?.box ?? null;
    persisted.prevBrandBox = (landingSnap?.brand ?? notFoundSnap?.brand)?.box ?? null;
    savePersisted(win, persisted);

    const selectedTileKey = selectedDest?.key ?? null;
    const activeGoal = nextCoverageGoal(persisted.coverage, {
      route,
      viewport,
      isPhoneRun: persisted.isPhoneRun,
      themeChosen: persisted.themeWatch.status === 'known' && persisted.themeWatch.chosen,
      selectedTileKey,
    });
    const spots = readSpots(doc, win, route);
    const goalReachDiff = goalTargetDifference(
      activeGoal,
      spotForGoal(activeGoal, spots, selectedTileKey),
    );

    const arrival = String(Math.round(win.performance.timeOrigin));
    const horizontalOverflow = readHorizontalOverflow(doc);
    const waiting =
      scrolling ||
      landingStructureDiff !== null ||
      notFoundStructureDiff !== null ||
      themeDiff !== null ||
      pickerDiff !== null ||
      routeDiff !== null ||
      resizeDiff !== null ||
      destinationDiff !== null;

    return {
      arrival,
      pathname,
      hash,
      route,
      viewport,
      isPhoneRun: persisted.isPhoneRun,
      scroll,
      scrolling,
      horizontalOverflow,
      selectedTileKey,
      themeWatch: persisted.themeWatch,
      pickerWatch: persisted.pickerWatch,
      routeWatch: persisted.routeWatch,
      coverage: persisted.coverage,
      activeGoal,
      landingStructureDiff,
      notFoundStructureDiff,
      themeDiff,
      pickerDiff,
      routeDiff,
      resizeDiff,
      destinationDiff,
      goalReachDiff,
      structureSubject: `${arrival}:${pathname}:${viewport.width}x${viewport.height}:${selectedTileKey ?? ''}`,
      themeSubject: `${arrival}:${persisted.themeEventSeq}:${route.kind}`,
      pickerSubject: `${persisted.pickerSeq}`,
      routeSubject: `${persisted.routeEventSeq}`,
      goalSubject: `${arrival}:${pathname}:${viewport.width}x${viewport.height}:${goalSubjectKey(activeGoal, selectedTileKey)}`,
      resizeEpoch: persisted.resizeEpoch,
      spots,
      waiting,
    };
  };
}

export const landingCell = extract(createLandingReader());
