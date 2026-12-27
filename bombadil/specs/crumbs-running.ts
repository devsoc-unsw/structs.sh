// Checkpoint 3a.3 spec for running and scoring today's crumb (/crumbs),
// against the crumbs fixture API (bombadil/fixtureApi.mjs). The generator
// chooses one of the array crumbs (every template but index drift), starts
// over with no saved tries, and plays its three tries: a few swaps steered
// toward each outcome, Run, then Skip, a run left to end by itself, or
// leaving mid-run; odd clicks on locked and frozen slots, the disabled Run
// and Skip. After every move the slots, the live line, the drawings, the
// readouts, the step caption, the chips, Tries left, the buttons and the
// score card must show what the run watch says; a game holds at most three
// tries; a run keeps moving until it ends; the controls the player needs
// stay clickable; the Speed menu works; no click throws the player off the
// page; no alert shows; and the game never comes to a standstill. The game's
// end and Share are 3a.4's; the same game played by keys is 3a.7a's
// (crumbs-keys.ts). At 390x844 (--viewport phone, 3a.8a) the page is taller
// than the window: a control off screen is scrolled to by wheel turns on the
// page's gutter before it is clicked, the page must move after each, Run must
// bring the drawings and the playback toolbar into view, and the score strip
// above the slots must be right. On the desktop there is no strip, the runner
// is in view and nothing is scrolled.
//
//   node bombadil/run.mjs --crumbs-api --spec bombadil/specs/crumbs-running.ts \
//     --path /crumbs --allow-path /crumbs --allow-path / [--viewport phone]
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
} from '../shared/defaults.ts';

export { runActions } from '../crumbs/runActions.ts';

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
  pageScrolls,
  runShown,
  stripMatches,
  stripAgrees,
} from '../crumbs/runProperties.ts';
