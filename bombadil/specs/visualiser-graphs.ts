// Checkpoint 1e.2 spec for the graph visualiser: every visualiser-shell
// property, plus the graph's own drawing properties (at most twenty vertices
// drawn, Insert vertex disabled exactly at capacity, a settled drawing that
// reads back as a valid undirected graph, completed operations with exactly
// their effect, and share links that round-trip), driven by shell actions
// that also run targeted vertex and edge edits and visit graph share links.
//
//   node bombadil/run.mjs --spec bombadil/specs/visualiser-graphs.ts \
//     --path /visualiser/graphs --allow-path "/visualiser/graphs*"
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

export { graphActions } from '../visualiser/graphActions.ts';

export {
  graphCountBounded,
  graphCapacityControlsConsistent,
  graphNarrationAligned,
  graphSettledValid,
  graphOperationOutcomeValid,
  graphShareLinkRoundTrips,
} from '../visualiser/graphProperties.ts';
