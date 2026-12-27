// Checkpoint 3a.5 spec for playing back a run of today's crumb (/crumbs),
// against the crumbs fixture API (bombadil/fixtureApi.mjs). The generator
// plays the array crumbs (a two-stage one early), started over, and while a
// try runs and in the replay after it uses the playback toolbar: Pause and
// Play, Next and Previous (also twice in a row and while playing), Back to
// the start and Skip to the end, clicks and drags on the slider, and the
// eleven speeds of the Speed menu; it ends each try a way seen least (the
// game's Skip, Skip to the end, a drag past the slider's end, or 97% then Next
// or Play), and after a replay swaps, runs at once or runs while it plays.
// The toolbar must land where each action must (playbackWatch.ts), stay put
// while paused, move while playing, show the same view at the same place, and
// play at the speed it says, with no jump forward at Run, Replay, Play, Pause,
// Previous, a new speed or Next with one stage; the try ends once, however
// playback reached the end, and every check of 3a.3 but runMovesOn and fastRunEnds still holds. The
// theme and About are covered by crumbs-header.ts (3a.6), the slots, Run and
// Skip by keyboard by crumbs-keys.ts (3a.7a), the toolbar by keyboard by
// crumbs-toolbar-keys.ts (3a.7b). At 390x844 (--viewport phone, 3a.8c) what is off
// screen is scrolled to first, and the phone's own checks of crumbs-running.ts
// hold too.
//
//   node bombadil/run.mjs --crumbs-api --spec bombadil/specs/crumbs-playback.ts \
//     --path /crumbs --allow-path /crumbs --allow-path / [--viewport phone]
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
} from '../shared/defaults.ts';

export { playActions } from '../crumbs/playActions.ts';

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
