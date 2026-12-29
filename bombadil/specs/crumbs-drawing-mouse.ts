// Checkpoint 3a.7e spec for the mouse on a drawing on today's crumb (/crumbs),
// against the crumbs fixture API (bombadil/fixtureApi.mjs). Plays one-stage
// and two-stage array crumbs by mouse alone (mouseActions.ts): drags drawings
// to pan (inside, past the stage edge, and across into the other drawing),
// wheels to zoom around the pointer (in, out, off-centre, and to the 0.3/3
// limits), clicks a following drawing without dragging, drags and wheels
// outside drawings, swaps and runs after moves, and leaves 5× runs to end by
// themselves with a drawing moved. Also runs at 390x844 phone size (3a.8e),
// scrolling to off-screen drawings/controls, checking gutter scroll vs drawing
// wheel isolation, and turning to 844x390, 320x844, and back.
//
//   node bombadil/run.mjs --crumbs-api --spec bombadil/specs/crumbs-drawing-mouse.ts \
//     --path /crumbs --allow-path /crumbs --allow-path /
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
} from '../shared/defaults.ts';

export { mouseActions } from '../crumbs/mouseActions.ts';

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
  cameraMatches,
  cameraGlides,
  cameraHolds,
  cameraFits,
  dragReleases,
  wheelStaysPut,
  panSelectsNothing,
} from '../crumbs/mouseProperties.ts';
