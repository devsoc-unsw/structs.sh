// Bombadil temporal properties for the landing (/) and 404 NotFound (/*) spec.
import { always, eventually } from '@antithesishq/bombadil';
import { landingCell, type LandingModel } from './landingExtractor.ts';

const model = (): LandingModel => landingCell.current;

const settlesWithin = (
  ms: number,
  subjectOf: (m: LandingModel) => string,
  differs: (m: LandingModel) => boolean,
) =>
  always(() => {
    const current = model();
    if (!differs(current)) return true;
    const subject = subjectOf(current);
    return eventually(() => subjectOf(model()) !== subject || !differs(model())).within(
      ms,
      'milliseconds',
    );
  });

/** On /, title, headings, header controls, hero CTAs, 9 tiles, detail card, About, Sponsors and footer are valid within 2s. */
export const landingStructureValid = settlesWithin(
  2000,
  (m) => m.structureSubject,
  (m) => m.route.kind === 'landing' && m.landingStructureDiff !== null,
);

/** On /*, the 404 page displays the requested pathname, valid header/actions, and the 5-bar array graphic within 2s. */
export const notFoundPageValid = settlesWithin(
  2000,
  (m) => m.structureSubject,
  (m) => m.route.kind === 'notFound' && m.notFoundStructureDiff !== null,
);

/** Theme attribute, toggle state/icon, localStorage, switching flag and page colours match within 2s of toggle/reload/navigation. */
export const landingThemeConsistent = settlesWithin(
  2000,
  (m) => m.themeSubject,
  (m) => m.themeDiff !== null,
);

/** Clicking a structure tile updates the checked radio and matching detail card within 1.5s. */
export const pickerSelectionUpdatesDetail = settlesWithin(
  1500,
  (m) => m.pickerSubject,
  (m) => m.pickerDiff !== null,
);

/** Navigations land on the expected route/hash and destination pages render real content (never 404) within 4s. */
export const navigationLandsCleanly = settlesWithin(
  4000,
  (m) => m.routeSubject,
  (m) => m.routeDiff !== null || m.destinationDiff !== null,
);

/** After SetViewport, viewport reaches requested size with no overflow or clipped controls within 1.5s. */
export const noClippedControlsOnResize = settlesWithin(
  1500,
  (m) => String(m.resizeEpoch),
  (m) =>
    m.resizeEpoch > 0 &&
    (m.resizeDiff !== null ||
      m.horizontalOverflow ||
      (m.route.kind === 'landing' && m.landingStructureDiff !== null) ||
      (m.route.kind === 'notFound' && m.notFoundStructureDiff !== null)),
);

/** Every guided click goal's target control is reachable and clickable within 2.5s. */
export const goalControlReachable = settlesWithin(
  2500,
  (m) => m.goalSubject,
  (m) => m.goalReachDiff !== null,
);
