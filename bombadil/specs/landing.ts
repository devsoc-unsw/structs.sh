// Bombadil spec for the landing page (/) and 404 NotFound (/*) routes.
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
} from '../shared/defaults.ts';

export {
  landingStructureValid,
  notFoundPageValid,
  landingThemeConsistent,
  pickerSelectionUpdatesDetail,
  navigationLandsCleanly,
  noClippedControlsOnResize,
  goalControlReachable,
} from '../landing/landingProperties.ts';

export { landingActions } from '../landing/landingActions.ts';
