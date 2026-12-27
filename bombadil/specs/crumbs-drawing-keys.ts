// Checkpoint 3a.7c spec for keys on a drawing on today's crumb (/crumbs),
// against the crumbs fixture API (bombadil/fixtureApi.mjs). The generator
// plays the array crumbs by keys as the keys spec does (3a.7a), one-stage and
// two-stage ones in turn (cameraActions.ts): it Tabs to a drawing (on two
// stages often to both) and zooms in and out (`=`, `-`), pans (w, a, s, d)
// and fits (`0`) it, before a Run, while the try plays (and lets it play a
// while with the drawing moved), after it and once over; it presses Enter,
// Space, Escape and the arrows on a drawing, where they do nothing, and the
// camera keys on the slots, the header, the toolbar, Run, Skip and the help,
// where they do nothing either; it presses a zoom until its limit and once
// more, and swaps or runs after a move. Every check of the keys spec holds,
// and within 1s of each key on a drawing, dead camera key, Run, swap or
// arrival every drawing shows the view its camera watch says
// (cameraWatch.ts) and its picture is where its style says; a following
// drawing at rest is fitted, and one while a run plays inside its stage
// (cameraFit.ts); a moved drawing stays exactly
// where the keys left it through a run's steps and its end by Skip, until
// Run, a swap, `0` or a new page. Enter or Space on Go back, the home link,
// About, the theme and Share are 3a.7d's (crumbs-header-keys.ts), panning and
// zooming by mouse 3a.7e's;
// `+` and the number pad's + and - (Bombadil's PressKey has no modifiers and
// does not know those keys; `=` and `-` are pressed), Shift+Tab, the phone
// (3a.8), index drift (3c) and a moved drawing with the playback toolbar's
// buttons, in a replay and at the end of a run that ends by itself (over a
// minute at 1x) are not covered.
//
//   node bombadil/run.mjs --crumbs-api --spec bombadil/specs/crumbs-drawing-keys.ts \
//     --path /crumbs --allow-path /crumbs --allow-path /
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
} from '../shared/defaults.ts';

export { cameraActions } from '../crumbs/cameraActions.ts';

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
} from '../crumbs/cameraProperties.ts';
