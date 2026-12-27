// Checkpoint 3c.1 spec for `linked-list-index-drift` on /crumbs against the
// crumbs fixture API (desktop and phone): exercises OperationBuilder (insert,
// delete, boundary indices, invalid mid-queue delete on removal, empty-list
// delete, single-op removal, Clear operations), live Cost/Operations/Nodes-
// walked readouts, linked-list SVG drawing, and lower-wins ScoreCard + strip.
//
//   node bombadil/run.mjs --crumbs-api --spec bombadil/specs/crumbs-index-drift.ts \
//     --path /crumbs --allow-path /crumbs --allow-path /
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
} from '../shared/defaults.ts';

export { driftActions } from '../crumbs/driftActions.ts';

export {
  crumbShown,
  editorMatches,
  readoutsValid,
  readoutsMonotonic,
  drawingValid,
  scoreMatches,
  triesNeverPast3,
  controlsReachable,
  staysOnPage,
  noAlerts,
  gameGoesOn,
  runMovesOn,
  runCompletes,
  skipCompletes,
  skipReachable,
  scoringCompletes,
  pageScrolls,
  runShown,
} from '../crumbs/driftProperties.ts';
