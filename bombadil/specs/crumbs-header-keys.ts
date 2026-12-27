// Checkpoint 3a.7d spec for the header and Share by keyboard on today's
// crumb (/crumbs), against the crumbs fixture API (bombadil/fixtureApi.mjs).
// The generator plays the array crumbs by keys as the drawing keys spec does
// (3a.7c), one-stage and two-stage ones in turn (headerKeyActions.ts), and
// turns to the header before a Run, while the try plays and once over: dead
// keys on Go back and the home link, About by Tab (onto it opens it, off it
// closes it) with Enter, Space, Escape and the arrows, the theme by Enter or
// Space (now and then twice, with a drawing moved, a dead key there), and
// once over Share by Enter or Space with a stand-in for the clipboard that
// copies, refuses or is missing (never the real one), and dead keys on it.
// It leaves by Enter or Space on Go back and Enter on the home link before
// the first Run, during a run and once over, and comes back by Back, Forward
// or a landing link, so Go back is pressed with history index 0 and above.
// Every check of the drawing keys spec holds, and of the header spec's (the
// theme, the recolour, About, the header within reach) and Share's; a theme
// switched with a moved drawing leaves it where it is (cameraHolds); within
// 1s of each way out by key the page is on / with the history index React
// Router gives it; and a game left before its first Run, or a dated one left
// once over, comes back as it was. The mouse on a drawing is 3a.7e's;
// Shift+Tab, the keyboard on /, the phone (3a.8), index drift and coming back
// to a dated game with 1 or 2 tries (3c), and About opened by the pointer
// and then used by keys are not covered.
//
//   node bombadil/run.mjs --crumbs-api --spec bombadil/specs/crumbs-header-keys.ts \
//     --path /crumbs --allow-path /crumbs --allow-path /
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
} from '../shared/defaults.ts';

export { headerKeyActions } from '../crumbs/headerKeyActions.ts';

export {
  crumbShown,
  editorMatches,
  stagesMatch,
  scoreMatches,
  triesNeverPast3,
  runMovesOn,
  fastRunEnds,
  controlsReachable,
  speedMatches,
  staysOnPage,
  noAlerts,
  gameGoesOn,
  focusMatches,
  helpMatches,
  cameraMatches,
  cameraGlides,
  cameraHolds,
  cameraFits,
  themeMatches,
  themeOnlyRecolours,
  aboutMatches,
  headerReachable,
  shareWorks,
  leavesMatch,
} from '../crumbs/headerKeyProperties.ts';
