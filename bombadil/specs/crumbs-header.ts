// Checkpoint 3a.6 spec for the theme and About on today's crumb (/crumbs),
// against the crumbs fixture API (bombadil/fixtureApi.mjs). The generator
// plays the array crumbs as the playback spec does (3a.5) and turns aside to
// the header in every moment of the game: before a run, with a slot picked,
// playing, during a Next step with one stage, paused, at the end, replaying
// and once over: one theme click or two at once, About clicked, or the
// pointer brought to rest on About. While asking for the next crumb it now
// and then leaves by Go back and switches the theme on / before coming back.
// The page must show the theme it was given within 1s, on /crumbs and on /
// (themeWatch.ts); a switch at rest must change colours and nothing else
// (recolour.ts); About must open and close as it should (aboutWatch.ts); the
// toggle and About can always be clicked; and every check of 3a.5 still
// holds across all of it. The slots, Run and Skip by keyboard are
// crumbs-keys.ts's (3a.7a), the toolbar, slider and Speed by keyboard
// crumbs-toolbar-keys.ts's (3a.7b), keys on a drawing
// crumbs-drawing-keys.ts's (3a.7c), the header and Share by keyboard
// crumbs-header-keys.ts's (3a.7d). Also runs at 390x844 phone size (3a.8d),
// scrolling between the header and the toolbar and checking the score strip.
//
//   node bombadil/run.mjs --crumbs-api --spec bombadil/specs/crumbs-header.ts \
//     --path /crumbs --allow-path /crumbs --allow-path /
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
} from '../shared/defaults.ts';

export { headerActions } from '../crumbs/headerActions.ts';

export {
  crumbShown,
  editorMatches,
  stagesMatch,
  scoreMatches,
  triesNeverPast3,
  controlsReachable,
  staysOnPage,
  noAlerts,
  gameGoesOn,
  speedMatches,
  toolbarMatches,
  pausedHolds,
  playingMovesOn,
  samePlaceSameView,
  speedIsReal,
  pageScrolls,
  runShown,
  stripMatches,
  stripAgrees,
} from '../crumbs/playProperties.ts';

export { themeMatches, themeOnlyRecolours, aboutMatches, headerReachable } from '../crumbs/headerProperties.ts';
