// Checkpoint 1d.1 spec for the hash table visualiser: every visualiser-shell
// property, plus the table's own drawing properties (eleven buckets where the
// canvas puts them, a settled valid linear-probing table, operation steps
// that change at most their own bucket, and share links that round-trip),
// driven by shell actions that also aim keys at held, colliding and wrapping
// buckets and visit the share link for the table as drawn.
//
//   node bombadil/run.mjs --spec bombadil/specs/visualiser-hash-tables.ts \
//     --path /visualiser/hash-tables --allow-path "/visualiser/hash-tables*"
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
  transportConsistent,
  codePanelConsistent,
  completedPlaybackAtEnd,
  playingMakesProgress,
  operationsConsistent,
  dataActionsConsistent,
  copyFeedbackResets,
  workspaceLoadsOnVisualiserRoute,
  themeConsistent,
  themeSynced,
  zoomControlsConsistent,
  shortcutsDialogConsistent,
  structureNavConsistent,
  noInvalidStageTransform,
} from './visualiser-shell.ts';

export { hashTableActions } from '../visualiser/hashTableActions.ts';

export {
  hashTableStructureValid,
  hashTableSettledProbingValid,
  hashTableOperationStepsValid,
  hashTableShareLinkRoundTrips,
} from '../visualiser/hashTableProperties.ts';
